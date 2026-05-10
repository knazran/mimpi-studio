'use client';
import { useEffect } from 'react';
import type { EffectKind } from '@/lib/types/scene-script';

export type ActiveEffect = {
  kind: EffectKind;
  intensity: 'light' | 'medium' | 'heavy';
  color: 'white' | 'black';
  duration?: number;
};

const BASE_MS: Record<EffectKind, number> = {
  shake: 400, flash: 200, fade_out: 600, fade_in: 600, vignette: 800,
};

const MULT = { light: 0.6, medium: 1, heavy: 1.5 } as const;

function effectDuration(e: ActiveEffect): number {
  return Math.round((e.duration ?? BASE_MS[e.kind]) * MULT[e.intensity]);
}

export default function EffectLayer({
  activeEffect,
  onEffectComplete,
}: {
  activeEffect: ActiveEffect | null;
  onEffectComplete: () => void;
}) {
  useEffect(() => {
    if (!activeEffect) return;
    // fade_out intentionally never auto-clears — held until a fade_in beat arrives
    if (activeEffect.kind === 'fade_out') return;
    const id = setTimeout(onEffectComplete, effectDuration(activeEffect));
    return () => clearTimeout(id);
  }, [activeEffect, onEffectComplete]);

  if (!activeEffect) return null;
  const { kind, color } = activeEffect;

  // shake is handled by the engine root div — this layer renders nothing for it
  if (kind === 'shake') return null;

  const dur = `${effectDuration(activeEffect)}ms`;

  const animationName =
    kind === 'flash'    ? 'vn-flash'            :
    kind === 'fade_out' ? 'vn-fade-out-overlay' :
    kind === 'fade_in'  ? 'vn-fade-in-overlay'  : 'vn-vignette';

  return (
    <div
      className="absolute inset-0 pointer-events-none"
      style={{
        backgroundColor: kind !== 'vignette' ? color : undefined,
        animation: `${animationName} ${dur} ease-in-out forwards`,
      }}
    />
  );
}
