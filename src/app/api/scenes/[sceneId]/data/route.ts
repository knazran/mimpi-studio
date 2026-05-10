import { NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ sceneId: string }> },
) {
  const { sceneId } = await params;

  const scenePath    = path.join(process.cwd(), 'public', 'data', 'scenes', `${sceneId}.json`);
  const registryPath = path.join(process.cwd(), 'public', 'data', 'registry.json');

  if (!fs.existsSync(scenePath)) {
    return NextResponse.json({ error: 'Scene not found' }, { status: 404 });
  }

  const script   = JSON.parse(fs.readFileSync(scenePath, 'utf-8'));
  const registry = JSON.parse(fs.readFileSync(registryPath, 'utf-8'));

  return NextResponse.json({ script, registry });
}
