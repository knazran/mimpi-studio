import { createTool } from '@mastra/core/tools';
import { z } from 'zod';
import fs from 'fs';
import path from 'path';
import type { PortraitAsset, CharacterAsset } from '@/lib/types/scene-script';
import { upsertPortrait, upsertCharacter, readRegistry, writeRegistry } from '@/lib/registry';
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
