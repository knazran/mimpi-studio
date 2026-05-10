import { NextRequest, NextResponse } from 'next/server';
import { castingDirectorAgent } from '@/mastra/agents/casting-director';
import { backgroundPhotographerAgent } from '@/mastra/agents/background-photographer';
import { sceneWriterAgent } from '@/mastra/agents/scene-writer';
import { actingDirectorAgent } from '@/mastra/agents/acting-director';
import type { Agent } from '@mastra/core/agent';

const agentMap: Record<string, Agent> = {
  casting: castingDirectorAgent,
  'bg-photo': backgroundPhotographerAgent,
  'scene-writer': sceneWriterAgent,
  'acting-dir': actingDirectorAgent,
};

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ agentId: string }> },
) {
  try {
    const { agentId } = await params;
    const agent = agentMap[agentId];

    if (!agent) {
      return NextResponse.json({ error: 'Agent not found' }, { status: 404 });
    }

    const body = await request.json() as { message: string };
    const { message } = body;

    if (!message || typeof message !== 'string') {
      return NextResponse.json({ error: 'message is required' }, { status: 400 });
    }

    const result = await agent.generate([{ role: 'user', content: message }]);

    return NextResponse.json({ agentId, response: result.text });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
