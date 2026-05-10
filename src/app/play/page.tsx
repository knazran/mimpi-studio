'use client';
import { useEffect, useState } from 'react';
import SceneEngine from './SceneEngine';
import { sampleScript, sampleRegistry } from '@/lib/schema/fixtures';
import type { SceneScript, Registry } from '@/lib/types/scene-script';

type Phase = 'loading' | 'start' | 'playing';

export default function PlayPage() {
  const [script, setScript]     = useState<SceneScript | null>(null);
  const [registry, setRegistry] = useState<Registry | null>(null);
  const [phase, setPhase]       = useState<Phase>('loading');

  // Read script + registry from sessionStorage; fall back to sample fixtures
  useEffect(() => {
    let parsedScript: SceneScript = sampleScript;
    let parsedRegistry: Registry  = sampleRegistry;

    try {
      const rawScript   = sessionStorage.getItem('script');
      const rawRegistry = sessionStorage.getItem('registry');
      if (rawScript)   parsedScript   = JSON.parse(rawScript)   as SceneScript;
      if (rawRegistry) parsedRegistry = JSON.parse(rawRegistry) as Registry;
    } catch {
      // fall back to samples
    }

    setScript(parsedScript);
    setRegistry(parsedRegistry);
    setPhase('start');
  }, []);

  // Space key on start screen begins playback
  useEffect(() => {
    if (phase !== 'start') return;
    const handler = (e: KeyboardEvent) => {
      if (e.code === 'Space') { e.preventDefault(); setPhase('playing'); }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [phase]);

  if (phase === 'loading' || !script || !registry) {
    return (
      <div className="flex h-screen items-center justify-center bg-black">
        <p className="text-white/50 text-sm tracking-widest uppercase animate-pulse">
          Loading scene…
        </p>
      </div>
    );
  }

  if (phase === 'start') {
    return (
      <div
        className="flex h-screen flex-col items-center justify-center gap-6 bg-black cursor-pointer select-none"
        onClick={() => setPhase('playing')}
      >
        {script.metadata.title && (
          <h1 className="text-3xl font-semibold text-white tracking-wide">
            {script.metadata.title}
          </h1>
        )}
        <p className="text-white/50 text-sm tracking-widest uppercase animate-pulse">
          Click anywhere to begin
        </p>
        <a
          href="/"
          className="absolute bottom-6 left-6 text-white/30 text-xs hover:text-white/60 transition-colors"
          onClick={(e) => e.stopPropagation()}
        >
          ← Back to studio
        </a>
      </div>
    );
  }

  return (
    <div className="h-screen w-screen overflow-hidden bg-black">
      <SceneEngine script={script} registry={registry} />
    </div>
  );
}
