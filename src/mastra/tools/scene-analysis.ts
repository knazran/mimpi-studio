import { createTool } from '@mastra/core/tools';
import { z } from 'zod';
import OpenAI from 'openai';

function getOpenAI(): OpenAI {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) throw new Error('OPENAI_API_KEY is not set');
  return new OpenAI({ apiKey });
}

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

export const extractSceneElementsTool = createTool({
  id: 'extract-scene-elements',
  description: 'Extracts a director-style production breakdown (cast, backgrounds, mood, summary) from prose.',
  inputSchema: z.object({
    prose: z.string(),
  }),
  outputSchema: z.object({
    characters: z.array(CharacterSchema),
    backgrounds: z.array(BackgroundSchema),
    mood: z.string(),
    summary: z.string(),
  }),
  execute: async (input) => {
    const response = await getOpenAI().chat.completions.create({
      model: 'gpt-5.5',
      messages: [
        {
          role: 'system',
          content: `You are a production-breakdown assistant for a visual novel studio. You read prose the way a film's First AD reads a screenplay: identifying every cast role, every distinct location, and the mood that ties them together.

Return a JSON object with:

- characters: an ORDERED array of cast objects. A character qualifies for an entry ONLY if BOTH are true:
  1. They are referred to by a PROPER NAME in the prose (a real name the author has assigned them, not a descriptor). Anyone referred to only by a descriptive phrase — role, relation, appearance, position, number — does not qualify, regardless of how active, vocal, or emotionally significant they are in the scene.
  2. They are physically present and participating in the scene (not merely mentioned, remembered, named over a phone, named in a flashback, or named offscreen).

  Everything else is SET DRESSING, even if they speak, act, suffer, or shape the scene's emotion. Descriptive labels — whether singular ("the stranger", "her mother", "the shopkeeper") or grouped ("two guards", "the crowd", "the children") — never qualify on their own. Atmosphere created by unnamed people belongs in the background description or 'mood'.

  When in doubt, EXCLUDE. A wrongly-included background figure pollutes the cast registry with a portrait that will never be reused.

  Each qualifying character has three fields:
  - name: the proper name as written in the prose. Exact spelling, original case. Not a slug, not a description.
  - visualDescription: 2-3 sentences a portrait artist could paint from. Cover physical features (apparent age range, build, hair color/style, eye color, skin tone, distinguishing marks) AND the wardrobe/accessories they are wearing in THIS scene (clothing, jewelry, held items). Concrete visual nouns only.
  - canonicalDescription: the SAME physical features as above with the wardrobe and scene-specific accessories REMOVED. This is the character's timeless identity — what stays true across every scene. NEVER include clothing, jewelry, weapons, held items, or props.

  Both descriptions FORBID: emotional state, action verbs, plot context, dialogue.

- backgrounds: an ORDERED array of every distinct LOCATION the prose visits, in narrative order. Walk the prose linearly — every time the camera moves to a physically different place (e.g., rooftop → stairwell → corridor), emit a new entry. Do NOT split when the camera merely pans, racks focus, or shifts angle within the same location. If the same location is re-entered later (rooftop → stairwell → rooftop), emit it again — order matters.

  Each background has four fields:
  - locationName: a short canonical handle, lowercase with underscores, 1-3 words. Examples: "rooftop", "stairwell", "train_platform", "lecture_hall". NOT a sentence, NOT a description. This is the asset's primary identity.
  - description: 1-2 sentences a background artist could paint from. Concrete visual nouns only — architecture, materials, weather, decor, signage. No characters, no plot, no action verbs.
  - timeOfDay: pick from prose light cues:
      * "dawn" — first light, sunrise, pre-morning
      * "day" — full daylight, midday, afternoon
      * "dusk" — sunset, twilight, last light
      * "night" — after dark, moonlight, neon, lamplight
      * "indoor-ambient" — ONLY when the location is enclosed and outdoor light is irrelevant (basement, server room, windowless lecture hall, deep interior). Do NOT use this just because a scene happens indoors with windows.
  - shotFraming: pick based on how the prose presents the place:
      * "wide-establishing" — when the prose first introduces the location, sweeps over it, or treats it as the scene's stage. Default for the FIRST appearance of any location.
      * "medium" — ongoing action within a location already established earlier in the scene.
      * "interior-cozy" — tight interior shots emphasizing furniture, walls, or atmosphere within arm's reach (a booth, a desk corner, a doorway).
      * "overhead" — ONLY when the prose explicitly looks down (rooftop edge looking down at the street, top-down view).

- mood: the emotional tone of the scene as a whole (e.g. tense, melancholy, joyful, mysterious).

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
