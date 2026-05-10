"use client";

import type { ViewId, WritersRoomAgent } from "@/lib/writers-room";

const tabs: { id: ViewId; label: string }[] = [
  { id: "agent-studio", label: "Agent Studio" },
  { id: "cast-list", label: "Cast List" },
  { id: "background-list", label: "BG List" },
];

function attentionCount(agents: WritersRoomAgent[]): number {
  return agents.filter(
    (a) => a.state === "needs-attention" || a.state === "blocked",
  ).length;
}

export function RoomTabBar({
  activeRoom,
  agents,
  onRoomChange,
}: {
  activeRoom: ViewId;
  agents: WritersRoomAgent[];
  onRoomChange: (viewId: ViewId) => void;
}) {
  const count = attentionCount(agents);

  return (
    <div className="flex items-end gap-0 border-b-4 border-[#1C2840]" role="tablist" aria-label="Room navigation">
      {tabs.map((tab) => {
        const isActive = tab.id === activeRoom;
        return (
          <button
            key={tab.id}
            role="tab"
            aria-selected={isActive}
            aria-controls={`canvas-${tab.id}`}
            type="button"
            onClick={() => onRoomChange(tab.id)}
            className={`relative flex items-center gap-2 px-4 py-2 font-heading text-[7px] uppercase tracking-[0.12em] transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F0C040] focus-visible:ring-inset ${
              isActive
                ? "z-10 -mb-[4px] border-4 border-b-0 border-[#1C2840] bg-[#F8F4E0] text-[#1C2840]"
                : "border-2 border-[#1C2840] bg-[#EDE8C8] text-[#1C2840] opacity-70 hover:opacity-100"
            }`}
          >
            {tab.label}
            {tab.id === "agent-studio" && !isActive && count > 0 && (
              <span className="inline-flex h-4 min-w-4 items-center justify-center border border-[#E8435A] bg-[#E8435A] px-1 font-heading text-[6px] text-white">
                {count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
