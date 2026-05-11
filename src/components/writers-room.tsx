"use client";

import {
  baselineWritersRoomAgents,
  reduceWritersRoomEvents,
  type LogEntry,
  type PendingAction,
  type RoomId,
  type ViewId,
  type WritersRoomAgent,
  type WritersRoomEvent,
  type WritersRoomFeedItem,
} from "@/lib/writers-room";
import { AssetPickerModal } from "@/components/asset-picker-modal";
import { CastListView } from "@/components/cast-list-view";
import { BackgroundListView } from "@/components/background-list-view";
import { RoomTabBar } from "@/components/room-tab-bar";
import { useRouter } from "next/navigation";
import type { CSSProperties } from "react";
import { memo, useEffect, useMemo, useRef, useState } from "react";
import type { Beat, SceneScript } from "@/lib/types/scene-script";

const stateLabels: Record<WritersRoomAgent["state"], string> = {
  idle: "Idle",
  working: "Working",
  "needs-attention": "Needs Attention",
  blocked: "Blocked",
  done: "Done",
  waiting: "Waiting",
  reviewing: "Reviewing",
  retrying: "Retrying",
  generating: "Generating",
};

const stateStyles: Record<WritersRoomAgent["state"], string> = {
  idle: "bg-stone-200 text-stone-500",
  working: "bg-[#D4E8F7] text-[#1863A0]",
  "needs-attention": "bg-[#FFF8CC] text-[#947210]",
  blocked: "bg-[#FFD4D9] text-[#B81828]",
  done: "bg-[#D4ECD4] text-[#1C6A30]",
  waiting: "bg-stone-100 text-stone-400",
  reviewing: "bg-[#EDE0F7] text-[#6B3FA0]",
  retrying: "bg-[#FFE8C0] text-[#A06010]",
  generating: "bg-[#FFF0D0] text-[#C07010]",
};

const agentBadge: Record<string, { label: string; color: string }> = {
  "director":     { label: "Director",  color: "#6B3FA0" },
  "casting":      { label: "Casting",   color: "#1863A0" },
  "bg-photo":     { label: "BG Photo",  color: "#1C6A30" },
  "scene-writer": { label: "Writer",    color: "#A06010" },
  "acting-dir":   { label: "Acting",    color: "#B81828" },
};
const FALLBACK_BADGE = { label: "Agent", color: "#555555" };

const roomTileConfig: Record<RoomId, { primary: string; secondary: string }> = {
  "agent-studio": { primary: "#8880A8", secondary: "#7870A0" },
};

export function WritersRoomInterface() {
  const [sceneId, setSceneId] = useState<string | null>(null);
  const [events, setEvents] = useState<WritersRoomEvent[]>([]);
  const [script, setScript] = useState<SceneScript | null>(null);
  const [activeView, setActiveView] = useState<ViewId>("agent-studio");
  const [modalAction, setModalAction] = useState<PendingAction | null>(null);
  const [isRestarting, setIsRestarting] = useState(false);
  // Track action IDs that have been sent to the server to prevent double-resolves
  // during the SSE propagation window (~500ms). A ref avoids re-renders.
  const inflightActions = useRef(new Set<string>());

  useEffect(() => {
    setSceneId(sessionStorage.getItem("mimpi-scene-id"));
  }, []);

  useEffect(() => {
    if (!sceneId) return;
    inflightActions.current.clear();

    const es = new EventSource(`/api/scenes/${sceneId}/stream`);
    es.onmessage = (e) => {
      try {
        const event = JSON.parse(e.data) as WritersRoomEvent;
        setEvents((prev) => [...prev, event]);
      } catch {
        // Ignore malformed events
      }
    };
    es.onerror = () => {
      // Don't crash — SSE will auto-reconnect or we hit the timeout
    };
    return () => es.close();
  }, [sceneId]);

  useEffect(() => {
    const hasRenderComplete = events.some((e) => e.type === "render_complete");
    if (!hasRenderComplete || script !== null || !sceneId) return;
    fetch(`/api/scenes/${sceneId}/data`)
      .then((r) => r.json())
      .then(({ script: s }: { script: SceneScript }) => setScript(s))
      .catch((err) => console.error("Failed to fetch script:", err));
  }, [events, script, sceneId]);

  const restartWorkflow = async () => {
    const prose = sessionStorage.getItem("mimpi-prose");
    if (!prose) return;
    if (!window.confirm("Restart the writing process with the same prompt? All current progress will be lost.")) return;

    setIsRestarting(true);
    try {
      const res = await fetch("/api/workflow/visual-novel-director", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prose }),
      });
      const { sceneId: newSceneId, runId: newRunId } = await res.json() as { sceneId: string; runId: string };
      sessionStorage.setItem("mimpi-scene-id", newSceneId);
      sessionStorage.setItem("mimpi-run-id", newRunId);
      setEvents([]);
      setScript(null);
      setSceneId(newSceneId);
    } catch (err) {
      console.error("Failed to restart workflow:", err);
    } finally {
      setIsRestarting(false);
    }
  };

  const roomState = useMemo(
    () => reduceWritersRoomEvents(baselineWritersRoomAgents, events),
    [events],
  );

  const assetCount = useMemo(
    () => events.filter((e) => e.type === "asset_generated").length,
    [events],
  );

  const firstAttentionInRoom =
    roomState.agents.find((a) => a.pendingAction) ?? roomState.agents[0];

  const [selectedAgentId, setSelectedAgentId] = useState(
    firstAttentionInRoom?.id ?? roomState.agents[0].id,
  );
  const [drawerOpen, setDrawerOpen] = useState(false);

  const selectedAgent =
    roomState.agents.find((a) => a.id === selectedAgentId) ?? roomState.agents[0];

  const handleViewChange = (viewId: ViewId) => {
    setActiveView(viewId);
    if (viewId === "cast-list" || viewId === "background-list") return;
    const firstAttention =
      roomState.agents.find((a) => a.pendingAction) ?? roomState.agents[0];
    if (firstAttention) setSelectedAgentId(firstAttention.id);
  };

  const handleAgentSelect = (id: string) => {
    setSelectedAgentId(id);
    setDrawerOpen(true);
  };

  const resolveAction = (agent: WritersRoomAgent, resolution: string) => {
    const action = agent.pendingAction;
    if (!action) return;
    if (inflightActions.current.has(action.id)) return;
    inflightActions.current.add(action.id);

    const sceneId = sessionStorage.getItem("mimpi-scene-id") ?? undefined;
    const runId = sessionStorage.getItem("mimpi-run-id") ?? undefined;

    setModalAction(null);

    // Fire-and-forget — SSE stream delivers user_action_resolved and asset_generated events
    fetch(`/api/agents/${agent.id}/resolve`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        message: action.title,
        resolution,
        sceneId,
        runId,
        kind: action.kind,
        actionId: action.id,
        castId: action.castId,
        characterName: action.characterName,
        requiredEmotion: action.requiredEmotion,
        sceneName: action.sceneName,
      }),
    }).catch((err) => console.error("resolve failed:", err));
  };

  const canOpenPicker =
    selectedAgent.pendingAction?.kind === "cast-selection" ||
    selectedAgent.pendingAction?.kind === "background-selection";

  const hasOpenPendingAction = roomState.agents.some(
    (a) => a.pendingAction?.resolutionStatus === "open",
  );

  const canPlay =
    !roomState.sceneCheckIssues?.length &&
    !hasOpenPendingAction &&
    roomState.agents.find((a) => a.id === "scene-writer")?.state === "done" &&
    (roomState.agents.find((a) => a.id === "director")?.state === "reviewing" ||
      roomState.agents.find((a) => a.id === "director")?.state === "done");

  const router = useRouter();

  const playScene = async () => {
    const sceneId = sessionStorage.getItem("mimpi-scene-id");
    if (!sceneId) return;
    try {
      const res = await fetch(`/api/scenes/${sceneId}/data`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const { script, registry } = (await res.json()) as {
        script: unknown;
        registry: unknown;
      };
      sessionStorage.setItem("script", JSON.stringify(script));
      sessionStorage.setItem("registry", JSON.stringify(registry));
      router.push("/play");
    } catch (err) {
      console.error("Failed to load scene for playback:", err);
    }
  };

  return (
    <div className="h-screen overflow-hidden bg-[#EDE8C8] font-sans text-[#1C2840]">
      <button
        onClick={restartWorkflow}
        disabled={isRestarting}
        className="pixel-btn fixed right-4 top-4 z-50 bg-[#FFD4D9] text-[#B81828] text-[11px] opacity-80 disabled:cursor-not-allowed disabled:opacity-50"
      >
        {isRestarting ? "Restarting…" : "↺ Restart Writing Process"}
      </button>

      <div className="grid h-full grid-cols-1 gap-3 px-3 py-3 lg:grid-cols-[360px_1fr]">
        <LiveFeed feed={roomState.feed} canPlay={canPlay} onPlay={playScene} sceneCheckIssues={roomState.sceneCheckIssues} />

        <div className="flex min-h-0 flex-1 flex-col gap-3">
          <div className="flex shrink-0 flex-col">
            <RoomTabBar
              activeRoom={activeView}
              agents={roomState.agents}
              onRoomChange={handleViewChange}
            />
            {activeView === "cast-list" ? (
              <CastListView refreshKey={assetCount} />
            ) : activeView === "background-list" ? (
              <BackgroundListView refreshKey={assetCount} />
            ) : (
              <RoomCanvas
                roomId="agent-studio"
                agents={roomState.agents}
                selectedAgentId={selectedAgent.id}
                onSelect={handleAgentSelect}
              />
            )}
          </div>
          {script && <SceneBeatsPanel script={script} />}
        </div>
      </div>

      <InspectorDrawer
        agent={selectedAgent}
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        onResolve={resolveAction}
        onOpenPicker={canOpenPicker ? () => setModalAction(selectedAgent.pendingAction!) : undefined}
      />

      {modalAction && (
        <AssetPickerModal
          action={modalAction}
          onSelect={(resolution) => resolveAction(selectedAgent, resolution)}
          onClose={() => setModalAction(null)}
        />
      )}
    </div>
  );
}

function LiveFeed({
  feed,
  canPlay = false,
  onPlay,
  sceneCheckIssues,
}: {
  feed: WritersRoomFeedItem[];
  canPlay?: boolean;
  onPlay?: () => void;
  sceneCheckIssues?: string[];
}) {
  const hasIssues = (sceneCheckIssues?.length ?? 0) > 0;
  const playTooltip = hasIssues
    ? sceneCheckIssues!.map((i) => `• ${i}`).join("\n")
    : undefined;

  return (
    <aside
      className="pixel-panel flex flex-col overflow-hidden p-4 pt-6"
      aria-label="Live feed"
    >
      <div className="shrink-0">
        <p className="font-heading text-[8px] uppercase tracking-[0.2em] text-[#1C3A2A]">
          Work Log
        </p>
        <h1 className="mt-3 font-heading text-[14px] leading-tight text-[#1C2840]">
          Mimpi Studio
        </h1>
      </div>

      {hasIssues && (
        <div className="mt-4 shrink-0 border-2 border-[#B81828] bg-[#FFD4D9] p-3">
          <p className="font-heading text-[9px] font-bold uppercase tracking-[0.15em] text-[#B81828]">
            Scene check failed — {sceneCheckIssues!.length} issue(s)
          </p>
          <ul className="mt-2 space-y-1">
            {sceneCheckIssues!.map((issue, i) => (
              <li key={i} className="text-[11px] leading-snug text-[#7A0010]">
                • {issue}
              </li>
            ))}
          </ul>
          <p className="mt-2 text-[10px] text-[#B81828]">
            Fix the missing assets above to unlock playback.
          </p>
        </div>
      )}

      <ol className="pixel-scroll mt-5 min-h-0 flex-1 space-y-3 overflow-y-auto pr-1" aria-live="polite">
        {feed.map((item) => {
          const badge = agentBadge[item.agentId] ?? FALLBACK_BADGE;
          return (
            <li key={item.id} className="border-l-4 border-[#1C2840] pl-3">
              <div className="flex items-center gap-2">
                <time className="font-heading text-[8px] text-[#F0C040]">{item.timestamp}</time>
                <span
                  className="pixel-badge text-[10px]"
                  style={{ color: badge.color, borderColor: badge.color }}
                  title={item.agentId}
                >
                  {badge.label}
                </span>
              </div>
              <p className="mt-1 text-[20px] leading-snug text-[#1C2840]">{item.message}</p>
            </li>
          );
        })}
      </ol>

      {canPlay ? (
        <button
          onClick={onPlay}
          className="pixel-btn mt-4 w-full bg-[#F0C040] text-[#1C2840]"
        >
          ▶ Play Scene
        </button>
      ) : hasIssues ? (
        <button
          disabled
          title={playTooltip}
          className="pixel-btn mt-4 w-full cursor-not-allowed bg-[#FFD4D9] text-[#B81828] opacity-70"
        >
          ▶ Play Scene (blocked)
        </button>
      ) : (
        <p className="gba-blink mt-3 text-[20px] text-[#1C3A2A]" aria-hidden="true" />
      )}

    </aside>
  );
}

function RoomCanvas({
  roomId,
  agents,
  selectedAgentId,
  onSelect,
}: {
  roomId: RoomId;
  agents: WritersRoomAgent[];
  selectedAgentId: string;
  onSelect: (agentId: string) => void;
}) {
  const { primary, secondary } = roomTileConfig[roomId];
  return (
    <section
      id={`canvas-${roomId}`}
      role="tabpanel"
      className="tile-bg relative min-h-[560px] overflow-hidden border-4 border-[#1C2840] shadow-[4px_4px_0_#1C2840]"
      aria-label={`${roomId} canvas`}
      style={
        {
          "--tile-primary": primary,
          "--tile-secondary": secondary,
        } as CSSProperties
      }
    >
      <div className="pointer-events-none absolute inset-3 border-2 border-[#1C2840] opacity-40" />
      <RoomDecor roomId={roomId} />

      {agents.map((agent) => (
        <AgentStation
          key={agent.id}
          agent={agent}
          selected={agent.id === selectedAgentId}
          onSelect={() => onSelect(agent.id)}
        />
      ))}
    </section>
  );
}

function RoomDecor({ roomId }: { roomId: RoomId }) {
  if (roomId === "agent-studio") return <AgentStudioDecor />;
  return null;
}

function AgentStudioDecor() {
  return (
    <>
      {/* Wall / floor divide */}
      <div className="pointer-events-none absolute left-0 right-0 top-0 z-[1] h-[46%] border-b border-[#1C2840]/40 bg-[#6050A0]/10" />

      {/* Ceiling light strip */}
      <div className="prop-flicker pointer-events-none absolute left-1/2 top-0 z-[2] h-[5px] w-[28%] -translate-x-1/2 border-x-2 border-b-2 border-[#1C2840] bg-[#F0C040]" />

      {/* Window — far left corner, max 11% wide so it clears Director at x:18 */}
      <div className="pointer-events-none absolute left-[1%] top-[2%] z-[2] h-[26%] w-[10%] border-x-2 border-b-2 border-[#1C2840] bg-[#9BC8E8]">
        <div className="absolute left-0 top-0 h-full w-[28%] border-r-2 border-[#1C2840] bg-[#9B59B6]" />
        <div className="absolute right-0 top-0 h-full w-[28%] border-l-2 border-[#1C2840] bg-[#9B59B6]" />
        <div className="absolute left-0 right-0 top-1/2 h-[2px] bg-[#1C2840]" />
        <div className="absolute bottom-0 left-1/2 top-0 w-[2px] bg-[#1C2840]" />
      </div>

      {/* Bookshelf — narrow left wall, below window, clears Director at x:18 */}
      <div className="pointer-events-none absolute left-[1%] top-[30%] z-[2] h-[14%] w-[9%] border-2 border-[#1C2840] bg-[#5C3317]">
        <div className="absolute left-0 right-0 top-[50%] h-[2px] bg-[#1C2840]" />
        {[
          { l: "5%", bg: "#E8435A" },
          { l: "22%", bg: "#5C9BD6" },
          { l: "39%", bg: "#F0C040" },
          { l: "56%", bg: "#9B59B6" },
          { l: "73%", bg: "#4CAF50" },
        ].map(({ l, bg }, i) => (
          <div
            key={i}
            className="absolute bottom-0 w-[14%] border border-[#1C2840]"
            style={{ left: l, background: bg, height: "76%" }}
          />
        ))}
      </div>

      {/* Title plaque — center top wall, kept to top 14% so it clears Casting Dir at y:32 */}
      <div className="pointer-events-none absolute left-1/2 top-[2%] z-[2] h-[12%] w-[22%] -translate-x-1/2 border-4 border-[#8B6914] bg-[#F5F0DC]">
        <div className="absolute left-[8%] right-[8%] top-[45%] h-[2px] bg-[#1C2840]/20" />
        <div className="absolute left-[8%] right-[8%] top-[75%] h-[2px] bg-[#1C2840]/20" />
        <span className="absolute left-[8%] top-[10%] font-heading text-[6px] text-[#1C2840]/40">AGENT STUDIO</span>
      </div>

      {/* Studio monitor — far right corner, max 11% wide so it clears BG Library at x:82 */}
      <div className="pointer-events-none absolute right-[1%] top-[3%] z-[2] h-[24%] w-[11%] border-2 border-[#1C2840] bg-[#1C2840]">
        <div className="absolute inset-[3px]" style={{ background: "linear-gradient(135deg,#2A4080 0%,#1A3060 100%)" }} />
        <div className="absolute bottom-[-10%] left-[35%] right-[35%] h-[10%] border-2 border-[#1C2840] bg-[#444]" />
      </div>

      {/* Side lamp — far left, bottom zone, clears Script Desk at x:18 */}
      <div className="pointer-events-none absolute bottom-[18%] left-[2%] z-[3] h-[8%] w-[8%] border-2 border-[#1C2840] bg-[#4A3A6A]" />
      <div className="pointer-events-none absolute bottom-[25%] left-[4.5%] z-[4] h-[8%] w-[2%] border-2 border-[#1C2840] bg-[#888]" />
      <div className="prop-flicker pointer-events-none absolute bottom-[32%] left-[1.5%] z-[4] h-[5%] w-[8%] rounded-sm border-2 border-[#1C2840] bg-[#F0C040]" style={{ animationDuration: "5.3s" }} />

      {/* Plant — far right corner, clears Renderer at x:82 */}
      <div className="prop-sway pointer-events-none absolute bottom-[10%] right-[1%] z-[3] h-[16%] w-[8%] rounded-[50%_60%_30%_50%] border-2 border-[#1C2840] bg-[#3A7A2A]" />
      <div className="pointer-events-none absolute bottom-[6%] right-[2.5%] z-[4] h-[7%] w-[5%] border-2 border-[#1C2840] bg-[#A0522D]" />

      {/* Floor rug — center, bottom strip */}
      <div
        className="pointer-events-none absolute bottom-[5%] left-1/2 z-[2] h-[7%] w-[55%] -translate-x-1/2 border-2 border-[#1C2840]"
        style={{ background: "repeating-linear-gradient(90deg,#5040A0 0 10%,#7060C0 10% 20%)" }}
      />
    </>
  );
}

function AgentStation({
  agent,
  selected,
  onSelect,
}: {
  agent: WritersRoomAgent;
  selected: boolean;
  onSelect: () => void;
}) {
  const hasAttention = Boolean(agent.pendingAction);

  return (
    <button
      type="button"
      onClick={onSelect}
      aria-label={`${agent.displayName}, ${stateLabels[agent.state]}${
        agent.pendingAction ? `, ${agent.pendingAction.title}` : ""
      }`}
      className={`absolute flex -translate-x-1/2 -translate-y-1/2 flex-col items-center outline-none transition-transform focus-visible:ring-4 focus-visible:ring-[#F0C040] ${
        selected ? "z-20 scale-105" : "z-10 hover:scale-105"
      }`}
      style={{ left: `${agent.station.x}%`, top: `${agent.station.y}%` }}
    >
      <span
        className={`mb-2 min-w-28 border-2 border-[#1C2840] px-2 py-1 text-center font-heading text-[8px] uppercase shadow-[2px_2px_0_#1C2840] ${
          selected ? "bg-[#F8F4E0]" : "bg-[#EDE8C8]"
        } ${hasAttention ? "ring-2 ring-[#F0C040]" : ""}`}
      >
        {selected && <span className="mr-1">▶</span>}
        {agent.station.label}
      </span>

      <span className="relative grid h-24 w-24 place-items-center">
        {agent.state === "generating" && (
          <span className="gba-attention absolute inset-0 border-4 border-[#C07010] opacity-70" />
        )}
        <span
          className={`absolute inset-x-3 bottom-0 h-9 border-2 border-[#1C2840] bg-[#5C3317] ${
            hasAttention ? "shadow-[0_0_0_4px_#F0C040]" : ""
          }`}
        />
        <PixelAgentSprite agent={agent} />
        {agent.state === "done" && (
          <span className="absolute -right-1 bottom-4 grid h-6 w-6 place-items-center border-2 border-[#1C2840] bg-[#4CAF50] font-heading text-[7px] text-white shadow-[2px_2px_0_#1C2840]">
            OK
          </span>
        )}
        {agent.state === "generating" && (
          <span className="absolute -right-1 bottom-4 grid h-6 w-6 place-items-center border-2 border-[#1C2840] bg-[#C07010] font-heading text-[7px] text-white shadow-[2px_2px_0_#1C2840]">
            ⟳
          </span>
        )}
      </span>

      <span className={`pixel-badge mt-2 ${stateStyles[agent.state]}`}>
        {stateLabels[agent.state]}
      </span>

      {agent.pendingAction && (
        <span className="absolute -top-10 left-1/2 flex -translate-x-1/2 flex-col items-center">
          <span className="gba-attention border-2 border-[#1C2840] bg-[#F0C040] px-2 py-1 font-heading text-[10px] text-[#1C2840] shadow-[2px_2px_0_#1C2840]">
            !
          </span>
          <span className="mt-1 whitespace-nowrap border-2 border-[#1C2840] bg-[#F8F4E0] px-2 py-1 font-heading text-[7px] text-[#1C2840] shadow-[2px_2px_0_#1C2840]">
            {agent.pendingAction.title}
          </span>
        </span>
      )}
    </button>
  );
}

function PixelAgentSprite({ agent }: { agent: WritersRoomAgent }) {
  const spriteId = agent.id === "casting"
    ? "casting"
    : agent.id === "renderer"
    ? "renderer"
    : agent.id === "bg-photo"
    ? "art-desk"
    : agent.id === "scene-writer"
    ? "writer"
    : agent.id === "acting-dir"
    ? "script-doctor"
    : "writer";

  return (
    <span
      className={`pixel-agent pixel-agent--${spriteId} pixel-agent--${agent.state}`}
      style={{ "--agent-accent": agent.sprite.accent } as CSSProperties}
      aria-hidden="true"
    >
      <span className="pixel-agent__shadow" />
      <span className="pixel-agent__body">
        <span className="pixel-agent__head">
          <span className="pixel-agent__hair" />
          <span className="pixel-agent__face">
            <span className="pixel-agent__eye pixel-agent__eye--left" />
            <span className="pixel-agent__eye pixel-agent__eye--right" />
          </span>
        </span>
        <span className="pixel-agent__torso">
          <span className="pixel-agent__badge">{agent.sprite.initials}</span>
        </span>
        <span className="pixel-agent__arm pixel-agent__arm--left" />
        <span className="pixel-agent__arm pixel-agent__arm--right" />
        <span className="pixel-agent__leg pixel-agent__leg--left" />
        <span className="pixel-agent__leg pixel-agent__leg--right" />
      </span>
      <span className="pixel-agent__prop pixel-agent__prop--writer" />
      <span className="pixel-agent__prop pixel-agent__prop--casting" />
      <span className="pixel-agent__prop pixel-agent__prop--art" />
      <span className="pixel-agent__prop pixel-agent__prop--doctor" />
      <span className="pixel-agent__prop pixel-agent__prop--renderer" />
      <span className="pixel-agent__spark pixel-agent__spark--one" />
      <span className="pixel-agent__spark pixel-agent__spark--two" />
    </span>
  );
}

function VariantGenerationPanel({
  action,
  onGenerate,
}: {
  action: PendingAction;
  onGenerate: (resolution: string) => void;
}) {
  const cast = action.castId;

  return (
    <div className="flex flex-col gap-4">
      <div className="border-2 border-[#1C2840] bg-[#EDE8C8] p-4">
        <div className="flex items-center gap-3">
          <span
            className="block h-10 w-10 border-2 border-[#1C2840] bg-[#C0B896]"
            aria-hidden="true"
          />
          <div>
            <p className="font-heading text-[7px] text-[#1C2840]">{action.characterName}</p>
            <p className="mt-1 font-sans text-[18px] text-[#5A5040]">
              Emotion needed:{" "}
              <strong className="text-[#1C2840]">{action.requiredEmotion}</strong>
            </p>
          </div>
        </div>
        <p className="mt-3 font-sans text-[16px] text-[#5A5040]">
          Cast ref: {cast}
        </p>
      </div>
      <button
        type="button"
        onClick={() =>
          onGenerate(`Generate variant: ${action.characterName} — ${action.requiredEmotion}`)
        }
        className="pixel-btn w-full bg-[#1C3A2A] text-white focus-visible:outline focus-visible:outline-4 focus-visible:outline-offset-2 focus-visible:outline-[#1C2840]"
      >
        Generate Variant ▶
      </button>
      <button
        type="button"
        onClick={() => onGenerate("Skip variant")}
        className="pixel-btn w-full bg-[#F8F4E0] text-[#1C2840] focus-visible:outline focus-visible:outline-4 focus-visible:outline-offset-2 focus-visible:outline-[#1C2840]"
      >
        Skip for now
      </button>
    </div>
  );
}

function InspectorDrawer({
  agent,
  open,
  onClose,
  onResolve,
  onOpenPicker,
}: {
  agent: WritersRoomAgent;
  open: boolean;
  onClose: () => void;
  onResolve: (agent: WritersRoomAgent, resolution: string) => void;
  onOpenPicker?: () => void;
}) {
  return (
    <>
      {/* Backdrop */}
      <div
        className={`fixed inset-0 z-40 bg-[#1C2840]/40 transition-opacity duration-200 ${open ? "opacity-100" : "pointer-events-none opacity-0"}`}
        onClick={onClose}
        aria-hidden="true"
      />
      {/* Panel */}
      <div
        className={`fixed right-0 top-0 z-50 flex h-screen w-[400px] flex-col border-l-4 border-[#1C2840] bg-[#F8F4E0] shadow-[-4px_0_0_#1C2840] transition-transform duration-200 ${open ? "translate-x-0" : "translate-x-full"}`}
        role="dialog"
        aria-label="Agent inspector"
      >
        <div className="flex shrink-0 items-center justify-between border-b-2 border-[#1C2840] px-5 py-3">
          <p className="font-heading text-[8px] uppercase tracking-[0.2em] text-[#1C3A2A]">
            Inspector
          </p>
          <button
            type="button"
            onClick={onClose}
            className="pixel-btn bg-[#F8F4E0] px-3 py-1 text-[#1C2840] hover:bg-[#EDE8C8]"
            aria-label="Close inspector"
          >
            ✕
          </button>
        </div>
        <div className="pixel-scroll min-h-0 flex-1 overflow-y-auto">
          <AgentInspector agent={agent} onResolve={onResolve} onOpenPicker={onOpenPicker} />
        </div>
      </div>
    </>
  );
}

const AgentInspector = memo(
  function AgentInspector({
    agent,
    onResolve,
    onOpenPicker,
  }: {
    agent: WritersRoomAgent;
    onResolve: (agent: WritersRoomAgent, resolution: string) => void;
    onOpenPicker?: () => void;
  }) {
    const action = agent.pendingAction;
    const secondaryActionLabel = action?.secondaryActionLabel;
    const isPickerAction =
      action?.kind === "cast-selection" || action?.kind === "background-selection";
    const isVariantAction = action?.kind === "variant-generation";

    const [logOpen, setLogOpen] = useState(false);
    const logScrollRef = useRef<HTMLDivElement>(null);

    // Auto-open log when agent starts working; keep open once opened
    useEffect(() => {
      if (agent.state === "working") setLogOpen(true);
    }, [agent.state]);

    // Auto-scroll to bottom when new log entries arrive
    useEffect(() => {
      if (logOpen && logScrollRef.current) {
        logScrollRef.current.scrollTop = logScrollRef.current.scrollHeight;
      }
    }, [logOpen, agent.logEntries.length]);

    return (
      <div className="flex flex-col gap-0 p-5 pt-6">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="font-heading text-[8px] uppercase tracking-[0.2em] text-[#1C3A2A]">
              Inspector
            </p>
            <h2 className="mt-3 font-heading text-[14px] leading-tight text-[#1C2840]">
              {agent.displayName}
            </h2>
          </div>
          <span className={`pixel-badge shrink-0 ${stateStyles[agent.state]}`}>
            {stateLabels[agent.state]}
          </span>
        </div>

        <p className="mt-5 text-[22px] leading-snug text-[#1C2840]">
          {action ? action.description : agent.message}
        </p>

        <div className="mt-5 border-2 border-[#1C2840] bg-[#F0EDD0] p-4 shadow-[inset_2px_2px_0_#1C2840]">
          <p className="font-heading text-[7px] uppercase tracking-wide text-[#1C3A2A]">
            ▸ Evidence
          </p>
          <p className="mt-2 text-[18px] leading-relaxed text-[#1C2840]">
            {action?.evidence ?? agent.progressDetail ?? "No extra evidence."}
          </p>
        </div>

        {action ? (
          <div className="mt-5 flex flex-col gap-3">
            {isVariantAction ? (
              <VariantGenerationPanel
                action={action}
                onGenerate={(resolution) => onResolve(agent, resolution)}
              />
            ) : isPickerAction ? (
              <>
                <button
                  type="button"
                  onClick={onOpenPicker}
                  className="pixel-btn w-full bg-[#1C3A2A] text-white focus-visible:outline focus-visible:outline-4 focus-visible:outline-offset-2 focus-visible:outline-[#1C2840]"
                >
                  {action.primaryActionLabel}
                </button>
                {secondaryActionLabel && (
                  <button
                    type="button"
                    onClick={() => onResolve(agent, secondaryActionLabel)}
                    className="pixel-btn w-full bg-[#F8F4E0] text-[#1C2840] focus-visible:outline focus-visible:outline-4 focus-visible:outline-offset-2 focus-visible:outline-[#1C2840]"
                  >
                    {secondaryActionLabel}
                  </button>
                )}
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => onResolve(agent, action.primaryActionLabel)}
                  className="pixel-btn w-full bg-[#1C3A2A] text-white focus-visible:outline focus-visible:outline-4 focus-visible:outline-offset-2 focus-visible:outline-[#1C2840]"
                >
                  {action.primaryActionLabel}
                </button>
                {secondaryActionLabel && (
                  <button
                    type="button"
                    onClick={() => onResolve(agent, secondaryActionLabel)}
                    className="pixel-btn w-full bg-[#F8F4E0] text-[#1C2840] focus-visible:outline focus-visible:outline-4 focus-visible:outline-offset-2 focus-visible:outline-[#1C2840]"
                  >
                    {secondaryActionLabel}
                  </button>
                )}
              </>
            )}
          </div>
        ) : agent.state === "generating" ? (
          <div className="mt-5 flex flex-col gap-3 border-2 border-[#C07010] bg-[#FFF8EC] p-4 shadow-[inset_2px_2px_0_#C07010]">
            <p className="font-heading text-[7px] uppercase tracking-wide text-[#C07010]">
              ▸ Generating...
            </p>
            <div className="h-3 w-full border-2 border-[#C07010] bg-[#EDE8C8] overflow-hidden">
              <div className="pixel-progress-bar" />
            </div>
            <p className="font-sans text-[17px] leading-snug text-[#5A5040]">
              AI is generating the asset. This can take up to a minute — hang tight.
            </p>
          </div>
        ) : (
          <div className="mt-5 border-2 border-[#1C3A2A] bg-[#D4ECD4] p-4 font-heading text-[8px] text-[#1C3A2A]">
            ▸ No input needed
          </div>
        )}

        <div className="mt-6 min-h-0 flex-1">
          <p className="font-heading text-[7px] uppercase tracking-[0.2em] text-[#1C3A2A]">
            Agent Trail
          </p>
          <ol className="pixel-scroll mt-3 min-h-0 flex-1 space-y-2 overflow-y-auto pr-1">
            {agent.eventTrail.slice(-5).map((event, index) => (
              <li
                key={`${agent.id}-trail-${index}`}
                className="border-l-4 border-[#1C2840] pl-3 text-[18px] text-[#1C2840]"
              >
                {event}
              </li>
            ))}
          </ol>
        </div>

        {/* Collapsible Log section */}
        <div className="mt-4 border-2 border-[#1C2840]">
          <button
            type="button"
            onClick={() => setLogOpen((o) => !o)}
            className="flex w-full items-center justify-between bg-[#1C2840] px-3 py-2 font-heading text-[8px] uppercase tracking-[0.2em] text-[#F8F4E0] hover:bg-[#2A3860]"
          >
            <span>▸ Log</span>
            <span className="text-[10px]">{logOpen ? "▲" : "▼"}</span>
          </button>
          {logOpen && (
            <div
              ref={logScrollRef}
              className="max-h-64 overflow-y-auto bg-[#1A1F2E] p-3 font-mono text-[11px] leading-relaxed"
            >
              {agent.logEntries.length === 0 ? (
                <p className="text-[#5A6080] italic">No output yet.</p>
              ) : (
                agent.logEntries.map((entry, i) => (
                  <LogEntryRow key={`${agent.id}-log-${i}`} entry={entry} />
                ))
              )}
            </div>
          )}
        </div>
      </div>
    );
  },
  (prev, next) =>
    prev.agent.id === next.agent.id &&
    prev.agent.state === next.agent.state &&
    prev.agent.logEntries.length === next.agent.logEntries.length &&
    prev.agent.logEntries === next.agent.logEntries &&
    prev.agent.pendingAction === next.agent.pendingAction &&
    prev.onResolve === next.onResolve &&
    prev.onOpenPicker === next.onOpenPicker,
);

function LogEntryRow({ entry }: { entry: LogEntry }) {
  const [expanded, setExpanded] = useState(false);

  if (entry.kind === "tool_call") {
    const truncated = entry.input.length > 120 ? entry.input.slice(0, 120) + "…" : entry.input;
    return (
      <div className="mb-1">
        <span className="text-[#F0C040]">→ {entry.toolName}(</span>
        <span className="text-[#A8B8D8]">{truncated}</span>
        <span className="text-[#F0C040]">)</span>
      </div>
    );
  }

  if (entry.kind === "generated_asset") {
    return (
      <div className="mb-2">
        <p className="text-[#4CAF50] mb-1">✓ {entry.message}</p>
        {entry.filePath && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={entry.filePath}
            alt="Generated asset"
            className="max-h-32 border-2 border-[#4CAF50]"
          />
        )}
      </div>
    );
  }

  if (entry.kind === "tool_result") {
    const truncated = entry.result.length > 120 ? entry.result.slice(0, 120) : entry.result;
    const hasMore = entry.result.length > 120;
    return (
      <div className="mb-1">
        <span className="text-[#4CAF50]">← {entry.toolName}: </span>
        <span className="text-[#A8B8D8]">{expanded ? entry.result : truncated}</span>
        {hasMore && (
          <button
            type="button"
            onClick={() => setExpanded((e) => !e)}
            className="ml-1 text-[#5C9BD6] underline"
          >
            {expanded ? "less" : "+more"}
          </button>
        )}
      </div>
    );
  }

  // chunk or output
  return (
    <div className="mb-1 whitespace-pre-wrap text-[#E8E8E8]">
      {entry.text}
    </div>
  );
}

// === Scene Beats Panel ===

const beatOpColor: Record<Beat["op"], string> = {
  scene:    "#1863A0",
  enter:    "#1C6A30",
  exit:     "#B81828",
  portrait: "#947210",
  say:      "#A06010",
  sfx:      "#1C3A2A",
  music:    "#6B3FA0",
  hold:     "#555555",
  effect:   "#6B3FA0",
};

function beatSummary(beat: Beat): string {
  switch (beat.op) {
    case "scene":    return `bg: ${beat.bg}${beat.transition ? ` · ${beat.transition}` : ""}`;
    case "enter":    return `${beat.char} → ${beat.slot} (${beat.portrait})`;
    case "exit":     return `${beat.char} ←`;
    case "portrait": return `${beat.char} → ${beat.portrait}`;
    case "say":      return beat.text.length > 72 ? `"${beat.text.slice(0, 72)}…"` : `"${beat.text}"`;
    case "sfx":      return beat.sound;
    case "music":    return beat.track ?? "stop";
    case "hold":     return String(beat.duration);
    case "effect":   return beat.kind;
  }
}

function SceneBeatsPanel({ script }: { script: SceneScript }) {
  const [expanded, setExpanded] = useState(false);

  return (
    <div className={`pixel-panel flex flex-col overflow-hidden${expanded ? " min-h-0 flex-1" : " shrink-0"}`}>
      <button
        onClick={() => setExpanded((e) => !e)}
        className="flex w-full shrink-0 items-center justify-between px-4 py-3 text-left hover:bg-[#1C2840]/5"
      >
        <p className="font-heading text-[8px] uppercase tracking-[0.2em] text-[#1C3A2A]">
          Scene Beats
        </p>
        <div className="flex items-center gap-3">
          <span className="font-heading text-[8px] text-[#1C2840]/50">
            {script.beats.length} beats
          </span>
          <span className="font-heading text-[8px] text-[#1C2840]">
            {expanded ? "▲" : "▼"}
          </span>
        </div>
      </button>

      {expanded && (
        <ol className="pixel-scroll min-h-0 flex-1 overflow-y-auto border-t-2 border-[#1C2840]">
          {script.beats.map((beat, i) => (
            <li
              key={beat.id}
              className="flex items-center gap-3 border-b-2 border-[#1C2840]/20 px-4 py-2"
            >
              <span className="w-5 shrink-0 font-heading text-[8px] text-[#1C2840]/40">
                {String(i + 1).padStart(2, "0")}
              </span>
              <span
                className="pixel-badge shrink-0 text-[10px]"
                style={{ color: beatOpColor[beat.op], borderColor: beatOpColor[beat.op] }}
              >
                {beat.op}
              </span>
              <span className="truncate text-[13px] text-[#1C2840]/70">
                {beatSummary(beat)}
              </span>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
