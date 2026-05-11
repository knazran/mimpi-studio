import { NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';

export type SceneSummary = {
  sceneId: string;
  title: string;
  description: string | null;
  createdAt: number;
};

function extractMeta(data: unknown): { title: string; description: string | null } {
  if (typeof data !== 'object' || data === null) return { title: 'Untitled Scene', description: null };
  const d = data as Record<string, unknown>;

  // SceneScript shape: { metadata: { title, directorNotes } }
  if (d.metadata && typeof d.metadata === 'object') {
    const meta = d.metadata as Record<string, unknown>;
    const title = typeof meta.title === 'string' ? meta.title : 'Untitled Scene';
    const notes = Array.isArray(meta.directorNotes) ? meta.directorNotes : [];
    const description = typeof notes[0] === 'string' ? notes[0] : null;
    return { title, description };
  }

  return { title: 'Untitled Scene', description: null };
}

export async function GET() {
  const dir = path.join(process.cwd(), 'public', 'data', 'scenes');

  if (!fs.existsSync(dir)) {
    return NextResponse.json({ scenes: [] });
  }

  // Match only plain "sceneId.json" — exclude .meta.json, .selections.json, etc.
  const files = fs
    .readdirSync(dir)
    .filter((f) => /^[^.]+\.json$/.test(f));

  const scenes: SceneSummary[] = files.map((file) => {
    const sceneId = file.replace('.json', '');
    const filePath = path.join(dir, file);
    const stat = fs.statSync(filePath);

    try {
      const raw = fs.readFileSync(filePath, 'utf-8');
      const data = JSON.parse(raw) as unknown;
      const { title, description } = extractMeta(data);
      return { sceneId, title, description, createdAt: stat.mtimeMs };
    } catch {
      return { sceneId, title: sceneId, description: null, createdAt: stat.mtimeMs };
    }
  });

  scenes.sort((a, b) => b.createdAt - a.createdAt);

  return NextResponse.json({ scenes });
}
