"use client";

import {
  baselineWritersRoomAgents,
  reduceWritersRoomEvents,
  type LogEntry,
  type PendingAction,
  type RoomId,
  type WritersRoomAgent,
  type WritersRoomEvent,
  type WritersRoomFeedItem,
} from "@/lib/writers-room";
import { AssetPickerModal } from "@/components/asset-picker-modal";
import { CastLibraryModal } from "@/components/cast-library-modal";
import { RoomTabBar } from "@/components/room-tab-bar";
import { useRouter } from "next/navigation";
import type { CSSProperties } from "react";
import { memo, useEffect, useMemo, useRef, useState } from "react";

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

const roomBadge: Record<RoomId, { label: string; color: string }> = {
  "writers-room": { label: "WR", color: "#1C3A2A" },
  "actors-room": { label: "AR", color: "#7A4A00" },
  "photo-room": { label: "PR", color: "#1A3A5C" },
};

const roomTileConfig: Record<RoomId, { primary: string; secondary: string }> = {
  "writers-room": { primary: "#8DB87A", secondary: "#7BAE6B" },
  "actors-room": { primary: "#C4A46B", secondary: "#B8944A" },
  "photo-room": { primary: "#7A9EB8", secondary: "#6B8EA8" },
};

export function WritersRoomInterface() {
  const [events, setEvents] = useState<WritersRoomEvent[]>([]);
  const [activeRoom, setActiveRoom] = useState<RoomId>("writers-room");
  const [modalAction, setModalAction] = useState<PendingAction | null>(null);
  const [castLibraryOpen, setCastLibraryOpen] = useState(false);

  useEffect(() => {
    const id = sessionStorage.getItem("mimpi-scene-id");
    if (!id) return;

    const es = new EventSource(`/api/scenes/${id}/stream`);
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
  }, []);

  const roomState = useMemo(
    () => reduceWritersRoomEvents(baselineWritersRoomAgents, events),
    [events],
  );

  const firstAttentionInRoom =
    roomState.agents.find(
      (a) => a.roomId === activeRoom && a.pendingAction,
    ) ?? roomState.agents.find((a) => a.roomId === activeRoom);

  const [selectedAgentId, setSelectedAgentId] = useState(
    firstAttentionInRoom?.id ?? roomState.agents[0].id,
  );
  const [drawerOpen, setDrawerOpen] = useState(false);

  const selectedAgent =
    roomState.agents.find((a) => a.id === selectedAgentId) ?? roomState.agents[0];

  const handleRoomChange = (roomId: RoomId) => {
    setActiveRoom(roomId);
    const firstAttention =
      roomState.agents.find((a) => a.roomId === roomId && a.pendingAction) ??
      roomState.agents.find((a) => a.roomId === roomId);
    if (firstAttention) setSelectedAgentId(firstAttention.id);
  };

  const handleAgentSelect = (id: string) => {
    setSelectedAgentId(id);
    setDrawerOpen(true);
  };

  const resolveAction = (agent: WritersRoomAgent, resolution: string) => {
    const action = agent.pendingAction;
    if (!action) return;
    const sceneId = sessionStorage.getItem("mimpi-scene-id") ?? undefined;

    setEvents((current) => [
      ...current,
      { type: "user_action_resolved", agentId: agent.id, actionId: action.id, resolution },
    ]);
    setModalAction(null);

    // Fire-and-forget — SSE stream delivers agent_tool_call/result and asset_generated events
    fetch(`/api/agents/${agent.id}/resolve`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        message: action.title,
        resolution,
        sceneId,
        kind: action.kind,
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

  const canPlay =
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
      <div className="grid h-full grid-cols-1 gap-3 px-3 py-3 lg:grid-cols-[360px_1fr]">
        <LiveFeed feed={roomState.feed} canPlay={canPlay} onPlay={playScene} />

        <div className="flex flex-col overflow-y-auto">
          <RoomTabBar
            activeRoom={activeRoom}
            agents={roomState.agents}
            onRoomChange={handleRoomChange}
          />
          <RoomCanvas
            roomId={activeRoom}
            agents={roomState.agents.filter((a) => a.roomId === activeRoom)}
            selectedAgentId={selectedAgent.id}
            onSelect={handleAgentSelect}
            onCastLibraryOpen={() => setCastLibraryOpen(true)}
          />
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

      <CastLibraryModal
        isOpen={castLibraryOpen}
        onClose={() => setCastLibraryOpen(false)}
      />
    </div>
  );
}

function LiveFeed({
  feed,
  canPlay = false,
  onPlay,
}: {
  feed: WritersRoomFeedItem[];
  canPlay?: boolean;
  onPlay?: () => void;
}) {
  return (
    <aside
      className="pixel-panel flex flex-col overflow-hidden p-4 pt-6"
      aria-label="Live feed"
    >
      <div className="shrink-0">
        <p className="font-heading text-[8px] uppercase tracking-[0.2em] text-[#1C3A2A]">
          Story Log
        </p>
        <h1 className="mt-3 font-heading text-[14px] leading-tight text-[#1C2840]">
          Mimpi Studio
        </h1>
      </div>

      <ol className="pixel-scroll mt-5 min-h-0 flex-1 space-y-3 overflow-y-auto pr-1" aria-live="polite">
        {feed.map((item) => {
          const badge = roomBadge[item.roomId];
          return (
            <li key={item.id} className="border-l-4 border-[#1C2840] pl-3">
              <div className="flex items-center gap-2">
                <time className="font-heading text-[8px] text-[#F0C040]">{item.timestamp}</time>
                <span
                  className="pixel-badge text-[10px]"
                  style={{ color: badge.color, borderColor: badge.color }}
                  title={item.roomId}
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
  onCastLibraryOpen,
}: {
  roomId: RoomId;
  agents: WritersRoomAgent[];
  selectedAgentId: string;
  onSelect: (agentId: string) => void;
  onCastLibraryOpen?: () => void;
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
      <RoomDecor roomId={roomId} onCastLibraryOpen={onCastLibraryOpen} />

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

function RoomDecor({ roomId, onCastLibraryOpen }: { roomId: RoomId; onCastLibraryOpen?: () => void }) {
  if (roomId === "writers-room") return <WritersRoomDecor />;
  if (roomId === "actors-room") return <ActorsRoomDecor onCastLibraryOpen={onCastLibraryOpen ?? (() => {})} />;
  if (roomId === "photo-room") return <PhotoRoomDecor />;
  return null;
}

function WritersRoomDecor() {
  return (
    <>
      {/* Wall tint */}
      <div className="pointer-events-none absolute left-0 right-0 top-0 z-[1] h-[42%] border-b-2 border-[#1C2840] bg-white/10" />

      {/* Ceiling light strip */}
      <div className="prop-flicker pointer-events-none absolute left-1/2 top-0 z-[2] h-[6px] w-1/3 -translate-x-1/2 border-x-2 border-b-2 border-[#1C2840] bg-[#F0C040]" />

      {/* Window with curtains */}
      <div className="pointer-events-none absolute left-[22%] top-0 z-[2] h-[22%] w-[18%] border-x-3 border-b-3 border-[#1C2840] bg-[#9BC8E8]">
        <div className="absolute left-0 top-0 h-full w-[28%] border-r-2 border-[#1C2840] bg-[#E8435A]" />
        <div className="absolute right-0 top-0 h-full w-[28%] border-l-2 border-[#1C2840] bg-[#E8435A]" />
        <div className="absolute left-0 right-0 top-1/2 h-[2px] bg-[#1C2840]" />
        <div className="absolute bottom-0 left-1/2 top-0 w-[2px] bg-[#1C2840]" />
      </div>

      {/* Bookshelf */}
      <div className="pointer-events-none absolute left-[4%] top-[8%] z-[3] h-[32%] w-[22%] border-3 border-[#1C2840] bg-[#5C3317]">
        <div className="absolute left-0 right-0 top-[35%] h-[2px] bg-[#1C2840]" />
        <div className="absolute left-0 right-0 top-[68%] h-[2px] bg-[#1C2840]" />
        {[
          { l: "5%", bg: "#E8435A" },
          { l: "18%", bg: "#5C9BD6" },
          { l: "31%", bg: "#F0C040" },
          { l: "44%", bg: "#4CAF50" },
          { l: "57%", bg: "#E8435A", h: "65%" },
          { l: "70%", bg: "#9B59B6" },
          { l: "83%", bg: "#F0C040", h: "72%" },
        ].map(({ l, bg, h = "80%" }, i) => (
          <div
            key={i}
            className="absolute bottom-0 w-[11%] border-2 border-[#1C2840]"
            style={{ left: l, background: bg, height: h }}
          />
        ))}
      </div>

      {/* Whiteboard */}
      <div className="pointer-events-none absolute right-[4%] top-[6%] z-[3] h-[28%] w-[26%] border-4 border-[#8B6914] bg-[#F5F0DC]">
        <div className="absolute left-[10%] right-[10%] top-[22%] h-[2px] bg-[#1C2840]/20" />
        <div className="absolute left-[10%] right-[10%] top-[44%] h-[2px] bg-[#1C2840]/20" />
        <div className="absolute left-[10%] right-[10%] top-[66%] h-[2px] bg-[#1C2840]/20" />
        <span className="absolute left-[8%] top-[10%] font-heading text-[6px] text-[#1C2840]/40">
          ACT I →
        </span>
        <div className="absolute bottom-[8%] right-[6%] h-[10%] w-[20%] border-2 border-[#1C2840] bg-[#D4B060]" />
      </div>

      {/* Corkboard */}
      <div className="pointer-events-none absolute left-[30%] top-[6%] z-[3] h-[22%] w-[16%] border-3 border-[#1C2840] bg-[#C8A060]">
        <div className="absolute left-[10%] top-[10%] h-[5px] w-[5px] rounded-full border-[1.5px] border-[#1C2840] bg-[#E8435A]" />
        <div className="absolute right-[10%] top-[10%] h-[5px] w-[5px] rounded-full border-[1.5px] border-[#1C2840] bg-[#F0C040]" />
        <div className="absolute left-[8%] top-[20%] h-[25%] w-[40%] -rotate-[5deg] border-[1.5px] border-[#1C2840] bg-[#F0C040]" />
        <div className="absolute left-[20%] top-[55%] h-[28%] w-[50%] rotate-[3deg] border-[1.5px] border-[#1C2840] bg-[#D4E8F7]" />
      </div>

      {/* Woven rug */}
      <div
        className="pointer-events-none absolute bottom-[8%] left-1/2 z-[4] h-[7%] w-[55%] -translate-x-1/2 border-2 border-[#1C2840]"
        style={{ background: "repeating-linear-gradient(90deg,#B85050 0 12%,#D48080 12% 24%)" }}
      />

      {/* Plant leaves */}
      <div className="prop-sway pointer-events-none absolute bottom-[13%] left-[3.5%] z-[4] h-[14%] w-[8%] rounded-[50%_60%_30%_50%] border-2 border-[#1C2840] bg-[#3A7A2A]" />
      {/* Plant pot */}
      <div className="pointer-events-none absolute bottom-[9%] left-[5%] z-[5] h-[6%] w-[5%] border-2 border-[#1C2840] bg-[#A0522D]" />

      {/* Main desk */}
      <div className="pointer-events-none absolute bottom-[14%] left-1/2 z-[5] h-[10%] w-[38%] -translate-x-1/2 border-3 border-[#1C2840] bg-[#8B4513]">
        <div className="absolute bottom-[-70%] left-[6%] h-[70%] w-[8%] border-2 border-[#1C2840] bg-[#6B3010]" />
        <div className="absolute bottom-[-70%] right-[6%] h-[70%] w-[8%] border-2 border-[#1C2840] bg-[#6B3010]" />
      </div>

      {/* Papers on desk */}
      <div className="pointer-events-none absolute bottom-[21%] left-[42%] z-[6] h-[8%] w-[8%] -rotate-[3deg] border-2 border-[#1C2840] bg-[#F8F4E0]" />
      {/* Coffee mug */}
      <div className="pointer-events-none absolute bottom-[22%] left-[60%] z-[6] h-[6%] w-[4%] border-2 border-[#1C2840] bg-[#E8435A]" />

      {/* Side table */}
      <div className="pointer-events-none absolute bottom-[14%] right-[5%] z-[5] h-[8%] w-[10%] border-3 border-[#1C2840] bg-[#8B4513]" />
      {/* Lamp base */}
      <div className="pointer-events-none absolute bottom-[20%] right-[8%] z-[6] h-[9%] w-[2%] border-2 border-[#1C2840] bg-[#888]" />
      {/* Lamp shade */}
      <div className="prop-flicker pointer-events-none absolute bottom-[28%] right-[5%] z-[6] h-[5%] w-[8%] rounded-sm border-2 border-[#1C2840] bg-[#F0C040]" style={{ animationDuration: "5.3s" }} />
    </>
  );
}

function ActorsRoomDecor({ onCastLibraryOpen }: { onCastLibraryOpen: () => void }) {
  return (
    <>
      {/* Wall tint */}
      <div className="pointer-events-none absolute left-0 right-0 top-0 z-[1] h-[42%] border-b-2 border-[#1C2840] bg-[#FFDC8C]/12" />

      {/* Star on wall */}
      <div
        className="pointer-events-none absolute left-[6%] top-[8%] z-[3] h-[8%] w-[8%] border-2 border-[#1C2840] bg-[#F0C040]"
        style={{ clipPath: "polygon(50% 0%,61% 35%,98% 35%,68% 57%,79% 91%,50% 70%,21% 91%,32% 57%,2% 35%,39% 35%)" }}
      />

      {/* Costume on wall hook */}
      <div className="pointer-events-none absolute left-[16%] top-[8%] z-[3] h-[26%] w-[9%] rounded-b border-2 border-[#1C2840] bg-[#E8435A]" />

      {/* Cast Wall corkboard — clickable, fits between costume (ends ~25%) and mirror (starts ~39%) */}
      <button
        type="button"
        onClick={onCastLibraryOpen}
        aria-label="Open Cast Library"
        className="group absolute left-[26%] top-[6%] z-[4] h-[30%] w-[12%] cursor-pointer border-[3px] border-[#1C2840] bg-[#C49A3C] shadow-[3px_3px_0_#1C2840] transition-all hover:border-[#E8435A] hover:shadow-[3px_3px_0_#E8435A] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1C2840]"
      >
        {/* Pins */}
        <div className="absolute left-[14%] top-[7%] h-[6px] w-[6px] rounded-full border border-[#1C2840] bg-[#E8435A]" />
        <div className="absolute right-[14%] top-[7%] h-[6px] w-[6px] rounded-full border border-[#1C2840] bg-[#E8435A]" />
        {/* Portrait thumbnail placeholders */}
        <div className="absolute left-[10%] top-[20%] h-[32%] w-[36%] border-2 border-[#1C2840] bg-[#D8CFA0]" />
        <div className="absolute right-[10%] top-[20%] h-[32%] w-[36%] border-2 border-[#1C2840] bg-[#D8CFA0]" />
        {/* "VIEW ALL" hint on hover */}
        <p className="absolute inset-x-0 top-[56%] text-center font-body text-[10px] leading-none text-[#1C2840]/0 transition-colors group-hover:text-[#1C2840]/60">VIEW ALL</p>
        {/* Label strip */}
        <div className="absolute bottom-0 left-0 right-0 border-t-2 border-[#1C2840] bg-[#1C2840] px-1 py-[3px]">
          <p className="text-center font-heading text-[5px] leading-none text-[#F0C040] group-hover:text-[#E8435A]">★ CAST WALL</p>
        </div>
      </button>

      {/* Vanity light strip */}
      <div className="pointer-events-none absolute left-1/2 top-[6%] z-[3] h-[4%] w-[30%] -translate-x-1/2 border-2 border-[#1C2840] bg-[#3A3A3A]">
        {[8, 28, 48, 68, 88].map((left, i) => (
          <div
            key={i}
            className="prop-flicker absolute top-1/2 h-[8px] w-[8px] -translate-y-1/2 rounded-full border-[1.5px] border-[#1C2840] bg-[#F0C040]"
            style={{ left: `${left}%`, animationDelay: `${i * 0.25}s` }}
          />
        ))}
      </div>

      {/* Large mirror */}
      <div className="pointer-events-none absolute left-1/2 top-[5%] z-[3] h-[35%] w-[22%] -translate-x-1/2 border-[5px] border-[#C8A000] outline outline-2 outline-offset-[-7px] outline-[#1C2840]"
        style={{ background: "linear-gradient(135deg,#E8EDF5 0%,#C8D0E0 40%,#E8EDF5 70%,#D0D8EC 100%)" }}>
        <div className="absolute left-[10%] top-[10%] h-[40%] w-[20%] bg-white/40" />
      </div>

      {/* Clothing rack bar */}
      <div className="pointer-events-none absolute right-[5%] top-[10%] z-[3] h-[3px] w-[30%] border-2 border-[#1C2840] bg-[#888]" />
      {/* Rack poles */}
      <div className="pointer-events-none absolute right-[5%] top-[10%] z-[3] h-[26%] w-[2px] border-[1.5px] border-[#1C2840] bg-[#666]" />
      <div className="pointer-events-none absolute right-[33%] top-[10%] z-[3] h-[26%] w-[2px] border-[1.5px] border-[#1C2840] bg-[#666]" />

      {/* Garments */}
      {[
        { right: "6%", bg: "#E8435A" },
        { right: "12%", bg: "#5C9BD6" },
        { right: "18%", bg: "#F0C040" },
        { right: "24%", bg: "#9B59B6" },
      ].map(({ right, bg }, i) => (
        <div
          key={i}
          className="pointer-events-none absolute top-[14%] z-[4] h-[16%] w-[5%] rounded-b border-2 border-t-0 border-[#1C2840]"
          style={{ right, background: bg }}
        />
      ))}

      {/* Makeup table */}
      <div className="pointer-events-none absolute bottom-[14%] left-[5%] z-[5] h-[10%] w-[28%] border-3 border-[#1C2840] bg-[#C8A060]" />

      {/* Makeup products */}
      {[
        { left: "8%", bg: "#E8435A", h: "7%" },
        { left: "12%", bg: "#F0C040", h: "7%" },
        { left: "16%", bg: "#5C9BD6", h: "7%" },
        { left: "20%", bg: "#E8435A", h: "5%" },
      ].map(({ left, bg, h }, i) => (
        <div
          key={i}
          className="pointer-events-none absolute bottom-[22%] z-[6] w-[2.5%] rounded-sm border-2 border-[#1C2840]"
          style={{ left, background: bg, height: h }}
        />
      ))}

      {/* Small mirror on table */}
      <div className="pointer-events-none absolute bottom-[22%] left-[8%] z-[6] h-[10%] w-[5%] border-3 border-[#C8A000] bg-[#D8E0F0]" />

      {/* Stool */}
      <div className="pointer-events-none absolute bottom-[14%] left-[38%] z-[5] h-[7%] w-[8%] border-3 border-[#1C2840] bg-[#5C3317]" />
      <div className="pointer-events-none absolute bottom-[10%] left-[40%] z-[4] h-[10%] w-[1.5%] border-2 border-[#1C2840] bg-[#3A2010]" />
      <div className="pointer-events-none absolute bottom-[10%] left-[46%] z-[4] h-[10%] w-[1.5%] border-2 border-[#1C2840] bg-[#3A2010]" />

      {/* Purple rug */}
      <div
        className="pointer-events-none absolute bottom-[8%] left-1/2 z-[4] h-[7%] w-[55%] -translate-x-1/2 border-2 border-[#1C2840]"
        style={{ background: "repeating-linear-gradient(90deg,#8050A0 0 12%,#A070C0 12% 24%)" }}
      />
    </>
  );
}

function PhotoRoomDecor() {
  return (
    <>
      {/* Wall tint */}
      <div className="pointer-events-none absolute left-0 right-0 top-0 z-[1] h-[42%] border-b-2 border-[#1C2840] bg-[#8CB4DC]/12" />

      {/* Backdrop stands */}
      <div className="pointer-events-none absolute left-[29%] top-0 z-[1] h-[90%] w-[2px] border-[1.5px] border-[#1C2840] bg-[#555]" />
      <div className="pointer-events-none absolute right-[29%] top-0 z-[1] h-[90%] w-[2px] border-[1.5px] border-[#1C2840] bg-[#555]" />

      {/* Backdrop paper */}
      <div
        className="pointer-events-none absolute left-1/2 top-0 z-[2] h-[60%] w-[42%] -translate-x-1/2 border-x-3 border-b-3 border-[#1C2840]"
        style={{ background: "linear-gradient(180deg,#F5ECD8 0%,#E8D8BC 100%)" }}
      />

      {/* Studio light arms */}
      <div
        className="pointer-events-none absolute left-[8%] top-0 z-[3] h-[30%] w-[2px] origin-top border-[1.5px] border-[#1C2840] bg-[#888]"
        style={{ transform: "rotate(20deg)" }}
      />
      <div
        className="pointer-events-none absolute right-[8%] top-0 z-[3] h-[30%] w-[2px] origin-top border-[1.5px] border-[#1C2840] bg-[#888]"
        style={{ transform: "rotate(-20deg)" }}
      />

      {/* Studio lights */}
      <div
        className="prop-flicker pointer-events-none absolute left-[4%] top-[20%] z-[3] h-[6%] w-[12%] rounded-sm border-2 border-[#1C2840] bg-[#F0C040]"
        style={{ transform: "rotate(20deg)", animationDuration: "4.1s" }}
      />
      <div
        className="prop-flicker pointer-events-none absolute right-[4%] top-[20%] z-[3] h-[6%] w-[12%] rounded-sm border-2 border-[#1C2840] bg-[#F0C040]"
        style={{ transform: "rotate(-20deg)", animationDuration: "3.7s" }}
      />

      {/* Ring light */}
      <div
        className="prop-flicker pointer-events-none absolute left-[8%] top-[5%] z-[3] h-[22%] w-[16%] rounded-full border-[5px] border-[#F0C040]"
        style={{ animationDuration: "5.9s" }}
      />
      {/* Ring light stand */}
      <div className="pointer-events-none absolute left-[14%] top-[22%] z-[2] h-[25%] w-[2px] border-[1.5px] border-[#1C2840] bg-[#888]" />

      {/* Photo print on wall */}
      <div className="pointer-events-none absolute right-[5%] top-[8%] z-[3] h-[16%] w-[12%] border-3 border-[#1C2840] bg-[#E8D8C8]">
        <div className="absolute inset-1 bg-[#9BB8D0]" />
      </div>

      {/* Tripod legs */}
      <div
        className="pointer-events-none absolute bottom-0 right-[16%] z-[5] h-[30%] w-[2px] origin-bottom border-[1.5px] border-[#1C2840] bg-[#555]"
        style={{ transform: "rotate(-15deg)" }}
      />
      <div
        className="pointer-events-none absolute bottom-0 right-[8%] z-[5] h-[30%] w-[2px] origin-bottom border-[1.5px] border-[#1C2840] bg-[#555]"
        style={{ transform: "rotate(15deg)" }}
      />
      <div className="pointer-events-none absolute bottom-0 right-[12%] z-[5] h-[38%] w-[2px] border-[1.5px] border-[#1C2840] bg-[#555]" />

      {/* Camera body */}
      <div className="pointer-events-none absolute bottom-[34%] right-[6%] z-[6] h-[9%] w-[14%] border-2 border-[#1C2840] bg-[#222]">
        <div className="absolute left-[12%] top-1/2 h-[80%] w-[35%] -translate-y-1/2 rounded-full border-2 border-[#1C2840] bg-[#5C9BD6]" />
        {/* Hot shoe */}
        <div className="absolute left-[30%] top-[-40%] h-[40%] w-[20%] border-2 border-[#1C2840] bg-[#333]" />
      </div>

      {/* Preview monitor */}
      <div className="pointer-events-none absolute bottom-[16%] left-[5%] z-[5] h-[14%] w-[16%] border-3 border-[#1C2840] bg-[#1C2840]">
        <div
          className="absolute inset-[3px]"
          style={{ background: "linear-gradient(135deg,#2A4080 0%,#1A3060 100%)" }}
        />
        <div className="absolute bottom-[-25%] left-[35%] right-[35%] h-[25%] border-2 border-[#1C2840] bg-[#444]" />
      </div>

      {/* Equipment bag */}
      <div className="pointer-events-none absolute bottom-[8%] left-[5%] z-[5] h-[14%] w-[12%] rounded-sm border-3 border-[#1C2840] bg-[#3A3A50]">
        <div className="absolute left-[20%] right-[20%] top-[-20%] h-[20%] rounded-t border-2 border-b-0 border-[#1C2840] bg-[#3A3A50]" />
      </div>

      {/* Floor rug */}
      <div
        className="pointer-events-none absolute bottom-[8%] left-1/2 z-[4] h-[6%] w-[45%] -translate-x-1/2 border-2 border-[#1C2840]"
        style={{ background: "repeating-linear-gradient(90deg,#3A5070 0 12%,#5070A0 12% 24%)" }}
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
