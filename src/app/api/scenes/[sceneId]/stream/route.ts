import type { NextRequest } from 'next/server';
import { readSceneEvents } from '@/lib/scene-events';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const POLL_INTERVAL_MS = 500;
const MAX_ITERATIONS = 600; // 5 minutes
const KEEPALIVE_EVERY = 30; // every 30 iterations = 15s

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ sceneId: string }> },
) {
  const { sceneId } = await params;

  const encoder = new TextEncoder();
  let intervalId: ReturnType<typeof setInterval> | null = null;

  const stream = new ReadableStream({
    start(controller) {
      // catch-up: send existing events immediately
      const existing = readSceneEvents(sceneId);
      for (const event of existing) {
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
      }
      let lastLineCount = existing.length;
      let iterations = 0;

      intervalId = setInterval(() => {
        // Stop if client disconnected
        if (request.signal.aborted) {
          if (intervalId) clearInterval(intervalId);
          controller.close();
          return;
        }

        iterations++;

        // Keepalive comment
        if (iterations % KEEPALIVE_EVERY === 0) {
          controller.enqueue(encoder.encode(': keepalive\n\n'));
        }

        // Read new events
        const events = readSceneEvents(sceneId);
        const newEvents = events.slice(lastLineCount);

        for (const event of newEvents) {
          controller.enqueue(
            encoder.encode(`data: ${JSON.stringify(event)}\n\n`),
          );
        }

        lastLineCount = events.length;

        // Stop after max iterations
        if (iterations >= MAX_ITERATIONS) {
          if (intervalId) clearInterval(intervalId);
          controller.close();
        }
      }, POLL_INTERVAL_MS);

      // Also stop if the client disconnects
      request.signal.addEventListener('abort', () => {
        if (intervalId) clearInterval(intervalId);
        controller.close();
      });
    },
    cancel() {
      if (intervalId) clearInterval(intervalId);
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
    },
  });
}
