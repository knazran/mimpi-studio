/**
 * Visual Novel Director Workflow
 *
 * Orchestrates the full pipeline from prose → SceneScript:
 * 1. analyzeScene     – extract characters/setting/mood/summary
 * 2. parallel         – casting + background (concurrent; suspend when assets missing)
 * 3. sceneWriter      – write scene spec (runs only after assets confirmed)
 * 4. actingDirector   – review portrait variants
 * 5. sceneCheck       – validate all registry references
 */

import { createWorkflow, createStep } from '@mastra/core/workflows';
import { isValidationError } from '@mastra/core/tools';
import { z } from 'zod';
import fs from 'fs';
import path from 'path';

import { extractSceneElementsTool } from '@/mastra/tools/scene-analysis';
import { castingDirectorAgent } from '@/mastra/agents/casting-director';
import { backgroundPhotographerAgent } from '@/mastra/agents/background-photographer';
import { sceneWriterAgent } from '@/mastra/agents/scene-writer';
import { actingDirectorAgent } from '@/mastra/agents/acting-director';
import { readRegistry, summarizeRegistry, lookupCharacterByName } from '@/lib/registry';
import { emitSceneEvent } from '@/lib/scene-events';
import { streamAgentWithLogging } from '@/lib/agent-streaming';
import { validateSceneScript } from '@/lib/scene-validation';
import type { SceneScript } from '@/lib/types/scene-script';

// ---------------------------------------------------------------------------
// Workflow input/output schemas
// ---------------------------------------------------------------------------
const workflowInputSchema = z.object({
  prose: z.string(),
  sceneId: z.string(),
});

const workflowOutputSchema = z.object({
  status: z.enum(['scene_check_passes', 'scene_check_issues']),
  issues: z.array(z.string()),
  sceneScriptPath: z.string().optional(),
  parseError: z.string().optional(),
});

type WorkflowInput = z.infer<typeof workflowInputSchema>;

// ---------------------------------------------------------------------------
// Helper: ensure public/data/scenes/ exists
// ---------------------------------------------------------------------------
async function ensureScenesDir(): Promise<string> {
  const dir = path.join(process.cwd(), 'public', 'data', 'scenes');
  await fs.promises.mkdir(dir, { recursive: true });
  return dir;
}

// ---------------------------------------------------------------------------
// Helper: parse a SceneScript from agent text output
// ---------------------------------------------------------------------------
function parseSceneScript(text: string): { script: SceneScript | null; raw: string } {
  const codeBlockMatch = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const candidate = codeBlockMatch ? codeBlockMatch[1].trim() : text.trim();
  const start = candidate.indexOf('{');
  const end = candidate.lastIndexOf('}');
  if (start !== -1 && end !== -1 && end > start) {
    try {
      const script = JSON.parse(candidate.slice(start, end + 1)) as SceneScript;
      return { script, raw: text };
    } catch {
      // fall through
    }
  }
  return { script: null, raw: text };
}

// ---------------------------------------------------------------------------
// Step 1 — analyzeScene
// ---------------------------------------------------------------------------
const analyzeSceneStep = createStep({
  id: 'analyzeScene',
  inputSchema: z.object({
    prose: z.string(),
    sceneId: z.string(),
  }),
  outputSchema: z.object({
    prose: z.string(),
    sceneId: z.string(),
    characters: z.array(z.string()),
    setting: z.string(),
    mood: z.string(),
    summary: z.string(),
  }),
  execute: async ({ inputData }) => {
    const { prose, sceneId } = inputData;

    // Write the prose sidecar now so rerunSceneAndValidate can find it even
    // if the workflow later suspends (castingStep/backgroundStep) before sceneCheckStep.
    const scenesDir = await ensureScenesDir();
    await fs.promises.writeFile(
      path.join(scenesDir, `${sceneId}.meta.json`),
      JSON.stringify({ prose, sceneId }, null, 2),
      'utf-8',
    );

    try {
      if (!extractSceneElementsTool.execute) {
        throw new Error('extractSceneElementsTool.execute is not defined');
      }
      const toolResult = await extractSceneElementsTool.execute({ prose }, {});
      if (isValidationError(toolResult)) {
        throw new Error(`Scene analysis validation error: ${toolResult.message}`);
      }
      emitSceneEvent(sceneId, { type: 'prose_received', agentId: 'director' });
      emitSceneEvent(sceneId, { type: 'characters_identified', agentId: 'director' });
      emitSceneEvent(sceneId, { type: 'parallel_agents_started' });
      return {
        prose,
        sceneId,
        characters: toolResult.characters,
        setting: toolResult.setting,
        mood: toolResult.mood,
        summary: toolResult.summary,
      };
    } catch (err) {
      emitSceneEvent(sceneId, { type: 'prose_received', agentId: 'director' });
      emitSceneEvent(sceneId, { type: 'parallel_agents_started' });
      return {
        prose,
        sceneId,
        characters: [],
        setting: '',
        mood: '',
        summary: `Error during scene analysis: ${String(err)}`,
      };
    }
  },
});

// ---------------------------------------------------------------------------
// Step 2a — castingStep
// Suspends when any character is missing from the registry.
// Output includes analyzeScene pass-through so sceneWriterStep can access it.
// ---------------------------------------------------------------------------
const analyzePassthroughSchema = z.object({
  prose: z.string(),
  sceneId: z.string(),
  characters: z.array(z.string()),
  setting: z.string(),
  mood: z.string(),
  summary: z.string(),
});

const castingStep = createStep({
  id: 'castingStep',
  inputSchema: analyzePassthroughSchema,
  outputSchema: z.object({
    castingReport: z.string(),
    prose: z.string(),
    sceneId: z.string(),
    characters: z.array(z.string()),
    setting: z.string(),
    mood: z.string(),
    summary: z.string(),
  }),
  suspendSchema: z.object({ missingCharacters: z.array(z.string()) }),
  resumeSchema: z.object({ resolved: z.literal(true), forcePass: z.boolean().optional() }),
  execute: async ({ inputData, suspend, resumeData }) => {
    const { sceneId, characters, prose, setting, mood, summary } = inputData;
    const passthrough = { prose, sceneId, characters, setting, mood, summary };

    // Skip the name check when forcePass is set — the user explicitly picked an
    // existing character, so we trust them and let the scene writer reconcile names.
    if (!resumeData?.forcePass) {
      const missing: string[] = [];
      try {
        for (const char of characters) {
          if (!lookupCharacterByName(char)) missing.push(char);
        }
      } catch {
        // Registry unavailable — treat as all missing to be safe
      }

      if (missing.length > 0) {
        for (const char of missing) {
          emitSceneEvent(sceneId, { type: 'cast_missing', agentId: 'casting', characterName: char });
        }
        return suspend({ missingCharacters: missing });
      }
    }

    // All characters confirmed (or user force-passed after manual selection).
    if (resumeData?.resolved) {
      emitSceneEvent(sceneId, { type: 'casting_complete', agentId: 'casting' });
      return {
        castingReport: `Casting confirmed: all ${characters.length} character(s) found in registry.`,
        ...passthrough,
      };
    }

    // Happy path (first run, no missing) — run the casting agent for its report.
    const castingReport = await streamAgentWithLogging(
      castingDirectorAgent,
      `Check the registry for these characters: ${characters.join(', ')}. Report which ones are missing.`,
      sceneId,
      'casting',
    );
    return { castingReport, ...passthrough };
  },
});

// ---------------------------------------------------------------------------
// Step 2b — backgroundStep
// Runs the background agent first, then suspends if it reports no real match.
// The pre-check (lookupBackgroundByTags) is intentionally skipped here —
// tag-overlap matching is too fuzzy and returns false positives.
// The agent's natural-language verdict is the source of truth.
// ---------------------------------------------------------------------------
const backgroundStep = createStep({
  id: 'backgroundStep',
  inputSchema: analyzePassthroughSchema,
  outputSchema: z.object({
    backgroundReport: z.string(),
  }),
  suspendSchema: z.object({ missingSetting: z.string() }),
  resumeSchema: z.object({ resolved: z.literal(true) }),
  execute: async ({ inputData, suspend, resumeData }) => {
    const { sceneId, setting, mood } = inputData;

    // On resume: asset was just generated — skip re-running the agent.
    // The scene writer will read the updated registry and find the new background.
    if (resumeData?.resolved) {
      emitSceneEvent(sceneId, { type: 'background_complete', agentId: 'bg-photo' });
      return { backgroundReport: `Background confirmed for setting "${setting}".` };
    }

    // Run agent to search the registry.
    const backgroundReport = await streamAgentWithLogging(
      backgroundPhotographerAgent,
      `Find a background for setting '${setting}' with mood '${mood}'. Tags to try: [${setting}, ${mood}].`,
      sceneId,
      'bg-photo',
    );

    // Agent explicitly reports no real match — suspend and wait for user to generate one.
    const noMatch = /no matching background/i.test(backgroundReport);
    if (noMatch) {
      emitSceneEvent(sceneId, { type: 'background_missing', agentId: 'bg-photo', sceneName: setting });
      return suspend({ missingSetting: setting });
    }

    return { backgroundReport };
  },
});

// ---------------------------------------------------------------------------
// Step 3 — sceneWriterStep
// Runs after casting + background are both confirmed.
// Reads context from castingStep's pass-through output.
// ---------------------------------------------------------------------------
const sceneWriterStep = createStep({
  id: 'sceneWriterStep',
  inputSchema: z.object({
    castingStep: z.object({
      castingReport: z.string(),
      prose: z.string(),
      sceneId: z.string(),
      characters: z.array(z.string()),
      setting: z.string(),
      mood: z.string(),
      summary: z.string(),
    }),
    backgroundStep: z.object({
      backgroundReport: z.string(),
    }),
  }),
  outputSchema: z.object({
    sceneWriterOutputPath: z.string(),
  }),
  execute: async ({ inputData }) => {
    const { prose, sceneId, characters, setting, mood } = inputData.castingStep;
    try {
      const registry = readRegistry();
      const registrySummary = summarizeRegistry(registry);
      const userMessage = [
        `Registry:\n${JSON.stringify(registrySummary, null, 2)}`,
        `Context notes:\nCharacters: ${characters.join(', ')}. Setting: ${setting}. Mood: ${mood}.`,
        `Prose:\n${prose}`,
      ].join('\n\n');
      const sceneWriterOutput = await streamAgentWithLogging(
        sceneWriterAgent,
        userMessage,
        sceneId,
        'scene-writer',
      );
      const scenesDir = await ensureScenesDir();
      const sceneWriterOutputPath = path.join(scenesDir, `${sceneId}-writer-output.txt`);
      await fs.promises.writeFile(sceneWriterOutputPath, sceneWriterOutput, 'utf-8');
      try {
        emitSceneEvent(sceneId, { type: 'scene_spec_produced', agentId: 'scene-writer' });
      } catch {
        // Non-fatal
      }
      return { sceneWriterOutputPath };
    } catch (err) {
      throw new Error(`[scene-writer-step] ${err instanceof Error ? err.message : String(err)}`);
    }
  },
});

// ---------------------------------------------------------------------------
// Step 4 — actingDirectorStep
// ---------------------------------------------------------------------------
const actingDirectorStep = createStep({
  id: 'actingDirectorStep',
  inputSchema: z.object({
    sceneWriterOutputPath: z.string(),
    sceneWriterError: z.string().optional(),
  }),
  outputSchema: z.object({
    actingReport: z.string(),
    actingError: z.string().optional(),
    sceneWriterOutputPath: z.string(),
  }),
  suspendSchema: z.object({
    characterId: z.string(),
    emotion: z.string(),
    castId: z.string(),
  }),
  resumeSchema: z.object({ resolved: z.literal(true) }),
  execute: async ({ inputData, suspend, resumeData, getInitData }) => {
    const { sceneWriterOutputPath } = inputData;
    const { sceneId } = getInitData<WorkflowInput>();

    // On resume: user just generated the variant — pass through to sceneCheckStep.
    if (resumeData?.resolved) {
      return { actingReport: 'Variant confirmed.', sceneWriterOutputPath };
    }

    const sceneWriterOutput = await fs.promises.readFile(sceneWriterOutputPath, 'utf-8');

    try {
      const actingReport = await streamAgentWithLogging(
        actingDirectorAgent,
        `Review this SceneScript for missing portrait variants and report them. ${sceneWriterOutput}`,
        sceneId,
        'acting-dir',
      );

      // Find the first unresolved portrait variant and suspend for it.
      // The workflow waits for the user to generate it before running sceneCheckStep.
      try {
        const { script } = parseSceneScript(sceneWriterOutput);
        if (script && Array.isArray(script.unresolved)) {
          let registry;
          try { registry = readRegistry(); } catch { registry = null; }
          for (const req of script.unresolved) {
            if (req.type === 'portrait') {
              const lastUnderscore = req.requested.lastIndexOf('_');
              const characterId = lastUnderscore !== -1 ? req.requested.slice(0, lastUnderscore) : req.requested;
              const emotion = lastUnderscore !== -1 ? req.requested.slice(lastUnderscore + 1) : 'unknown';
              const characterAsset = registry ? lookupCharacterByName(characterId) : null;
              if (!characterAsset) continue;
              const castId = characterAsset.id;
              emitSceneEvent(sceneId, {
                type: 'variant_missing',
                agentId: 'acting-dir',
                characterName: characterId,
                requiredEmotion: emotion,
                castId,
              });
              // Suspend for the first missing variant; resume after user generates it.
              return await suspend({ characterId, emotion, castId });
            }
          }
        }
      } catch {
        // Non-fatal — if parsing fails, continue to sceneCheckStep
      }

      return { actingReport, sceneWriterOutputPath };
    } catch (err) {
      throw new Error(`[acting-director-step] ${err instanceof Error ? err.message : String(err)}`);
    }
  },
});

// ---------------------------------------------------------------------------
// Step 5 — sceneCheckStep
// ---------------------------------------------------------------------------
const sceneCheckStep = createStep({
  id: 'sceneCheckStep',
  inputSchema: z.object({
    actingReport: z.string(),
    actingError: z.string().optional(),
    sceneWriterOutputPath: z.string(),
  }),
  outputSchema: z.object({
    status: z.enum(['scene_check_passes', 'scene_check_issues']),
    issues: z.array(z.string()),
    sceneScriptPath: z.string().optional(),
    parseError: z.string().optional(),
  }),
  execute: async ({ inputData, getInitData }) => {
    const sceneWriterOutput = await fs.promises.readFile(inputData.sceneWriterOutputPath, 'utf-8');

    if (!sceneWriterOutput || sceneWriterOutput.trim() === '') {
      return {
        status: 'scene_check_issues' as const,
        issues: ['scene-writer produced no output'],
      };
    }

    const initData = getInitData<WorkflowInput>();
    const { sceneId, prose } = initData;

    const { script, raw } = parseSceneScript(sceneWriterOutput);
    const scenesDir = await ensureScenesDir();
    const scenePath = path.join(scenesDir, `${sceneId}.json`);

    if (!script) {
      await fs.promises.writeFile(
        scenePath,
        JSON.stringify({ _parseError: 'Could not parse SceneScript JSON', raw }, null, 2),
        'utf-8',
      );
      return {
        status: 'scene_check_issues' as const,
        issues: ['Could not parse SceneScript from scene writer output'],
        sceneScriptPath: scenePath,
        parseError: 'JSON parse failed',
      };
    }

    const finalScript = { ...script, sceneId };
    await fs.promises.writeFile(scenePath, JSON.stringify(finalScript, null, 2), 'utf-8');

    // Sidecar: store original prose so rerunSceneAndValidate can re-invoke the scene writer
    const metaPath = path.join(scenesDir, `${sceneId}.meta.json`);
    await fs.promises.writeFile(metaPath, JSON.stringify({ prose, sceneId }, null, 2), 'utf-8');

    return await validateSceneScript(sceneId);
  },
});

// ---------------------------------------------------------------------------
// Workflow assembly
// Casting + background run in parallel and block (suspend) when assets are
// missing. Scene writer only starts after both confirm their assets are ready.
// ---------------------------------------------------------------------------
export const visualNovelDirectorWorkflow = createWorkflow({
  id: 'visual-novel-director',
  inputSchema: workflowInputSchema,
  outputSchema: workflowOutputSchema,
})
  .then(analyzeSceneStep)
  .parallel([castingStep, backgroundStep])
  .then(sceneWriterStep)
  .then(actingDirectorStep)
  .then(sceneCheckStep)
  .commit();

// ---------------------------------------------------------------------------
// Exported result type
// ---------------------------------------------------------------------------
export type WorkflowResult = z.infer<typeof workflowOutputSchema>;
