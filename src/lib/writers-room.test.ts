import { test } from "uvu";
import * as assert from "uvu/assert";
import {
  baselineWritersRoomAgents,
  reduceWritersRoomEvents,
} from "./writers-room";

test("maps missing asset events to an Art Desk attention request", () => {
  const state = reduceWritersRoomEvents(baselineWritersRoomAgents, [
    {
      type: "missing_asset_found",
      agentId: "art-desk",
      title: "Pick portrait?",
      description: "Maya needs a consistent portrait before rendering.",
      primaryActionLabel: "Generate portrait",
      secondaryActionLabel: "Use fallback",
    },
  ]);

  const artDesk = state.agents.find((agent) => agent.id === "art-desk");

  assert.ok(artDesk);
  assert.is(artDesk.state, "needs-attention");
  assert.is(artDesk.attentionLevel, "high");
  assert.is(artDesk.pendingAction?.title, "Pick portrait?");
  assert.is(state.feed.at(-1)?.message, "Art Desk needs input: Pick portrait?");
});

test("resolves a pending action and returns the agent to working state", () => {
  const state = reduceWritersRoomEvents(baselineWritersRoomAgents, [
    {
      type: "missing_asset_found",
      agentId: "art-desk",
      title: "Pick portrait?",
      description: "Maya needs a consistent portrait before rendering.",
      primaryActionLabel: "Generate portrait",
    },
    {
      type: "user_action_resolved",
      agentId: "art-desk",
      actionId: "art-desk-missing-asset",
      resolution: "Generate portrait",
    },
  ]);

  const artDesk = state.agents.find((agent) => agent.id === "art-desk");

  assert.ok(artDesk);
  assert.is(artDesk.state, "working");
  assert.is(artDesk.attentionLevel, "none");
  assert.is(artDesk.pendingAction, undefined);
  assert.is(state.feed.at(-1)?.message, "Art Desk resolved: Generate portrait");
});

test.run();
