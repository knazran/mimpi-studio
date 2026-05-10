import { NextRequest, NextResponse } from 'next/server';
import { castingDirectorAgent } from '@/mastra/agents/casting-director';
import { backgroundPhotographerAgent } from '@/mastra/agents/background-photographer';
import { actingDirectorAgent } from '@/mastra/agents/acting-director';
import type { Agent } from '@mastra/core/agent';
import { emitSceneEvent } from '@/lib/scene-events';
import { streamAgentWithLogging, type GenerationResult } from '@/lib/agent-streaming';
import { validateSceneScript, rerunSceneAndValidate } from '@/lib/scene-validation';
import { getWorkflowRun } from '@/lib/workflow-run-registry';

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
      runId?: string;
      kind?: string;
      castId?: string;
      characterName?: string;
      requiredEmotion?: string;
      sceneName?: string;
    };

    const { message, resolution, sceneId, runId, kind, castId, characterName, requiredEmotion, sceneName } = body;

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

    // Resume the suspended workflow step if the run is still in-flight.
    // For cast/bg selections the scene writer hasn't run yet (workflow was suspended),
    // so resume lets the workflow continue from the blocked step.
    // Fallback: if the run is gone (server restart, already completed) use the
    // re-run approach so the scene script is always up-to-date.
    if (sceneId && runId && (kind === 'cast-selection' || kind === 'background-selection')) {
      const run = getWorkflowRun(runId);
      if (run) {
        const stepId = kind === 'cast-selection' ? 'castingStep' : 'backgroundStep';
        run.resume({ step: stepId, resumeData: { resolved: true as const } }).catch((err: unknown) => {
          console.error(`[resolve] resume ${stepId} failed:`, err instanceof Error ? err.message : String(err));
        });
      } else if (sceneId) {
        // Fallback: workflow already completed — rerun scene writer and validate
        rerunSceneAndValidate(sceneId, agentId).catch((err: unknown) => {
          console.error('[resolve] rerunSceneAndValidate failed:', err instanceof Error ? err.message : String(err));
        });
      }
    } else if (sceneId) {
      try {
        await validateSceneScript(sceneId);
      } catch {
        // scene file may not exist yet — safe to skip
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
