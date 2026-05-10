import { createTool } from '@mastra/core/tools';
import { z } from 'zod';
import fs from 'fs';
import path from 'path';
import OpenAI from 'openai';
import type { PortraitAsset, BackgroundAsset, CharacterAsset } from '@/lib/types/scene-script';
import { upsertPortrait, upsertCharacter, upsertBackground, readRegistry, writeRegistry } from '@/lib/registry';

function getOpenAI(): OpenAI {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) throw new Error('OPENAI_API_KEY is not set');
  return new OpenAI({ apiKey });
}

async function downloadImage(url: string): Promise<Buffer> {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Failed to download image from ${url}: ${response.statusText}`);
  }
  const arrayBuffer = await response.arrayBuffer();
  return Buffer.from(arrayBuffer);
}

export const generateBasePortraitTool = createTool({
  id: 'generate-base-portrait',
  description: 'Generate a base character portrait using DALL-E 3 and save it to the asset directory.',
  inputSchema: z.object({
    characterId: z.string(),
    description: z.string(),
  }),
  outputSchema: z.object({
    portrait: z.custom<PortraitAsset>(),
  }),
  execute: async (input) => {
    const prompt = `Visual novel character portrait for ${input.characterId}. ${input.description}. Anime style, white background, centered, full upper body.`;

    const result = await getOpenAI().images.generate({
      model: 'dall-e-3',
      prompt,
      size: '1024x1024',
      n: 1,
    });

    const imageUrl = result.data?.[0]?.url;
    if (!imageUrl) {
      throw new Error('No image URL returned from OpenAI Images API');
    }

    const imageBuffer = await downloadImage(imageUrl);

    const dir = path.join(process.cwd(), 'public', 'assets', 'cast', input.characterId);
    fs.mkdirSync(dir, { recursive: true });
    const filePath = path.join(dir, `${input.characterId}_base.png`);
    fs.writeFileSync(filePath, imageBuffer);

    const portrait: PortraitAsset = {
      id: input.characterId + '_base',
      file: '/assets/cast/' + input.characterId + '/' + input.characterId + '_base.png',
      tags: ['base'],
      description: input.description,
    };

    // Ensure character exists before upserting portrait
    const registry = readRegistry();
    if (!registry.characters[input.characterId]) {
      const character: CharacterAsset = {
        id: input.characterId,
        displayName: input.characterId,
        portraits: {},
        defaultPortrait: input.characterId + '_base',
      };
      upsertCharacter(character);
    }

    upsertPortrait(input.characterId, portrait);

    const currentRegistry = readRegistry();
    if (currentRegistry.characters[input.characterId]) {
      currentRegistry.characters[input.characterId].defaultPortrait = portrait.id;
      writeRegistry(currentRegistry);
    }

    return { portrait };
  },
});

export const generateBackgroundTool = createTool({
  id: 'generate-background',
  description: 'Generate a visual novel background scene using DALL-E 3 and save it to the asset directory.',
  inputSchema: z.object({
    description: z.string(),
    tags: z.array(z.string()),
  }),
  outputSchema: z.object({
    background: z.custom<BackgroundAsset>(),
  }),
  execute: async (input) => {
    const id =
      input.tags.length >= 2
        ? `${input.tags[0]}_${input.tags[1]}`
        : `bg_${Date.now()}`;

    const prompt = `Visual novel background scene. ${input.description}. Anime style, wide landscape, no characters, ${input.tags.join(', ')}.`;

    const result = await getOpenAI().images.generate({
      model: 'dall-e-3',
      prompt,
      size: '1024x1024',
      n: 1,
    });

    const imageUrl = result.data?.[0]?.url;
    if (!imageUrl) {
      throw new Error('No image URL returned from OpenAI Images API');
    }

    const imageBuffer = await downloadImage(imageUrl);

    const dir = path.join(process.cwd(), 'public', 'assets', 'backgrounds');
    fs.mkdirSync(dir, { recursive: true });
    const filePath = path.join(dir, `${id}.png`);
    fs.writeFileSync(filePath, imageBuffer);

    const background: BackgroundAsset = {
      id,
      file: '/assets/backgrounds/' + id + '.png',
      tags: input.tags,
      description: input.description,
    };

    upsertBackground(background);

    return { background };
  },
});

export const generatePortraitVariantTool = createTool({
  id: 'generate-portrait-variant',
  description: 'Generate an emotion variant portrait for a character using DALL-E 3.',
  inputSchema: z.object({
    characterId: z.string(),
    emotion: z.string(),
    description: z.string(),
  }),
  outputSchema: z.object({
    portrait: z.custom<PortraitAsset>(),
  }),
  execute: async (input) => {
    const portraitId = input.characterId + '_' + input.emotion;

    const prompt = `Visual novel character portrait for ${input.characterId} expressing ${input.emotion}. ${input.description}. Anime style, white background, centered, full upper body.`;

    const result = await getOpenAI().images.generate({
      model: 'dall-e-3',
      prompt,
      size: '1024x1024',
      n: 1,
    });

    const imageUrl = result.data?.[0]?.url;
    if (!imageUrl) {
      throw new Error('No image URL returned from OpenAI Images API');
    }

    const imageBuffer = await downloadImage(imageUrl);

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
    fs.writeFileSync(filePath, imageBuffer);

    const portrait: PortraitAsset = {
      id: portraitId,
      file: '/assets/cast/' + input.characterId + '/variants/' + portraitId + '.png',
      tags: [input.emotion],
      description: input.description,
    };

    // Ensure character exists before upserting portrait
    const registry = readRegistry();
    if (!registry.characters[input.characterId]) {
      const character: CharacterAsset = {
        id: input.characterId,
        displayName: input.characterId,
        portraits: {},
        defaultPortrait: input.characterId + '_base',
      };
      upsertCharacter(character);
    }

    upsertPortrait(input.characterId, portrait);

    return { portrait };
  },
});
