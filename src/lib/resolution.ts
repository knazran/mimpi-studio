import { mastra } from '@/mastra';
import { rerunSceneAndValidate } from '@/lib/scene-validation';
import {
  appendCastSelection,
  appendBackgroundSelection,
  readSelections,
} from '@/lib/scene-selections';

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
  // Cast breakdown context (carried from cast_missing → modal → resolve).
  characterVisualDescription?: string;
  characterCanonicalDescription?: string;
  // Background breakdown context (carried from background_missing → modal → resolve).
  locationName?: string;
  backgroundDescription?: string;
  backgroundTimeOfDay?: string;
  backgroundShotFraming?: string;
  actionId?: string;
};

export type ResolveContext = ResolveBody & { agentId: string };

export type Handler = {
  buildInstruction: (ctx: ResolveContext) => string;
  resume?: (ctx: ResolveContext) => Promise<void> | void;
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

// In-memory per-(sceneId,stepId) mutex. Serializes the read-decide-resume
// sequence so two near-simultaneous resolves can't both observe "this is the
// last gap" and double-call run.resume(). Lives only in this process — which is
// fine for the single-worker dev server we run; production would need a
// distributed lock if it ever runs multi-worker.
const _resolveLocks: Map<string, Promise<unknown>> = new Map();
function withResolveLock<T>(sceneId: string, stepId: string, fn: () => Promise<T>): Promise<T> {
  const key = `${sceneId}:${stepId}`;
  const prev = _resolveLocks.get(key) ?? Promise.resolve();
  const next = prev.then(fn, fn);
  // Advance the lock chain whether the work succeeds or fails so later callers don't deadlock.
  _resolveLocks.set(
    key,
    next.then(
      () => undefined,
      () => undefined,
    ),
  );
  return next;
}

// Decide whether all gaps for this step are filled, and if so, resume the workflow.
// Returns true when resume was triggered, false when we're still waiting on other gaps.
//
// The gating decision is sidecar-only: a step resumes when every expected name has
// a matching selected entry. There used to be a `forcePass` shortcut for select-existing
// cast resolves, but it doesn't compose with parallel-resolve (one user resolve out of N
// would skip the gap check and advance the workflow prematurely).
async function maybeResumeStep(
  ctx: ResolveContext,
  stepId: 'castingStep' | 'backgroundStep' | 'actingDirectorStep',
): Promise<boolean> {
  const { sceneId, runId, agentId } = ctx;
  if (!sceneId) return false;

  // Read fresh sidecar state AFTER the caller has written the new selection.
  const selections = readSelections(sceneId);

  // actingDirectorStep is single-suspend (variant generation) — no gap math; resume immediately.
  if (stepId === 'actingDirectorStep') {
    return triggerResume(sceneId, runId, agentId, stepId, { resolved: true as const });
  }

  if (stepId === 'castingStep') {
    const resolved = new Set(selections.selectedCasts.map((c) => c.proseName.toLowerCase()));
    const remaining = selections.expectedCasts.filter((n) => !resolved.has(n.toLowerCase()));
    if (remaining.length > 0) {
      return false;
    }
    const resumeData = {
      resolved: true as const,
      selectedCasts: selections.selectedCasts,
    };
    return triggerResume(sceneId, runId, agentId, stepId, resumeData);
  }

  // backgroundStep
  const resolvedBgs = new Set(
    selections.selectedBackgroundIds.map((b) => b.locationName.toLowerCase()),
  );
  const remainingBgs = selections.expectedBackgrounds.filter(
    (n) => !resolvedBgs.has(n.toLowerCase()),
  );
  if (remainingBgs.length > 0) return false;

  const resumeData = {
    resolved: true as const,
    selectedBackgroundIds: selections.selectedBackgroundIds,
  };
  return triggerResume(sceneId, runId, agentId, stepId, resumeData);
}

async function triggerResume(
  sceneId: string,
  runId: string | undefined,
  agentId: string,
  stepId: 'castingStep' | 'backgroundStep' | 'actingDirectorStep',
  resumeData: Record<string, unknown>,
): Promise<boolean> {
  if (runId) {
    try {
      const workflow = mastra.getWorkflow('visualNovelDirectorWorkflow');
      const run = await workflow.createRun({ runId });
      run.resume({ step: stepId, resumeData }).catch((err: unknown) => {
        console.error(
          `[resolve] resume ${stepId} failed:`,
          err instanceof Error ? err.message : String(err),
        );
      });
      return true;
    } catch (err) {
      console.error(
        '[resolve] createRun failed, falling back to rerun:',
        err instanceof Error ? err.message : String(err),
      );
    }
  }

  rerunSceneAndValidate(sceneId, agentId).catch((err: unknown) => {
    console.error(
      '[resolve] rerunSceneAndValidate failed:',
      err instanceof Error ? err.message : String(err),
    );
  });
  return true;
}

export async function resumeWorkflowStep(
  ctx: ResolveContext,
  stepId: 'castingStep' | 'backgroundStep' | 'actingDirectorStep',
): Promise<void> {
  const { sceneId } = ctx;
  if (!sceneId) return;

  // Persist the user's selection so both the workflow resume path and the
  // rerunSceneAndValidate fallback path can read the same mapping.
  if (stepId === 'castingStep' && ctx.castId && ctx.characterName) {
    appendCastSelection(sceneId, { proseName: ctx.characterName, castId: ctx.castId });
  }
  if (stepId === 'backgroundStep' && ctx.backgroundId && ctx.locationName) {
    appendBackgroundSelection(sceneId, {
      locationName: ctx.locationName,
      backgroundId: ctx.backgroundId,
    });
  }

  // Serialize the gap-check + resume so two parallel resolves can't both
  // observe "last gap" and double-resume.
  await withResolveLock(sceneId, stepId, () => maybeResumeStep(ctx, stepId));
}

export const handlers: Record<string, Handler> = {
  'cast-selection': {
    buildInstruction: (ctx) => {
      const userText = stripGeneratePrefix(ctx.resolution).trim();
      // User's typed text wins when present (they may want to revise); prose-derived
      // fields are the fallback so the picture-gen prompt isn't empty.
      const description = userText || ctx.characterVisualDescription || '';
      const canonical =
        ctx.characterCanonicalDescription && ctx.characterCanonicalDescription.length > 0
          ? ctx.characterCanonicalDescription
          : description;
      const characterId = slugifyId(ctx.characterName ?? 'character');
      return `User approved creating a new character.
Character name: ${ctx.characterName}
Character ID to use: ${characterId}
Description (per-scene, wardrobe included): ${description}
Canonical identity (timeless physical features, no wardrobe): ${canonical}

Call create-character with id="${characterId}" and displayName="${ctx.characterName}", then call generate-base-portrait with characterId="${characterId}", description="${description}", and canonicalDescription="${canonical}".`;
    },
    resume: (ctx) => resumeWorkflowStep(ctx, 'castingStep'),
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
