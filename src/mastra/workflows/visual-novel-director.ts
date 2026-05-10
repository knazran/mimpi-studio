/**
 * Visual Novel Director Workflow
 *
 * Orchestrates the full pipeline from prose → SceneScript:
 * 1. analyzeScene     – extract characters/setting/mood/summary
 * 2. parallel         – casting + background + scene writer (concurrent)
 * 3. actingDirector   – review portrait variants
 * 4. sceneCheck       – validate all registry references
 * 5. stub             – placeholder renderer step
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
import { readRegistry, summarizeRegistry, lookupCharacterByName, lookupBackgroundByTags } from '@/lib/registry';
import { emitSceneEvent } from '@/lib/scene-events';
import { streamAgentWithLogging } from '@/lib/agent-streaming';
import type { SceneScript, Beat } from '@/lib/types/scene-script';

// ---------------------------------------------------------------------------
// Workflow input/output schemas (extracted to avoid circular references)
// ---------------------------------------------------------------------------
const workflowInputSchema = z.object({
  prose: z.string(),
  sceneId: z.string(),
});

const workflowOutputSchema = z.object({
  status: z.literal('renderer_pending'),
  sceneId: z.string(),
  checkStatus: z.enum(['scene_check_passes', 'scene_check_issues']),
  issues: z.array(z.string()),
  sceneScriptPath: z.string().optional(),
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
  // Try JSON code block first
  const codeBlockMatch = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const candidate = codeBlockMatch ? codeBlockMatch[1].trim() : text.trim();

  // Find first '{' and last '}' to extract JSON object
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
    try {
      if (!extractSceneElementsTool.execute) {
        throw new Error('extractSceneElementsTool.execute is not defined');
      }
      const toolResult = await extractSceneElementsTool.execute(
        { prose },
        {},
      );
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
      // Graceful degradation — prose_received + parallel_agents_started still emitted,
      // but characters_identified is omitted since we have no characters to identify.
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
// ---------------------------------------------------------------------------
const castingStep = createStep({
  id: 'castingStep',
  inputSchema: z.object({
    prose: z.string(),
    sceneId: z.string(),
    characters: z.array(z.string()),
    setting: z.string(),
    mood: z.string(),
    summary: z.string(),
  }),
  outputSchema: z.object({
    castingReport: z.string(),
    castingError: z.string().optional(),
  }),
  execute: async ({ inputData }) => {
    const { sceneId, characters } = inputData;
    try {
      for (const character of characters) {
        const found = lookupCharacterByName(character);
        if (!found) {
          emitSceneEvent(sceneId, { type: 'cast_missing', agentId: 'casting', characterName: character });
        }
      }
    } catch {
      // Registry unavailable — skip pre-check events, agent will handle it
    }
    try {
      const castingReport = await streamAgentWithLogging(
        castingDirectorAgent,
        `Check the registry for these characters: ${characters.join(', ')}. Report which ones are missing.`,
        sceneId,
        'casting',
      );
      return { castingReport };
    } catch (err) {
      throw new Error(`[casting-step] ${err instanceof Error ? err.message : String(err)}`);
    }
  },
});

// ---------------------------------------------------------------------------
// Step 2b — backgroundStep
// ---------------------------------------------------------------------------
const backgroundStep = createStep({
  id: 'backgroundStep',
  inputSchema: z.object({
    prose: z.string(),
    sceneId: z.string(),
    characters: z.array(z.string()),
    setting: z.string(),
    mood: z.string(),
    summary: z.string(),
  }),
  outputSchema: z.object({
    backgroundReport: z.string(),
    backgroundError: z.string().optional(),
  }),
  execute: async ({ inputData }) => {
    const { sceneId, setting, mood } = inputData;
    try {
      const bgFound = lookupBackgroundByTags([setting, mood]);
      if (!bgFound) {
        emitSceneEvent(sceneId, { type: 'background_missing', agentId: 'bg-photo', sceneName: setting });
      }
    } catch {
      // Registry unavailable — skip pre-check events, agent will handle it
    }
    try {
      const backgroundReport = await streamAgentWithLogging(
        backgroundPhotographerAgent,
        `Find a background for setting '${setting}' with mood '${mood}'. Tags to try: [${setting}, ${mood}].`,
        sceneId,
        'bg-photo',
      );
      return { backgroundReport };
    } catch (err) {
      throw new Error(`[background-step] ${err instanceof Error ? err.message : String(err)}`);
    }
  },
});

// ---------------------------------------------------------------------------
// Step 2c — sceneWriterStep
// ---------------------------------------------------------------------------
const sceneWriterStep = createStep({
  id: 'sceneWriterStep',
  inputSchema: z.object({
    prose: z.string(),
    sceneId: z.string(),
    characters: z.array(z.string()),
    setting: z.string(),
    mood: z.string(),
    summary: z.string(),
  }),
  outputSchema: z.object({
    sceneWriterOutput: z.string(),
    sceneWriterError: z.string().optional(),
  }),
  execute: async ({ inputData }) => {
    const { prose, sceneId, characters, setting, mood } = inputData;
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
      try {
        emitSceneEvent(sceneId, { type: 'scene_spec_produced', agentId: 'scene-writer' });
      } catch {
        // Non-fatal — don't fail the step if event emission fails
      }
      return { sceneWriterOutput };
    } catch (err) {
      throw new Error(`[scene-writer-step] ${err instanceof Error ? err.message : String(err)}`);
    }
  },
});

// ---------------------------------------------------------------------------
// Step 3 — actingDirectorStep
// ---------------------------------------------------------------------------
const actingDirectorStep = createStep({
  id: 'actingDirectorStep',
  inputSchema: z.object({
    castingStep: z.object({
      castingReport: z.string(),
      castingError: z.string().optional(),
    }),
    backgroundStep: z.object({
      backgroundReport: z.string(),
      backgroundError: z.string().optional(),
    }),
    sceneWriterStep: z.object({
      sceneWriterOutput: z.string(),
      sceneWriterError: z.string().optional(),
    }),
  }),
  outputSchema: z.object({
    actingReport: z.string(),
    actingError: z.string().optional(),
    sceneWriterOutput: z.string(),
  }),
  execute: async ({ inputData, getInitData }) => {
    const { sceneWriterOutput } = inputData.sceneWriterStep;
    const { sceneId } = getInitData<WorkflowInput>();
    try {
      const actingReport = await streamAgentWithLogging(
        actingDirectorAgent,
        `Review this SceneScript for missing portrait variants and report them. ${sceneWriterOutput}`,
        sceneId,
        'acting-dir',
      );

      // Parse the SceneScript inline (sceneCheckStep hasn't run yet — file doesn't exist)
      // and emit variant_missing for each unresolved portrait request.
      try {
        const { script } = parseSceneScript(sceneWriterOutput);
        if (script && Array.isArray(script.unresolved)) {
          let registry;
          try { registry = readRegistry(); } catch { registry = null; }
          for (const req of script.unresolved) {
            if (req.type === 'portrait') {
              // requested format: "characterId_emotion"
              const lastUnderscore = req.requested.lastIndexOf('_');
              const characterId = lastUnderscore !== -1 ? req.requested.slice(0, lastUnderscore) : req.requested;
              const emotion = lastUnderscore !== -1 ? req.requested.slice(lastUnderscore + 1) : 'unknown';
              const characterAsset = registry ? lookupCharacterByName(characterId) : null;
              const castId = characterAsset ? characterAsset.id : characterId;
              emitSceneEvent(sceneId, {
                type: 'variant_missing',
                agentId: 'acting-dir',
                characterName: characterId,
                requiredEmotion: emotion,
                castId,
              });
            }
          }
        }
      } catch {
        // Non-fatal: skip variant_missing events if parse or emit fails
      }

      return { actingReport, sceneWriterOutput };
    } catch (err) {
      throw new Error(`[acting-director-step] ${err instanceof Error ? err.message : String(err)}`);
    }
  },
});

// ---------------------------------------------------------------------------
// Step 4 — sceneCheckStep
// ---------------------------------------------------------------------------
const sceneCheckStep = createStep({
  id: 'sceneCheckStep',
  inputSchema: z.object({
    actingReport: z.string(),
    actingError: z.string().optional(),
    sceneWriterOutput: z.string(),
  }),
  outputSchema: z.object({
    status: z.enum(['scene_check_passes', 'scene_check_issues']),
    issues: z.array(z.string()),
    sceneScriptPath: z.string().optional(),
    parseError: z.string().optional(),
  }),
  execute: async ({ inputData, getInitData }) => {
    const { sceneWriterOutput } = inputData;

    // Short-circuit if the scene writer produced no output (e.g. upstream step failed)
    if (!sceneWriterOutput || sceneWriterOutput.trim() === '') {
      return {
        status: 'scene_check_issues' as const,
        issues: ['scene-writer produced no output'],
      };
    }

    // Retrieve the original workflow input using the known schema type
    const initData = getInitData<WorkflowInput>();
    const sceneId = initData.sceneId;

    // Parse and persist the SceneScript
    const { script, raw } = parseSceneScript(sceneWriterOutput);
    const scenesDir = await ensureScenesDir();
    const scenePath = path.join(scenesDir, `${sceneId}.json`);

    if (!script) {
      // Store raw text with a note when parsing fails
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

    // Persist the parsed script
    await fs.promises.writeFile(scenePath, JSON.stringify(script, null, 2), 'utf-8');

    // Validate registry references
    let registry;
    try {
      registry = readRegistry();
    } catch (err) {
      return {
        status: 'scene_check_issues' as const,
        issues: [`Registry read error: ${String(err)}`],
        sceneScriptPath: scenePath,
      };
    }

    if (!Array.isArray(script.beats)) {
      return {
        status: 'scene_check_issues' as const,
        issues: ['SceneScript missing beats array — agent produced wrong schema'],
        sceneScriptPath: scenePath,
        parseError: 'beats is not an array',
      };
    }

    const issues: string[] = [];

    for (const beat of script.beats as Beat[]) {
      if ('bg' in beat) {
        const bgId = beat.bg;
        if (!registry.backgrounds[bgId]) {
          issues.push(`Beat ${beat.id}: background '${bgId}' not found in registry`);
        }
      }
      if ('char' in beat) {
        const charId = beat.char;
        if (!registry.characters[charId]) {
          issues.push(`Beat ${beat.id}: character '${charId}' not found in registry`);
        }
      }
      if ('portrait' in beat && 'char' in beat) {
        const charId = (beat as { char: string }).char;
        const portraitId = (beat as { portrait: string }).portrait;
        const character = registry.characters[charId];
        if (character && !character.portraits[portraitId]) {
          issues.push(
            `Beat ${beat.id}: portrait '${portraitId}' for character '${charId}' not found in registry`,
          );
        }
      }
      if (beat.op === 'say' && beat.speaker !== null && !registry.characters[beat.speaker]) {
        issues.push(`Beat ${beat.id}: speaker "${beat.speaker}" not found in registry`);
      }
    }

    if (issues.length === 0) {
      emitSceneEvent(sceneId, { type: 'scene_check_passes', agentId: 'director' });
      return {
        status: 'scene_check_passes' as const,
        issues: [],
        sceneScriptPath: scenePath,
      };
    }

    return {
      status: 'scene_check_issues' as const,
      issues,
      sceneScriptPath: scenePath,
    };
  },
});

// ---------------------------------------------------------------------------
// Step 5 — stubStep (placeholder renderer)
// ---------------------------------------------------------------------------
const stubStep = createStep({
  id: 'stubStep',
  inputSchema: z.object({
    status: z.enum(['scene_check_passes', 'scene_check_issues']),
    issues: z.array(z.string()),
    sceneScriptPath: z.string().optional(),
    parseError: z.string().optional(),
  }),
  outputSchema: workflowOutputSchema,
  execute: async ({ inputData, getInitData }): Promise<z.infer<typeof workflowOutputSchema>> => {
    const initData = getInitData<WorkflowInput>();
    return {
      status: 'renderer_pending' as const,
      sceneId: initData.sceneId,
      checkStatus: inputData.status,
      issues: inputData.issues,
      sceneScriptPath: inputData.sceneScriptPath,
    };
  },
});

// ---------------------------------------------------------------------------
// Workflow assembly
// ---------------------------------------------------------------------------
export const visualNovelDirectorWorkflow = createWorkflow({
  id: 'visual-novel-director',
  inputSchema: workflowInputSchema,
  outputSchema: workflowOutputSchema,
})
  .then(analyzeSceneStep)
  .parallel([castingStep, backgroundStep, sceneWriterStep])
  .then(actingDirectorStep)
  .then(sceneCheckStep)
  .then(stubStep)
  .commit();

// ---------------------------------------------------------------------------
// Exported result type
// ---------------------------------------------------------------------------
export type WorkflowResult = z.infer<typeof workflowOutputSchema>;
