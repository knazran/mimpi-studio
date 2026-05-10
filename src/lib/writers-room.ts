export type AgentWorkflowState =
  | "idle"
  | "working"
  | "needs-attention"
  | "blocked"
  | "done"
  | "waiting"
  | "reviewing"
  | "retrying";

export type AttentionLevel = "none" | "low" | "high" | "critical";

export type AgentRole =
  | "Writer"
  | "Casting"
  | "Art Desk"
  | "Script Doctor"
  | "Renderer";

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
};

export type WritersRoomAgent = {
  id: string;
  displayName: string;
  role: AgentRole;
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
  selected?: boolean;
  pendingAction?: PendingAction;
  lastUpdated: string;
  progressDetail?: string;
  eventTrail: string[];
};

export type WritersRoomFeedItem = {
  id: string;
  agentId: string;
  message: string;
  timestamp: string;
};

export type WritersRoomState = {
  agents: WritersRoomAgent[];
  feed: WritersRoomFeedItem[];
};

export type WritersRoomEvent =
  | {
      type: "source_input_received";
      agentId: "writer";
    }
  | {
      type: "outline_produced";
      agentId: "writer";
    }
  | {
      type: "character_matches_found";
      agentId: "casting";
    }
  | {
      type: "missing_asset_found" | "validation_failure" | "final_output_ready";
      agentId: string;
      title: string;
      description: string;
      primaryActionLabel: string;
      secondaryActionLabel?: string;
      evidence?: string;
      severity?: PendingAction["severity"];
    }
  | {
      type:
        | "asset_generation_starts"
        | "asset_generation_completes"
        | "validation_starts"
        | "validation_passes"
        | "user_opens_final_preview";
      agentId: string;
    }
  | {
      type: "user_action_resolved";
      agentId: string;
      actionId: string;
      resolution: string;
    };

export const baselineWritersRoomAgents: WritersRoomAgent[] = [
  {
    id: "writer",
    displayName: "Writer",
    role: "Writer",
    state: "done",
    message: "Narrative beats are drafted.",
    attentionLevel: "none",
    station: { label: "Beat Board", x: 24, y: 24 },
    sprite: { initials: "W", accent: "#e4572e" },
    lastUpdated: "09:12",
    progressDetail: "Outline: 8 scenes",
    eventTrail: ["Source received", "Outline produced"],
  },
  {
    id: "casting",
    displayName: "Casting",
    role: "Casting",
    state: "working",
    message: "Matching named speakers to reusable references.",
    attentionLevel: "low",
    station: { label: "Reference Wall", x: 68, y: 22 },
    sprite: { initials: "C", accent: "#2f80ed" },
    lastUpdated: "09:16",
    progressDetail: "12 entities scanned",
    eventTrail: ["Character scan started", "Speaker aliases grouped"],
  },
  {
    id: "art-desk",
    displayName: "Art Desk",
    role: "Art Desk",
    state: "idle",
    message: "Ready for asset requests.",
    attentionLevel: "none",
    station: { label: "Asset Table", x: 23, y: 67 },
    sprite: { initials: "A", accent: "#00a676" },
    lastUpdated: "09:11",
    progressDetail: "No open image tasks",
    eventTrail: ["Asset desk standing by"],
  },
  {
    id: "script-doctor",
    displayName: "Script Doctor",
    role: "Script Doctor",
    state: "blocked",
    message: "A scene reference is missing a source line.",
    attentionLevel: "critical",
    station: { label: "Continuity Desk", x: 51, y: 50 },
    sprite: { initials: "S", accent: "#f2c94c" },
    lastUpdated: "09:18",
    progressDetail: "Schema check paused",
    pendingAction: {
      id: "script-doctor-validation-failure",
      agentId: "script-doctor",
      severity: "critical",
      title: "Review issue",
      description: "Scene 4 references an unresolved source line.",
      primaryActionLabel: "Apply suggested fix",
      secondaryActionLabel: "Ignore for demo",
      evidence: "scene[4].sourceLine is empty",
      resolutionStatus: "open",
    },
    eventTrail: ["Validation started", "Missing source line found"],
  },
  {
    id: "renderer",
    displayName: "Renderer",
    role: "Renderer",
    state: "waiting",
    message: "Waiting for validation before final preview.",
    attentionLevel: "none",
    station: { label: "Preview Bay", x: 75, y: 70 },
    sprite: { initials: "R", accent: "#9b51e0" },
    lastUpdated: "09:17",
    progressDetail: "Preview queue ready",
    eventTrail: ["Preview shell prepared", "Waiting on Script Doctor"],
  },
];

export const demoWritersRoomEvents: WritersRoomEvent[] = [
  {
    type: "missing_asset_found",
    agentId: "art-desk",
    title: "Pick portrait?",
    description: "Maya needs a consistent portrait before rendering.",
    primaryActionLabel: "Generate portrait",
    secondaryActionLabel: "Use fallback",
    evidence: "Portrait prompt: warm, cinematic key art for Maya in scene 2.",
  },
  {
    type: "final_output_ready",
    agentId: "renderer",
    title: "Preview ready",
    description: "The renderer has a draft preview queued for review.",
    primaryActionLabel: "Play preview",
    secondaryActionLabel: "Return to room",
    evidence: "Runtime 01:42, 8 scenes, 3 image slots.",
    severity: "info",
  },
];

const stateMessages: Record<string, Partial<WritersRoomAgent>> = {
  source_input_received: {
    state: "working",
    message: "Converting source material into narrative beats.",
    attentionLevel: "low",
    progressDetail: "Reading source",
  },
  outline_produced: {
    state: "done",
    message: "Narrative beats are drafted.",
    attentionLevel: "none",
    progressDetail: "Outline complete",
  },
  character_matches_found: {
    state: "done",
    message: "Character references are matched.",
    attentionLevel: "none",
    progressDetail: "References grouped",
  },
  asset_generation_starts: {
    state: "working",
    message: "Generating the approved visual asset.",
    attentionLevel: "low",
    progressDetail: "Image job running",
  },
  asset_generation_completes: {
    state: "done",
    message: "Visual asset is ready.",
    attentionLevel: "none",
    progressDetail: "Asset approved",
  },
  validation_starts: {
    state: "working",
    message: "Checking consistency and schema correctness.",
    attentionLevel: "low",
    progressDetail: "Validation running",
  },
  validation_passes: {
    state: "done",
    message: "Validation passed.",
    attentionLevel: "none",
    progressDetail: "No unresolved issues",
  },
  user_opens_final_preview: {
    state: "done",
    message: "Final preview has been opened.",
    attentionLevel: "none",
    progressDetail: "Preview viewed",
  },
};

export function reduceWritersRoomEvents(
  initialAgents: WritersRoomAgent[],
  events: WritersRoomEvent[],
): WritersRoomState {
  const agents = initialAgents.map((agent) => ({
    ...agent,
    eventTrail: [...agent.eventTrail],
    pendingAction: agent.pendingAction ? { ...agent.pendingAction } : undefined,
  }));
  const feed: WritersRoomFeedItem[] = [];

  events.forEach((event, index) => {
    const agent = agents.find((candidate) => candidate.id === event.agentId);
    if (!agent) {
      return;
    }

    const timestamp = `09:${String(20 + index).padStart(2, "0")}`;
    const update = stateMessages[event.type];

    if (update) {
      Object.assign(agent, update, { lastUpdated: timestamp });
      agent.pendingAction = undefined;
      agent.eventTrail.push(String(update.message));
      feed.push({
        id: `${event.type}-${index}`,
        agentId: agent.id,
        message: `${agent.displayName}: ${update.message}`,
        timestamp,
      });
      return;
    }

    if (
      event.type === "missing_asset_found" ||
      event.type === "validation_failure" ||
      event.type === "final_output_ready"
    ) {
      const actionId = `${agent.id}-${event.type.replaceAll("_", "-")}`;
      const isBlocked = event.type === "validation_failure";
      const severity = event.severity ?? (isBlocked ? "critical" : "warning");

      agent.state = isBlocked ? "blocked" : "needs-attention";
      agent.message = event.description;
      agent.attentionLevel = severity === "critical" ? "critical" : "high";
      agent.lastUpdated = timestamp;
      agent.progressDetail = event.title;
      agent.pendingAction = {
        id: actionId,
        agentId: agent.id,
        severity,
        title: event.title,
        description: event.description,
        primaryActionLabel: event.primaryActionLabel,
        secondaryActionLabel: event.secondaryActionLabel,
        evidence: event.evidence,
        resolutionStatus: "open",
      };
      agent.eventTrail.push(event.title);
      feed.push({
        id: `${event.type}-${index}`,
        agentId: agent.id,
        message: `${agent.displayName} needs input: ${event.title}`,
        timestamp,
      });
      return;
    }

    if (event.type === "user_action_resolved") {
      agent.state = "working";
      agent.message = `Continuing after "${event.resolution}".`;
      agent.attentionLevel = "none";
      agent.lastUpdated = timestamp;
      agent.pendingAction = undefined;
      agent.progressDetail = "Resuming workflow";
      agent.eventTrail.push(`Resolved: ${event.resolution}`);
      feed.push({
        id: `${event.type}-${index}`,
        agentId: agent.id,
        message: `${agent.displayName} resolved: ${event.resolution}`,
        timestamp,
      });
    }
  });

  return { agents, feed };
}
