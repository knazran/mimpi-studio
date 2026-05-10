import { openai } from "@ai-sdk/openai";
import { Agent } from "@mastra/core/agent";

export const writersRoomAgent = new Agent({
  id: "writers-room-agent",
  name: "Writers Room Agent",
  model: openai("gpt-5.4-mini"),
  instructions:
    "You help users understand and resolve a human-in-the-loop writers room workflow. Keep answers focused on agent status, pending decisions, blockers, and next actions.",
});
