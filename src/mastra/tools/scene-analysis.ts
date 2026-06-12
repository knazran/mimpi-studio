import { createTool } from '@mastra/core/tools';
import { z } from 'zod';
import { sceneAnalysisAgent } from '@/mastra/agents/scene-analysis';

export const BackgroundSchema = z.object({
  locationName: z.string(),
  description: z.string(),
  timeOfDay: z.enum(['dawn', 'day', 'dusk', 'night', 'indoor-ambient']),
  shotFraming: z.enum(['wide-establishing', 'medium', 'interior-cozy', 'overhead']),
});

export type Background = z.infer<typeof BackgroundSchema>;

export const CharacterSchema = z.object({
  name: z.string(),
  visualDescription: z.string(),
  canonicalDescription: z.string(),
});

export type Character = z.infer<typeof CharacterSchema>;

export const SceneAnalysisOutputSchema = z.object({
  characters: z.array(CharacterSchema),
  backgrounds: z.array(BackgroundSchema),
  mood: z.string(),
  summary: z.string(),
});

export const extractSceneElementsTool = createTool({
  id: 'extract-scene-elements',
  description: 'Extracts a director-style production breakdown (cast, backgrounds, mood, summary) from prose.',
  inputSchema: z.object({
    prose: z.string(),
  }),
  outputSchema: SceneAnalysisOutputSchema,
  execute: async (input) => {
    const response = await sceneAnalysisAgent.generate(input.prose, {
      structuredOutput: {
        schema: SceneAnalysisOutputSchema,
      },
    });
    const parsed = (response.object ?? JSON.parse(response.text ?? '{}')) as {
      characters?: unknown;
      backgrounds?: unknown;
      mood?: unknown;
      summary?: unknown;
    };

    const backgrounds: Background[] = Array.isArray(parsed.backgrounds)
      ? (parsed.backgrounds as unknown[]).flatMap((entry) => {
          const result = BackgroundSchema.safeParse(entry);
          return result.success ? [result.data] : [];
        })
      : [];

    const characters: Character[] = Array.isArray(parsed.characters)
      ? (parsed.characters as unknown[]).flatMap((entry) => {
          const result = CharacterSchema.safeParse(entry);
          return result.success ? [result.data] : [];
        })
      : [];

    return {
      characters,
      backgrounds,
      mood: typeof parsed.mood === 'string' ? parsed.mood : '',
      summary: typeof parsed.summary === 'string' ? parsed.summary : '',
    };
  },
});
