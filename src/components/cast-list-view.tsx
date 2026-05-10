"use client";

import { useEffect, useState } from "react";
import type { CharacterAsset } from "@/lib/types/scene-script";

export function CastListView({ refreshKey = 0 }: { refreshKey?: number }) {
  const [characters, setCharacters] = useState<CharacterAsset[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    setError(null);
    fetch("/api/cast")
      .then((r) => r.json())
      .then((data: { characters: Record<string, CharacterAsset> }) => {
        setCharacters(Object.values(data.characters));
      })
      .catch(() => setError("Failed to load cast. Refresh to retry."))
      .finally(() => setLoading(false));
  }, [refreshKey]);

  const selected = characters.find((c) => c.id === selectedId) ?? null;

  return (
    <div className="flex min-h-0 flex-1 border-4 border-t-0 border-[#1C2840]">
      {/* Left: character list */}
      <div className="pixel-scroll w-[260px] shrink-0 overflow-y-auto border-r-4 border-[#1C2840] bg-[#EDE8C8]">
        <div className="border-b-2 border-[#1C2840] bg-[#1C2840] px-4 py-2">
          <p className="font-heading text-[7px] uppercase tracking-widest text-[#F0C040]">
            Cast Members
          </p>
        </div>

        {loading && (
          <p className="p-4 font-body text-[16px] text-[#1C2840]/50">Loading…</p>
        )}

        {!loading && error && (
          <p className="p-4 font-body text-[16px] text-red-600">{error}</p>
        )}

        {!loading && !error && characters.length === 0 && (
          <p className="p-4 font-body text-[16px] text-[#1C2840]/50">No cast yet.</p>
        )}

        <ul>
          {characters.map((char) => {
            const base = char.portraits[char.defaultPortrait];
            const count = Object.keys(char.portraits).length;
            const isSelected = char.id === selectedId;
            return (
              <li key={char.id}>
                <button
                  type="button"
                  onClick={() => setSelectedId(isSelected ? null : char.id)}
                  className={`flex w-full items-center gap-3 border-b-2 border-[#1C2840] p-3 text-left transition-colors ${
                    isSelected
                      ? "bg-[#1C2840] text-[#F8F4E0]"
                      : "bg-[#EDE8C8] hover:bg-[#F8F4E0] text-[#1C2840]"
                  }`}
                >
                  <div
                    className="shrink-0 overflow-hidden border-2 border-[#1C2840] bg-[#D0C8A0]"
                    style={{ width: 52, aspectRatio: "3/4" }}
                  >
                    {base?.file && (
                      <img
                        src={base.file}
                        alt={char.displayName}
                        className="h-full w-full object-cover"
                      />
                    )}
                  </div>
                  <div className="min-w-0">
                    <p className="font-heading text-[7px] uppercase leading-tight tracking-wide">
                      {char.displayName}
                    </p>
                    <span
                      className={`pixel-badge mt-1 inline-block text-[11px] ${
                        isSelected ? "border-[#F0C040] text-[#F0C040]" : "text-[#5C9BD6]"
                      }`}
                    >
                      {count} portrait{count !== 1 ? "s" : ""}
                    </span>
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
              ← Select a cast member
            </p>
          </div>
        ) : (
          <div className="p-6">
            {/* Top: base portrait + metadata */}
            <div className="flex gap-6">
              <div
                className="shrink-0 overflow-hidden border-4 border-[#1C2840] bg-[#D0C8A0] shadow-[4px_4px_0_#1C2840]"
                style={{ width: 200, aspectRatio: "3/4" }}
              >
                {(() => {
                  const base = selected.portraits[selected.defaultPortrait];
                  return base?.file ? (
                    <img
                      src={base.file}
                      alt={selected.displayName}
                      className="h-full w-full object-cover"
                    />
                  ) : null;
                })()}
              </div>

              <div className="flex flex-col gap-4 pt-1">
                <div>
                  <p className="font-heading text-[10px] uppercase tracking-widest text-[#1C2840]">
                    {selected.displayName}
                  </p>
                </div>
                <div>
                  <p className="font-body text-[13px] uppercase text-[#1C2840]/50">ID</p>
                  <p className="font-mono text-[13px] text-[#1C2840]">{selected.id}</p>
                </div>
                <div>
                  <p className="font-body text-[13px] uppercase text-[#1C2840]/50">Portraits</p>
                  <span className="pixel-badge text-[#5C9BD6]">
                    {Object.keys(selected.portraits).length} total
                  </span>
                </div>
                <div>
                  <p className="font-body text-[13px] uppercase text-[#1C2840]/50">Description</p>
                  <p className="font-body text-[17px] leading-snug text-[#1C2840]">
                    {selected.portraits[selected.defaultPortrait]?.description ?? "—"}
                  </p>
                </div>
              </div>
            </div>

            {/* Variants */}
            <div className="mt-6">
              <div className="mb-3 border-b-2 border-[#1C2840] pb-1">
                <p className="font-heading text-[7px] uppercase tracking-[0.2em] text-[#1C2840]/60">
                  Variants
                </p>
              </div>
              <div className="grid grid-cols-4 gap-4">
                {Object.values(selected.portraits)
                  .filter((p) => p.id !== selected.defaultPortrait)
                  .map((portrait) => (
                    <div key={portrait.id} className="flex flex-col items-center gap-2">
                      <div
                        className="w-full overflow-hidden border-2 border-[#1C2840] bg-[#D0C8A0]"
                        style={{ aspectRatio: "3/4" }}
                      >
                        {portrait.file && (
                          <img
                            src={portrait.file}
                            alt={portrait.id}
                            className="h-full w-full object-cover"
                          />
                        )}
                      </div>
                      <div className="flex flex-wrap justify-center gap-1">
                        {portrait.tags.map((tag) => (
                          <span key={tag} className="pixel-badge text-[#E8435A]">
                            {tag}
                          </span>
                        ))}
                      </div>
                    </div>
                  ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
