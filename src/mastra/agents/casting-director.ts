import { openai } from "@ai-sdk/openai";
import { Agent } from "@mastra/core/agent";
import {
  lookupCharacterTool,
  createCharacterTool,
} from "@/mastra/tools/registry-tools";
import { generateBasePortraitTool } from "@/mastra/tools/asset-generation";

export const castingDirectorAgent = new Agent({
  id: "casting",
  name: "Casting Director",
  model: openai("gpt-4o"),
  instructions: `You are the Casting Director for a visual novel studio.
Given a list of character names, check the registry for each one.
For characters not found, report them clearly so the director can handle HITL.
Use lookup-character to check each name. Use create-character and generate-base-portrait
when directed to create a new cast member.
Do NOT call create-character or generate-base-portrait on your own initiative. Only call them when the orchestrator explicitly instructs you to do so after human approval.`,
  tools: {
    "lookup-character": lookupCharacterTool,
    "create-character": createCharacterTool,
    "generate-base-portrait": generateBasePortraitTool,
  },
});
