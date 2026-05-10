"use client";

import { useEffect, useState } from "react";
import type { BackgroundAsset } from "@/lib/types/scene-script";

export function BackgroundListView({ refreshKey = 0 }: { refreshKey?: number }) {
  const [backgrounds, setBackgrounds] = useState<BackgroundAsset[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    setError(null);
    fetch("/api/backgrounds")
      .then((r) => r.json())
      .then((data: { backgrounds: Record<string, BackgroundAsset> }) => {
        setBackgrounds(Object.values(data.backgrounds));
      })
      .catch(() => setError("Failed to load backgrounds. Refresh to retry."))
      .finally(() => setLoading(false));
  }, [refreshKey]);

  const selected = backgrounds.find((b) => b.id === selectedId) ?? null;

  return (
    <div className="flex min-h-0 flex-1 border-4 border-t-0 border-[#1C2840]">
      {/* Left: background list */}
      <div className="pixel-scroll w-[260px] shrink-0 overflow-y-auto border-r-4 border-[#1C2840] bg-[#EDE8C8]">
        <div className="border-b-2 border-[#1C2840] bg-[#1C2840] px-4 py-2">
          <p className="font-heading text-[7px] uppercase tracking-widest text-[#F0C040]">
            Backgrounds
          </p>
        </div>

        {loading && (
          <p className="p-4 font-body text-[16px] text-[#1C2840]/50">Loading…</p>
        )}

        {!loading && error && (
          <p className="p-4 font-body text-[16px] text-red-600">{error}</p>
        )}

        {!loading && !error && backgrounds.length === 0 && (
          <p className="p-4 font-body text-[16px] text-[#1C2840]/50">No backgrounds yet.</p>
        )}

        <ul>
          {backgrounds.map((bg) => {
            const isSelected = bg.id === selectedId;
            return (
              <li key={bg.id}>
                <button
                  type="button"
                  onClick={() => setSelectedId(isSelected ? null : bg.id)}
                  className={`flex w-full flex-col gap-2 border-b-2 border-[#1C2840] p-3 text-left transition-colors ${
                    isSelected
                      ? "bg-[#1C2840] text-[#F8F4E0]"
                      : "bg-[#EDE8C8] hover:bg-[#F8F4E0] text-[#1C2840]"
                  }`}
                >
                  {/* 16:9 thumbnail */}
                  <div
                    className="w-full overflow-hidden border-2 border-[#1C2840] bg-[#D0C8A0]"
                    style={{ aspectRatio: "16/9" }}
                  >
                    {bg.file && (
                      <img
                        src={bg.file}
                        alt={bg.id}
                        className="h-full w-full object-cover"
                      />
                    )}
                  </div>
                  <div className="min-w-0">
                    <p className="font-heading text-[7px] uppercase leading-tight tracking-wide">
                      {bg.id.replace(/_/g, " ")}
                    </p>
                    <div className="mt-1 flex flex-wrap gap-1">
                      {bg.tags.slice(0, 3).map((tag) => (
                        <span
                          key={tag}
                          className={`pixel-badge text-[10px] ${
                            isSelected ? "border-[#F0C040] text-[#F0C040]" : "text-[#5C9BD6]"
                          }`}
                        >
                          {tag}
                        </span>
                      ))}
                      {bg.tags.length > 3 && (
                        <span className={`pixel-badge text-[10px] ${isSelected ? "border-[#F0C040] text-[#F0C040]" : "text-[#1C2840]/40"}`}>
                          +{bg.tags.length - 3}
                        </span>
                      )}
                    </div>
                  </div>
                </button>
              </li>
            );
          })}
        </ul>
      </div>

      {/* Right: detail panel */}
      <div className="pixel-scroll min-h-0 flex-1 overflow-y-auto bg-[#F8F4E0]">
        {!selected ? (
          <div className="flex h-full items-center justify-center">
            <p className="font-body text-[20px] text-[#1C2840]/30">
              ← Select a background
            </p>
          </div>
        ) : (
          <div className="p-6">
            {/* Full-width image */}
            <div
              className="w-full overflow-hidden border-4 border-[#1C2840] bg-[#D0C8A0] shadow-[4px_4px_0_#1C2840]"
              style={{ aspectRatio: "16/9" }}
            >
              {selected.file && (
                <img
                  src={selected.file}
                  alt={selected.id}
                  className="h-full w-full object-cover"
                />
              )}
            </div>

            {/* Metadata */}
            <div className="mt-5 flex flex-col gap-4">
              <div>
                <p className="font-heading text-[10px] uppercase tracking-widest text-[#1C2840]">
                  {selected.id.replace(/_/g, " ")}
                </p>
              </div>
              <div>
                <p className="font-body text-[13px] uppercase text-[#1C2840]/50">ID</p>
                <p className="font-mono text-[13px] text-[#1C2840]">{selected.id}</p>
              </div>
              <div>
                <p className="font-body text-[13px] uppercase text-[#1C2840]/50">Description</p>
                <p className="font-body text-[17px] leading-snug text-[#1C2840]">
                  {selected.description ?? "—"}
                </p>
              </div>
              <div>
                <p className="font-body text-[13px] uppercase text-[#1C2840]/50">Tags</p>
                <div className="mt-1 flex flex-wrap gap-2">
                  {selected.tags.map((tag) => (
                    <span key={tag} className="pixel-badge text-[#5C9BD6]">
                      {tag}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
