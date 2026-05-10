import { openai } from "@ai-sdk/openai";
import { Agent } from "@mastra/core/agent";
import { lookupPortraitTool } from "@/mastra/tools/registry-tools";
import { generatePortraitVariantTool } from "@/mastra/tools/asset-generation";

export const actingDirectorAgent = new Agent({
  id: "acting-dir",
  name: "Acting Director",
  model: openai("gpt-4o"),
  instructions: `You are the Acting Director for a visual novel studio.
Given a SceneScript and the current registry, check all portrait references.
For each UnresolvedRequest of type 'portrait', check if the portrait now exists.
For each EnterBeat and PortraitBeat, verify the portrait exists in the registry.
Use lookup-portrait to check. Use generate-portrait-variant when directed to create variants.
Report missing variants clearly so HITL can be triggered.`,
  tools: {
    "lookup-portrait": lookupPortraitTool,
    "generate-portrait-variant": generatePortraitVariantTool,
  },
});
