export type AgentWorkflowState =
  | "idle"
  | "working"
  | "needs-attention"
  | "blocked"
  | "done"
  | "waiting"
  | "reviewing"
  | "retrying"
  | "generating";

export type AttentionLevel = "none" | "low" | "high" | "critical";

export type RoomId = "agent-studio";
export type ViewId = RoomId | "cast-list" | "background-list";

export type AgentRole =
  | "Director"
  | "Scene Writer"
  | "Casting"
  | "Acting Director"
  | "BG Photographer";

export type MockCastAsset = {
  id: string;
  characterName: string;
  accentColor: string;
  variants: string[];
  thumbnailUrl?: string;
};

export type MockBackgroundAsset = {
  id: string;
  name: string;
  color: string;
  tags: string[];
  thumbnailUrl?: string;
};

export type PendingAction = {
  id: string;
  agentId: string;
  severity: "info" | "warning" | "critical";
  title: string;
  description: string;
  primaryActionLabel: string;
  secondaryActionLabel?: string;
  evidence?: string;
  resolutionStatus: "open" | "resolved";
  kind?: "cast-selection" | "background-selection" | "variant-generation" | "simple";
  characterName?: string;
  characterVisualDescription?: string;
  characterCanonicalDescription?: string;
  availableCasts?: MockCastAsset[];
  locationName?: string;
  backgroundDescription?: string;
  backgroundTimeOfDay?: string;
  backgroundShotFraming?: string;
  availableBackgrounds?: MockBackgroundAsset[];
  requiredEmotion?: string;
  castId?: string;
};

export type LogEntry =
  | { kind: "chunk";           text: string;     timestamp: string }
  | { kind: "tool_call";       toolName: string; input: string;  timestamp: string }
  | { kind: "tool_result";     toolName: string; result: string; timestamp: string }
  | { kind: "output";          text: string;     timestamp: string }
  | { kind: "generated_asset"; filePath: string; message: string; timestamp: string };

export type WritersRoomAgent = {
  id: string;
  displayName: string;
  role: AgentRole;
  roomId: RoomId;
  state: AgentWorkflowState;
  message: string;
  attentionLevel: AttentionLevel;
  station: {
    label: string;
    x: number;
    y: number;
  };
  sprite: {
    initials: string;
    accent: string;
  };
  pendingAction?: PendingAction;
  pendingActionQueue: PendingAction[];
  lastUpdated: string;
  progressDetail?: string;
  eventTrail: string[];
  logEntries: LogEntry[];
};

export type WritersRoomFeedItem = {
  id: string;
  agentId: string;
  roomId: RoomId;
  message: string;
  timestamp: string;
};

export type WritersRoomState = {
  agents: WritersRoomAgent[];
  feed: WritersRoomFeedItem[];
  sceneCheckIssues?: string[];
};

export type WritersRoomEvent =
  | { type: "prose_received"; agentId: "director" }
  | { type: "characters_identified"; agentId: "director" }
  | { type: "parallel_agents_started" }
  | {
      type: "cast_missing";
      agentId: "casting";
      characterName: string;
      visualDescription: string;
      canonicalDescription: string;
    }
  | {
      type: "background_missing";
      agentId: "bg-photo";
      locationName: string;
      description: string;
      timeOfDay: string;
      shotFraming: string;
    }
  | {
      type: "variant_missing";
      agentId: "acting-dir";
      characterName: string;
      requiredEmotion: string;
      castId: string;
    }
  | { type: "scene_spec_produced"; agentId: "scene-writer" }
  | { type: "scene_check_passes"; agentId: "director" }
  | { type: "scene_check_issues"; agentId: "director"; issues: string[] }
  | { type: "render_complete"; agentId: "renderer" }
  | { type: "casting_complete"; agentId: "casting" }
  | { type: "background_complete"; agentId: "bg-photo" }
  | {
      type: "user_action_resolved";
      agentId: string;
      actionId?: string;
      resolution: string;
    }
  | { type: "agent_started";          agentId: string }
  | { type: "agent_log_chunk";       agentId: string; chunk: string }
  | { type: "agent_tool_call";       agentId: string; toolName: string; input: string }
  | { type: "agent_tool_result";     agentId: string; toolName: string; result: string }
  | { type: "agent_output_complete"; agentId: string; output: string }
  | { type: "asset_generated"; agentId: string; assetType: "portrait" | "background" | "portrait-variant"; assetId: string; filePath: string; message: string };

export const baselineWritersRoomAgents: WritersRoomAgent[] = [
  {
    id: "director",
    displayName: "Visual Novel Director",
    role: "Director",
    roomId: "agent-studio",
    state: "idle",
    message: "Ready to receive prose.",
    attentionLevel: "none",
    station: { label: "Director's Desk", x: 18, y: 32 },
    sprite: { initials: "D", accent: "#E8435A" },
    lastUpdated: "09:00",
    progressDetail: "Awaiting prose input",
    eventTrail: ["Standing by"],
    logEntries: [],
    pendingActionQueue: [],
  },
  {
    id: "casting",
    displayName: "Casting Director",
    role: "Casting",
    roomId: "agent-studio",
    state: "idle",
    message: "Ready to cast characters.",
    attentionLevel: "none",
    station: { label: "Casting Desk", x: 50, y: 32 },
    sprite: { initials: "CD", accent: "#F2C94C" },
    lastUpdated: "09:00",
    progressDetail: "Cast wall empty",
    eventTrail: ["Cast wall standing by"],
    logEntries: [],
    pendingActionQueue: [],
  },
  {
    id: "bg-photo",
    displayName: "BG Photographer",
    role: "BG Photographer",
    roomId: "agent-studio",
    state: "idle",
    message: "Ready to assign backgrounds.",
    attentionLevel: "none",
    station: { label: "BG Library", x: 82, y: 32 },
    sprite: { initials: "BP", accent: "#5C9BD6" },
    lastUpdated: "09:00",
    progressDetail: "Library indexed",
    eventTrail: ["BG library ready"],
    logEntries: [],
    pendingActionQueue: [],
  },
  {
    id: "scene-writer",
    displayName: "Scene Writer",
    role: "Scene Writer",
    roomId: "agent-studio",
    state: "idle",
    message: "Waiting for character cast before scripting.",
    attentionLevel: "none",
    station: { label: "Script Desk", x: 18, y: 68 },
    sprite: { initials: "SW", accent: "#2F80ED" },
    lastUpdated: "09:00",
    progressDetail: "Scene queue empty",
    eventTrail: ["Script desk ready"],
    logEntries: [],
    pendingActionQueue: [],
  },
  {
    id: "acting-dir",
    displayName: "Acting Director",
    role: "Acting Director",
    roomId: "agent-studio",
    state: "idle",
    message: "Waiting for cast to be finalized.",
    attentionLevel: "none",
    station: { label: "Acting Stage", x: 50, y: 68 },
    sprite: { initials: "AD", accent: "#00A676" },
    lastUpdated: "09:00",
    progressDetail: "Stage empty",
    eventTrail: ["Acting stage ready"],
    logEntries: [],
    pendingActionQueue: [],
  }
];

function makeTimestamp(minuteOffset: number): string {
  const now = new Date();
  const total = now.getHours() * 60 + now.getMinutes() + minuteOffset;
  const h = Math.floor(total / 60) % 24;
  const m = total % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

export function reduceWritersRoomEvents(
  initialAgents: WritersRoomAgent[],
  events: WritersRoomEvent[],
): WritersRoomState {
  const agents = initialAgents.map((agent) => ({
    ...agent,
    eventTrail: [...agent.eventTrail],
    logEntries: [...agent.logEntries],
    pendingAction: agent.pendingAction ? { ...agent.pendingAction } : undefined,
    pendingActionQueue: agent.pendingActionQueue.map((a) => ({ ...a })),
  }));
  const feed: WritersRoomFeedItem[] = [];
  let sceneCheckIssues: string[] | undefined = undefined;

  let offset = 0;

  events.forEach((event) => {
    const ts = makeTimestamp(offset++);

    if (event.type === "prose_received") {
      const agent = agents.find((a) => a.id === "director")!;
      agent.state = "working";
      agent.message = "Parsing prose — identifying characters, settings, and beats.";
      agent.progressDetail = "Prose received";
      agent.lastUpdated = ts;
      agent.eventTrail.push("Prose received");
      feed.push({ id: `prose_received-${ts}`, agentId: "director", roomId: "agent-studio", message: "Director: Prose received — parsing story structure.", timestamp: ts });
      return;
    }

    if (event.type === "characters_identified") {
      const agent = agents.find((a) => a.id === "director")!;
      agent.message = "Characters identified — firing parallel agents.";
      agent.progressDetail = "Characters identified";
      agent.lastUpdated = ts;
      agent.eventTrail.push("Characters identified");
      feed.push({ id: `chars-${ts}`, agentId: "director", roomId: "agent-studio", message: "Director: Characters identified — dispatching parallel agents.", timestamp: ts });
      return;
    }

    if (event.type === "parallel_agents_started") {
      const casting = agents.find((a) => a.id === "casting")!;
      const bgPhoto = agents.find((a) => a.id === "bg-photo")!;
      const sceneWriter = agents.find((a) => a.id === "scene-writer")!;
      const actingDir = agents.find((a) => a.id === "acting-dir")!;

      casting.state = "working";
      casting.message = "Scanning cast library for character matches.";
      casting.progressDetail = "Searching cast wall";
      casting.lastUpdated = ts;
      casting.eventTrail.push("Cast scan started");

      bgPhoto.state = "working";
      bgPhoto.message = "Indexing background library for scene requirements.";
      bgPhoto.progressDetail = "Scanning BG library";
      bgPhoto.lastUpdated = ts;
      bgPhoto.eventTrail.push("BG scan started");

      sceneWriter.state = "waiting";
      sceneWriter.message = "Waiting for cast to be finalized before scripting.";
      sceneWriter.progressDetail = "Awaiting cast";
      sceneWriter.lastUpdated = ts;
      sceneWriter.eventTrail.push("Waiting on casting");

      actingDir.state = "waiting";
      actingDir.message = "Waiting for cast before directing variants.";
      actingDir.progressDetail = "Awaiting cast";
      actingDir.lastUpdated = ts;
      actingDir.eventTrail.push("Waiting on casting");

      feed.push({ id: `parallel-${ts}`, agentId: "director", roomId: "agent-studio", message: "Director: Parallel agents started.", timestamp: ts });
      return;
    }

    if (event.type === "cast_missing") {
      const agent = agents.find((a) => a.id === "casting")!;
      const castAction: PendingAction = {
        id: `casting-cast-missing-${event.characterName}`,
        agentId: "casting",
        severity: "warning",
        title: `Cast for ${event.characterName}`,
        description: `No existing cast matches "${event.characterName}". Pick from the library or generate a new one.`,
        primaryActionLabel: "Open Cast Picker ▶",
        secondaryActionLabel: "Skip character",
        evidence: event.visualDescription || `Character "${event.characterName}" was referenced in the prose but has no registry entry.`,
        resolutionStatus: "open",
        kind: "cast-selection",
        characterName: event.characterName,
        characterVisualDescription: event.visualDescription,
        characterCanonicalDescription: event.canonicalDescription,
      };
      // De-dupe: re-emitting the same cast_missing on resume shouldn't duplicate the card.
      if (!agent.pendingActionQueue.some((a) => a.id === castAction.id)) {
        agent.pendingActionQueue.push(castAction);
      }
      agent.pendingAction = agent.pendingActionQueue[0];
      agent.state = "needs-attention";
      agent.attentionLevel = "high";
      agent.progressDetail = `Cast missing (${agent.pendingActionQueue.length})`;
      agent.message = `${agent.pendingActionQueue.length} cast card(s) need attention.`;
      agent.lastUpdated = ts;
      agent.eventTrail.push(`Cast missing: ${event.characterName}`);
      feed.push({ id: `cast-missing-${ts}-${event.characterName}`, agentId: "casting", roomId: "agent-studio", message: `Casting: No cast found for ${event.characterName} — input needed.`, timestamp: ts });
      return;
    }

    if (event.type === "background_missing") {
      const agent = agents.find((a) => a.id === "bg-photo")!;
      const bgAction: PendingAction = {
        id: `bg-photo-bg-missing-${event.locationName}`,
        agentId: "bg-photo",
        severity: "warning",
        title: `Background — ${event.locationName}`,
        description: `No background is registered for "${event.locationName}" (${event.timeOfDay}, ${event.shotFraming}). Pick from the library or generate a new one.`,
        primaryActionLabel: "Open BG Picker ▶",
        secondaryActionLabel: "Use placeholder",
        evidence: event.description,
        resolutionStatus: "open",
        kind: "background-selection",
        locationName: event.locationName,
        backgroundDescription: event.description,
        backgroundTimeOfDay: event.timeOfDay,
        backgroundShotFraming: event.shotFraming,
      };
      if (!agent.pendingActionQueue.some((a) => a.id === bgAction.id)) {
        agent.pendingActionQueue.push(bgAction);
      }
      agent.pendingAction = agent.pendingActionQueue[0];
      agent.state = "needs-attention";
      agent.attentionLevel = "high";
      agent.progressDetail = `BG missing (${agent.pendingActionQueue.length})`;
      agent.message = `${agent.pendingActionQueue.length} background card(s) need attention.`;
      agent.lastUpdated = ts;
      agent.eventTrail.push(`BG missing: ${event.locationName}`);
      feed.push({ id: `bg-missing-${ts}-${event.locationName}`, agentId: "bg-photo", roomId: "agent-studio", message: `BG Photographer: No background for ${event.locationName} — input needed.`, timestamp: ts });
      return;
    }

    if (event.type === "variant_missing") {
      const agent = agents.find((a) => a.id === "acting-dir")!;
      agent.state = "needs-attention";
      agent.message = `Variant "${event.requiredEmotion}" needed for ${event.characterName}.`;
      agent.attentionLevel = "high";
      agent.progressDetail = "Variant missing";
      agent.lastUpdated = ts;
      agent.eventTrail.push(`Variant missing: ${event.characterName} (${event.requiredEmotion})`);
      const variantAction: PendingAction = {
        id: `acting-variant-${event.characterName}-${event.requiredEmotion}`,
        agentId: "acting-dir",
        severity: "warning",
        title: `${event.characterName} — ${event.requiredEmotion} variant`,
        description: `The scene requires ${event.characterName} in a "${event.requiredEmotion}" emotional state. This portrait variant doesn't exist yet.`,
        primaryActionLabel: "Generate Variant ▶",
        evidence: `Character: ${event.characterName} (${event.castId}). Required emotion: ${event.requiredEmotion}.`,
        resolutionStatus: "open",
        kind: "variant-generation",
        characterName: event.characterName,
        requiredEmotion: event.requiredEmotion,
        castId: event.castId,
      };
      if (!agent.pendingAction) {
        agent.pendingAction = variantAction;
      } else {
        agent.pendingActionQueue.push(variantAction);
      }
      feed.push({ id: `variant-${ts}`, agentId: "acting-dir", roomId: "agent-studio", message: `Acting Director: ${event.characterName} needs "${event.requiredEmotion}" variant.`, timestamp: ts });
      return;
    }

    if (event.type === "scene_spec_produced") {
      const agent = agents.find((a) => a.id === "scene-writer")!;
      agent.state = "done";
      agent.message = "Scene spec produced — all dialogue and cues written.";
      agent.attentionLevel = "none";
      agent.progressDetail = "Scene spec complete";
      agent.lastUpdated = ts;
      agent.eventTrail.push("Scene spec produced");
      feed.push({ id: `spec-${ts}`, agentId: "scene-writer", roomId: "agent-studio", message: "Scene Writer: Scene spec complete.", timestamp: ts });
      return;
    }

    if (event.type === "scene_check_passes") {
      const agent = agents.find((a) => a.id === "director")!;
      agent.state = "reviewing";
      agent.message = "Scene check passed — signing off.";
      agent.progressDetail = "Final review";
      agent.lastUpdated = ts;
      agent.eventTrail.push("Scene check passed");
      sceneCheckIssues = undefined;
      feed.push({ id: `check-${ts}`, agentId: "director", roomId: "agent-studio", message: "Director: Scene check passed — final review.", timestamp: ts });
      return;
    }

    if (event.type === "scene_check_issues") {
      const agent = agents.find((a) => a.id === "director")!;
      agent.state = "blocked";
      agent.message = `Scene check failed — ${event.issues.length} issue(s) found.`;
      agent.attentionLevel = "critical";
      agent.progressDetail = "Registry references broken";
      agent.lastUpdated = ts;
      agent.eventTrail.push(`Scene check failed: ${event.issues.length} issue(s)`);
      sceneCheckIssues = event.issues;
      feed.push({ id: `check-fail-${ts}`, agentId: "director", roomId: "agent-studio", message: `Director: Scene check failed — ${event.issues.length} registry issue(s) found.`, timestamp: ts });
      return;
    }

    if (event.type === "render_complete") {
      const director = agents.find((a) => a.id === "director")!;

      director.state = "done";
      director.message = "All systems green. Visual novel is ready.";
      director.attentionLevel = "none";
      director.progressDetail = "Project complete";
      director.lastUpdated = ts;
      director.eventTrail.push("Project signed off");

      feed.push({ id: `render-${ts}`, agentId: "director", roomId: "agent-studio", message: "Director: Visual novel is ready to preview.", timestamp: ts });
      return;
    }

    if (event.type === "casting_complete") {
      const agent = agents.find((a) => a.id === "casting")!;
      agent.state = "done";
      agent.message = "Cast confirmed — characters registered.";
      agent.attentionLevel = "none";
      agent.progressDetail = "Cast locked in";
      agent.lastUpdated = ts;
      agent.eventTrail.push("Cast confirmed");
      // Defensive: clear any stale cards left in the queue.
      agent.pendingActionQueue = [];
      agent.pendingAction = undefined;
      feed.push({ id: `casting-done-${ts}`, agentId: "casting", roomId: "agent-studio", message: "Casting Director: Cast confirmed.", timestamp: ts });
      return;
    }

    if (event.type === "background_complete") {
      const agent = agents.find((a) => a.id === "bg-photo")!;
      agent.state = "done";
      agent.message = "Background confirmed — scene environment locked in.";
      agent.attentionLevel = "none";
      agent.progressDetail = "BG locked in";
      agent.lastUpdated = ts;
      agent.eventTrail.push("Background confirmed");
      agent.pendingActionQueue = [];
      agent.pendingAction = undefined;
      feed.push({ id: `bg-done-${ts}`, agentId: "bg-photo", roomId: "agent-studio", message: "BG Photographer: Background confirmed.", timestamp: ts });
      return;
    }

    if (event.type === "user_action_resolved") {
      const agent = agents.find((a) => a.id === event.agentId);
      if (!agent) return;
      const isGenerating = event.resolution.startsWith("Generate");

      // Remove the resolved card from the queue. Out-of-order resolves are supported.
      if (event.actionId) {
        agent.pendingActionQueue = agent.pendingActionQueue.filter((a) => a.id !== event.actionId);
      } else {
        agent.pendingActionQueue.shift();
      }
      agent.pendingAction = agent.pendingActionQueue[0];

      const hasMoreCards = agent.pendingActionQueue.length > 0;
      if (hasMoreCards) {
        // Other cards still need attention. Keep the agent in needs-attention so the
        // remaining cards stay visually live in the panel.
        agent.state = "needs-attention";
        agent.message = `${agent.pendingActionQueue.length} card(s) still need attention.`;
        agent.progressDetail = `${agent.pendingActionQueue.length} pending`;
      } else {
        agent.state = isGenerating ? "generating" : "working";
        agent.message = isGenerating
          ? "Generating asset — this may take a minute."
          : `Continuing after "${event.resolution}".`;
        agent.attentionLevel = "none";
        agent.progressDetail = isGenerating ? "Generation in progress" : "Resuming workflow";
      }

      agent.lastUpdated = ts;
      agent.eventTrail.push(`Resolved: ${event.resolution}`);
      feed.push({
        id: `resolved-${ts}-${event.actionId ?? "x"}`,
        agentId: agent.id,
        roomId: agent.roomId,
        message: isGenerating ? `${agent.displayName}: generating asset.` : `${agent.displayName}: ${event.resolution}.`,
        timestamp: ts,
      });
      return;
    }

    if (event.type === "asset_generated") {
      const agent = agents.find((a) => a.id === event.agentId);
      if (!agent) return;
      agent.state = "done";
      agent.message = event.message;
      agent.attentionLevel = "none";
      agent.progressDetail = "Asset generated";
      agent.lastUpdated = ts;
      agent.eventTrail.push(`Generated: ${event.assetId}`);
      agent.logEntries.push({
        kind: "generated_asset",
        filePath: event.filePath,
        message: event.message,
        timestamp: ts,
      });
      feed.push({
        id: `asset-gen-${event.assetId}-${ts}`,
        agentId: agent.id,
        roomId: agent.roomId,
        message: `${agent.displayName}: ${event.message}`,
        timestamp: ts,
      });
      return;
    }

    if (event.type === "agent_started") {
      const agent = agents.find((a) => a.id === event.agentId);
      if (!agent) return;
      agent.state = "working";
      agent.message = "Working on it…";
      agent.lastUpdated = ts;
      agent.eventTrail.push("Started");
      return;
    }

    if (event.type === "agent_log_chunk") {
      const agent = agents.find((a) => a.id === event.agentId);
      if (!agent) return;
      if (agent.state === "waiting" || agent.state === "idle") {
        agent.state = "working";
        agent.message = "Processing...";
        agent.lastUpdated = ts;
      }
      const last = agent.logEntries[agent.logEntries.length - 1];
      if (last && last.kind === "chunk") {
        last.text += event.chunk;
      } else {
        agent.logEntries.push({ kind: "chunk", text: event.chunk, timestamp: ts });
      }
      return;
    }

    if (event.type === "agent_tool_call") {
      const agent = agents.find((a) => a.id === event.agentId);
      if (!agent) return;
      agent.logEntries.push({ kind: "tool_call", toolName: event.toolName, input: event.input, timestamp: ts });
      return;
    }

    if (event.type === "agent_tool_result") {
      const agent = agents.find((a) => a.id === event.agentId);
      if (!agent) return;
      agent.logEntries.push({ kind: "tool_result", toolName: event.toolName, result: event.result, timestamp: ts });
      return;
    }

    if (event.type === "agent_output_complete") {
      const agent = agents.find((a) => a.id === event.agentId);
      if (!agent) return;
      agent.logEntries = agent.logEntries.filter((e) => e.kind !== "chunk");
      agent.logEntries.push({ kind: "output", text: event.output, timestamp: ts });
      if (!agent.pendingAction && agent.state !== "done" && agent.state !== "reviewing") {
        agent.state = "done";
        agent.message = "Step complete.";
        agent.lastUpdated = ts;
        agent.eventTrail.push("Step complete");
        feed.push({ id: `done-${agent.id}-${ts}`, agentId: agent.id, roomId: agent.roomId, message: `${agent.displayName}: step complete.`, timestamp: ts });
      }
    }
  });

  return { agents, feed, sceneCheckIssues };
}
