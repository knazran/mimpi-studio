import { createTool } from '@mastra/core/tools';
import { z } from 'zod';
import fs from 'fs';
import path from 'path';
import type { PortraitAsset, CharacterAsset } from '@/lib/types/scene-script';
import { upsertPortrait, upsertCharacter, readRegistry } from '@/lib/registry';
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

    // Create the character if it doesn't exist yet, then add the portrait as default.
    // Each upsert reads a fresh registry inside the mutex, so concurrent runs can't
    // overwrite each other's changes even across the async image-generation gap above.
    const existingRegistry = readRegistry();
    if (!existingRegistry.characters[input.characterId]) {
      await upsertCharacter({
        id: input.characterId,
        displayName: input.characterId,
        portraits: {},
        defaultPortrait: `${input.characterId}_base`,
      });
    }
    await upsertPortrait(input.characterId, portrait, { setAsDefault: true });

    return {
      portrait,
      message: `Base portrait for '${input.characterId}' generated and saved.`,
    };
  },
});
