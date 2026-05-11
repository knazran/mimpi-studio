import { mastra } from '@/mastra';
import { rerunSceneAndValidate } from '@/lib/scene-validation';
import { appendCastSelection, appendBackgroundSelection } from '@/lib/scene-selections';

export type ResolveBody = {
  message: string;
  resolution: string;
  sceneId?: string;
  runId?: string;
  kind?: string;
  castId?: string;
  backgroundId?: string;
  characterName?: string;
  requiredEmotion?: string;
  locationName?: string;
  backgroundDescription?: string;
  backgroundTimeOfDay?: string;
  backgroundShotFraming?: string;
  backgroundIndex?: number;
  actionId?: string;
};

export type ResolveContext = ResolveBody & { agentId: string };

export type Handler = {
  buildInstruction: (ctx: ResolveContext) => string;
  resume?: (ctx: ResolveContext, forcePass?: boolean) => Promise<void> | void;
};

export function toolNameToAssetType(toolName: string): 'portrait' | 'background' | 'portrait-variant' {
  if (toolName === 'generate-base-portrait') return 'portrait';
  if (toolName === 'generate-portrait-variant') return 'portrait-variant';
  return 'background';
}

export function slugifyId(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, '_');
}

export function stripGeneratePrefix(resolution: string): string {
  return resolution.replace(/^Generate:\s*/i, '');
}

export async function resumeWorkflowStep(
  ctx: ResolveContext,
  stepId: 'castingStep' | 'backgroundStep' | 'actingDirectorStep',
  forcePass = false,
): Promise<void> {
  const { sceneId, runId, agentId } = ctx;
  if (!sceneId) return;

  // Persist the user's selection so both the workflow resume path and the
  // rerunSceneAndValidate fallback path can read the same mapping.
  // For "select existing", ctx.castId is the picked registry id.
  // For "generate new", ctx.castId is the slugified prose name (the id the
  // casting agent was told to create), so the same field works for both.
  if (stepId === 'castingStep' && ctx.castId && ctx.characterName) {
    appendCastSelection(sceneId, { proseName: ctx.characterName, castId: ctx.castId });
  }
  if (stepId === 'backgroundStep' && ctx.backgroundId && ctx.locationName) {
    appendBackgroundSelection(sceneId, {
      locationName: ctx.locationName,
      backgroundId: ctx.backgroundId,
    });
  }

  const resumeData =
    stepId === 'castingStep' && forcePass
      ? {
          resolved: true as const,
          forcePass: true as const,
          selectedCast:
            ctx.castId && ctx.characterName
              ? { proseName: ctx.characterName, castId: ctx.castId }
              : undefined,
        }
      : stepId === 'backgroundStep' && ctx.backgroundId && ctx.locationName
      ? {
          resolved: true as const,
          selectedBackground: {
            locationName: ctx.locationName,
            backgroundId: ctx.backgroundId,
          },
        }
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

  rerunSceneAndValidate(sceneId, agentId).catch((err: unknown) => {
    console.error('[resolve] rerunSceneAndValidate failed:', err instanceof Error ? err.message : String(err));
  });
}

export const handlers: Record<string, Handler> = {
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
    buildInstruction: (ctx) => {
      const userDescription = stripGeneratePrefix(ctx.resolution);
      const location = ctx.locationName ?? 'scene';
      const tagParts = [location];
      if (ctx.backgroundTimeOfDay) tagParts.push(ctx.backgroundTimeOfDay);
      if (ctx.backgroundShotFraming) tagParts.push(ctx.backgroundShotFraming);
      const tagList = tagParts.map((t) => `"${t}"`).join(', ');
      const briefLines = [
        `Location: ${location}`,
        ctx.backgroundTimeOfDay ? `Time of day: ${ctx.backgroundTimeOfDay}` : null,
        ctx.backgroundShotFraming ? `Shot framing: ${ctx.backgroundShotFraming}` : null,
        ctx.backgroundDescription ? `Director's brief: ${ctx.backgroundDescription}` : null,
        `User description: ${userDescription}`,
      ]
        .filter(Boolean)
        .join('\n');
      return `User approved generating a new background.
${briefLines}

Call generate-background with description="${userDescription}" and tags=[${tagList}].`;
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

export function getHandler(ctx: ResolveContext): Handler {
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
