import fs from 'fs';
import path from 'path';
import type {
  Registry,
  BackgroundAsset,
  CharacterAsset,
  PortraitAsset,
} from '@/lib/types/scene-script';

const REGISTRY_PATH = path.join(process.cwd(), 'public', 'data', 'registry.json');

// Serializes all read-modify-write cycles so concurrent calls cannot interleave
// their reads and writes even across async boundaries (e.g. image generation).
let _writeLock: Promise<void> = Promise.resolve();

function withRegistryLock<T>(fn: () => T): Promise<T> {
  const result: Promise<T> = _writeLock.then(fn);
  // Always advance the lock even on rejection so later writers are never deadlocked.
  _writeLock = result.then(
    () => undefined,
    () => undefined,
  );
  return result;
}

const REQUIRED_OBJECT_KEYS = ['backgrounds', 'characters', 'sfx', 'music', 'deliveries'] as const;

function createEmptyRegistry(): Registry {
  return {
    version: '1.0',
    project: { id: '', displayName: '' },
    backgrounds: {},
    characters: {},
    sfx: {},
    music: {},
    deliveries: {},
  };
}

export function readRegistry(): Registry {
  if (!fs.existsSync(REGISTRY_PATH)) {
    return createEmptyRegistry();
  }

  let parsed: unknown;
  try {
    const raw = fs.readFileSync(REGISTRY_PATH, 'utf-8');
    parsed = JSON.parse(raw);
  } catch {
    throw new Error(`Registry file is corrupt or unreadable: ${REGISTRY_PATH}`);
  }

  const data = parsed as Record<string, unknown>;

  if (data.version !== '1.0') {
    throw new Error(`Registry version mismatch: expected 1.0, got ${data.version}`);
  }

  if (typeof data.project !== 'object' || data.project === null) {
    throw new Error('Registry missing required key "project"');
  }

  for (const key of REQUIRED_OBJECT_KEYS) {
    if (typeof data[key] !== 'object' || data[key] === null || Array.isArray(data[key])) {
      throw new Error(`Registry missing required key "${key}"`);
    }
  }

  // Backfill canonicalDescription for character entries written before that field
  // existed in the schema. Without this, TS thinks the field is a string but the
  // runtime value is undefined — every consumer would need its own defensive check.
  const characters = data.characters as Record<string, Record<string, unknown>>;
  for (const c of Object.values(characters)) {
    if (typeof c.canonicalDescription !== 'string') c.canonicalDescription = '';
  }

  return data as unknown as Registry;
}

// Concurrent writes to DIFFERENT top-level keys (e.g. Casting writes `characters`,
// BG pipeline writes `backgrounds`) are safe in practice because each read-modify-write
// touches a distinct slice. Concurrent writes to the SAME key are NOT safe and must be
// serialized by the caller.
export function writeRegistry(registry: Registry): void {
  fs.writeFileSync(REGISTRY_PATH, JSON.stringify(registry, null, 2), 'utf-8');
}

export function lookupCharacterByName(name: string): CharacterAsset | null {
  const registry = readRegistry();
  const lower = name.toLowerCase();
  return (
    Object.values(registry.characters).find(
      (c) =>
        c.displayName.toLowerCase() === lower ||
        c.id.toLowerCase() === lower
    ) ?? null
  );
}

// Tokenize a string into lowercase, accent-stripped words (2+ chars).
function tokenizeTag(s: string): Set<string> {
  return new Set(
    s.toLowerCase()
      .normalize('NFD').replace(/[̀-ͯ]/g, '')
      .split(/[\s,_/-]+/)
      .filter((w) => w.length >= 2),
  );
}

// Tag-based background lookup.
//
// The first element of `tags` is treated as the REQUIRED location anchor —
// a background only qualifies if its own tags contain at least one token from
// `tags[0]`. This prevents false positives where a 3-tag query like
// `[rooftop, night, wide-establishing]` would otherwise match any `night`-tagged
// background regardless of location.
//
// Remaining `tags` rank candidates: each background is scored by the count of
// distinct token overlaps with the rest of the query, and the highest-scoring
// asset wins (ties broken by insertion order of `Object.values`).
//
// Callers with a single tag fall back to "any token overlap" — same as legacy
// behavior, except still anchored on that one tag.
export function lookupBackgroundByTags(tags: string[]): BackgroundAsset | null {
  if (tags.length === 0) return null;
  const registry = readRegistry();

  const anchorTokens = tokenizeTag(tags[0]);
  if (anchorTokens.size === 0) return null;

  const rankTokens = new Set<string>();
  for (let i = 1; i < tags.length; i++) {
    for (const w of tokenizeTag(tags[i])) rankTokens.add(w);
  }

  let best: { asset: BackgroundAsset; score: number } | null = null;

  for (const bg of Object.values(registry.backgrounds)) {
    const bgTokens = new Set<string>();
    for (const t of bg.tags) for (const w of tokenizeTag(t)) bgTokens.add(w);

    let anchored = false;
    for (const w of anchorTokens) {
      if (bgTokens.has(w)) { anchored = true; break; }
    }
    if (!anchored) continue;

    let score = 0;
    for (const w of rankTokens) if (bgTokens.has(w)) score++;

    if (best === null || score > best.score) {
      best = { asset: bg, score };
    }
  }

  return best?.asset ?? null;
}

export function lookupPortrait(
  characterId: string,
  portraitId: string
): PortraitAsset | null {
  const registry = readRegistry();
  const character = registry.characters[characterId];
  if (!character) return null;
  return character.portraits[portraitId] ?? null;
}

export async function upsertCharacter(asset: CharacterAsset): Promise<void> {
  return withRegistryLock(() => {
    const registry = readRegistry();
    registry.characters[asset.id] = asset;
    writeRegistry(registry);
  });
}

export async function upsertBackground(asset: BackgroundAsset): Promise<void> {
  return withRegistryLock(() => {
    const registry = readRegistry();
    registry.backgrounds[asset.id] = asset;
    writeRegistry(registry);
  });
}

export function summarizeScopedRegistry(
  registry: Registry,
  scope: { castIds: string[]; backgroundIds: string[] },
) {
  const scopedCharacters = scope.castIds
    .map((id) => registry.characters[id])
    .filter((c): c is CharacterAsset => Boolean(c))
    .map((c) => ({
      id: c.id,
      displayName: c.displayName,
      defaultPortrait: c.defaultPortrait,
      portraits: Object.values(c.portraits).map((p) => ({
        id: p.id,
        tags: p.tags,
        description: p.description,
      })),
    }));

  const backgrounds = scope.backgroundIds
    .map((id) => registry.backgrounds[id])
    .filter((bg): bg is BackgroundAsset => Boolean(bg))
    .map((bg) => ({
      id: bg.id,
      tags: bg.tags,
      description: bg.description,
      variants: bg.variants ? Object.keys(bg.variants) : [],
    }));

  return {
    version: registry.version,
    project: registry.project,
    backgrounds,
    characters: scopedCharacters,
    sfx: Object.values(registry.sfx).map((s) => ({
      id: s.id,
      tags: s.tags,
      defaultDuration: s.defaultDuration,
    })),
    music: Object.values(registry.music).map((m) => ({
      id: m.id,
      tags: m.tags,
      loop: m.loop,
    })),
    deliveries: Object.values(registry.deliveries).map((d) => ({
      id: d.id,
      description: d.description,
    })),
  };
}

export function summarizeRegistry(registry: Registry) {
  return {
    version: registry.version,
    project: registry.project,
    backgrounds: Object.values(registry.backgrounds).map((bg) => ({
      id: bg.id,
      tags: bg.tags,
      description: bg.description,
      variants: bg.variants ? Object.keys(bg.variants) : [],
    })),
    characters: Object.values(registry.characters).map((c) => ({
      id: c.id,
      displayName: c.displayName,
      defaultPortrait: c.defaultPortrait,
      portraits: Object.values(c.portraits).map((p) => ({
        id: p.id,
        tags: p.tags,
        description: p.description,
      })),
    })),
    sfx: Object.values(registry.sfx).map((s) => ({
      id: s.id,
      tags: s.tags,
      defaultDuration: s.defaultDuration,
    })),
    music: Object.values(registry.music).map((m) => ({
      id: m.id,
      tags: m.tags,
      loop: m.loop,
    })),
    deliveries: Object.values(registry.deliveries).map((d) => ({
      id: d.id,
      description: d.description,
    })),
  };
}

export async function upsertPortrait(
  characterId: string,
  portrait: PortraitAsset,
  options?: { setAsDefault?: boolean },
): Promise<void> {
  return withRegistryLock(() => {
    const registry = readRegistry();
    const character = registry.characters[characterId];
    if (!character) {
      throw new Error(`[registry] character "${characterId}" not found`);
    }
    character.portraits[portrait.id] = portrait;
    if (options?.setAsDefault) {
      character.defaultPortrait = portrait.id;
    }
    writeRegistry(registry);
  });
}
