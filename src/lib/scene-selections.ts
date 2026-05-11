import fs from 'fs';
import path from 'path';

export type CastSelection = { proseName: string; castId: string };

export type SceneSelections = {
  selectedCasts: CastSelection[];
  selectedBackgroundId: string | null;
};

function selectionsPath(sceneId: string): string {
  return path.join(process.cwd(), 'public', 'data', 'scenes', `${sceneId}.selections.json`);
}

export function readSelections(sceneId: string): SceneSelections {
  const file = selectionsPath(sceneId);
  if (!fs.existsSync(file)) {
    return { selectedCasts: [], selectedBackgroundId: null };
  }
  try {
    const raw = fs.readFileSync(file, 'utf-8');
    const parsed = JSON.parse(raw) as Partial<SceneSelections>;
    return {
      selectedCasts: Array.isArray(parsed.selectedCasts) ? parsed.selectedCasts : [],
      selectedBackgroundId: parsed.selectedBackgroundId ?? null,
    };
  } catch {
    return { selectedCasts: [], selectedBackgroundId: null };
  }
}

function writeSelections(sceneId: string, selections: SceneSelections): void {
  const file = selectionsPath(sceneId);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(selections, null, 2), 'utf-8');
}

export function appendCastSelection(sceneId: string, selection: CastSelection): void {
  const current = readSelections(sceneId);
  const filtered = current.selectedCasts.filter(
    (c) => c.proseName.toLowerCase() !== selection.proseName.toLowerCase(),
  );
  filtered.push(selection);
  writeSelections(sceneId, { ...current, selectedCasts: filtered });
}

export function setBackgroundSelection(sceneId: string, backgroundId: string): void {
  const current = readSelections(sceneId);
  writeSelections(sceneId, { ...current, selectedBackgroundId: backgroundId });
}
