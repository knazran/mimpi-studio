"use client";

import type { MockBackgroundAsset, MockCastAsset, PendingAction } from "@/lib/writers-room";
import type { CharacterAsset, BackgroundAsset } from "@/lib/types/scene-script";
import { useEffect, useState } from "react";

type PickerMode = "browse" | "generate";

function CastCard({
  cast,
  selected,
  onSelect,
}: {
  cast: MockCastAsset;
  selected: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onSelect}
      className={`flex flex-col gap-0 border-2 text-left transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F0C040] ${
        selected
          ? "border-[#F0C040] shadow-[2px_2px_0_#1C2840]"
          : "border-[#1C2840] hover:border-[#F0C040]"
      }`}
    >
      <span
        className="block h-20 w-full"
        style={{ background: cast.accentColor }}
        aria-hidden="true"
      />
      <span className="flex flex-col gap-1 bg-[#EDE8C8] p-2">
        <span className="font-heading text-[7px] text-[#1C2840]">
          {selected && <span className="mr-1">▶</span>}
          {cast.characterName}
        </span>
        <span className="font-sans text-[13px] leading-tight text-[#5A5040]">
          {cast.variants.join(" · ")}
        </span>
      </span>
    </button>
  );
}

function BackgroundCard({
  bg,
  selected,
  onSelect,
}: {
  bg: MockBackgroundAsset;
  selected: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onSelect}
      className={`flex flex-col gap-0 border-2 text-left transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F0C040] ${
        selected
          ? "border-[#F0C040] shadow-[2px_2px_0_#1C2840]"
          : "border-[#1C2840] hover:border-[#F0C040]"
      }`}
    >
      <span
        className="block h-20 w-full"
        style={{ background: bg.color }}
        aria-hidden="true"
      />
      <span className="flex flex-col gap-1 bg-[#EDE8C8] p-2">
        <span className="font-heading text-[7px] text-[#1C2840]">
          {selected && <span className="mr-1">▶</span>}
          {bg.name}
        </span>
        <span className="font-sans text-[13px] leading-tight text-[#5A5040]">
          {bg.tags.join(" · ")}
        </span>
      </span>
    </button>
  );
}

export function AssetPickerModal({
  action,
  onSelect,
  onClose,
}: {
  action: PendingAction;
  onSelect: (resolution: string, selectedId?: string) => void;
  onClose: () => void;
}) {
  const [mode, setMode] = useState<PickerMode>("browse");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [generateDescription, setGenerateDescription] = useState(
    action.kind === "background-selection" ? action.backgroundDescription ?? "" : "",
  );
  const [loadingAssets, setLoadingAssets] = useState(true);
  const [browseCasts, setBrowseCasts] = useState<MockCastAsset[]>([]);
  const [browseBackgrounds, setBrowseBackgrounds] = useState<MockBackgroundAsset[]>([]);

  const isCast = action.kind === "cast-selection";

  useEffect(() => {
    if (isCast) {
      fetch("/api/cast")
        .then((r) => r.json())
        .then((data: { characters: Record<string, CharacterAsset> }) => {
          setBrowseCasts(
            Object.values(data.characters).map((c) => ({
              id: c.id,
              characterName: c.displayName,
              accentColor: "#6080B0",
              variants: Object.keys(c.portraits),
            })),
          );
        })
        .finally(() => setLoadingAssets(false));
    } else {
      fetch("/api/backgrounds")
        .then((r) => r.json())
        .then((data: { backgrounds: Record<string, BackgroundAsset> }) => {
          setBrowseBackgrounds(
            Object.values(data.backgrounds).map((b) => ({
              id: b.id,
              name: b.id.replace(/_/g, " "),
              color: "#50A080",
              tags: b.tags,
            })),
          );
        })
        .finally(() => setLoadingAssets(false));
    }
  }, [isCast]);

  const title = isCast
    ? `Cast Picker — ${action.characterName}`
    : `BG Picker — ${action.locationName}${
        typeof action.backgroundIndex === 'number' && typeof action.backgroundTotal === 'number'
          ? ` (${action.backgroundIndex + 1}/${action.backgroundTotal})`
          : ''
      }`;

  const handleSelect = () => {
    if (mode === "browse" && selectedId) {
      const label = isCast
        ? browseCasts.find((c) => c.id === selectedId)?.characterName ?? selectedId
        : browseBackgrounds.find((b) => b.id === selectedId)?.name ?? selectedId;
      onSelect(`Selected: ${label}`, selectedId);
    } else if (mode === "generate" && generateDescription.trim()) {
      onSelect(`Generate: ${generateDescription.trim()}`);
    }
  };

  const canConfirm =
    (mode === "browse" && selectedId !== null) ||
    (mode === "generate" && generateDescription.trim().length > 0);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#1C2840]/75"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="pixel-panel flex w-full max-w-[580px] flex-col overflow-hidden bg-[#F8F4E0]" style={{ maxHeight: "90vh" }}>
        {/* Header */}
        <div className="border-b-2 border-[#1C2840] px-5 py-4">
          <p className="font-heading text-[7px] uppercase tracking-[0.2em] text-[#1C3A2A]">
            ▸ {isCast ? "Casting" : "Background"}
          </p>
          <h2 className="mt-1 font-heading text-[10px] text-[#1C2840]">{title}</h2>
        </div>

        {/* Mode switcher */}
        <div className="flex border-b-2 border-[#1C2840]">
          {(["browse", "generate"] as PickerMode[]).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => { setMode(m); setSelectedId(null); }}
              className={`flex-1 py-2 font-heading text-[7px] uppercase tracking-wide transition-none ${
                mode === m
                  ? "bg-[#1C2840] text-[#F8F4E0]"
                  : "bg-[#EDE8C8] text-[#1C2840] hover:bg-[#D4CCA8]"
              }`}
            >
              {m === "browse" ? "Browse Library" : "Generate New"}
            </button>
          ))}
        </div>

        {/* Body */}
        <div className="min-h-0 flex-1 overflow-y-auto p-5">
          {mode === "browse" ? (
            loadingAssets ? (
              <p className="py-8 text-center font-body text-[16px] text-[#1C2840]/40">Loading…</p>
            ) : isCast ? (
              <div className="grid grid-cols-3 gap-3">
                {browseCasts.map((cast) => (
                  <CastCard
                    key={cast.id}
                    cast={cast}
                    selected={selectedId === cast.id}
                    onSelect={() => setSelectedId(cast.id)}
                  />
                ))}
                {browseCasts.length === 0 && (
                  <p className="col-span-3 py-8 text-center font-body text-[16px] text-[#1C2840]/40">
                    No cast in registry yet.
                  </p>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-3 gap-3">
                {browseBackgrounds.map((bg) => (
                  <BackgroundCard
                    key={bg.id}
                    bg={bg}
                    selected={selectedId === bg.id}
                    onSelect={() => setSelectedId(bg.id)}
                  />
                ))}
                {browseBackgrounds.length === 0 && (
                  <p className="col-span-3 py-8 text-center font-body text-[16px] text-[#1C2840]/40">
                    No backgrounds in registry yet.
                  </p>
                )}
              </div>
            )
          ) : (
            <div className="flex flex-col gap-3">
              <label className="font-heading text-[7px] uppercase tracking-wide text-[#1C3A2A]">
                ▸ {isCast ? "Character description" : "Scene description"}
              </label>
              <textarea
                value={generateDescription}
                onChange={(e) => setGenerateDescription(e.target.value)}
                rows={5}
                placeholder={
                  isCast
                    ? "Describe the character's appearance, style, and mood…"
                    : "Describe the scene — setting, lighting, time of day…"
                }
                className="w-full resize-none border-2 border-[#1C2840] bg-[#EDE8C8] p-3 font-sans text-[18px] leading-relaxed text-[#1C2840] placeholder:text-[#8B7A5A] focus:outline-none focus:ring-2 focus:ring-[#F0C040]"
              />
              <p className="font-sans text-[16px] text-[#5A5040]">
                The agent will generate a new {isCast ? "character sprite" : "background"} from this description.
              </p>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex gap-3 border-t-2 border-[#1C2840] px-5 py-4">
          <button
            type="button"
            onClick={handleSelect}
            disabled={!canConfirm}
            className="pixel-btn flex-1 bg-[#1C3A2A] text-white disabled:cursor-not-allowed disabled:opacity-40"
          >
            {mode === "browse" ? "Select ▶" : "Generate ▶"}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="pixel-btn bg-[#F8F4E0] text-[#1C2840]"
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}
