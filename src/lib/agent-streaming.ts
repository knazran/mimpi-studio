import { emitSceneEvent } from '@/lib/scene-events';
import { withRetry } from '@/lib/retry';

export type GenerationResult = {
  toolName: string;
  assetId: string;
  filePath: string;
  message: string;
};

const GENERATION_TOOL_NAMES = [
  'generate-base-portrait',
  'generate-portrait-variant',
  'generate-background',
];

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function streamAgentWithLogging(
  agent: any,
  message: string,
  sceneId: string,
  agentId: string,
  onGenerationResult?: (result: GenerationResult) => void,
): Promise<string> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const output = await withRetry<any>(
    () => agent.stream(message),
    { attempts: 3, baseDelayMs: 1000, label: `agent:${agentId}` },
  );
  let fullText = '';
  let chunkBuffer = '';
  let lastFlush = Date.now();

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const reader = (output.fullStream as ReadableStream<any>).getReader();
  try {
    while (true) {
      const { done, value: chunk } = await reader.read();
      if (done) break;
      if (!chunk) continue;

      if (chunk.type === 'text-delta') {
        const text: string = chunk.payload?.text ?? '';
        fullText += text;
        chunkBuffer += text;
        if (Date.now() - lastFlush >= 200) {
          emitSceneEvent(sceneId, { type: 'agent_log_chunk', agentId, chunk: chunkBuffer });
          chunkBuffer = '';
          lastFlush = Date.now();
        }
      } else if (chunk.type === 'tool-call') {
        const { toolName, args } = chunk.payload ?? {};
        emitSceneEvent(sceneId, {
          type: 'agent_tool_call',
          agentId,
          toolName: toolName ?? 'unknown',
          input: JSON.stringify(args ?? {}).slice(0, 500),
        });
      } else if (chunk.type === 'tool-result') {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const { toolName, result } = chunk.payload ?? {} as any;
        emitSceneEvent(sceneId, {
          type: 'agent_tool_result',
          agentId,
          toolName: toolName ?? 'unknown',
          result: JSON.stringify(result ?? {}).slice(0, 500),
        });
        if (onGenerationResult && GENERATION_TOOL_NAMES.includes(toolName)) {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const r = result as any;
          const asset = r?.portrait ?? r?.background;
          if (asset) {
            onGenerationResult({
              toolName: toolName ?? 'unknown',
              assetId: asset.id ?? '',
              filePath: asset.file ?? '',
              message: r.message ?? `Generated ${asset.id ?? 'asset'}`,
            });
          }
        }
      }
    }
  } finally {
    reader.releaseLock();
  }

  if (chunkBuffer.length > 0) {
    emitSceneEvent(sceneId, { type: 'agent_log_chunk', agentId, chunk: chunkBuffer });
  }
  emitSceneEvent(sceneId, { type: 'agent_output_complete', agentId, output: fullText });

  return fullText;
}
