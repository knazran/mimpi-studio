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

import {
  extractSceneElementsTool,
  BackgroundSchema,
  CharacterSchema,
} from '@/mastra/tools/scene-analysis';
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
  setExpectedCasts,
  setExpectedBackgrounds,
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
// Helper: slugify a prose name into a handle ("Harry Potter" -> "harry_potter").
// Kept inline (rather than importing from resolution.ts) so the workflow doesn't
// reach across the lib/resolution boundary.
// ---------------------------------------------------------------------------
function toHandle(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
}

function titleCaseFromHandle(handle: string): string {
  return handle
    .split(/[_\s-]+/)
    .filter(Boolean)
    .map((w) => w[0].toUpperCase() + w.slice(1))
    .join(' ');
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
    characters: z.array(CharacterSchema),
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

      // Persist the full expected gap-lists before parallel branches start.
      // The resolve route reads these to decide whether all gaps for a step are filled.
      setExpectedCasts(sceneId, toolResult.characters.map((c) => c.name));
      setExpectedBackgrounds(sceneId, toolResult.backgrounds.map((b) => b.locationName));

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
  characters: z.array(CharacterSchema),
  backgrounds: z.array(BackgroundSchema),
  mood: z.string(),
  summary: z.string(),
});

const castSelectionSchema = z.object({
  proseName: z.string(),
  castId: z.string(),
});

// ---------------------------------------------------------------------------
// Step 2a — castingStep
//
// Pre-scans the full Character[] for registry gaps in one pass, emits all
// `cast_missing` events upfront, and suspends ONCE with the entire missing list.
// The resolve route persists each user resolution to the sidecar but only
// triggers `run.resume()` when every gap is filled (gated resume — see
// resumeWorkflowStep in src/lib/resolution.ts). On resume the step re-derives
// from the sidecar and proceeds.
// ---------------------------------------------------------------------------
const castingStep = createStep({
  id: 'castingStep',
  inputSchema: analyzePassthroughSchema,
  outputSchema: z.object({
    castingReport: z.string(),
    prose: z.string(),
    sceneId: z.string(),
    characters: z.array(CharacterSchema),
    backgrounds: z.array(BackgroundSchema),
    mood: z.string(),
    summary: z.string(),
    selectedCasts: z.array(castSelectionSchema),
  }),
  suspendSchema: z.object({ missingCharacters: z.array(CharacterSchema) }),
  resumeSchema: z.object({
    resolved: z.literal(true),
    selectedCasts: z.array(castSelectionSchema).optional(),
  }),
  execute: async ({ inputData, suspend, resumeData }) => {
    const { sceneId, characters, prose, backgrounds, mood, summary } = inputData;

    // On resume, ensure any selections passed in the resume payload are stamped.
    // The resolve route already wrote them to the sidecar; this keeps the step
    // self-contained for direct Mastra resume callers.
    if (resumeData?.selectedCasts) {
      for (const sel of resumeData.selectedCasts) {
        appendCastSelection(sceneId, sel);
      }
    }

    // For every prose character that resolves to a registry entry on its own,
    // record the mapping. Happy path on first run; on resume this picks up any
    // characters the user just generated (now in the registry).
    try {
      for (const c of characters) {
        const matched = lookupCharacterByName(c.name);
        if (matched) {
          appendCastSelection(sceneId, { proseName: c.name, castId: matched.id });
        }
      }
    } catch {
      // Registry unavailable — sidecar may be incomplete; resolved-set check below
      // will surface the gaps for the user.
    }

    // Sidecar is the source of truth for what's resolved. Both registry matches
    // (stamped above) and user resolves (stamped by resolve route + resume payload)
    // appear in selectedCasts, so we don't need a forcePass shortcut here — any
    // prose name absent from selectedCasts is a real gap that must be filled
    // before the step proceeds.
    const resolvedNames = new Set(
      readSelections(sceneId).selectedCasts.map((c) => c.proseName.toLowerCase()),
    );

    const missing = characters.filter((c) => !resolvedNames.has(c.name.toLowerCase()));
    if (missing.length > 0) {
      for (const c of missing) {
        emitSceneEvent(sceneId, {
          type: 'cast_missing',
          agentId: 'casting',
          characterName: c.name,
          visualDescription: c.visualDescription,
          canonicalDescription: c.canonicalDescription,
        });
      }
      return suspend({ missingCharacters: missing });
    }

    const selectedCasts: CastSelection[] = readSelections(sceneId).selectedCasts;
    const passthrough = { prose, sceneId, characters, backgrounds, mood, summary, selectedCasts };

    if (resumeData?.resolved) {
      emitSceneEvent(sceneId, { type: 'casting_complete', agentId: 'casting' });
      return {
        castingReport: `Casting confirmed: all ${characters.length} character(s) found in registry.`,
        ...passthrough,
      };
    }

    // Happy path (first run, no gaps) — run the casting agent for its narration report.
    const castingReport = await streamAgentWithLogging(
      castingDirectorAgent,
      `Check the registry for these characters: ${characters.map((c) => c.name).join(', ')}. Report which ones are missing.`,
      sceneId,
      'casting',
    );
    emitSceneEvent(sceneId, { type: 'casting_complete', agentId: 'casting' });
    return { castingReport, ...passthrough };
  },
});

// ---------------------------------------------------------------------------
// Step 2b — backgroundStep
//
// Pre-scans every background in one pass, asking the photographer agent for
// each. Anything the agent reports "no matching background" for AND that isn't
// already in the sidecar becomes a gap. ALL gaps are emitted as
// `background_missing` events upfront, then the step suspends ONCE with the
// full missing array. The resolve route gates resume on "all gaps filled."
// ---------------------------------------------------------------------------
const backgroundStep = createStep({
  id: 'backgroundStep',
  inputSchema: analyzePassthroughSchema,
  outputSchema: z.object({
    backgroundReport: z.string(),
  }),
  suspendSchema: z.object({
    missingBackgrounds: z.array(BackgroundSchema),
  }),
  resumeSchema: z.object({
    resolved: z.literal(true),
    selectedBackgroundIds: z
      .array(z.object({ locationName: z.string(), backgroundId: z.string() }))
      .optional(),
  }),
  execute: async ({ inputData, suspend, resumeData }) => {
    const { sceneId, backgrounds, mood } = inputData;

    // On resume, stamp any selections carried in the resume payload (defensive —
    // the resolve route already wrote them).
    if (resumeData?.selectedBackgroundIds) {
      for (const sel of resumeData.selectedBackgroundIds) {
        appendBackgroundSelection(sceneId, sel);
      }
    }

    if (backgrounds.length === 0) {
      emitSceneEvent(sceneId, { type: 'background_complete', agentId: 'bg-photo' });
      return { backgroundReport: 'No backgrounds requested for this scene.' };
    }

    const resolvedNames = new Set(
      readSelections(sceneId).selectedBackgroundIds.map((b) => b.locationName.toLowerCase()),
    );

    // Pre-scan: ask the photographer agent about every unresolved background and
    // collect verdicts. Confirmed matches get stamped to the sidecar; misses go
    // into the gap list.
    const gaps: typeof backgrounds = [];
    for (const bg of backgrounds) {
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
        gaps.push(bg);
        continue;
      }

      try {
        const matched = lookupBackgroundByTags([bg.locationName, bg.timeOfDay, bg.shotFraming]);
        if (matched) {
          appendBackgroundSelection(sceneId, {
            locationName: bg.locationName,
            backgroundId: matched.id,
          });
          resolvedNames.add(bg.locationName.toLowerCase());
        } else {
          // Agent claimed a match but our tag lookup didn't find one — treat as a gap.
          gaps.push(bg);
        }
      } catch {
        gaps.push(bg);
      }
    }

    if (gaps.length > 0) {
      for (const bg of gaps) {
        emitSceneEvent(sceneId, {
          type: 'background_missing',
          agentId: 'bg-photo',
          locationName: bg.locationName,
          description: bg.description,
          timeOfDay: bg.timeOfDay,
          shotFraming: bg.shotFraming,
        });
      }
      return suspend({ missingBackgrounds: gaps });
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
      characters: z.array(CharacterSchema),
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
    const { prose, sceneId, characters, backgrounds, mood, selectedCasts } = inputData.castingStep;
    try {
      const registry = readRegistry();
      const { selectedBackgroundIds } = readSelections(sceneId);
      const castIds = Array.from(new Set(selectedCasts.map((c) => c.castId)));
      const backgroundIds = selectedBackgroundIds.map((b) => b.backgroundId);
      const scopedRegistry = summarizeScopedRegistry(registry, {
        castIds,
        backgroundIds,
      });

      // Build the scene-level handle maps the writer must emit verbatim. Beats
      // reference these handles (e.g. char: "harry_potter"), and the renderer
      // resolves the handle → displayName/castId pair to draw the right portrait
      // under the prose name.
      const charactersMap: Record<string, { displayName: string; castId: string; visualDescription: string }> = {};
      for (const c of selectedCasts) {
        const breakdown = characters.find((p) => p.name.toLowerCase() === c.proseName.toLowerCase());
        const handle = toHandle(c.proseName);
        charactersMap[handle] = {
          displayName: c.proseName,
          castId: c.castId,
          visualDescription: breakdown?.visualDescription ?? '',
        };
      }
      const backgroundsMap: Record<string, { displayName: string; backgroundId: string }> = {};
      for (const b of selectedBackgroundIds) {
        const handle = toHandle(b.locationName);
        backgroundsMap[handle] = {
          displayName: titleCaseFromHandle(b.locationName),
          backgroundId: b.backgroundId,
        };
      }

      const charactersBlock = Object.keys(charactersMap).length > 0
        ? Object.entries(charactersMap)
            .map(([h, v]) =>
              `  ${h}: { displayName: "${v.displayName}", castId: "${v.castId}" } — ${v.visualDescription || '(no description)'}`,
            )
            .join('\n')
        : '  (no characters)';

      const backgroundsBlock = Object.keys(backgroundsMap).length > 0
        ? Object.entries(backgroundsMap)
            .map(([h, v]) => `  ${h}: { displayName: "${v.displayName}", backgroundId: "${v.backgroundId}" }`)
            .join('\n')
        : '  (no backgrounds resolved)';

      const openingBackgroundHandle = selectedBackgroundIds[0]
        ? toHandle(selectedBackgroundIds[0].locationName)
        : null;

      const backgroundContextLines = backgrounds
        .map(
          (b, i) =>
            `  ${i + 1}. handle="${toHandle(b.locationName)}" — ${b.timeOfDay}, ${b.shotFraming}. ${b.description}`,
        )
        .join('\n');

      // For copy-paste convenience: tell the writer the EXACT JSON to put in the
      // top-level `characters` and `backgrounds` fields of the SceneScript.
      const charactersJson = JSON.stringify(
        Object.fromEntries(
          Object.entries(charactersMap).map(([h, v]) => [h, { displayName: v.displayName, castId: v.castId }]),
        ),
        null,
        2,
      );
      const backgroundsJson = JSON.stringify(backgroundsMap, null, 2);

      const userMessage = [
        `Scoped registry (asset universe — only the cast and background assets selected for this scene):\n${JSON.stringify(scopedRegistry, null, 2)}`,
        `Characters in this scene (handle -> { displayName, castId }; use the HANDLE as beat.char / beat.speaker — never the castId or the displayName). The visualDescription after the em-dash is the prose's portrait of that character and is for disambiguating prose references and grounding narration only:\n${charactersBlock}`,
        `Backgrounds in this scene (handle -> { displayName, backgroundId }; use the HANDLE as beat.bg — never the backgroundId or the displayName):\n${backgroundsBlock}`,
        `Opening background (use this HANDLE in the first \`scene\` beat): ${openingBackgroundHandle ?? '(none — emit an unresolved background entry)'}`,
        `Scene locations in narrative order (emit a new \`scene\` beat when the prose transitions to a new location):\n${backgroundContextLines || '  (no backgrounds)'}`,
        `Required SceneScript.characters field (copy verbatim):\n${charactersJson}`,
        `Required SceneScript.backgrounds field (copy verbatim):\n${backgroundsJson}`,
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
