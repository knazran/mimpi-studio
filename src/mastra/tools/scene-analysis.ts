import { createTool } from '@mastra/core/tools';
import { z } from 'zod';
import OpenAI from 'openai';

function getOpenAI(): OpenAI {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) throw new Error('OPENAI_API_KEY is not set');
  return new OpenAI({ apiKey });
}

export const extractSceneElementsTool = createTool({
  id: 'extract-scene-elements',
  description: 'Extracts scene metadata (characters, setting, mood, summary) from prose using an LLM.',
  inputSchema: z.object({
    prose: z.string(),
  }),
  outputSchema: z.object({
    characters: z.array(z.string()),
    setting: z.string(),
    mood: z.string(),
    summary: z.string(),
  }),
  execute: async (input) => {
    const response = await getOpenAI().chat.completions.create({
      model: 'gpt-5.4-mini',
      messages: [
        {
          role: 'system',
          content: `You are a scene analysis assistant for a visual novel studio.
Extract scene elements from the given prose and return a JSON object with:
- characters: an array of character names mentioned or present in the scene
- setting: a brief description of the location/environment
- mood: the emotional tone of the scene (e.g. tense, melancholy, joyful, mysterious)
- summary: a single sentence summarizing the scene

Respond ONLY with valid JSON, no markdown, no explanation.`,
        },
        {
          role: 'user',
          content: input.prose,
        },
      ],
      response_format: { type: 'json_object' },
    });

    const content = response.choices[0]?.message?.content ?? '{}';
    const parsed = JSON.parse(content) as {
      characters?: unknown;
      setting?: unknown;
      mood?: unknown;
      summary?: unknown;
    };

    return {
      characters: Array.isArray(parsed.characters)
        ? (parsed.characters as string[])
        : [],
      setting: typeof parsed.setting === 'string' ? parsed.setting : '',
      mood: typeof parsed.mood === 'string' ? parsed.mood : '',
      summary: typeof parsed.summary === 'string' ? parsed.summary : '',
    };
  },
});
