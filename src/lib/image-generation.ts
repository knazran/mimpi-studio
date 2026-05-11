import { generateImage } from 'ai';
import { openai } from '@ai-sdk/openai';
import { removeBackground } from '@imgly/background-removal-node';
import { withRetry } from '@/lib/retry';

const imageModel = 'gpt-image-2';

export const baseModelPrompt =
  'Waist-up sprite framing, front-facing three-quarter pose, neutral posture, clean silhouette suitable for a visual novel. Soft painterly anime-inspired visual novel style, clean linework, restrained color palette. Transparent background (no background at all — pure alpha), no props, no text, no logo, no extra characters.';

export type NormalizedRequestImageAssetInput = {
  prompt: string;
  referenceImageBytes?: Uint8Array;
  size: '1024x1024' | '1024x1536' | '1536x1024';
  quality: 'low' | 'medium' | 'high';
  format: 'png' | 'jpeg' | 'webp';
};

export type GeneratedImageBytes = {
  bytes: Uint8Array;
  mediaType: string;
  model: string;
};

export async function generateWithOpenAI(
  request: NormalizedRequestImageAssetInput
): Promise<GeneratedImageBytes> {
  const result = await withRetry(
    () => generateImage({
      model: openai.image(imageModel),
      prompt: request.referenceImageBytes
        ? { images: [request.referenceImageBytes], text: request.prompt }
        : request.prompt,
      size: request.size,
      providerOptions: {
        openai: {
          quality: request.quality,
          output_format: request.format,
        },
      },
    }),
    { attempts: 3, baseDelayMs: 2000, label: 'image-generation' },
  );

  return {
    bytes: result.image.uint8Array,
    mediaType: result.image.mediaType,
    model: imageModel,
  };
}

export async function stripBackground(bytes: Uint8Array): Promise<Uint8Array> {
  const blob = await removeBackground(new Blob([Buffer.from(bytes)], { type: 'image/png' }));
  return new Uint8Array(await blob.arrayBuffer());
}
