import fs from 'fs';
import path from 'path';

export type CastSelection = { proseName: string; castId: string };
export type BackgroundSelection = { locationName: string; backgroundId: string };

export type SceneSelections = {
  // The expected* fields are the full lists the analyze step produced — the gap-set
  // source of truth that the resolve route consults to decide whether all gaps are
  // filled and the workflow should be resumed.
  expectedCasts: string[]; // prose names
  expectedBackgrounds: string[]; // location names
  selectedCasts: CastSelection[];
  selectedBackgroundIds: BackgroundSelection[];
};

type LegacySelections = {
  expectedCasts?: string[];
  expectedBackgrounds?: string[];
  selectedCasts?: CastSelection[];
  selectedBackgroundIds?: BackgroundSelection[];
  selectedBackgroundId?: string | null;
};

function selectionsPath(sceneId: string): string {
  return path.join(process.cwd(), 'public', 'data', 'scenes', `${sceneId}.selections.json`);
}

function emptySelections(): SceneSelections {
  return {
    expectedCasts: [],
    expectedBackgrounds: [],
    selectedCasts: [],
    selectedBackgroundIds: [],
  };
}

export function readSelections(sceneId: string): SceneSelections {
  const file = selectionsPath(sceneId);
  if (!fs.existsSync(file)) {
    return emptySelections();
  }
  try {
    const raw = fs.readFileSync(file, 'utf-8');
    const parsed = JSON.parse(raw) as LegacySelections;

    const expectedCasts = Array.isArray(parsed.expectedCasts) ? parsed.expectedCasts : [];
    const expectedBackgrounds = Array.isArray(parsed.expectedBackgrounds)
      ? parsed.expectedBackgrounds
      : [];
    const selectedCasts = Array.isArray(parsed.selectedCasts) ? parsed.selectedCasts : [];

    let selectedBackgroundIds: BackgroundSelection[];
    if (Array.isArray(parsed.selectedBackgroundIds)) {
      selectedBackgroundIds = parsed.selectedBackgroundIds;
    } else if (parsed.selectedBackgroundId) {
      // Back-compat: lift a legacy single id into the new array shape so old in-flight
      // scenes keep working until the next save rewrites them.
      selectedBackgroundIds = [
        { locationName: 'scene', backgroundId: parsed.selectedBackgroundId },
      ];
    } else {
      selectedBackgroundIds = [];
    }

    return { expectedCasts, expectedBackgrounds, selectedCasts, selectedBackgroundIds };
  } catch {
    return emptySelections();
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

export function setExpectedCasts(sceneId: string, names: string[]): void {
  const current = readSelections(sceneId);
  writeSelections(sceneId, { ...current, expectedCasts: names });
}

export function setExpectedBackgrounds(sceneId: string, locationNames: string[]): void {
  const current = readSelections(sceneId);
  writeSelections(sceneId, { ...current, expectedBackgrounds: locationNames });
}
