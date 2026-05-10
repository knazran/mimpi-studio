"use client";

import type { RoomId, WritersRoomAgent } from "@/lib/writers-room";

const rooms: { id: RoomId; label: string }[] = [
  { id: "writers-room", label: "Writers Room" },
  { id: "actors-room", label: "Actor's Room" },
  { id: "photo-room", label: "Photo Room" },
];

function attentionCount(agents: WritersRoomAgent[], roomId: RoomId): number {
  return agents.filter(
    (a) => a.roomId === roomId && (a.state === "needs-attention" || a.state === "blocked"),
  ).length;
}

export function RoomTabBar({
  activeRoom,
  agents,
  onRoomChange,
}: {
  activeRoom: RoomId;
  agents: WritersRoomAgent[];
  onRoomChange: (roomId: RoomId) => void;
}) {
  return (
    <div className="flex items-end gap-0 border-b-4 border-[#1C2840]" role="tablist" aria-label="Room navigation">
      {rooms.map((room) => {
        const isActive = room.id === activeRoom;
        const count = attentionCount(agents, room.id);
        return (
          <button
            key={room.id}
            role="tab"
            aria-selected={isActive}
            aria-controls={`canvas-${room.id}`}
            type="button"
            onClick={() => onRoomChange(room.id)}
            className={`relative flex items-center gap-2 px-4 py-2 font-heading text-[7px] uppercase tracking-[0.12em] transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F0C040] focus-visible:ring-inset ${
              isActive
                ? "z-10 -mb-[4px] border-4 border-b-0 border-[#1C2840] bg-[#F8F4E0] text-[#1C2840]"
                : "border-2 border-[#1C2840] bg-[#EDE8C8] text-[#1C2840] opacity-70 hover:opacity-100"
            }`}
          >
            {room.label}
            {!isActive && count > 0 && (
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
