import { NextRequest, NextResponse } from 'next/server';
import { mastra } from '@/mastra';
import { storeWorkflowRun } from '@/lib/workflow-run-registry';

export async function POST(request: NextRequest) {
  try {
    const body = await request.json() as { prose: string; sceneId?: string };
    const { prose } = body;
    const sceneId = body.sceneId ?? `scene_${Date.now()}`;

    if (!prose || typeof prose !== 'string') {
      return NextResponse.json({ error: 'prose is required' }, { status: 400 });
    }

    const run = await mastra.getWorkflow('visualNovelDirectorWorkflow').createRun();
    const runId = run.runId;

    storeWorkflowRun(runId, run);

    // fire-and-forget — realtime strategy flushes each span immediately, no explicit flush needed
    run.startAsync({ inputData: { prose, sceneId } }).catch((err: unknown) => {
      console.error(`Workflow run ${runId} failed:`, err instanceof Error ? err.message : String(err));
    });

    return NextResponse.json({ sceneId, runId, status: 'started' });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
