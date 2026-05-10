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

  // Shape 1: { meta: { title, description } }
  if (d.meta && typeof d.meta === 'object') {
    const meta = d.meta as Record<string, unknown>;
    return {
      title: typeof meta.title === 'string' ? meta.title : 'Untitled Scene',
      description: typeof meta.description === 'string' ? meta.description : null,
    };
  }

  // Shape 2: { scene: { id } } or { sceneId }
  const id = typeof d.sceneId === 'string' ? d.sceneId : null;
  return { title: id ?? 'Untitled Scene', description: null };
}

export async function GET() {
  const dir = path.join(process.cwd(), 'public', 'data', 'scenes');

  if (!fs.existsSync(dir)) {
    return NextResponse.json({ scenes: [] });
  }

  const files = fs
    .readdirSync(dir)
    .filter((f) => f.endsWith('.json') && !f.includes('-events'));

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
