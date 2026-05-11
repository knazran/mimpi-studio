import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import fs from 'fs';
import type { CharacterAsset } from '../types/scene-script';

const makeEmptyRegistry = () => ({
  version: '1.0' as const,
  project: { id: 'test', displayName: 'Test' },
  backgrounds: {},
  characters: {} as Record<string, CharacterAsset>,
  sfx: {},
  music: {},
  deliveries: {},
});

describe('registry concurrent upserts', () => {
  beforeEach(() => {
    vi.spyOn(fs, 'existsSync').mockReturnValue(true);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('does not lose a character when two upserts run concurrently', async () => {
    const { upsertCharacter } = await import('../registry');
    const state = makeEmptyRegistry();

    vi.spyOn(fs, 'readFileSync').mockImplementation(() => JSON.stringify(state));
    vi.spyOn(fs, 'writeFileSync').mockImplementation((_path, data) => {
      // Replace (not merge) to surface a race condition without the mutex
      state.characters = JSON.parse(data as string).characters;
    });

    await Promise.all([
      upsertCharacter({ id: 'aria', displayName: 'Aria', portraits: {}, defaultPortrait: '' }),
      upsertCharacter({ id: 'kira', displayName: 'Kira', portraits: {}, defaultPortrait: '' }),
    ]);

    expect(state.characters['aria']).toBeDefined();
    expect(state.characters['kira']).toBeDefined();
  });

  it('second write reads the state written by the first (mutex serialization)', async () => {
    const { upsertCharacter } = await import('../registry');
    const writes: string[][] = [];
    const state = makeEmptyRegistry();

    vi.spyOn(fs, 'readFileSync').mockImplementation(() => JSON.stringify(state));
    vi.spyOn(fs, 'writeFileSync').mockImplementation((_path, data) => {
      const parsed = JSON.parse(data as string);
      writes.push(Object.keys(parsed.characters));
      state.characters = parsed.characters;
    });

    await Promise.all([
      upsertCharacter({ id: 'aria', displayName: 'Aria', portraits: {}, defaultPortrait: '' }),
      upsertCharacter({ id: 'kira', displayName: 'Kira', portraits: {}, defaultPortrait: '' }),
    ]);

    // With mutex: second write must include the first character (it read after first write completed)
    expect(writes).toHaveLength(2);
    expect(writes[1]).toContain('aria');
    expect(writes[1]).toContain('kira');
  });
});
