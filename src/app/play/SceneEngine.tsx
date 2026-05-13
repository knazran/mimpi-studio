'use client';
import { useCallback, useEffect, useReducer, useRef } from 'react';
import type { Beat, Registry, Slot, Transition } from '@/lib/types/scene-script';
import type { SceneScript } from '@/lib/types/scene-script';
import BackgroundLayer from './BackgroundLayer';
import CharacterLayer, { type SlotData } from './CharacterLayer';
import TextBox, { type TextBoxHandle } from './TextBox';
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
  | { type: 'AUTO_ADVANCE'; beats: Beat[]; registry: Registry; script: SceneScript }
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
      return applyBeat(state, action.beats[nextIndex], action.registry, action.script, nextIndex);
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
  script: SceneScript,
  nextIndex: number,
): EngineState {
  const base = { ...state, beatIndex: nextIndex };

  // Beats reference HANDLES (e.g. "harry_potter"); script.characters / script.backgrounds
  // bind those handles to registry asset ids. Resolve through the script-level map first,
  // then fall back to the asset registry for the actual file/portrait/displayName.
  const characters = script.characters ?? {};
  const backgrounds = script.backgrounds ?? {};

  switch (beat.op) {
    case 'scene': {
      const bgRef = backgrounds[beat.bg];
      if (!bgRef) {
        console.error(`[SceneEngine] Unknown background handle: ${beat.bg}`);
        return { ...base, bgSrc: '', bgTransition: beat.transition ?? 'cut', textBox: null };
      }
      const bg = registry.backgrounds[bgRef.backgroundId];
      if (!bg) console.error(`[SceneEngine] Background asset not in registry: ${bgRef.backgroundId}`);
      return {
        ...base,
        bgSrc: bg?.file ?? '',
        bgTransition: beat.transition ?? 'cut',
        textBox: null,
      };
    }

    case 'enter': {
      const charRef = characters[beat.char];
      if (!charRef) { console.error(`[SceneEngine] Unknown character handle: ${beat.char}`); return base; }
      const cast = registry.characters[charRef.castId];
      if (!cast) { console.error(`[SceneEngine] Cast asset not in registry: ${charRef.castId}`); return base; }
      const portrait = cast.portraits[beat.portrait];
      if (!portrait) { console.error(`[SceneEngine] Unknown portrait: ${charRef.castId}/${beat.portrait}`); return base; }

      let slot: Slot = beat.slot;
      if (slot === 'center') {
        if (!base.slots.left) slot = 'left';
        else if (!base.slots.right) slot = 'right';
      }

      // characterId stores the handle so exit/portrait beats can match by handle.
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
      const charRef = characters[beat.char];
      const cast = charRef ? registry.characters[charRef.castId] : undefined;
      const portrait = cast?.portraits[beat.portrait];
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
      // The textbox label is the prose displayName ("Harry Potter"), NOT the cast name ("Reza").
      const speakerName = isNarrator
        ? null
        : (characters[beat.speaker!]?.displayName ?? beat.speaker!);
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
  onEnd,
}: {
  script: SceneScript;
  registry: Registry;
  onEnd?: () => void;
}) {
  const { beats } = script;
  const [state, dispatch] = useReducer(engineReducer, initialState);
  const textBoxRef = useRef<TextBoxHandle>(null);
  const {
    beatIndex, bgSrc, bgTransition, slots, textBox,
    waitingForClick, done, activeEffect,
  } = state;

  // Notify parent when scene finishes
  useEffect(() => {
    if (done) onEnd?.();
  }, [done, onEnd]);

  // Auto-advance loop — fires after every state change
  useEffect(() => {
    if (waitingForClick || done) return;

    const nextBeat = beats[beatIndex + 1];
    const delay = nextBeat?.op === 'scene' ? sceneDelay(nextBeat.transition) : 0;

    const id = setTimeout(
      () => dispatch({ type: 'AUTO_ADVANCE', beats, registry, script }),
      delay,
    );
    return () => clearTimeout(id);
  }, [beatIndex, waitingForClick, done, beats, registry, script]);

  // Click / Space advances gated beats (skip-then-advance: first input reveals text, second advances)
  const handleInput = useCallback(() => {
    if (!waitingForClick) return;
    if (textBox && textBoxRef.current && !textBoxRef.current.isDone) {
      textBoxRef.current.skipToEnd();
      return;
    }
    dispatch({ type: 'CLEAR_GATE' });
  }, [waitingForClick, textBox]);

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
        <TextBox ref={textBoxRef} speaker={textBox.speaker} text={textBox.text} italic={textBox.italic} />
      )}
      <EffectLayer
        activeEffect={activeEffect}
        onEffectComplete={() => dispatch({ type: 'CLEAR_EFFECT' })}
      />
    </div>
  );
}
