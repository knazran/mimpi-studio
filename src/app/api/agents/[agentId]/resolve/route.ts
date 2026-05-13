import { NextRequest, NextResponse } from 'next/server';
import { castingDirectorAgent } from '@/mastra/agents/casting-director';
import { backgroundPhotographerAgent } from '@/mastra/agents/background-photographer';
import { actingDirectorAgent } from '@/mastra/agents/acting-director';
import type { Agent } from '@mastra/core/agent';
import { emitSceneEvent } from '@/lib/scene-events';
import { streamAgentWithLogging, type GenerationResult } from '@/lib/agent-streaming';
import { validateSceneScript } from '@/lib/scene-validation';
import {
  type ResolveBody,
  type ResolveContext,
  getHandler,
  toolNameToAssetType,
} from '@/lib/resolution';
import { appendCastSelection, appendBackgroundSelection } from '@/lib/scene-selections';

const agentMap: Record<string, Agent> = {
  casting: castingDirectorAgent,
  'bg-photo': backgroundPhotographerAgent,
  'acting-dir': actingDirectorAgent,
};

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
    // The user's selection (castId or backgroundId from body) is appended to the
    // sidecar inside handler.resume; the gated resume only triggers run.resume()
    // when every expected entry for this step is filled.
    const isSelectExisting =
      !isGenerate &&
      (body.kind === 'cast-selection' || body.kind === 'background-selection');

    if (isSelectExisting && sceneId && handler.resume) {
      await handler.resume(ctx);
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
      const assetType = toolNameToAssetType(result.toolName);
      emitSceneEvent(sceneId, {
        type: 'asset_generated',
        agentId,
        assetType,
        assetId: result.assetId,
        filePath: result.filePath,
        message: result.message,
      });

      // Stamp the persisted selections so scene-writer (and rerunSceneAndValidate)
      // sees the asset the agent just generated.
      if (assetType === 'portrait' && body.characterName && result.assetId) {
        appendCastSelection(sceneId, {
          proseName: body.characterName,
          castId: result.assetId,
        });
      } else if (assetType === 'background' && result.assetId) {
        // locationName is the per-scene handle the breakdown produced; without it
        // the workflow's resume loop can't tell which entry was just satisfied.
        appendBackgroundSelection(sceneId, {
          locationName: body.locationName ?? 'scene',
          backgroundId: result.assetId,
        });
      }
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
