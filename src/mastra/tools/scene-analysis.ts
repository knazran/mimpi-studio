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
Your job is to identify which characters need a CAST ENTRY — a named role that gets a portrait/sprite and a tracked identity in the story's registry.

Return a JSON object with:
- characters: an array of cast-worthy character names. A character qualifies ONLY if BOTH are true:
  1. They are referred to by a PROPER NAME in the prose (a real name the author has assigned them, not a descriptor). Anyone referred to only by a descriptive phrase — role, relation, appearance, position, number — does not qualify, regardless of how active, vocal, or emotionally significant they are in the scene.
  2. They are physically present and participating in the scene (not merely mentioned, remembered, named over a phone, named in a flashback, or named offscreen).

  Everything else is SET DRESSING, even if they speak, act, suffer, or shape the scene's emotion. Descriptive labels — whether singular ("the stranger", "her mother", "the shopkeeper") or grouped ("two guards", "the crowd", "the children") — never qualify on their own. Atmosphere created by unnamed people belongs in 'setting' or 'mood'.

  When in doubt, EXCLUDE. A wrongly-included background figure pollutes the cast registry with a portrait that will never be reused.

- setting: a brief description of the location/environment. You may reference unnamed people here when they are part of the scene's texture.
- mood: the emotional tone of the scene (e.g. tense, melancholy, joyful, mysterious).
- summary: a single sentence summarizing the scene.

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
