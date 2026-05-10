'use client';
import { useCallback, useEffect, useReducer } from 'react';
import type { Beat, Registry, Slot, Transition } from '@/lib/types/scene-script';
import type { SceneScript } from '@/lib/types/scene-script';
import BackgroundLayer from './BackgroundLayer';
import CharacterLayer, { type SlotData } from './CharacterLayer';
import TextBox from './TextBox';
import EffectLayer, { type ActiveEffect } from './EffectLayer';

// ── State ─────────────────────────────────────────────────────────────────────

export type EngineState = {
  beatIndex: number;
  bgSrc: string;
  bgTransition: Transition;
  slots: Record<Slot, SlotData>;
  textBox: { speaker: string | null; text: string; italic: boolean } | null;
  waitingForClick: boolean;
  done: boolean;
  activeEffect: ActiveEffect | null;
};

export const initialState: EngineState = {
  beatIndex: -1,
  bgSrc: '',
  bgTransition: 'cut',
  slots: { left: null, center: null, right: null, far_left: null, far_right: null },
  textBox: null,
  waitingForClick: false,
  done: false,
  activeEffect: null,
};

// ── Actions ───────────────────────────────────────────────────────────────────

type Action =
  | { type: 'AUTO_ADVANCE'; beats: Beat[]; registry: Registry }
  | { type: 'CLEAR_GATE' }
  | { type: 'CLEAR_EFFECT' };

// ── Reducer (exported for unit testing) ──────────────────────────────────────

export function engineReducer(state: EngineState, action: Action): EngineState {
  if (state.done) return state;

  switch (action.type) {
    case 'AUTO_ADVANCE': {
      if (state.waitingForClick) return state;
      const nextIndex = state.beatIndex + 1;
      if (nextIndex >= action.beats.length) return { ...state, done: true };
      return applyBeat(state, action.beats[nextIndex], action.registry, nextIndex);
    }
    case 'CLEAR_GATE':
      return { ...state, waitingForClick: false };
    case 'CLEAR_EFFECT':
      return { ...state, activeEffect: null };
    default:
      return state;
  }
}

function applyBeat(
  state: EngineState,
  beat: Beat,
  registry: Registry,
  nextIndex: number,
): EngineState {
  const base = { ...state, beatIndex: nextIndex };

  switch (beat.op) {
    case 'scene': {
      const bg = registry.backgrounds[beat.bg];
      if (!bg) console.error(`[SceneEngine] Unknown background: ${beat.bg}`);
      return {
        ...base,
        bgSrc: bg?.file ?? '',
        bgTransition: beat.transition ?? 'cut',
        textBox: null,
      };
    }

    case 'enter': {
      const char = registry.characters[beat.char];
      if (!char) { console.error(`[SceneEngine] Unknown character: ${beat.char}`); return base; }
      const portrait = char.portraits[beat.portrait];
      if (!portrait) { console.error(`[SceneEngine] Unknown portrait: ${beat.char}/${beat.portrait}`); return base; }

      let slot: Slot = beat.slot;
      if (slot === 'center') {
        if (!base.slots.left) slot = 'left';
        else if (!base.slots.right) slot = 'right';
      }

      return { ...base, slots: { ...base.slots, [slot]: { src: portrait.file, characterId: beat.char } } };
    }

    case 'exit': {
      const slots = { ...base.slots } as Record<Slot, SlotData>;
      for (const key of Object.keys(slots) as Slot[]) {
        if (slots[key]?.characterId === beat.char) slots[key] = null;
      }
      return { ...base, slots };
    }

    case 'portrait': {
      const char = registry.characters[beat.char];
      const portrait = char?.portraits[beat.portrait];
      if (!portrait) { console.error(`[SceneEngine] Unknown portrait: ${beat.char}/${beat.portrait}`); return base; }
      const slots = { ...base.slots } as Record<Slot, SlotData>;
      for (const key of Object.keys(slots) as Slot[]) {
        if (slots[key]?.characterId === beat.char) {
          slots[key] = { src: portrait.file, characterId: beat.char };
        }
      }
      return { ...base, slots };
    }

    case 'say': {
      const isNarrator = !beat.speaker || beat.speaker === 'narrator';
      const speakerName = isNarrator
        ? null
        : (registry.characters[beat.speaker!]?.displayName ?? beat.speaker!);
      const delivery = beat.delivery ? registry.deliveries[beat.delivery] : null;
      const italic = isNarrator || (delivery?.textStyle?.italic ?? false);
      return {
        ...base,
        textBox: { speaker: speakerName, text: beat.text, italic },
        waitingForClick: true,
      };
    }

    case 'hold':
      return { ...base, textBox: null, waitingForClick: true };

    case 'sfx':
    case 'music':
      return base;

    case 'effect':
      return {
        ...base,
        activeEffect: {
          kind: beat.kind,
          intensity: beat.intensity ?? 'medium',
          color: beat.color ?? 'black',
          duration: beat.duration,
        },
      };

    default:
      return base;
  }
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function sceneDelay(t?: string): number {
  if (t === 'slow_fade') return 1200;
  if (t === 'fade' || t === 'crossfade' || t === 'slide') return 600;
  return 50; // cut or undefined
}

const INTENSITY_MULT = { light: 0.6, medium: 1, heavy: 1.5 } as const;

// ── Component ─────────────────────────────────────────────────────────────────

export default function SceneEngine({
  script,
  registry,
}: {
  script: SceneScript;
  registry: Registry;
}) {
  const { beats } = script;
  const [state, dispatch] = useReducer(engineReducer, initialState);
  const {
    beatIndex, bgSrc, bgTransition, slots, textBox,
    waitingForClick, done, activeEffect,
  } = state;

  // Auto-advance loop — fires after every state change
  useEffect(() => {
    if (waitingForClick || done) return;
    if (beatIndex + 1 >= beats.length) return;

    const nextBeat = beats[beatIndex + 1];
    const delay = nextBeat.op === 'scene' ? sceneDelay(nextBeat.transition) : 0;

    const id = setTimeout(
      () => dispatch({ type: 'AUTO_ADVANCE', beats, registry }),
      delay,
    );
    return () => clearTimeout(id);
  }, [beatIndex, waitingForClick, done, beats, registry]);

  // Click / Space advances gated beats
  const handleInput = useCallback(() => {
    if (waitingForClick) dispatch({ type: 'CLEAR_GATE' });
  }, [waitingForClick]);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.code === 'Space') { e.preventDefault(); handleInput(); }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [handleInput]);

  // Shake: apply CSS var + class on engine root so entire scene displaces
  const isShake = activeEffect?.kind === 'shake';
  const shakeDuration = isShake
    ? `${Math.round(
        (activeEffect!.duration ?? 400) * INTENSITY_MULT[activeEffect!.intensity],
      )}ms`
    : undefined;

  return (
    <div
      className={`relative w-full h-full overflow-hidden cursor-pointer${isShake ? ' vn-effect-shake' : ''}`}
      style={shakeDuration ? ({ '--vn-effect-duration': shakeDuration } as React.CSSProperties) : undefined}
      onClick={handleInput}
    >
      <BackgroundLayer src={bgSrc} transition={bgTransition} />
      <CharacterLayer slots={slots} />
      {textBox && (
        <TextBox speaker={textBox.speaker} text={textBox.text} italic={textBox.italic} />
      )}
      <EffectLayer
        activeEffect={activeEffect}
        onEffectComplete={() => dispatch({ type: 'CLEAR_EFFECT' })}
      />
      {done && <EndOverlay />}
    </div>
  );
}

function EndOverlay() {
  return (
    <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/70">
      <p className="text-white text-2xl font-semibold tracking-wide">Scene complete</p>
      <a
        href="/"
        className="mt-4 text-white/60 text-sm underline hover:text-white/90 transition-colors"
        onClick={(e) => e.stopPropagation()}
      >
        ← Back to studio
      </a>
    </div>
  );
}
