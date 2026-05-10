import { test } from "uvu";
import * as assert from "uvu/assert";
import {
  baselineWritersRoomAgents,
  reduceWritersRoomEvents,
} from "./writers-room";

test("maps cast_missing event to a Casting Director attention request", () => {
  const state = reduceWritersRoomEvents(baselineWritersRoomAgents, [
    { type: "parallel_agents_started" },
    { type: "cast_missing", agentId: "casting", characterName: "Vivian" },
  ]);

  const casting = state.agents.find((agent) => agent.id === "casting");

  assert.ok(casting);
  assert.is(casting.state, "needs-attention");
  assert.is(casting.attentionLevel, "high");
  assert.is(casting.pendingAction?.kind, "cast-selection");
  assert.is(casting.pendingAction?.characterName, "Vivian");
});

test("resolves a pending action and returns the agent to working state", () => {
  const state = reduceWritersRoomEvents(baselineWritersRoomAgents, [
    { type: "parallel_agents_started" },
    { type: "cast_missing", agentId: "casting", characterName: "Vivian" },
    {
      type: "user_action_resolved",
      agentId: "casting",
      actionId: "casting-cast-missing-Vivian",
      resolution: "Selected: Vivian",
    },
  ]);

  const casting = state.agents.find((agent) => agent.id === "casting");

  assert.ok(casting);
  assert.is(casting.state, "working");
  assert.is(casting.attentionLevel, "none");
  assert.is(casting.pendingAction, undefined);
  assert.ok(state.feed.at(-1)?.message.includes("resolved"));
});

test.run();
