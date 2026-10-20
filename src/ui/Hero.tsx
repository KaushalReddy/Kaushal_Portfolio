"use client";

import { profile } from "@/content/profile";
import { useExp } from "@/experience/store";

export function Hero() {
  const visible = useExp((s) => s.state.name === "loading" || s.state.name === "arrival");
  return (
    <header
      className={`pointer-events-none fixed inset-x-0 top-0 z-10 px-4 pt-[12vh] text-center transition-opacity duration-700 sm:pt-[14vh] ${visible ? "opacity-100" : "opacity-0"}`}
      aria-hidden={!visible}
    >
      {/* Soft light halo so the navy text keeps AA contrast over the blue sky and the rigging. */}
      <div
        aria-hidden
        className="absolute inset-x-0 top-0 -z-10 h-[44vh] bg-[radial-gradient(ellipse_75%_60%_at_50%_30%,rgba(232,243,255,0.72),rgba(232,243,255,0.4)_50%,rgba(232,243,255,0)_100%)]"
      />
      <h1 className="text-4xl font-semibold tracking-tight text-[#0b2a45] sm:text-6xl">{profile.name}</h1>
      <p className="mt-3 text-lg text-[#163f63] sm:text-xl">{profile.identity}</p>
      {profile.tagline && <p className="mt-2 text-base text-[#163f63]">{profile.tagline}</p>}
    </header>
  );
}
