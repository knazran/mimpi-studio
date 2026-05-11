import { createTool } from '@mastra/core/tools';
import { z } from 'zod';
import fs from 'fs';
import path from 'path';
import type { BackgroundAsset } from '@/lib/types/scene-script';
import { upsertBackground } from '@/lib/registry';
import { generateWithOpenAI } from '@/lib/image-generation';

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
