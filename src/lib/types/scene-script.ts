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
  bg: BackgroundId;
  variant?: string;
  transition?: Transition;
}

export interface EnterBeat extends BeatCommon {
  op: 'enter';
  char: CharacterId;
  portrait: PortraitId;
  slot: Slot;
  transition?: Transition;
}

export interface ExitBeat extends BeatCommon {
  op: 'exit';
  char: CharacterId;
  transition?: Transition;
}

export interface PortraitBeat extends BeatCommon {
  op: 'portrait';
  char: CharacterId;
  portrait: PortraitId;
  transition?: Transition;
}

export interface SayBeat extends BeatCommon {
  op: 'say';
  speaker: CharacterId | null;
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
