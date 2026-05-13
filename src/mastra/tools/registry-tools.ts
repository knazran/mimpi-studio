import { createTool } from '@mastra/core/tools';
import { z } from 'zod';
import type {
  CharacterAsset,
  BackgroundAsset,
  PortraitAsset,
  Registry,
} from '@/lib/types/scene-script';
import {
  lookupCharacterByName,
  lookupBackgroundByTags,
  lookupPortrait,
  upsertCharacter,
  readRegistry,
} from '@/lib/registry';

export const lookupCharacterTool = createTool({
  id: 'lookup-character',
  description: 'Look up a character in the registry by name.',
  inputSchema: z.object({
    name: z.string(),
  }),
  outputSchema: z.object({
    character: z.custom<CharacterAsset | null>(),
  }),
  execute: async (input) => {
    const character = lookupCharacterByName(input.name);
    return { character };
  },
});

export const createCharacterTool = createTool({
  id: 'create-character',
  description: 'Create a new character in the registry.',
  inputSchema: z.object({
    id: z.string(),
    displayName: z.string(),
    description: z.string(),
  }),
  outputSchema: z.object({
    character: z.custom<CharacterAsset>(),
  }),
  execute: async (input) => {
    const character: CharacterAsset = {
      id: input.id,
      displayName: input.displayName,
      portraits: {},
      defaultPortrait: '',
      // Canonical is stamped later by generate-base-portrait — that tool has the
      // wardrobe-stripped prose breakdown the casting agent's call site doesn't.
      canonicalDescription: '',
    };
    await upsertCharacter(character);
    return { character };
  },
});

export const lookupBackgroundTool = createTool({
  id: 'lookup-background',
  description: 'Look up a background asset in the registry by tags.',
  inputSchema: z.object({
    tags: z.array(z.string()),
  }),
  outputSchema: z.object({
    background: z.custom<BackgroundAsset | null>(),
  }),
  execute: async (input) => {
    const background = lookupBackgroundByTags(input.tags);
    return { background };
  },
});

export const lookupPortraitTool = createTool({
  id: 'lookup-portrait',
  description: 'Look up a portrait asset for a character in the registry.',
  inputSchema: z.object({
    characterId: z.string(),
    portraitId: z.string(),
  }),
  outputSchema: z.object({
    portrait: z.custom<PortraitAsset | null>(),
  }),
  execute: async (input) => {
    const portrait = lookupPortrait(input.characterId, input.portraitId);
    return { portrait };
  },
});

export const getRegistryTool = createTool({
  id: 'get-registry',
  description: 'Read and return the full asset registry.',
  inputSchema: z.object({}),
  outputSchema: z.object({
    registry: z.custom<Registry>(),
  }),
  execute: async () => {
    const registry = readRegistry();
    return { registry };
  },
});
