// Module-level map — persists across requests within the same Next.js process.
// Used to look up a suspended workflow run by runId so the resolve route can resume it.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const registry = new Map<string, any>();

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function storeWorkflowRun(runId: string, run: any): void {
  registry.set(runId, run);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function getWorkflowRun(runId: string): any {
  return registry.get(runId);
}
