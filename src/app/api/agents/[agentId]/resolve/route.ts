import { NextRequest, NextResponse } from 'next/server';
import { castingDirectorAgent } from '@/mastra/agents/casting-director';
import { backgroundPhotographerAgent } from '@/mastra/agents/background-photographer';
import { actingDirectorAgent } from '@/mastra/agents/acting-director';
import type { Agent } from '@mastra/core/agent';
import { emitSceneEvent } from '@/lib/scene-events';
import { streamAgentWithLogging, type GenerationResult } from '@/lib/agent-streaming';
import { validateSceneScript, rerunSceneAndValidate } from '@/lib/scene-validation';

const agentMap: Record<string, Agent> = {
  casting: castingDirectorAgent,
  'bg-photo': backgroundPhotographerAgent,
  'acting-dir': actingDirectorAgent,
};

function toolNameToAssetType(toolName: string): 'portrait' | 'background' | 'portrait-variant' {
  if (toolName === 'generate-base-portrait') return 'portrait';
  if (toolName === 'generate-portrait-variant') return 'portrait-variant';
  return 'background';
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ agentId: string }> },
) {
  try {
    const { agentId } = await params;
    const agent = agentMap[agentId];

    if (!agent) {
      return NextResponse.json({ error: 'Agent not found' }, { status: 404 });
    }

    const body = await request.json() as {
      message: string;
      resolution: string;
      sceneId?: string;
      kind?: string;
      castId?: string;
      characterName?: string;
      requiredEmotion?: string;
      sceneName?: string;
    };

    const { message, resolution, sceneId, kind, castId, characterName, requiredEmotion, sceneName } = body;

    if (!message || typeof message !== 'string') {
      return NextResponse.json({ error: 'message is required' }, { status: 400 });
    }

    if (!resolution || typeof resolution !== 'string') {
      return NextResponse.json({ error: 'resolution is required' }, { status: 400 });
    }

    // If not a generation action or no scene to stream to, just ack
    // (frontend already emits user_action_resolved locally — no need to duplicate it)
    const isGenerate = resolution.startsWith('Generate');
    if (!isGenerate || !sceneId) {
      return NextResponse.json({ agentId, response: `Resolved: ${resolution}` });
    }

    // Build the instruction for the agent based on action kind
    let instruction: string;

    if (kind === 'variant-generation' && castId && requiredEmotion) {
      instruction = `User approved generating a portrait variant.
Character ID: ${castId}
Character name: ${characterName ?? castId}
Emotion: ${requiredEmotion}

Call generate-portrait-variant now with characterId="${castId}", emotion="${requiredEmotion}", description="${characterName ?? castId} expressing ${requiredEmotion}. Maintain the established character design and art style."`;

    } else if (kind === 'cast-selection') {
      const description = resolution.replace(/^Generate:\s*/i, '');
      const characterId = (characterName ?? 'character').toLowerCase().replace(/[^a-z0-9]+/g, '_');
      instruction = `User approved creating a new character.
Character name: ${characterName}
Character ID to use: ${characterId}
Description: ${description}

Call create-character with id="${characterId}" and displayName="${characterName}", then call generate-base-portrait with characterId="${characterId}" and description="${description}".`;

    } else if (kind === 'background-selection') {
      const description = resolution.replace(/^Generate:\s*/i, '');
      instruction = `User approved generating a new background.
Scene: ${sceneName ?? 'scene'}
Description: ${description}

Call generate-background with description="${description}" and appropriate tags derived from the scene name and description.`;

    } else {
      instruction = `${message}\n\nUser decision: ${resolution}`;
    }

    const generationResults: GenerationResult[] = [];

    await streamAgentWithLogging(agent, instruction, sceneId, agentId, (result) => {
      generationResults.push(result);
    });

    // Emit asset_generated for each successfully generated asset
    for (const result of generationResults) {
      emitSceneEvent(sceneId, {
        type: 'asset_generated',
        agentId,
        assetType: toolNameToAssetType(result.toolName),
        assetId: result.assetId,
        filePath: result.filePath,
        message: result.message,
      });
    }

    if (sceneId) {
      try {
        // cast-selection and background-selection may add assets that were omitted from the
        // original scene script (the scene writer ran before those assets existed). Re-run
        // the scene writer so the script is rewritten with the complete registry, then validate.
        // variant-generation only adds a portrait to an existing character, so a straight
        // validate is sufficient there.
        if (kind === 'cast-selection' || kind === 'background-selection') {
          await rerunSceneAndValidate(sceneId, agentId);
        } else {
          await validateSceneScript(sceneId);
        }
      } catch {
        // scene file or sidecar may not exist yet — safe to skip
      }
    }

    return NextResponse.json({
      agentId,
      response: 'ok',
      generated: generationResults.length,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
