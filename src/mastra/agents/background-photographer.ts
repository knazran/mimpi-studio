import { openai } from "@ai-sdk/openai";
import { Agent } from "@mastra/core/agent";
import { lookupBackgroundTool } from "@/mastra/tools/registry-tools";
import { generateBackgroundTool } from "@/mastra/tools/asset-generation";

export const backgroundPhotographerAgent = new Agent({
  id: "bg-photo",
  name: "Background Photographer",
  model: openai("gpt-4o"),
  instructions: `You are the Background Photographer for a visual novel studio.
Given a setting and mood, find the best matching background in the registry.
Use lookup-background with relevant tags. If no match, report it clearly.
Use generate-background when directed to create a new background.`,
  tools: {
    "lookup-background": lookupBackgroundTool,
    "generate-background": generateBackgroundTool,
  },
});
