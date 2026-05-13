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
    canonicalDescription: z.string(),
  }),
  outputSchema: z.object({
    portrait: z.custom<PortraitAsset>(),
    message: z.string(),
  }),
  execute: async (input) => {
    // If the character already exists, its stored canonicalDescription wins so the
    // portrait stays consistent across scenes regardless of wardrobe drift.
    const existingRegistry = readRegistry();
    const existingCharacter = existingRegistry.characters[input.characterId];
    const effectiveCanonical =
      (existingCharacter?.canonicalDescription && existingCharacter.canonicalDescription.length > 0
        ? existingCharacter.canonicalDescription
        : input.canonicalDescription) || input.description;

    const prompt = `Character portrait for ${input.characterId}. ${input.description}. Canonical identity (keep consistent across all scenes): ${effectiveCanonical}. ${baseModelPrompt}`;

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

    // Stamp canonical on creation. If the character was already created by the
    // casting agent's `create-character` call (which doesn't know the canonical),
    // backfill it now — but only when the existing canonical is empty, so
    // re-generations across scenes can't overwrite a previously-set canonical.
    if (!existingCharacter) {
      await upsertCharacter({
        id: input.characterId,
        displayName: input.characterId,
        portraits: {},
        defaultPortrait: `${input.characterId}_base`,
        canonicalDescription: input.canonicalDescription,
      });
    } else if (!existingCharacter.canonicalDescription) {
      await upsertCharacter({
        ...existingCharacter,
        canonicalDescription: input.canonicalDescription,
      });
    }
    await upsertPortrait(input.characterId, portrait, { setAsDefault: true });

    return {
      portrait,
      message: `Base portrait for '${input.characterId}' generated and saved.`,
    };
  },
});
