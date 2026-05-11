"use client";

import { useEffect, useRef, useState } from 'react';
import type { WritersRoomEvent } from '@/lib/writers-room';

export function useSceneStream(sceneId: string | null) {
  const [events, setEvents] = useState<WritersRoomEvent[]>([]);
  const inflightActions = useRef(new Set<string>());

  useEffect(() => {
    if (!sceneId) return;
    setEvents([]);
    inflightActions.current.clear();

    const es = new EventSource(`/api/scenes/${sceneId}/stream`);
    es.onmessage = (e) => {
      try {
        const event = JSON.parse(e.data) as WritersRoomEvent;
        setEvents((prev) => [...prev, event]);
      } catch {
        // Ignore malformed events
      }
    };
    es.onerror = () => {
      // Don't crash — SSE will auto-reconnect or we hit the timeout
    };
    return () => es.close();
  }, [sceneId]);

  return { events, setEvents, inflightActions };
}
