import { NextRequest, NextResponse } from 'next/server';
import { castingDirectorAgent } from '@/mastra/agents/casting-director';
import { backgroundPhotographerAgent } from '@/mastra/agents/background-photographer';
import { actingDirectorAgent } from '@/mastra/agents/acting-director';
import type { Agent } from '@mastra/core/agent';
import { emitSceneEvent } from '@/lib/scene-events';
import { streamAgentWithLogging, type GenerationResult } from '@/lib/agent-streaming';
import { validateSceneScript, rerunSceneAndValidate } from '@/lib/scene-validation';
import { mastra } from '@/mastra';

const agentMap: Record<string, Agent> = {
  casting: castingDirectorAgent,
  'bg-photo': backgroundPhotographerAgent,
  'acting-dir': actingDirectorAgent,
};

type ResolveBody = {
  message: string;
  resolution: string;
  sceneId?: string;
  runId?: string;
  kind?: string;
  castId?: string;
  characterName?: string;
  requiredEmotion?: string;
  sceneName?: string;
  actionId?: string;
};

type ResolveContext = ResolveBody & { agentId: string };

type Handler = {
  buildInstruction: (ctx: ResolveContext) => string;
  resume?: (ctx: ResolveContext, forcePass?: boolean) => Promise<void> | void;
};

function toolNameToAssetType(toolName: string): 'portrait' | 'background' | 'portrait-variant' {
  if (toolName === 'generate-base-portrait') return 'portrait';
  if (toolName === 'generate-portrait-variant') return 'portrait-variant';
  return 'background';
}

function slugifyId(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, '_');
}

function stripGeneratePrefix(resolution: string): string {
  return resolution.replace(/^Generate:\s*/i, '');
}

async function resumeWorkflowStep(
  ctx: ResolveContext,
  stepId: 'castingStep' | 'backgroundStep' | 'actingDirectorStep',
  forcePass = false,
): Promise<void> {
  const { sceneId, runId, agentId } = ctx;
  if (!sceneId) return;

  const resumeData = (stepId === 'castingStep' && forcePass)
    ? { resolved: true as const, forcePass: true as const }
    : { resolved: true as const };

  if (runId) {
    try {
      // createRun with an existing runId reuses the in-memory run object if still alive,
      // otherwise reconstructs it from the LibSQLStore snapshot — survives server restarts.
      const workflow = mastra.getWorkflow('visualNovelDirectorWorkflow');
      const run = await workflow.createRun({ runId });
      run.resume({ step: stepId, resumeData }).catch((err: unknown) => {
        console.error(`[resolve] resume ${stepId} failed:`, err instanceof Error ? err.message : String(err));
      });
      return;
    } catch (err) {
      console.error('[resolve] createRun failed, falling back to rerun:', err instanceof Error ? err.message : String(err));
    }
  }

  // Fallback: no runId or createRun failed — rerun scene writer directly.
  rerunSceneAndValidate(sceneId, agentId).catch((err: unknown) => {
    console.error('[resolve] rerunSceneAndValidate failed:', err instanceof Error ? err.message : String(err));
  });
}

const handlers: Record<string, Handler> = {
  'cast-selection': {
    buildInstruction: ({ resolution, characterName }) => {
      const description = stripGeneratePrefix(resolution);
      const characterId = slugifyId(characterName ?? 'character');
      return `User approved creating a new character.
Character name: ${characterName}
Character ID to use: ${characterId}
Description: ${description}

Call create-character with id="${characterId}" and displayName="${characterName}", then call generate-base-portrait with characterId="${characterId}" and description="${description}".`;
    },
    resume: (ctx, forcePass) => resumeWorkflowStep(ctx, 'castingStep', forcePass),
  },

  'background-selection': {
    buildInstruction: ({ resolution, sceneName }) => {
      const description = stripGeneratePrefix(resolution);
      return `User approved generating a new background.
Scene: ${sceneName ?? 'scene'}
Description: ${description}

Call generate-background with description="${description}" and appropriate tags derived from the scene name and description.`;
    },
    resume: (ctx) => resumeWorkflowStep(ctx, 'backgroundStep'),
  },

  'variant-generation': {
    buildInstruction: ({ castId, characterName, requiredEmotion }) => {
      return `User approved generating a portrait variant.
Character ID: ${castId}
Character name: ${characterName ?? castId}
Emotion: ${requiredEmotion}

Call generate-portrait-variant now with characterId="${castId}", emotion="${requiredEmotion}", description="${characterName ?? castId} expressing ${requiredEmotion}. Maintain the established character design and art style."`;
    },
    resume: (ctx) => resumeWorkflowStep(ctx, 'actingDirectorStep'),
  },
};

function getHandler(ctx: ResolveContext): Handler {
  if (ctx.kind === 'variant-generation' && ctx.castId && ctx.requiredEmotion) {
    return handlers['variant-generation'];
  }
  if (ctx.kind && handlers[ctx.kind]) {
    return handlers[ctx.kind];
  }
  return {
    buildInstruction: ({ message, resolution }) => `${message}\n\nUser decision: ${resolution}`,
  };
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

    const body = (await request.json()) as ResolveBody;
    const { message, resolution, sceneId } = body;

    if (!message || typeof message !== 'string') {
      return NextResponse.json({ error: 'message is required' }, { status: 400 });
    }
    if (!resolution || typeof resolution !== 'string') {
      return NextResponse.json({ error: 'resolution is required' }, { status: 400 });
    }

    // Emit server-authoritatively so the UI state update comes from the backend event stream,
    // not from a local optimistic update that can race with subsequent SSE events.
    if (sceneId) {
      emitSceneEvent(sceneId, {
        type: 'user_action_resolved',
        agentId,
        actionId: body.actionId,
        resolution,
      });
    }

    const isGenerate = resolution.startsWith('Generate');
    const ctx: ResolveContext = { ...body, agentId };
    const handler = getHandler(ctx);

    // "Select existing" for a suspended cast/bg step: no agent needed, just resume.
    // forcePass=true tells castingStep to skip the name check (user mapped the character manually).
    const isSelectExisting =
      !isGenerate &&
      (body.kind === 'cast-selection' || body.kind === 'background-selection');

    if (isSelectExisting && sceneId && handler.resume) {
      await handler.resume(ctx, /* forcePass */ body.kind === 'cast-selection');
      return NextResponse.json({ agentId, response: `Resolved: ${resolution}` });
    }

    // Non-generation, non-resumable: frontend already emits user_action_resolved locally
    if (!isGenerate || !sceneId) {
      return NextResponse.json({ agentId, response: `Resolved: ${resolution}` });
    }

    const instruction = handler.buildInstruction(ctx);

    const generationResults: GenerationResult[] = [];
    await streamAgentWithLogging(agent, instruction, sceneId, agentId, (result) => {
      generationResults.push(result);
    });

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

    if (handler.resume) {
      await handler.resume(ctx);
    } else {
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
