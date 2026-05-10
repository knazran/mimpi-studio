"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import type { SceneSummary } from "@/app/api/scenes/route";

type Tab = "prose" | "scenes";

export default function LandingPage() {
  const router = useRouter();
  const [tab, setTab] = useState<Tab>("prose");
  const [prose, setProse] = useState("");
  const [isStarting, setIsStarting] = useState(false);
  const [scenes, setScenes] = useState<SceneSummary[]>([]);
  const [loadingScenes, setLoadingScenes] = useState(false);

  useEffect(() => {
    if (tab !== "scenes") return;
    setLoadingScenes(true);
    fetch("/api/scenes")
      .then((r) => r.json())
      .then((data: { scenes: SceneSummary[] }) => setScenes(data.scenes))
      .catch(console.error)
      .finally(() => setLoadingScenes(false));
  }, [tab]);

  const handleBegin = async () => {
    if (!prose.trim() || isStarting) return;
    setIsStarting(true);
    try {
      const res = await fetch("/api/workflow/visual-novel-director", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prose }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const { sceneId, runId } = (await res.json()) as { sceneId: string; runId: string };
      sessionStorage.setItem("mimpi-scene-id", sceneId);
      sessionStorage.setItem("mimpi-run-id", runId);
      sessionStorage.setItem("mimpi-prose", prose);
      router.push("/writers-room");
    } catch (err) {
      console.error("Failed to start workflow:", err);
      setIsStarting(false);
    }
  };

  const openScene = (sceneId: string) => {
    sessionStorage.setItem("mimpi-scene-id", sceneId);
    router.push("/writers-room");
  };

  return (
    <div className="flex min-h-screen flex-col bg-[#1C2840] lg:flex-row">
      {/* Left — branding */}
      <div className="flex flex-col items-center justify-center gap-8 border-b-4 border-[#F0C040] px-10 py-12 lg:w-1/2 lg:border-b-0 lg:border-r-4">
        <div className="flex flex-col items-center gap-5 text-center">
          <p className="font-heading text-[8px] uppercase tracking-[0.3em] text-[#F0C040]">
            ★ &nbsp; Studio &nbsp; ★
          </p>
          <h1 className="font-heading text-[32px] leading-tight text-[#F8F4E0] sm:text-[40px]">
            Mimpi
            <br />
            Studio
          </h1>
          <p className="max-w-[340px] font-sans text-[22px] leading-snug text-[#8DB87A]">
            Paste a story. Six AI agents turn it into a visual novel — characters, backgrounds, scenes, and all.
          </p>
        </div>

        <div className="flex flex-col gap-2 text-center">
          {[
            { label: "Visual Novel Director", color: "#E8435A" },
            { label: "Casting Director", color: "#F2C94C" },
            { label: "Acting Director", color: "#00A676" },
            { label: "Scene Writer", color: "#2F80ED" },
            { label: "BG Photographer", color: "#5C9BD6" },
            { label: "Renderer", color: "#9B51E0" },
          ].map(({ label, color }) => (
            <div key={label} className="flex items-center justify-center gap-3">
              <span
                className="inline-block h-3 w-3 border border-[#F8F4E0]"
                style={{ background: color }}
                aria-hidden="true"
              />
              <span className="font-sans text-[18px] text-[#A8C8B8]">{label}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Right — tabbed panel */}
      <div className="flex flex-1 flex-col bg-[#F8F4E0] lg:min-h-screen lg:w-1/2">
        {/* Tab bar */}
        <div className="flex border-b-4 border-[#1C2840]">
          {(["prose", "scenes"] as Tab[]).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTab(t)}
              className={`px-6 py-3 font-heading text-[8px] uppercase tracking-[0.15em] transition-none ${
                tab === t
                  ? "border-b-4 border-[#F0C040] bg-[#F8F4E0] text-[#1C2840]"
                  : "bg-[#EDE8C8] text-[#8B7A5A] hover:bg-[#F8F4E0]"
              }`}
              style={{ marginBottom: tab === t ? "-4px" : "0" }}
            >
              {t === "prose" ? "▸ Your Prose" : "▸ Scene Selector"}
            </button>
          ))}
        </div>

        {/* Prose tab */}
        {tab === "prose" && (
          <div className="flex flex-1 flex-col p-6 lg:p-10">
            <textarea
              id="prose-input"
              value={prose}
              onChange={(e) => setProse(e.target.value)}
              placeholder="Paste your story here — a scene, a chapter, or the whole thing. The agents will take it from here."
              className="w-full flex-1 resize-none border-2 border-[#1C2840] bg-[#EDE8C8] p-4 font-sans text-[20px] leading-relaxed text-[#1C2840] placeholder:text-[#8B7A5A] focus:outline-none focus:ring-2 focus:ring-[#F0C040] lg:min-h-0"
              style={{ minHeight: "40vh" }}
            />
            <div className="mt-5 flex flex-col gap-3">
              <button
                type="button"
                onClick={handleBegin}
                disabled={!prose.trim() || isStarting}
                className="pixel-btn w-full bg-[#1C3A2A] text-white disabled:cursor-not-allowed disabled:opacity-40"
              >
                {isStarting ? "Starting…" : "Begin Scene ▶"}
              </button>
              <p className="text-center font-sans text-[16px] text-[#8B7A5A]">
                Your prose stays local — nothing is sent until you begin.
              </p>
            </div>
          </div>
        )}

        {/* Scene Selector tab */}
        {tab === "scenes" && (
          <div className="flex flex-1 flex-col p-6 lg:p-10">
            {loadingScenes ? (
              <p className="font-sans text-[20px] text-[#8B7A5A]">Loading scenes…</p>
            ) : scenes.length === 0 ? (
              <div className="flex flex-1 flex-col items-center justify-center gap-4 text-center">
                <p className="font-heading text-[8px] uppercase tracking-[0.2em] text-[#8B7A5A]">
                  No scenes yet
                </p>
                <p className="max-w-[280px] font-sans text-[18px] text-[#8B7A5A]">
                  Paste some prose in the Your Prose tab and run the agents to generate your first scene.
                </p>
              </div>
            ) : (
              <ol className="pixel-scroll flex flex-col gap-3 overflow-y-auto">
                {scenes.map((scene) => (
                  <li key={scene.sceneId}>
                    <button
                      type="button"
                      onClick={() => openScene(scene.sceneId)}
                      className="w-full border-2 border-[#1C2840] bg-[#EDE8C8] p-4 text-left shadow-[2px_2px_0_#1C2840] transition-none hover:bg-[#F0EDD0] hover:shadow-[3px_3px_0_#1C2840] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F0C040]"
                    >
                      <div className="flex items-start justify-between gap-4">
                        <div className="flex flex-col gap-1">
                          <p className="font-heading text-[9px] text-[#1C2840]">
                            {scene.title}
                          </p>
                          {scene.description && (
                            <p className="font-sans text-[17px] leading-snug text-[#5A5040]">
                              {scene.description}
                            </p>
                          )}
                          <p className="font-sans text-[14px] text-[#8B7A5A]">
                            {scene.sceneId}
                          </p>
                        </div>
                        <span className="shrink-0 font-heading text-[8px] text-[#F0C040]">
                          ▶
                        </span>
                      </div>
                      <p className="mt-2 font-sans text-[13px] text-[#8B7A5A]">
                        {new Date(scene.createdAt).toLocaleString()}
                      </p>
                    </button>
                  </li>
                ))}
              </ol>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
