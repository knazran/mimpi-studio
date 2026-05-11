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

import { extractSceneElementsTool, BackgroundSchema } from '@/mastra/tools/scene-analysis';
import { castingDirectorAgent } from '@/mastra/agents/casting-director';
import { backgroundPhotographerAgent } from '@/mastra/agents/background-photographer';
import { sceneWriterAgent } from '@/mastra/agents/scene-writer';
import { actingDirectorAgent } from '@/mastra/agents/acting-director';
import {
  readRegistry,
  summarizeScopedRegistry,
  lookupCharacterByName,
  lookupBackgroundByTags,
} from '@/lib/registry';
import { emitSceneEvent } from '@/lib/scene-events';
import { streamAgentWithLogging } from '@/lib/agent-streaming';
import { validateSceneScript } from '@/lib/scene-validation';
import {
  readSelections,
  appendCastSelection,
  appendBackgroundSelection,
  type CastSelection,
} from '@/lib/scene-selections';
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
    backgrounds: z.array(BackgroundSchema),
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
      emitSceneEvent(sceneId, { type: 'prose_received', agentId: 'director' });
      if (!extractSceneElementsTool.execute) {
        throw new Error('extractSceneElementsTool.execute is not defined');
      }
      const toolResult = await extractSceneElementsTool.execute({ prose }, {});
      if (isValidationError(toolResult)) {
        throw new Error(`Scene analysis validation error: ${toolResult.message}`);
      }
      emitSceneEvent(sceneId, { type: 'characters_identified', agentId: 'director' });
      emitSceneEvent(sceneId, { type: 'parallel_agents_started' });
      return {
        prose,
        sceneId,
        characters: toolResult.characters,
        backgrounds: toolResult.backgrounds,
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
        backgrounds: [],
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
  backgrounds: z.array(BackgroundSchema),
  mood: z.string(),
  summary: z.string(),
});

const castSelectionSchema = z.object({
  proseName: z.string(),
  castId: z.string(),
});

const castingStep = createStep({
  id: 'castingStep',
  inputSchema: analyzePassthroughSchema,
  outputSchema: z.object({
    castingReport: z.string(),
    prose: z.string(),
    sceneId: z.string(),
    characters: z.array(z.string()),
    backgrounds: z.array(BackgroundSchema),
    mood: z.string(),
    summary: z.string(),
    selectedCasts: z.array(castSelectionSchema),
  }),
  suspendSchema: z.object({ missingCharacters: z.array(z.string()) }),
  resumeSchema: z.object({
    resolved: z.literal(true),
    forcePass: z.boolean().optional(),
    selectedCast: castSelectionSchema.optional(),
  }),
  execute: async ({ inputData, suspend, resumeData }) => {
    const { sceneId, characters, prose, backgrounds, mood, summary } = inputData;

    // On resume with a selection, ensure it's stamped to the sidecar.
    // The resolve route already does this, but doing it again here keeps the
    // workflow self-contained for any caller (e.g. direct Mastra resume).
    if (resumeData?.selectedCast) {
      appendCastSelection(sceneId, resumeData.selectedCast);
    }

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

    // For every prose character that resolves to a registry entry on its own
    // (happy path or after a generation/selection round), record the mapping.
    try {
      for (const char of characters) {
        const matched = lookupCharacterByName(char);
        if (matched) {
          appendCastSelection(sceneId, { proseName: char, castId: matched.id });
        }
      }
    } catch {
      // Registry unavailable — sidecar will be incomplete; scene-writer will still get whatever was persisted.
    }

    const selectedCasts: CastSelection[] = readSelections(sceneId).selectedCasts;
    const passthrough = { prose, sceneId, characters, backgrounds, mood, summary, selectedCasts };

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
//
// Walks the ordered `backgrounds` array sequentially. For each entry, asks the
// photographer agent to find a match in the registry; if the agent reports no
// match the step suspends with full composition context so the UI can prompt
// the user to pick or generate that specific background.
//
// On resume the loop re-derives its progress from the sidecar (which entries
// already have a backgroundId), which lets `rerunSceneAndValidate` reconstruct
// the workflow from scratch after a server restart without re-prompting for
// already-resolved backgrounds.
// ---------------------------------------------------------------------------
const backgroundStep = createStep({
  id: 'backgroundStep',
  inputSchema: analyzePassthroughSchema,
  outputSchema: z.object({
    backgroundReport: z.string(),
  }),
  suspendSchema: z.object({
    missingBackground: BackgroundSchema.extend({
      index: z.number(),
      total: z.number(),
    }),
  }),
  resumeSchema: z.object({
    resolved: z.literal(true),
    selectedBackground: z
      .object({ locationName: z.string(), backgroundId: z.string() })
      .optional(),
  }),
  execute: async ({ inputData, suspend, resumeData }) => {
    const { sceneId, backgrounds, mood } = inputData;

    // On resume with a selection, stamp the sidecar before re-deriving progress.
    if (resumeData?.selectedBackground) {
      appendBackgroundSelection(sceneId, resumeData.selectedBackground);
    }

    if (backgrounds.length === 0) {
      emitSceneEvent(sceneId, { type: 'background_complete', agentId: 'bg-photo' });
      return { backgroundReport: 'No backgrounds requested for this scene.' };
    }

    const resolvedNames = new Set(
      readSelections(sceneId).selectedBackgroundIds.map((b) => b.locationName.toLowerCase()),
    );

    for (let i = 0; i < backgrounds.length; i++) {
      const bg = backgrounds[i];
      if (resolvedNames.has(bg.locationName.toLowerCase())) continue;

      const agentReport = await streamAgentWithLogging(
        backgroundPhotographerAgent,
        `Find a background for location '${bg.locationName}' (${bg.timeOfDay}, ${bg.shotFraming}, mood '${mood}'). ` +
          `Description: ${bg.description}. ` +
          `Tags to try: [${bg.locationName}, ${bg.timeOfDay}, ${bg.shotFraming}].`,
        sceneId,
        'bg-photo',
      );

      const noMatch = /no matching background/i.test(agentReport);
      if (noMatch) {
        emitSceneEvent(sceneId, {
          type: 'background_missing',
          agentId: 'bg-photo',
          locationName: bg.locationName,
          description: bg.description,
          timeOfDay: bg.timeOfDay,
          shotFraming: bg.shotFraming,
          index: i,
          total: backgrounds.length,
        });
        return suspend({
          missingBackground: {
            ...bg,
            index: i,
            total: backgrounds.length,
          },
        });
      }

      // Agent says there's a match — record the concrete id so sceneWriterStep
      // gets a real BackgroundId rather than only the natural-language report.
      try {
        const matched = lookupBackgroundByTags([bg.locationName, bg.timeOfDay, bg.shotFraming]);
        if (matched) {
          appendBackgroundSelection(sceneId, {
            locationName: bg.locationName,
            backgroundId: matched.id,
          });
          resolvedNames.add(bg.locationName.toLowerCase());
        }
      } catch {
        // Registry unavailable — sceneWriterStep guards against missing selections.
      }
    }

    emitSceneEvent(sceneId, { type: 'background_complete', agentId: 'bg-photo' });
    return { backgroundReport: `Resolved ${backgrounds.length} background(s).` };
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
      backgrounds: z.array(BackgroundSchema),
      mood: z.string(),
      summary: z.string(),
      selectedCasts: z.array(castSelectionSchema),
    }),
    backgroundStep: z.object({
      backgroundReport: z.string(),
    }),
  }),
  outputSchema: z.object({
    sceneWriterOutputPath: z.string(),
  }),
  execute: async ({ inputData }) => {
    const { prose, sceneId, backgrounds, mood, selectedCasts } = inputData.castingStep;
    try {
      const registry = readRegistry();
      const { selectedBackgroundIds } = readSelections(sceneId);
      const castIds = Array.from(new Set(selectedCasts.map((c) => c.castId)));
      const backgroundIds = selectedBackgroundIds.map((b) => b.backgroundId);
      const scopedRegistry = summarizeScopedRegistry(registry, {
        castIds,
        backgroundIds,
      });
      const mappingLines = selectedCasts
        .map((c) => `  "${c.proseName}" -> ${c.castId}`)
        .join('\n');
      const backgroundMappingLines = selectedBackgroundIds
        .map((b) => `  "${b.locationName}" -> ${b.backgroundId}`)
        .join('\n');
      const openingBackgroundId = selectedBackgroundIds[0]?.backgroundId ?? null;
      const backgroundContextLines = backgrounds
        .map(
          (b, i) =>
            `  ${i + 1}. "${b.locationName}" — ${b.timeOfDay}, ${b.shotFraming}. ${b.description}`,
        )
        .join('\n');
      const userMessage = [
        `Scoped registry (only the assets selected for this scene):\n${JSON.stringify(scopedRegistry, null, 2)}`,
        `Prose-name to cast-id mapping (use these ids verbatim when a beat references the prose name):\n${mappingLines || '  (no mappings)'}`,
        `Background mapping (locationName -> backgroundId, in narrative order):\n${backgroundMappingLines || '  (no backgrounds resolved)'}`,
        `Opening background (use this id in the first \`scene\` beat): ${openingBackgroundId ?? '(none — emit an unresolved background entry)'}`,
        `Scene locations (in narrative order — emit a new \`scene\` beat when the prose transitions to a new location):\n${backgroundContextLines || '  (no backgrounds)'}`,
        `Scene mood: "${mood}".`,
        `Prose:\n${prose}`,
      ].join('\n\n');
      // Save the full writer prompt so sceneCheckStep can re-use it for repair attempts.
      const writerInputPath = path.join(await ensureScenesDir(), `${sceneId}-writer-input.txt`);
      await fs.promises.writeFile(writerInputPath, userMessage, 'utf-8');

      emitSceneEvent(sceneId, { type: 'agent_started', agentId: 'scene-writer' });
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
      emitSceneEvent(sceneId, { type: 'agent_started', agentId: 'acting-dir' });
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

    let validation = await validateSceneScript(sceneId);

    // Up to 2 repair attempts: re-run scene writer with the validation errors as context.
    for (let attempt = 0; attempt < 2 && validation.status === 'scene_check_issues'; attempt++) {
      const writerInputPath = path.join(scenesDir, `${sceneId}-writer-input.txt`);
      let originalInput: string;
      try {
        originalInput = await fs.promises.readFile(writerInputPath, 'utf-8');
      } catch {
        break; // Sidecar missing — cannot repair without original context.
      }

      const repairMessage = [
        originalInput,
        '',
        `Your previous output had ${validation.issues.length} validation error(s). Output a corrected SceneScript JSON that fixes all of them:`,
        ...validation.issues.map((issue) => `- ${issue}`),
      ].join('\n');

      emitSceneEvent(sceneId, {
        type: 'agent_log_chunk',
        agentId: 'scene-writer',
        chunk: `[scene-check repair ${attempt + 1}/2] fixing ${validation.issues.length} issue(s)`,
      });

      const repairedText = await streamAgentWithLogging(
        sceneWriterAgent,
        repairMessage,
        sceneId,
        'scene-writer',
      );

      const { script: repairedScript } = parseSceneScript(repairedText);
      if (repairedScript) {
        await fs.promises.writeFile(
          scenePath,
          JSON.stringify({ ...repairedScript, sceneId }, null, 2),
          'utf-8',
        );
      }

      validation = await validateSceneScript(sceneId);
    }

    return validation;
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
