import fs from 'fs';
import path from 'path';
import type {
  Registry,
  BackgroundAsset,
  CharacterAsset,
  PortraitAsset,
} from '@/lib/types/scene-script';

const REGISTRY_PATH = path.join(process.cwd(), 'data', 'registry.json');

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

export function lookupBackgroundByTags(tags: string[]): BackgroundAsset | null {
  const registry = readRegistry();
  return (
    Object.values(registry.backgrounds).find((bg) =>
      bg.tags.some((t) => tags.includes(t))
    ) ?? null
  );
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

export function upsertCharacter(asset: CharacterAsset): void {
  const registry = readRegistry();
  registry.characters[asset.id] = asset;
  writeRegistry(registry);
}

export function upsertBackground(asset: BackgroundAsset): void {
  const registry = readRegistry();
  registry.backgrounds[asset.id] = asset;
  writeRegistry(registry);
}

export function upsertPortrait(characterId: string, portrait: PortraitAsset): void {
  const registry = readRegistry();
  const character = registry.characters[characterId];
  if (!character) {
    throw new Error(`Character "${characterId}" not found in registry`);
  }
  character.portraits[portrait.id] = portrait;
  writeRegistry(registry);
}
