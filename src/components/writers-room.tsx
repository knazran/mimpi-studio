"use client";

import {
  baselineWritersRoomAgents,
  demoWritersRoomEvents,
  reduceWritersRoomEvents,
  type PendingAction,
  type RoomId,
  type WritersRoomAgent,
  type WritersRoomEvent,
  type WritersRoomFeedItem,
} from "@/lib/writers-room";
import { AssetPickerModal } from "@/components/asset-picker-modal";
import { RoomTabBar } from "@/components/room-tab-bar";
import type { CSSProperties } from "react";
import { useMemo, useState } from "react";

const stateLabels: Record<WritersRoomAgent["state"], string> = {
  idle: "Idle",
  working: "Working",
  "needs-attention": "Needs Attention",
  blocked: "Blocked",
  done: "Done",
  waiting: "Waiting",
  reviewing: "Reviewing",
  retrying: "Retrying",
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

function getFollowUpEvents(agentId: string): WritersRoomEvent[] {
  switch (agentId) {
    case "casting":
      return [
        { type: "scene_spec_produced", agentId: "scene-writer" },
        {
          type: "variant_missing",
          agentId: "acting-dir",
          characterName: "Vivian",
          requiredEmotion: "sad",
          castId: "vivian-base",
        },
      ];
    case "acting-dir":
      return [
        { type: "scene_check_passes", agentId: "director" },
        { type: "render_complete", agentId: "renderer" },
      ];
    default:
      return [];
  }
}

export function WritersRoomInterface() {
  const [events, setEvents] = useState<WritersRoomEvent[]>(demoWritersRoomEvents);
  const [activeRoom, setActiveRoom] = useState<RoomId>("writers-room");
  const [modalAction, setModalAction] = useState<PendingAction | null>(null);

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

  const selectedAgent =
    roomState.agents.find((a) => a.id === selectedAgentId) ?? roomState.agents[0];

  const handleRoomChange = (roomId: RoomId) => {
    setActiveRoom(roomId);
    const firstAttention =
      roomState.agents.find((a) => a.roomId === roomId && a.pendingAction) ??
      roomState.agents.find((a) => a.roomId === roomId);
    if (firstAttention) setSelectedAgentId(firstAttention.id);
  };

  const resolveAction = (agent: WritersRoomAgent, resolution: string) => {
    const action = agent.pendingAction;
    if (!action) return;

    const followUps = getFollowUpEvents(agent.id);
    setEvents((current) => [
      ...current,
      { type: "user_action_resolved", agentId: agent.id, actionId: action.id, resolution },
      ...followUps,
    ]);
    setModalAction(null);
  };

  const canOpenPicker =
    selectedAgent.pendingAction?.kind === "cast-selection" ||
    selectedAgent.pendingAction?.kind === "background-selection";

  return (
    <div className="min-h-screen bg-[#EDE8C8] font-sans text-[#1C2840]">
      <div className="mx-auto grid min-h-screen max-w-[1480px] grid-cols-1 gap-3 px-3 py-3 lg:grid-cols-[250px_minmax(560px,1fr)_360px]">
        <LiveFeed feed={roomState.feed} />

        <div className="flex flex-col">
          <RoomTabBar
            activeRoom={activeRoom}
            agents={roomState.agents}
            onRoomChange={handleRoomChange}
          />
          <RoomCanvas
            roomId={activeRoom}
            agents={roomState.agents.filter((a) => a.roomId === activeRoom)}
            selectedAgentId={selectedAgent.id}
            onSelect={setSelectedAgentId}
          />
        </div>

        <AgentInspector
          agent={selectedAgent}
          onResolve={resolveAction}
          onOpenPicker={canOpenPicker ? () => setModalAction(selectedAgent.pendingAction!) : undefined}
        />
      </div>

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

function LiveFeed({ feed }: { feed: WritersRoomFeedItem[] }) {
  return (
    <aside
      className="pixel-panel flex min-h-[180px] flex-col p-4 pt-6 lg:min-h-0"
      aria-label="Live feed"
    >
      <div>
        <p className="font-heading text-[8px] uppercase tracking-[0.2em] text-[#1C3A2A]">
          Story Log
        </p>
        <h1 className="mt-3 font-heading text-[14px] leading-tight text-[#1C2840]">
          Mimpi Studio
        </h1>
      </div>

      <ol className="mt-5 space-y-3 overflow-auto pr-1" aria-live="polite">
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

      <p className="gba-blink mt-3 text-[20px] text-[#1C3A2A]" aria-hidden="true" />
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
      <div className="absolute left-[36%] top-0 h-16 w-24 border-x-4 border-b-4 border-[#1C2840] bg-[#5C9BD6]" />
      <div className="absolute bottom-6 left-1/2 h-10 w-40 -translate-x-1/2 border-4 border-[#1C2840] bg-[#8B4513]" />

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
  const accent =
    action.castId === "vivian-base"
      ? "#E8435A"
      : action.castId === "marco-base"
      ? "#2F80ED"
      : "#00A676";

  return (
    <div className="flex flex-col gap-4">
      <div className="border-2 border-[#1C2840] bg-[#EDE8C8] p-4">
        <div className="flex items-center gap-3">
          <span
            className="block h-10 w-10 border-2 border-[#1C2840]"
            style={{ background: accent }}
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

  return (
    <aside
      className="pixel-panel flex min-h-[420px] flex-col p-5 pt-6 lg:min-h-0"
      aria-label="Agent inspector"
    >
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
      ) : (
        <div className="mt-5 border-2 border-[#1C3A2A] bg-[#D4ECD4] p-4 font-heading text-[8px] text-[#1C3A2A]">
          ▸ No input needed
        </div>
      )}

      <div className="mt-6 min-h-0 flex-1">
        <p className="font-heading text-[7px] uppercase tracking-[0.2em] text-[#1C3A2A]">
          Agent Trail
        </p>
        <ol className="mt-3 space-y-2 overflow-auto pr-1">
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
    </aside>
  );
}
