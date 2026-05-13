"use client";

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import type { PendingAction, WritersRoomAgent, WritersRoomEvent } from '@/lib/writers-room';
import type { SceneScript } from '@/lib/types/scene-script';

type ActionsParams = {
  sceneId: string | null;
  inflightActions: React.MutableRefObject<Set<string>>;
  setEvents: React.Dispatch<React.SetStateAction<WritersRoomEvent[]>>;
  setScript: React.Dispatch<React.SetStateAction<SceneScript | null>>;
};

export function useWritersRoomActions({
  sceneId,
  inflightActions,
  setEvents,
  setScript,
}: ActionsParams) {
  const [isRestarting, setIsRestarting] = useState(false);
  const router = useRouter();

  // Resolves a SPECIFIC pending action — callers pass the action so multiple cards
  // in the queue can be resolved independently (parallel-resolve UX).
  const resolveAction = (
    agent: WritersRoomAgent,
    action: PendingAction,
    resolution: string,
    selectedId?: string,
  ) => {
    if (inflightActions.current.has(action.id)) return;
    inflightActions.current.add(action.id);

    const currentSceneId = sceneId ?? sessionStorage.getItem('mimpi-scene-id') ?? undefined;
    const runId = sessionStorage.getItem('mimpi-run-id') ?? undefined;

    // When the user picked an existing asset, override the prose-derived id with their pick.
    const castId =
      action.kind === 'cast-selection' && selectedId ? selectedId : action.castId;
    const backgroundId =
      action.kind === 'background-selection' && selectedId ? selectedId : undefined;

    fetch(`/api/agents/${agent.id}/resolve`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: action.title,
        resolution,
        sceneId: currentSceneId,
        runId,
        kind: action.kind,
        actionId: action.id,
        castId,
        backgroundId,
        characterName: action.characterName,
        characterVisualDescription: action.characterVisualDescription,
        characterCanonicalDescription: action.characterCanonicalDescription,
        requiredEmotion: action.requiredEmotion,
        locationName: action.locationName,
        backgroundDescription: action.backgroundDescription,
        backgroundTimeOfDay: action.backgroundTimeOfDay,
        backgroundShotFraming: action.backgroundShotFraming,
      }),
    }).catch((err) => console.error('resolve failed:', err));
  };

  const restartWorkflow = async () => {
    const prose = sessionStorage.getItem('mimpi-prose');
    if (!prose) return;
    if (!window.confirm('Restart the writing process with the same prompt? All current progress will be lost.')) return;

    setIsRestarting(true);
    try {
      const res = await fetch('/api/workflow/visual-novel-director', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prose }),
      });
      const { sceneId: newSceneId, runId: newRunId } = await res.json() as { sceneId: string; runId: string };
      sessionStorage.setItem('mimpi-run-id', newRunId);
      setEvents([]);
      setScript(null);
      router.push(`/writers-room?scene=${newSceneId}`);
    } catch (err) {
      console.error('Failed to restart workflow:', err);
    } finally {
      setIsRestarting(false);
    }
  };

  const playScene = async () => {
    if (!sceneId) return;
    const currentSceneId = sceneId;
    try {
      const res = await fetch(`/api/scenes/${currentSceneId}/data`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const { script, registry } = (await res.json()) as {
        script: unknown;
        registry: unknown;
      };
      sessionStorage.setItem('script', JSON.stringify(script));
      sessionStorage.setItem('registry', JSON.stringify(registry));
      sessionStorage.setItem('mimpi-scene-id', currentSceneId);
      router.push('/play');
    } catch (err) {
      console.error('Failed to load scene for playback:', err);
    }
  };

  return { resolveAction, restartWorkflow, playScene, isRestarting };
}
