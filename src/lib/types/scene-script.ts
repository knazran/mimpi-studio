// === IDs ===
export type BackgroundId = string;
export type CharacterId  = string;
export type PortraitId   = string;
export type SfxId        = string;
export type MusicId      = string;
export type DeliveryId   = string;
export type Slot         = 'left' | 'center' | 'right' | 'far_left' | 'far_right';
export type Transition   = 'cut' | 'fade' | 'slow_fade' | 'crossfade' | 'slide';
export type HoldDuration = 'beat' | 'medium' | 'long';
export type EmphasisCue  = 'crack' | 'whisper' | 'pause' | 'stress';
export type BeatOp       = 'scene' | 'enter' | 'exit' | 'portrait' | 'say' | 'sfx' | 'music' | 'hold' | 'effect';
export type EffectKind   = 'shake' | 'flash' | 'fade_out' | 'fade_in' | 'vignette';

// === Registry ===
export interface Registry {
  version: '1.0';
  project: { id: string; displayName: string };
  backgrounds: Record<BackgroundId, BackgroundAsset>;
  characters:  Record<CharacterId,  CharacterAsset>;
  sfx:         Record<SfxId,        SfxAsset>;
  music:       Record<MusicId,      MusicAsset>;
  deliveries:  Record<DeliveryId,   DeliveryStyle>;
}

export interface BackgroundAsset {
  id: BackgroundId;
  file: string;
  variants?: Record<string, string>;
  tags: string[];
  description: string;
}

export interface CharacterAsset {
  id: CharacterId;
  displayName: string;
  portraits: Record<PortraitId, PortraitAsset>;
  defaultPortrait: PortraitId;
  // Timeless physical identity (no wardrobe/props). Stamped on first generation;
  // never overwritten. Empty string on entries written before this field existed.
  canonicalDescription: string;
}

export interface PortraitAsset {
  id: PortraitId;
  file: string;
  tags: string[];
  description: string;
}

export interface SfxAsset {
  id: SfxId;
  file: string;
  tags: string[];
  defaultDuration: 'beat' | 'sustained';
}

export interface MusicAsset {
  id: MusicId;
  file: string;
  tags: string[];
  loop: boolean;
}

export interface DeliveryStyle {
  id: DeliveryId;
  description: string;
  textStyle?: { italic?: boolean; size?: 'small' | 'normal'; color?: string };
}

// === SceneScript ===

// CharacterHandle and LocationHandle are slugified prose-level identities (e.g. `harry_potter`,
// `privet_drive`). Beats reference these handles; the script-level maps below bind each handle
// to its registry asset id. This decouples the STORY ("Harry Potter says...") from the ASSET
// ("portrait file at reza_base.png"), so the same cast asset can play different roles across
// scenes without renaming the registry.
export type CharacterHandle = string;
export type LocationHandle = string;

export interface SceneCharacter {
  displayName: string; // The prose name, rendered in dialogue/labels (e.g. "Harry Potter").
  castId: CharacterId; // The registry asset whose portraits will be used (e.g. "reza").
}

export interface SceneBackgroundRef {
  displayName: string; // Title-cased locationName (e.g. "Privet Drive").
  backgroundId: BackgroundId; // The registry asset whose file will be drawn.
}

export interface SceneScript {
  version: '1.0';
  sceneId: string;
  registryId: string;
  registryVersion: string;
  metadata: {
    title?: string;
    estimatedDuration?: number;
    directorNotes?: string[];
  };
  // Story-level character roster: maps a CharacterHandle (used in beat.char/beat.speaker)
  // to its prose displayName and the cast asset that paints it.
  characters: Record<CharacterHandle, SceneCharacter>;
  // Story-level location roster: maps a LocationHandle (used in beat.bg) to its
  // human-readable displayName and the background asset that paints it.
  backgrounds: Record<LocationHandle, SceneBackgroundRef>;
  beats: Beat[];
  unresolved: UnresolvedRequest[];
}

export type Beat =
  | SceneBeat
  | EnterBeat
  | ExitBeat
  | PortraitBeat
  | SayBeat
  | SfxBeat
  | MusicBeat
  | HoldBeat
  | EffectBeat;

interface BeatCommon {
  id: string;
}

export interface SceneBeat extends BeatCommon {
  op: 'scene';
  bg: LocationHandle; // Key into SceneScript.backgrounds (e.g. "privet_drive"), not a registry id.
  variant?: string;
  transition?: Transition;
}

export interface EnterBeat extends BeatCommon {
  op: 'enter';
  char: CharacterHandle; // Key into SceneScript.characters (e.g. "harry_potter").
  portrait: PortraitId;
  slot: Slot;
  transition?: Transition;
}

export interface ExitBeat extends BeatCommon {
  op: 'exit';
  char: CharacterHandle;
  transition?: Transition;
}

export interface PortraitBeat extends BeatCommon {
  op: 'portrait';
  char: CharacterHandle;
  portrait: PortraitId;
  transition?: Transition;
}

export interface SayBeat extends BeatCommon {
  op: 'say';
  speaker: CharacterHandle | null;
  text: string;
  style?: 'dialogue' | 'narration' | 'thought' | 'overlay';
  delivery?: DeliveryId;
  emphasis?: { phrase: string; cue: EmphasisCue }[];
  voiced?: boolean;
}

export interface SfxBeat extends BeatCommon {
  op: 'sfx';
  sound: SfxId;
  volume?: number;
  layer?: 'foreground' | 'ambient';
}

export interface MusicBeat extends BeatCommon {
  op: 'music';
  track: MusicId | null;
  fadeIn?: number;
  fadeOut?: number;
  volume?: number;
}

export interface HoldBeat extends BeatCommon {
  op: 'hold';
  duration: HoldDuration | number;
}

export interface EffectBeat extends BeatCommon {
  op: 'effect';
  kind: EffectKind;
  duration?: number;
  intensity?: 'light' | 'medium' | 'heavy';
  color?: 'white' | 'black';
}

export interface UnresolvedRequest {
  beatId: string;
  type: 'portrait' | 'background' | 'sfx' | 'music';
  requested: string;
  fallback: string;
  reason: string;
}
