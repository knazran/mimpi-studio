import { openai } from "@ai-sdk/openai";
import { Agent } from "@mastra/core/agent";
import { getRegistryTool } from "@/mastra/tools/registry-tools";

export const sceneWriterAgent = new Agent({
  id: "scene-writer",
  name: "Scene Writer",
  model: openai("gpt-4o"),
  instructions: `You are the Scene Writer for a visual novel studio.
Given prose, a character list, setting, mood, and the current registry,
write a complete SceneScript following the SceneScript type.
Use character IDs and portrait IDs from the registry where they exist.
For any portrait or asset you reference that doesn't exist in the registry,
add it to the unresolved array with a reasonable fallback.
Character IDs are normalized display names (lowercase, e.g. "vivian", "marcus").
Portrait IDs follow the pattern: characterId_emotion (e.g. "vivian_happy", "marcus_base").
Use get-registry to get the current state before writing.`,
  tools: {
    "get-registry": getRegistryTool,
  },
});
