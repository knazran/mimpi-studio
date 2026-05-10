'use client';
import type { CSSProperties } from 'react';
import type { Slot } from '@/lib/types/scene-script';

export type SlotData = { src: string; characterId: string } | null;

const SLOT_STYLE: Record<'left' | 'center' | 'right', CSSProperties> = {
  left:   { bottom: 0, left: '1rem' },
  center: { bottom: 0, left: '50%', transform: 'translateX(-50%)' },
  right:  { bottom: 0, right: '1rem' },
};

function PortraitSlot({
  data,
  slot,
}: {
  data: SlotData;
  slot: 'left' | 'center' | 'right';
}) {
  if (!data) return null;
  return (
    // Outer div: positional anchor + optional scaleX(-1) mirror for left slot
    <div
      className="absolute"
      style={{
        ...SLOT_STYLE[slot],
        height: '85vh',
        // Mirror left portraits so they face center regardless of which side they're on
        transform: slot === 'left' ? 'scaleX(-1)' : SLOT_STYLE[slot].transform,
      }}
    >
      <img
        // Key change forces unmount → remount → replays portraitEnter animation
        key={`${slot}:${data.src}`}
        src={data.src}
        alt=""
        className="h-full w-auto object-bottom select-none"
        draggable={false}
        style={{
          animation: 'portraitEnter 0.35s cubic-bezier(0.16, 1, 0.3, 1) both',
          filter: 'drop-shadow(0 8px 32px rgba(0,0,0,0.7)) drop-shadow(0 2px 6px rgba(0,0,0,0.9))',
        }}
      />
    </div>
  );
}

export default function CharacterLayer({
  slots,
}: {
  slots: Record<Slot, SlotData>;
}) {
  return (
    <div className="absolute inset-0 pointer-events-none">
      <PortraitSlot data={slots.left}   slot="left"   />
      <PortraitSlot data={slots.center} slot="center" />
      <PortraitSlot data={slots.right}  slot="right"  />
      {/* far_left / far_right slots defined in schema but not rendered (spec gap) */}
    </div>
  );
}
