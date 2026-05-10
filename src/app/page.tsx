"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export default function LandingPage() {
  const router = useRouter();
  const [prose, setProse] = useState("");

  const handleBegin = () => {
    if (!prose.trim()) return;
    sessionStorage.setItem("mimpi-prose", prose);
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

      {/* Right — prose input */}
      <div className="flex flex-1 flex-col bg-[#F8F4E0] p-6 lg:min-h-screen lg:w-1/2 lg:p-10">
        <label
          htmlFor="prose-input"
          className="mb-4 block font-heading text-[8px] uppercase tracking-[0.2em] text-[#1C3A2A]"
        >
          ▸ Your Prose
        </label>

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
            disabled={!prose.trim()}
            className="pixel-btn w-full bg-[#1C3A2A] text-white disabled:cursor-not-allowed disabled:opacity-40"
          >
            Begin Scene ▶
          </button>
          <p className="text-center font-sans text-[16px] text-[#8B7A5A]">
            Your prose stays local — nothing is sent until you begin.
          </p>
        </div>
      </div>
    </div>
  );
}
