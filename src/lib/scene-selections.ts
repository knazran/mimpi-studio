import fs from 'fs';
import path from 'path';

export type CastSelection = { proseName: string; castId: string };
export type BackgroundSelection = { locationName: string; backgroundId: string };

export type SceneSelections = {
  selectedCasts: CastSelection[];
  selectedBackgroundIds: BackgroundSelection[];
};

type LegacySelections = {
  selectedCasts?: CastSelection[];
  selectedBackgroundIds?: BackgroundSelection[];
  selectedBackgroundId?: string | null;
};

function selectionsPath(sceneId: string): string {
  return path.join(process.cwd(), 'public', 'data', 'scenes', `${sceneId}.selections.json`);
}

export function readSelections(sceneId: string): SceneSelections {
  const file = selectionsPath(sceneId);
  if (!fs.existsSync(file)) {
    return { selectedCasts: [], selectedBackgroundIds: [] };
  }
  try {
    const raw = fs.readFileSync(file, 'utf-8');
    const parsed = JSON.parse(raw) as LegacySelections;

    const selectedCasts = Array.isArray(parsed.selectedCasts) ? parsed.selectedCasts : [];

    if (Array.isArray(parsed.selectedBackgroundIds)) {
      return { selectedCasts, selectedBackgroundIds: parsed.selectedBackgroundIds };
    }

    // Back-compat: lift a legacy single id into the new array shape so old in-flight
    // scenes keep working until the next save rewrites them.
    if (parsed.selectedBackgroundId) {
      return {
        selectedCasts,
        selectedBackgroundIds: [{ locationName: 'scene', backgroundId: parsed.selectedBackgroundId }],
      };
    }

    return { selectedCasts, selectedBackgroundIds: [] };
  } catch {
    return { selectedCasts: [], selectedBackgroundIds: [] };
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

export function appendBackgroundSelection(sceneId: string, selection: BackgroundSelection): void {
  const current = readSelections(sceneId);
  // Replace any prior entry for the same locationName (last write wins), preserving order.
  const key = selection.locationName.toLowerCase();
  const filtered = current.selectedBackgroundIds.filter(
    (b) => b.locationName.toLowerCase() !== key,
  );
  filtered.push(selection);
  writeSelections(sceneId, { ...current, selectedBackgroundIds: filtered });
}
