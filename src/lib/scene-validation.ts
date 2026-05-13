import fs from 'fs';
import path from 'path';
import {
  readRegistry,
  summarizeScopedRegistry,
  lookupCharacterByName,
} from '@/lib/registry';
import { emitSceneEvent } from '@/lib/scene-events';
import { streamAgentWithLogging } from '@/lib/agent-streaming';
import { sceneWriterAgent } from '@/mastra/agents/scene-writer';
import { readSelections } from '@/lib/scene-selections';
import type { SceneScript, Beat } from '@/lib/types/scene-script';

export async function validateSceneScript(sceneId: string): Promise<{
  status: 'scene_check_passes' | 'scene_check_issues';
  issues: string[];
  sceneScriptPath?: string;
}> {
  const scenePath = path.join(process.cwd(), 'public', 'data', 'scenes', `${sceneId}.json`);

  const raw = await fs.promises.readFile(scenePath, 'utf-8');
  const script = JSON.parse(raw) as SceneScript;

  let registry;
  try {
    registry = readRegistry();
  } catch (err) {
    return {
      status: 'scene_check_issues',
      issues: [`Registry read error: ${String(err)}`],
      sceneScriptPath: scenePath,
    };
  }

  if (!Array.isArray(script.beats)) {
    return {
      status: 'scene_check_issues',
      issues: ['SceneScript missing beats array'],
      sceneScriptPath: scenePath,
    };
  }

  const issues: string[] = [];

  // Hard-cutover validation: SceneScript must carry the handle → asset maps.
  // Beats reference handles, not asset ids; we resolve through these maps.
  const sceneCharacters = (script.characters ?? {}) as Record<string, { displayName: string; castId: string } | undefined>;
  const sceneBackgrounds = (script.backgrounds ?? {}) as Record<string, { displayName: string; backgroundId: string } | undefined>;
  if (!script.characters || typeof script.characters !== 'object') {
    issues.push('SceneScript missing top-level `characters` map');
  }
  if (!script.backgrounds || typeof script.backgrounds !== 'object') {
    issues.push('SceneScript missing top-level `backgrounds` map');
  }

  for (const beat of script.beats as Beat[]) {
    if ('bg' in beat) {
      const handle = beat.bg;
      const bgRef = sceneBackgrounds[handle];
      if (!bgRef) {
        issues.push(`Beat ${beat.id}: background handle '${handle}' not declared in SceneScript.backgrounds`);
      } else if (!registry.backgrounds[bgRef.backgroundId]) {
        issues.push(
          `Beat ${beat.id}: background asset '${bgRef.backgroundId}' (handle '${handle}') not found in registry`,
        );
      }
    }
    if ('char' in beat) {
      const handle = beat.char;
      const charRef = sceneCharacters[handle];
      if (!charRef) {
        issues.push(`Beat ${beat.id}: character handle '${handle}' not declared in SceneScript.characters`);
      } else if (!registry.characters[charRef.castId]) {
        issues.push(
          `Beat ${beat.id}: cast asset '${charRef.castId}' (handle '${handle}') not found in registry`,
        );
      }
    }
    if ('portrait' in beat && 'char' in beat) {
      const handle = (beat as { char: string }).char;
      const portraitId = (beat as { portrait: string }).portrait;
      const charRef = sceneCharacters[handle];
      const cast = charRef ? registry.characters[charRef.castId] : undefined;
      if (cast && !cast.portraits[portraitId]) {
        issues.push(
          `Beat ${beat.id}: portrait '${portraitId}' for cast '${charRef!.castId}' (handle '${handle}') not found in registry`,
        );
      }
    }
    if (beat.op === 'say' && beat.speaker !== null) {
      const handle = beat.speaker;
      const charRef = sceneCharacters[handle];
      if (!charRef) {
        issues.push(`Beat ${beat.id}: speaker handle "${handle}" not declared in SceneScript.characters`);
      } else if (!registry.characters[charRef.castId]) {
        issues.push(`Beat ${beat.id}: speaker cast '${charRef.castId}' (handle '${handle}') not found in registry`);
      }
    }
  }

  if (issues.length === 0) {
    emitSceneEvent(sceneId, { type: 'scene_check_passes', agentId: 'director' });
    emitSceneEvent(sceneId, { type: 'render_complete', agentId: 'renderer' });
    return { status: 'scene_check_passes', issues: [], sceneScriptPath: scenePath };
  }

  emitSceneEvent(sceneId, { type: 'scene_check_issues', agentId: 'director', issues });
  return { status: 'scene_check_issues', issues, sceneScriptPath: scenePath };
}

// ---------------------------------------------------------------------------
// Re-run scene writer after a new cast or background asset is generated,
// so the script is rewritten with the now-complete registry before re-validating.
// ---------------------------------------------------------------------------
export async function rerunSceneAndValidate(
  sceneId: string,
  agentId: string,
): Promise<{ status: 'scene_check_passes' | 'scene_check_issues'; issues: string[] }> {
  const scenesDir = path.join(process.cwd(), 'public', 'data', 'scenes');
  const metaPath = path.join(scenesDir, `${sceneId}.meta.json`);

  // Read original prose from the sidecar written by sceneCheckStep.
  const metaRaw = await fs.promises.readFile(metaPath, 'utf-8');
  const { prose } = JSON.parse(metaRaw) as { prose: string; sceneId: string };

  const registry = readRegistry();
  const { selectedCasts, selectedBackgroundIds } = readSelections(sceneId);
  const castIds = Array.from(new Set(selectedCasts.map((c) => c.castId)));
  const backgroundIds = selectedBackgroundIds.map((b) => b.backgroundId);
  const scopedRegistry = summarizeScopedRegistry(registry, { castIds, backgroundIds });
  const mappingLines = selectedCasts
    .map((c) => `  "${c.proseName}" -> ${c.castId}`)
    .join('\n');
  const openingBackgroundId = selectedBackgroundIds[0]?.backgroundId ?? null;
  const backgroundMappingLines = selectedBackgroundIds
    .map((b) => `  "${b.locationName}" -> ${b.backgroundId}`)
    .join('\n');
  const userMessage = [
    `Scoped registry (only the assets selected for this scene):\n${JSON.stringify(scopedRegistry, null, 2)}`,
    `Prose-name to cast-id mapping (use these ids verbatim when a beat references the prose name):\n${mappingLines || '  (no mappings)'}`,
    `Background mapping (locationName -> backgroundId, in narrative order):\n${backgroundMappingLines || '  (no backgrounds resolved)'}`,
    `Opening background (use this id in the first \`scene\` beat): ${openingBackgroundId ?? '(none — emit an unresolved background entry)'}`,
    `Prose:\n${prose}`,
  ].join('\n\n');

  // Re-invoke scene writer — this time the registry has the newly generated asset.
  const sceneWriterOutput = await streamAgentWithLogging(
    sceneWriterAgent,
    userMessage,
    sceneId,
    'scene-writer',
  );

  // Parse and persist the new script.
  const codeBlockMatch = sceneWriterOutput.match(/```(?:json)?\s*([\s\S]*?)```/);
  const candidate = codeBlockMatch ? codeBlockMatch[1].trim() : sceneWriterOutput.trim();
  const start = candidate.indexOf('{');
  const end = candidate.lastIndexOf('}');
  if (start === -1 || end === -1 || end <= start) {
    emitSceneEvent(sceneId, {
      type: 'scene_check_issues',
      agentId: 'director',
      issues: ['scene-writer re-run produced no parseable JSON'],
    });
    return { status: 'scene_check_issues', issues: ['scene-writer re-run produced no parseable JSON'] };
  }

  let script: SceneScript;
  try {
    script = JSON.parse(candidate.slice(start, end + 1)) as SceneScript;
  } catch {
    emitSceneEvent(sceneId, {
      type: 'scene_check_issues',
      agentId: 'director',
      issues: ['scene-writer re-run JSON parse failed'],
    });
    return { status: 'scene_check_issues', issues: ['scene-writer re-run JSON parse failed'] };
  }

  const scenePath = path.join(scenesDir, `${sceneId}.json`);
  await fs.promises.writeFile(scenePath, JSON.stringify(script, null, 2), 'utf-8');

  emitSceneEvent(sceneId, { type: 'scene_spec_produced', agentId: 'scene-writer' });

  // Emit variant_missing for any portrait unresolved entries whose character NOW exists.
  if (Array.isArray(script.unresolved)) {
    let freshRegistry;
    try { freshRegistry = readRegistry(); } catch { freshRegistry = null; }
    for (const req of script.unresolved) {
      if (req.type === 'portrait') {
        const lastUnderscore = req.requested.lastIndexOf('_');
        const characterId = lastUnderscore !== -1 ? req.requested.slice(0, lastUnderscore) : req.requested;
        const emotion = lastUnderscore !== -1 ? req.requested.slice(lastUnderscore + 1) : 'unknown';
        const characterAsset = freshRegistry ? lookupCharacterByName(characterId) : null;
        if (!characterAsset) continue;
        emitSceneEvent(sceneId, {
          type: 'variant_missing',
          agentId: 'acting-dir',
          characterName: characterId,
          requiredEmotion: emotion,
          castId: characterAsset.id,
        });
      }
    }
  }

  return validateSceneScript(sceneId);
}
