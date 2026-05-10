"use client";

import {
  baselineWritersRoomAgents,
  demoWritersRoomEvents,
  reduceWritersRoomEvents,
  WritersRoomAgent,
  WritersRoomEvent,
} from "@/lib/writers-room";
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
  idle: "border-stone-300 bg-stone-100 text-stone-700",
  working: "border-sky-400 bg-sky-100 text-sky-900",
  "needs-attention": "border-amber-400 bg-amber-100 text-amber-950",
  blocked: "border-rose-500 bg-rose-100 text-rose-950",
  done: "border-emerald-400 bg-emerald-100 text-emerald-950",
  waiting: "border-slate-300 bg-slate-100 text-slate-700",
  reviewing: "border-violet-400 bg-violet-100 text-violet-950",
  retrying: "border-orange-400 bg-orange-100 text-orange-950",
};

export function WritersRoomInterface() {
  const [events, setEvents] =
    useState<WritersRoomEvent[]>(demoWritersRoomEvents);
  const roomState = useMemo(
    () => reduceWritersRoomEvents(baselineWritersRoomAgents, events),
    [events],
  );
  const firstAttentionAgent =
    roomState.agents.find((agent) => agent.pendingAction) ?? roomState.agents[0];
  const [selectedAgentId, setSelectedAgentId] = useState(firstAttentionAgent.id);
  const selectedAgent =
    roomState.agents.find((agent) => agent.id === selectedAgentId) ??
    firstAttentionAgent;

  const resolveAction = (agent: WritersRoomAgent, resolution: string) => {
    const action = agent.pendingAction;

    if (!action) {
      return;
    }

    setEvents((currentEvents) => [
      ...currentEvents,
      {
        type: "user_action_resolved",
        agentId: agent.id,
        actionId: action.id,
        resolution,
      },
    ]);
  };

  return (
    <div className="min-h-screen bg-[#f4efe6] text-stone-950">
      <div className="mx-auto grid min-h-screen max-w-[1480px] grid-cols-1 gap-4 px-4 py-4 lg:grid-cols-[250px_minmax(560px,1fr)_360px]">
        <LiveFeed feed={roomState.feed} />
        <RoomCanvas
          agents={roomState.agents}
          selectedAgentId={selectedAgent.id}
          onSelect={setSelectedAgentId}
        />
        <AgentInspector agent={selectedAgent} onResolve={resolveAction} />
      </div>
    </div>
  );
}

function LiveFeed({ feed }: { feed: ReturnType<typeof reduceWritersRoomEvents>["feed"] }) {
  return (
    <aside
      className="flex min-h-[180px] flex-col border border-stone-300 bg-[#fffaf0] p-4 shadow-[0_8px_0_rgba(41,37,36,0.12)] lg:min-h-0"
      aria-label="Live feed"
    >
      <div>
        <p className="text-xs font-bold uppercase tracking-[0.24em] text-stone-500">
          Live Feed
        </p>
        <h1 className="mt-2 text-2xl font-black leading-none text-stone-950">
          Writers Room
        </h1>
      </div>

      <ol className="mt-5 space-y-3 overflow-auto pr-1" aria-live="polite">
        {feed.map((item) => (
          <li key={item.id} className="border-l-4 border-stone-300 pl-3">
            <time className="text-xs font-bold text-stone-500">
              {item.timestamp}
            </time>
            <p className="mt-1 text-sm leading-snug text-stone-800">
              {item.message}
            </p>
          </li>
        ))}
      </ol>
    </aside>
  );
}

function RoomCanvas({
  agents,
  selectedAgentId,
  onSelect,
}: {
  agents: WritersRoomAgent[];
  selectedAgentId: string;
  onSelect: (agentId: string) => void;
}) {
  return (
    <section
      className="relative min-h-[560px] overflow-hidden border-2 border-stone-800 bg-[#cfc3a7] shadow-[0_8px_0_rgba(41,37,36,0.22)]"
      aria-label="Writers room canvas"
    >
      <div className="absolute inset-0 bg-[linear-gradient(90deg,rgba(68,64,60,0.16)_1px,transparent_1px),linear-gradient(0deg,rgba(68,64,60,0.16)_1px,transparent_1px)] bg-[size:42px_42px]" />
      <div className="absolute inset-6 border-4 border-double border-stone-700/70 bg-[#dfd3b8]/60" />
      <div className="absolute left-[36%] top-0 h-16 w-24 border-x-4 border-b-4 border-stone-700 bg-[#b08968]" />
      <div className="absolute bottom-6 left-1/2 h-10 w-40 -translate-x-1/2 border-4 border-stone-700 bg-[#8d6e63]" />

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
      className={`absolute flex -translate-x-1/2 -translate-y-1/2 flex-col items-center outline-none transition-transform focus-visible:ring-4 focus-visible:ring-stone-950 ${
        selected ? "z-20 scale-105" : "z-10 hover:scale-105"
      }`}
      style={{ left: `${agent.station.x}%`, top: `${agent.station.y}%` }}
    >
      <span
        className={`mb-2 min-w-28 border-2 px-2 py-1 text-center text-xs font-black uppercase tracking-wide shadow-[0_4px_0_rgba(41,37,36,0.18)] ${
          selected
            ? "border-stone-950 bg-white"
            : "border-stone-700 bg-[#fffaf0]"
        } ${hasAttention ? "ring-4 ring-amber-300" : ""}`}
      >
        {agent.station.label}
      </span>

      <span className="relative grid h-24 w-24 place-items-center">
        <span
          className={`absolute inset-x-3 bottom-0 h-9 border-2 border-stone-800 bg-[#6d4c41] ${
            hasAttention ? "shadow-[0_0_0_6px_rgba(251,191,36,0.36)]" : ""
          }`}
        />
        <PixelAgentSprite agent={agent} />
        {agent.state === "done" && (
          <span className="absolute -right-1 bottom-4 grid h-6 w-6 place-items-center rounded-full border-2 border-stone-950 bg-emerald-300 text-xs font-black">
            OK
          </span>
        )}
      </span>

      <span
        className={`mt-2 border px-2 py-1 text-[11px] font-bold ${stateStyles[agent.state]}`}
      >
        {stateLabels[agent.state]}
      </span>

      {agent.pendingAction && (
        <span className="absolute -top-8 left-1/2 flex -translate-x-1/2 flex-col items-center">
          <span className="animate-[attention-pulse_1.3s_ease-in-out_infinite] rounded-full border-2 border-stone-950 bg-amber-300 px-2 py-1 text-sm font-black text-stone-950">
            !
          </span>
          <span className="mt-1 whitespace-nowrap border border-stone-950 bg-white px-2 py-1 text-xs font-black text-stone-950 shadow-[0_3px_0_rgba(41,37,36,0.18)]">
            {agent.pendingAction.title}
          </span>
        </span>
      )}
    </button>
  );
}

function PixelAgentSprite({ agent }: { agent: WritersRoomAgent }) {
  return (
    <span
      className={`pixel-agent pixel-agent--${agent.id} pixel-agent--${agent.state}`}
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

function AgentInspector({
  agent,
  onResolve,
}: {
  agent: WritersRoomAgent;
  onResolve: (agent: WritersRoomAgent, resolution: string) => void;
}) {
  const action = agent.pendingAction;
  const secondaryActionLabel = action?.secondaryActionLabel;

  return (
    <aside
      className="flex min-h-[420px] flex-col border border-stone-300 bg-[#fffaf0] p-5 shadow-[0_8px_0_rgba(41,37,36,0.12)] lg:min-h-0"
      aria-label="Agent inspector"
    >
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.22em] text-stone-500">
            Agent Inspector
          </p>
          <h2 className="mt-2 text-3xl font-black leading-none">
            {agent.displayName}
          </h2>
        </div>
        <span
          className={`shrink-0 border px-2 py-1 text-xs font-black ${stateStyles[agent.state]}`}
        >
          {stateLabels[agent.state]}
        </span>
      </div>

      <p className="mt-5 text-base leading-snug text-stone-800">
        {action ? action.description : agent.message}
      </p>

      <div className="mt-5 border border-stone-300 bg-white p-4">
        <p className="text-xs font-bold uppercase tracking-[0.18em] text-stone-500">
          Evidence
        </p>
        <p className="mt-2 text-sm leading-relaxed text-stone-800">
          {action?.evidence ?? agent.progressDetail ?? "No extra evidence."}
        </p>
      </div>

      {action ? (
        <div className="mt-5 flex flex-col gap-3">
          <button
            type="button"
            onClick={() => onResolve(agent, action.primaryActionLabel)}
            className="border-2 border-stone-950 bg-stone-950 px-4 py-3 text-sm font-black uppercase tracking-wide text-white transition hover:-translate-y-0.5 hover:shadow-[0_5px_0_rgba(41,37,36,0.25)] focus-visible:outline focus-visible:outline-4 focus-visible:outline-offset-2 focus-visible:outline-stone-950"
          >
            {action.primaryActionLabel}
          </button>
          {secondaryActionLabel && (
            <button
              type="button"
              onClick={() => onResolve(agent, secondaryActionLabel)}
              className="border-2 border-stone-950 bg-white px-4 py-3 text-sm font-black uppercase tracking-wide text-stone-950 transition hover:-translate-y-0.5 hover:shadow-[0_5px_0_rgba(41,37,36,0.16)] focus-visible:outline focus-visible:outline-4 focus-visible:outline-offset-2 focus-visible:outline-stone-950"
            >
              {secondaryActionLabel}
            </button>
          )}
        </div>
      ) : (
        <div className="mt-5 border border-emerald-300 bg-emerald-50 p-4 text-sm font-bold text-emerald-950">
          No human input needed right now.
        </div>
      )}

      <div className="mt-6 min-h-0 flex-1">
        <p className="text-xs font-bold uppercase tracking-[0.18em] text-stone-500">
          Agent Trail
        </p>
        <ol className="mt-3 space-y-2 overflow-auto pr-1">
          {agent.eventTrail.slice(-5).map((event, index) => (
            <li
              key={`${agent.id}-trail-${index}`}
              className="border-l-4 border-stone-300 pl-3 text-sm text-stone-800"
            >
              {event}
            </li>
          ))}
        </ol>
      </div>
    </aside>
  );
}
