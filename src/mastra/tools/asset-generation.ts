import { createTool } from '@mastra/core/tools';
import { z } from 'zod';
import fs from 'fs';
import path from 'path';
import type { PortraitAsset, BackgroundAsset, CharacterAsset } from '@/lib/types/scene-script';
import { upsertPortrait, upsertCharacter, upsertBackground, readRegistry, writeRegistry } from '@/lib/registry';
import { generateWithOpenAI, stripBackground, baseModelPrompt } from '@/lib/image-generation';

export const generateBasePortraitTool = createTool({
  id: 'generate-base-portrait',
  description: 'Generate a base character portrait using gpt-image-2 and save it to the asset directory.',
  inputSchema: z.object({
    characterId: z.string(),
    description: z.string(),
  }),
  outputSchema: z.object({
    portrait: z.custom<PortraitAsset>(),
    message: z.string(),
  }),
  execute: async (input) => {
    const prompt = `Character portrait for ${input.characterId}. ${input.description}. ${baseModelPrompt}`;

    const generated = await generateWithOpenAI({ prompt, size: '1024x1024', quality: 'high', format: 'png' });
    const finalBytes = await stripBackground(generated.bytes);

    const dir = path.join(process.cwd(), 'public', 'assets', 'cast', input.characterId);
    fs.mkdirSync(dir, { recursive: true });
    const filePath = path.join(dir, `${input.characterId}_base.png`);
    fs.writeFileSync(filePath, Buffer.from(finalBytes));

    const portrait: PortraitAsset = {
      id: `${input.characterId}_base`,
      file: `/assets/cast/${input.characterId}/${input.characterId}_base.png`,
      tags: ['base'],
      description: input.description,
    };

    const registry = readRegistry();
    if (!registry.characters[input.characterId]) {
      const character: CharacterAsset = {
        id: input.characterId,
        displayName: input.characterId,
        portraits: {},
        defaultPortrait: `${input.characterId}_base`,
      };
      upsertCharacter(character);
    }

    upsertPortrait(input.characterId, portrait);

    const currentRegistry = readRegistry();
    if (currentRegistry.characters[input.characterId]) {
      currentRegistry.characters[input.characterId].defaultPortrait = portrait.id;
      writeRegistry(currentRegistry);
    }

    return {
      portrait,
      message: `Base portrait for '${input.characterId}' generated and saved.`,
    };
  },
});

export const generateBackgroundTool = createTool({
  id: 'generate-background',
  description: 'Generate a visual novel background scene using gpt-image-2 and save it to the asset directory.',
  inputSchema: z.object({
    description: z.string(),
    tags: z.array(z.string()),
  }),
  outputSchema: z.object({
    background: z.custom<BackgroundAsset>(),
    message: z.string(),
  }),
  execute: async (input) => {
    const id =
      input.tags.length >= 2
        ? `${input.tags[0]}_${input.tags[1]}`
        : `bg_${Date.now()}`;

    const prompt = `Visual novel background scene. ${input.description}. Wide cinematic composition, anime-style environmental painting, ${input.tags.join(', ')}. No characters, no text, no watermark, no logo.`;

    const generated = await generateWithOpenAI({ prompt, size: '1536x1024', quality: 'high', format: 'png' });

    const dir = path.join(process.cwd(), 'public', 'assets', 'backgrounds');
    fs.mkdirSync(dir, { recursive: true });
    const filePath = path.join(dir, `${id}.png`);
    fs.writeFileSync(filePath, Buffer.from(generated.bytes));

    const background: BackgroundAsset = {
      id,
      file: `/assets/backgrounds/${id}.png`,
      tags: input.tags,
      description: input.description,
    };

    upsertBackground(background);

    return {
      background,
      message: `Background '${id}' generated and saved.`,
    };
  },
});

export const generatePortraitVariantTool = createTool({
  id: 'generate-portrait-variant',
  description: 'Generate an emotion variant portrait for a character using gpt-image-2.',
  inputSchema: z.object({
    characterId: z.string(),
    emotion: z.string(),
    description: z.string(),
  }),
  outputSchema: z.object({
    portrait: z.custom<PortraitAsset>(),
    message: z.string(),
  }),
  execute: async (input) => {
    const portraitId = `${input.characterId}_${input.emotion}`;

    const basePath = path.join(
      process.cwd(),
      'public',
      'assets',
      'cast',
      input.characterId,
      `${input.characterId}_base.png`
    );
    const referenceImageBytes = fs.existsSync(basePath)
      ? new Uint8Array(fs.readFileSync(basePath))
      : undefined;

    const prompt = referenceImageBytes
      ? `Image 1: base portrait of ${input.characterId}.\nExpress ${input.emotion} on this character's face. ${input.description}.\nPreserve identical character design, hairstyle, clothing, and art style from Image 1.\n${baseModelPrompt}`
      : `Character portrait for ${input.characterId} expressing ${input.emotion}. ${input.description}. ${baseModelPrompt}`;

    const generated = await generateWithOpenAI({ prompt, referenceImageBytes, size: '1024x1024', quality: 'high', format: 'png' });
    const finalBytes = await stripBackground(generated.bytes);

    const dir = path.join(
      process.cwd(),
      'public',
      'assets',
      'cast',
      input.characterId,
      'variants'
    );
    fs.mkdirSync(dir, { recursive: true });
    const filePath = path.join(dir, `${portraitId}.png`);
    fs.writeFileSync(filePath, Buffer.from(finalBytes));

    const portrait: PortraitAsset = {
      id: portraitId,
      file: `/assets/cast/${input.characterId}/variants/${portraitId}.png`,
      tags: [input.emotion],
      description: input.description,
    };

    const registry = readRegistry();
    if (!registry.characters[input.characterId]) {
      const character: CharacterAsset = {
        id: input.characterId,
        displayName: input.characterId,
        portraits: {},
        defaultPortrait: `${input.characterId}_base`,
      };
      upsertCharacter(character);
    }

    upsertPortrait(input.characterId, portrait);

    return {
      portrait,
      message: `Portrait variant '${portraitId}' for '${input.characterId}' generated and saved.`,
    };
  },
});
