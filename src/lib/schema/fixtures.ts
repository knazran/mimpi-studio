import type { SceneScript, Registry } from '@/lib/types/scene-script';

export const sampleRegistry: Registry = {
  version: '1.0',
  project: { id: 'mimpi-studio', displayName: 'Mimpi Studio' },
  backgrounds: {},
  characters: {
    arif: {
      id: 'arif',
      displayName: 'Arif',
      defaultPortrait: 'arif_base',
      canonicalDescription: '',
      portraits: {
        arif_base:  { id: 'arif_base',  file: '/assets/cast/arif/arif_base.png',           tags: [], description: 'Arif, base portrait' },
        arif_tired: { id: 'arif_tired', file: '/assets/cast/arif/variants/arif_tired.png', tags: [], description: 'Arif, tired' },
        arif_happy: { id: 'arif_happy', file: '/assets/cast/arif/variants/arif_happy.png', tags: [], description: 'Arif, happy' },
        arif_sad:   { id: 'arif_sad',   file: '/assets/cast/arif/variants/arif_sad.png',   tags: [], description: 'Arif, sad' },
      },
    },
    vivian: {
      id: 'vivian',
      displayName: 'Vivian',
      defaultPortrait: 'vivian_base',
      canonicalDescription: '',
      portraits: {
        vivian_base:      { id: 'vivian_base',      file: '/assets/cast/vivian/vivian_base.png',               tags: [], description: 'Vivian, base portrait' },
        vivian_concerned: { id: 'vivian_concerned', file: '/assets/cast/vivian/variants/vivian_concerned.png', tags: [], description: 'Vivian, concerned' },
        vivian_happy:     { id: 'vivian_happy',     file: '/assets/cast/vivian/variants/vivian_happy.png',     tags: [], description: 'Vivian, happy' },
        vivian_sad:       { id: 'vivian_sad',       file: '/assets/cast/vivian/variants/vivian_sad.png',       tags: [], description: 'Vivian, sad' },
      },
    },
  },
  sfx: {},
  music: {},
  deliveries: {},
};

export const sampleScript: SceneScript = {
  version: '1.0',
  sceneId: 'sample_scene',
  registryId: 'mimpi-studio',
  registryVersion: '1.0',
  metadata: {
    title: 'Late Night Café',
    estimatedDuration: 90,
    directorNotes: ['Demo scene — plays when no sessionStorage script is present.'],
  },
  // Story-level rosters: handles double as the asset ids in this fixture so the
  // sample renders identically to the legacy shape.
  characters: {
    vivian: { displayName: 'Vivian', castId: 'vivian' },
    arif: { displayName: 'Arif', castId: 'arif' },
  },
  backgrounds: {
    bg_cafe: { displayName: 'Late Night Café', backgroundId: 'bg_cafe' },
  },
  beats: [
    // music and sfx are no-ops; background gracefully degrades (no bg in registry yet)
    { id: 'b0', op: 'music', track: null },
    { id: 'b1', op: 'scene', bg: 'bg_cafe', transition: 'slow_fade' },
    { id: 'b2', op: 'sfx', sound: 'sfx_rain' },
    { id: 'b3', op: 'enter', char: 'vivian', portrait: 'vivian_base', slot: 'left' },
    { id: 'b4', op: 'enter', char: 'arif',   portrait: 'arif_tired',        slot: 'right' },
    {
      id: 'b5', op: 'say', speaker: null,
      text: "The rain has been falling for hours. Neither of them notices anymore.",
    },
    {
      id: 'b6', op: 'say', speaker: 'arif',
      text: "You shouldn't be here.",
    },
    { id: 'b7', op: 'portrait', char: 'vivian', portrait: 'vivian_concerned' },
    {
      id: 'b8', op: 'say', speaker: 'vivian',
      text: "And yet. Here I am.",
    },
    { id: 'b9', op: 'effect', kind: 'shake', intensity: 'light' },
    { id: 'b10', op: 'portrait', char: 'arif', portrait: 'arif_sad' },
    {
      id: 'b11', op: 'say', speaker: 'arif',
      text: "We need to talk about what happened.",
    },
    { id: 'b12', op: 'hold', duration: 'beat' },
  ],
  unresolved: [
    { beatId: 'b1', type: 'background', requested: 'bg_cafe',  fallback: '', reason: 'No café background in registry yet' },
    { beatId: 'b2', type: 'sfx',        requested: 'sfx_rain', fallback: '', reason: 'No rain SFX in registry yet' },
  ],
};
