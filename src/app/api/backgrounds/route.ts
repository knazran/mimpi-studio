import { readRegistry } from '@/lib/registry';
import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

export async function GET() {
  const registry = readRegistry();
  return NextResponse.json({ backgrounds: registry.backgrounds });
}
