'use client';
import { useEffect, useState } from 'react';
import SceneEngine from './SceneEngine';
import { sampleScript, sampleRegistry } from '@/lib/schema/fixtures';
import type { SceneScript, Registry } from '@/lib/types/scene-script';

type Phase = 'loading' | 'start' | 'playing' | 'ended';

export default function PlayPage() {
  const [script, setScript]       = useState<SceneScript | null>(null);
  const [registry, setRegistry]   = useState<Registry | null>(null);
  const [phase, setPhase]         = useState<Phase>('loading');
  const [replayKey, setReplayKey] = useState(0);
  const [writerSceneId, setWriterSceneId] = useState<string | null>(null);

  // Read script + registry (+ scene id for back-link) from sessionStorage; fall back to samples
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

    setWriterSceneId(sessionStorage.getItem('mimpi-scene-id'));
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
          <h1 className="font-prose text-3xl font-light text-white tracking-[0.15em] uppercase">
            {script.metadata.title}
          </h1>
        )}
        <p
          className="font-prose text-sm tracking-widest uppercase text-white/60"
          style={{ animation: 'vn-breathe 3s ease-in-out infinite' }}
        >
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

  if (phase === 'ended') {
    return (
      <div className="flex h-screen flex-col items-center justify-center gap-8 bg-black select-none">
        <div className="flex flex-col items-center gap-3">
          <p className="font-prose text-[11px] font-normal uppercase tracking-[0.3em] text-[#F0C040]/70">
            — Scene End —
          </p>
          {script.metadata.title && (
            <h1 className="font-prose text-2xl font-light uppercase tracking-[0.15em] text-white/90">
              {script.metadata.title}
            </h1>
          )}
        </div>

        <div className="flex flex-col items-center gap-4">
          <button
            type="button"
            className="vn-btn vn-btn--gold"
            onClick={() => { setReplayKey((k) => k + 1); setPhase('playing'); }}
          >
            Replay Scene
          </button>
          <a
            href={writerSceneId ? `/writers-room?scene=${writerSceneId}` : '/writers-room'}
            className="vn-btn text-center"
          >
            Back to Writers Room
          </a>
        </div>
      </div>
    );
  }

  return (
    <div className="h-screen w-screen overflow-hidden bg-black">
      <SceneEngine
        key={replayKey}
        script={script}
        registry={registry}
        onEnd={() => setPhase('ended')}
      />
    </div>
  );
}
