import fs from 'fs';
import path from 'path';
import type { WritersRoomEvent } from '@/lib/writers-room';

function getFilePath(sceneId: string): string {
  return path.join(process.cwd(), 'public', 'data', 'scenes', sceneId + '-events.jsonl');
}

export function emitSceneEvent(sceneId: string, event: WritersRoomEvent): void {
  const filePath = getFilePath(sceneId);
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.appendFileSync(filePath, JSON.stringify(event) + '\n');
}

export function readSceneEvents(sceneId: string): WritersRoomEvent[] {
  const filePath = getFilePath(sceneId);

  if (!fs.existsSync(filePath)) {
    return [];
  }

  const raw = fs.readFileSync(filePath, 'utf-8');
  const lines = raw.split('\n').filter((line) => line.trim() !== '');

  const events: WritersRoomEvent[] = [];
  for (const line of lines) {
    try {
      events.push(JSON.parse(line) as WritersRoomEvent);
    } catch (err) {
      console.error(`[scene-events] Failed to parse line: ${line}`, err);
    }
  }

  return events;
}
