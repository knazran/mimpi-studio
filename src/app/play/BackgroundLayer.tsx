'use client';
import { useEffect, useState } from 'react';
import type { Transition } from '@/lib/types/scene-script';

function fadeDuration(t: Transition): number {
  if (t === 'slow_fade') return 1200;
  if (t === 'fade' || t === 'crossfade' || t === 'slide') return 600;
  return 0; // cut
}

export default function BackgroundLayer({
  src,
  transition,
}: {
  src: string;
  transition: Transition;
}) {
  const [displayed, setDisplayed] = useState(src);
  const [fading, setFading] = useState(false);

  useEffect(() => {
    if (src === displayed) return;
    const dur = fadeDuration(transition);
    if (dur === 0) {
      setDisplayed(src);
      return;
    }
    setFading(true);
    const id = setTimeout(() => {
      setDisplayed(src);
      setFading(false);
    }, dur);
    return () => clearTimeout(id);
  }, [src]); // eslint-disable-line react-hooks/exhaustive-deps

  const dur = fadeDuration(transition);

  return (
    <div className="absolute inset-0 overflow-hidden bg-black">
      {displayed && (
        <img
          src={displayed}
          alt=""
          className="w-full h-full object-cover select-none"
          draggable={false}
          style={{
            opacity: fading ? 0 : 1,
            transition: dur > 0 ? `opacity ${dur}ms ease-in-out` : undefined,
          }}
        />
      )}
      {/* Radial vignette — lifts characters off background */}
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background: 'radial-gradient(ellipse at center, transparent 40%, rgba(0,0,0,0.45) 100%)',
        }}
      />
      {/* Bottom darkening gradient — anchors the text box visually */}
      <div
        className="absolute inset-x-0 bottom-0 h-2/5 pointer-events-none"
        style={{
          background: 'linear-gradient(to top, rgba(0,0,0,0.65), transparent)',
        }}
      />
    </div>
  );
}
