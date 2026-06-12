import { describe, expect, it, vi } from 'vitest';

const generateMock = vi.fn();

vi.mock('@/mastra/agents/scene-analysis', () => ({
  sceneAnalysisAgent: {
    generate: generateMock,
  },
}));

describe('extractSceneElementsTool', () => {
  it('uses the scene analysis agent and returns only schema-valid entries', async () => {
    generateMock.mockResolvedValueOnce({
      object: {
        characters: [
          {
            name: 'Mira',
            visualDescription: 'A young woman with close-cropped black hair and silver eyes.',
            canonicalDescription: 'A young woman with close-cropped black hair and silver eyes.',
          },
          {
            name: 'Invalid Character',
          },
        ],
        backgrounds: [
          {
            locationName: 'rainy_rooftop',
            description: 'A concrete rooftop slick with rain and antenna shadows.',
            timeOfDay: 'night',
            shotFraming: 'wide-establishing',
          },
          {
            locationName: 'bad_background',
            description: 'Missing framing.',
            timeOfDay: 'night',
          },
        ],
        mood: 'tense',
        summary: 'Mira waits on a rain-slick rooftop.',
      },
    });

    const { extractSceneElementsTool } = await import('./scene-analysis');
    const result = await extractSceneElementsTool.execute?.(
      { prose: 'Mira waited on the rainy rooftop.' },
      {},
    );

    expect(generateMock).toHaveBeenCalledWith(
      'Mira waited on the rainy rooftop.',
      expect.objectContaining({
        structuredOutput: expect.objectContaining({
          schema: expect.anything(),
        }),
      }),
    );
    expect(result).toEqual({
      characters: [
        {
          name: 'Mira',
          visualDescription: 'A young woman with close-cropped black hair and silver eyes.',
          canonicalDescription: 'A young woman with close-cropped black hair and silver eyes.',
        },
      ],
      backgrounds: [
        {
          locationName: 'rainy_rooftop',
          description: 'A concrete rooftop slick with rain and antenna shadows.',
          timeOfDay: 'night',
          shotFraming: 'wide-establishing',
        },
      ],
      mood: 'tense',
      summary: 'Mira waits on a rain-slick rooftop.',
    });
  });
});
