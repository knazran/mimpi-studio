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

export type RoomId = "writers-room" | "actors-room" | "photo-room";

export type AgentRole =
  | "Director"
  | "Scene Writer"
  | "Renderer"
  | "Casting"
  | "Acting Director"
  | "BG Photographer";

export type MockCastAsset = {
  id: string;
  characterName: string;
  accentColor: string;
  variants: string[];
};

export type MockBackgroundAsset = {
  id: string;
  name: string;
  color: string;
  tags: string[];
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
  availableCasts?: MockCastAsset[];
  sceneName?: string;
  availableBackgrounds?: MockBackgroundAsset[];
  requiredEmotion?: string;
  castId?: string;
};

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
  lastUpdated: string;
  progressDetail?: string;
  eventTrail: string[];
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
};

export type WritersRoomEvent =
  | { type: "prose_received"; agentId: "director" }
  | { type: "characters_identified"; agentId: "director" }
  | { type: "parallel_agents_started" }
  | { type: "cast_missing"; agentId: "casting"; characterName: string }
  | { type: "background_missing"; agentId: "bg-photo"; sceneName: string }
  | {
      type: "variant_missing";
      agentId: "acting-dir";
      characterName: string;
      requiredEmotion: string;
      castId: string;
    }
  | { type: "scene_spec_produced"; agentId: "scene-writer" }
  | { type: "scene_check_passes"; agentId: "director" }
  | { type: "render_complete"; agentId: "renderer" }
  | {
      type: "user_action_resolved";
      agentId: string;
      actionId: string;
      resolution: string;
    };

export const mockCasts: MockCastAsset[] = [
  {
    id: "vivian-base",
    characterName: "Vivian",
    accentColor: "#E8435A",
    variants: ["neutral", "happy", "sad", "surprised"],
  },
  {
    id: "marco-base",
    characterName: "Marco",
    accentColor: "#2F80ED",
    variants: ["neutral", "confident", "worried"],
  },
  {
    id: "elena-base",
    characterName: "Elena",
    accentColor: "#00A676",
    variants: ["neutral", "curious", "stern"],
  },
];

export const mockBackgrounds: MockBackgroundAsset[] = [
  {
    id: "library-day",
    name: "Library — Day",
    color: "#8B7355",
    tags: ["interior", "daytime", "quiet"],
  },
  {
    id: "cafe-evening",
    name: "Café — Evening",
    color: "#C4714B",
    tags: ["interior", "evening", "cozy"],
  },
  {
    id: "park-sunset",
    name: "Park — Sunset",
    color: "#E8A040",
    tags: ["exterior", "sunset", "open"],
  },
];

export const baselineWritersRoomAgents: WritersRoomAgent[] = [
  // Writers Room
  {
    id: "director",
    displayName: "Visual Novel Director",
    role: "Director",
    roomId: "writers-room",
    state: "idle",
    message: "Ready to receive prose.",
    attentionLevel: "none",
    station: { label: "Director's Desk", x: 50, y: 28 },
    sprite: { initials: "D", accent: "#E8435A" },
    lastUpdated: "09:00",
    progressDetail: "Awaiting prose input",
    eventTrail: ["Standing by"],
  },
  {
    id: "scene-writer",
    displayName: "Scene Writer",
    role: "Scene Writer",
    roomId: "writers-room",
    state: "idle",
    message: "Waiting for character cast before scripting.",
    attentionLevel: "none",
    station: { label: "Script Desk", x: 22, y: 68 },
    sprite: { initials: "SW", accent: "#2F80ED" },
    lastUpdated: "09:00",
    progressDetail: "Scene queue empty",
    eventTrail: ["Script desk ready"],
  },
  {
    id: "renderer",
    displayName: "Renderer",
    role: "Renderer",
    roomId: "writers-room",
    state: "idle",
    message: "Preview shell prepared.",
    attentionLevel: "none",
    station: { label: "Preview Bay", x: 78, y: 68 },
    sprite: { initials: "R", accent: "#9B51E0" },
    lastUpdated: "09:00",
    progressDetail: "Awaiting scene spec",
    eventTrail: ["Preview bay ready"],
  },
  // Actor's Room
  {
    id: "casting",
    displayName: "Casting Director",
    role: "Casting",
    roomId: "actors-room",
    state: "idle",
    message: "Ready to cast characters.",
    attentionLevel: "none",
    station: { label: "Cast Wall", x: 32, y: 42 },
    sprite: { initials: "CD", accent: "#F2C94C" },
    lastUpdated: "09:00",
    progressDetail: "Cast wall empty",
    eventTrail: ["Cast wall standing by"],
  },
  {
    id: "acting-dir",
    displayName: "Acting Director",
    role: "Acting Director",
    roomId: "actors-room",
    state: "idle",
    message: "Waiting for cast to be finalized.",
    attentionLevel: "none",
    station: { label: "Acting Stage", x: 68, y: 42 },
    sprite: { initials: "AD", accent: "#00A676" },
    lastUpdated: "09:00",
    progressDetail: "Stage empty",
    eventTrail: ["Acting stage ready"],
  },
  // Photo Room
  {
    id: "bg-photo",
    displayName: "BG Photographer",
    role: "BG Photographer",
    roomId: "photo-room",
    state: "idle",
    message: "Ready to assign backgrounds.",
    attentionLevel: "none",
    station: { label: "BG Library", x: 50, y: 45 },
    sprite: { initials: "BP", accent: "#5C9BD6" },
    lastUpdated: "09:00",
    progressDetail: "Library indexed",
    eventTrail: ["BG library ready"],
  },
];

export const demoWritersRoomEvents: WritersRoomEvent[] = [
  { type: "prose_received", agentId: "director" },
  { type: "characters_identified", agentId: "director" },
  { type: "parallel_agents_started" },
  { type: "cast_missing", agentId: "casting", characterName: "Vivian" },
  { type: "background_missing", agentId: "bg-photo", sceneName: "Library Scene" },
];

function makeTimestamp(minuteOffset: number): string {
  const base = 9 * 60 + 5;
  const total = base + minuteOffset;
  const h = Math.floor(total / 60);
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
    pendingAction: agent.pendingAction ? { ...agent.pendingAction } : undefined,
  }));
  const feed: WritersRoomFeedItem[] = [];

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
      feed.push({ id: `prose_received-${ts}`, agentId: "director", roomId: "writers-room", message: "Director: Prose received — parsing story structure.", timestamp: ts });
      return;
    }

    if (event.type === "characters_identified") {
      const agent = agents.find((a) => a.id === "director")!;
      agent.message = "Characters identified — firing parallel agents.";
      agent.progressDetail = "3 characters found";
      agent.lastUpdated = ts;
      agent.eventTrail.push("3 characters identified: Vivian, Marco, Elena");
      feed.push({ id: `chars-${ts}`, agentId: "director", roomId: "writers-room", message: "Director: Identified 3 characters — Vivian, Marco, Elena.", timestamp: ts });
      return;
    }

    if (event.type === "parallel_agents_started") {
      const casting = agents.find((a) => a.id === "casting")!;
      const bgPhoto = agents.find((a) => a.id === "bg-photo")!;
      const sceneWriter = agents.find((a) => a.id === "scene-writer")!;
      const actingDir = agents.find((a) => a.id === "acting-dir")!;
      const renderer = agents.find((a) => a.id === "renderer")!;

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

      renderer.state = "waiting";
      renderer.message = "Waiting for scene spec before rendering.";
      renderer.progressDetail = "Awaiting scene spec";
      renderer.lastUpdated = ts;
      renderer.eventTrail.push("Waiting on scene writer");

      feed.push({ id: `parallel-${ts}`, agentId: "director", roomId: "writers-room", message: "Director: Parallel agents started across all rooms.", timestamp: ts });
      return;
    }

    if (event.type === "cast_missing") {
      const agent = agents.find((a) => a.id === "casting")!;
      agent.state = "needs-attention";
      agent.message = `No matching cast found for "${event.characterName}".`;
      agent.attentionLevel = "high";
      agent.progressDetail = "Cast missing";
      agent.lastUpdated = ts;
      agent.eventTrail.push(`Cast missing: ${event.characterName}`);
      agent.pendingAction = {
        id: `casting-cast-missing-${event.characterName}`,
        agentId: "casting",
        severity: "warning",
        title: `Cast for ${event.characterName}`,
        description: `No existing cast matches "${event.characterName}". Pick from the library or generate a new one.`,
        primaryActionLabel: "Open Cast Picker ▶",
        secondaryActionLabel: "Skip character",
        evidence: `Character appears in 4 scenes. Suggested style: warm, expressive, contemporary.`,
        resolutionStatus: "open",
        kind: "cast-selection",
        characterName: event.characterName,
        availableCasts: mockCasts,
      };
      feed.push({ id: `cast-missing-${ts}`, agentId: "casting", roomId: "actors-room", message: `Casting: No cast found for ${event.characterName} — input needed.`, timestamp: ts });
      return;
    }

    if (event.type === "background_missing") {
      const agent = agents.find((a) => a.id === "bg-photo")!;
      agent.state = "needs-attention";
      agent.message = `No background assigned for "${event.sceneName}".`;
      agent.attentionLevel = "high";
      agent.progressDetail = "BG missing";
      agent.lastUpdated = ts;
      agent.eventTrail.push(`BG missing: ${event.sceneName}`);
      agent.pendingAction = {
        id: `bg-photo-bg-missing-${event.sceneName}`,
        agentId: "bg-photo",
        severity: "warning",
        title: `Background for ${event.sceneName}`,
        description: `No background is assigned to "${event.sceneName}". Pick from the library or generate a new one.`,
        primaryActionLabel: "Open BG Picker ▶",
        secondaryActionLabel: "Use placeholder",
        evidence: `Scene is interior, daytime. Mood: calm, academic. Duration: ~3 minutes of screen time.`,
        resolutionStatus: "open",
        kind: "background-selection",
        sceneName: event.sceneName,
        availableBackgrounds: mockBackgrounds,
      };
      feed.push({ id: `bg-missing-${ts}`, agentId: "bg-photo", roomId: "photo-room", message: `BG Photographer: No background for ${event.sceneName} — input needed.`, timestamp: ts });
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
      agent.pendingAction = {
        id: `acting-variant-${event.characterName}-${event.requiredEmotion}`,
        agentId: "acting-dir",
        severity: "warning",
        title: `${event.characterName} — ${event.requiredEmotion} variant`,
        description: `Scene 3 requires ${event.characterName} in a "${event.requiredEmotion}" emotional state. This variant doesn't exist yet.`,
        primaryActionLabel: "Generate Variant ▶",
        evidence: `Cast: ${event.characterName} (${event.castId}). Required emotion: ${event.requiredEmotion}. Used in scene 3, line 14.`,
        resolutionStatus: "open",
        kind: "variant-generation",
        characterName: event.characterName,
        requiredEmotion: event.requiredEmotion,
        castId: event.castId,
      };
      feed.push({ id: `variant-${ts}`, agentId: "acting-dir", roomId: "actors-room", message: `Acting Director: ${event.characterName} needs "${event.requiredEmotion}" variant.`, timestamp: ts });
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
      feed.push({ id: `spec-${ts}`, agentId: "scene-writer", roomId: "writers-room", message: "Scene Writer: Scene spec complete.", timestamp: ts });
      return;
    }

    if (event.type === "scene_check_passes") {
      const agent = agents.find((a) => a.id === "director")!;
      agent.state = "reviewing";
      agent.message = "Scene check passed — signing off.";
      agent.progressDetail = "Final review";
      agent.lastUpdated = ts;
      agent.eventTrail.push("Scene check passed");
      feed.push({ id: `check-${ts}`, agentId: "director", roomId: "writers-room", message: "Director: Scene check passed — final review.", timestamp: ts });
      return;
    }

    if (event.type === "render_complete") {
      const director = agents.find((a) => a.id === "director")!;
      const renderer = agents.find((a) => a.id === "renderer")!;

      renderer.state = "done";
      renderer.message = "Preview rendered — visual novel ready.";
      renderer.attentionLevel = "none";
      renderer.progressDetail = "Render complete";
      renderer.lastUpdated = ts;
      renderer.eventTrail.push("Render complete");

      director.state = "done";
      director.message = "All systems green. Visual novel is ready.";
      director.attentionLevel = "none";
      director.progressDetail = "Project complete";
      director.lastUpdated = ts;
      director.eventTrail.push("Project signed off");

      feed.push({ id: `render-${ts}`, agentId: "renderer", roomId: "writers-room", message: "Renderer: Visual novel is ready to preview.", timestamp: ts });
      return;
    }

    if (event.type === "user_action_resolved") {
      const agent = agents.find((a) => a.id === event.agentId);
      if (!agent) return;
      agent.state = "working";
      agent.message = `Continuing after "${event.resolution}".`;
      agent.attentionLevel = "none";
      agent.lastUpdated = ts;
      agent.pendingAction = undefined;
      agent.progressDetail = "Resuming workflow";
      agent.eventTrail.push(`Resolved: ${event.resolution}`);
      feed.push({
        id: `resolved-${ts}`,
        agentId: agent.id,
        roomId: agent.roomId,
        message: `${agent.displayName} resolved: ${event.resolution}`,
        timestamp: ts,
      });
    }
  });

  return { agents, feed };
}
