"use client";

import { useEffect } from "react";
import { audio } from "@/audio/audio";
import { useExp } from "@/experience/store";

const KEY = "portfolio:muted";

// Storage can throw (private mode, blocked site data); sound simply starts unmuted then.
function readMuted() {
  try {
    return localStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
}

// Client-only (rendered inside the ssr:false experience), so navigator is safe at render time.
const isIos = () =>
  /iPhone|iPad/.test(navigator.userAgent) ||
  (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

export function SoundToggle({ className }: { className: string }) {
  const muted = useExp((s) => s.muted);
  const ios = isIos();

  useEffect(() => useExp.getState().setMuted(readMuted()), []);
  useEffect(() => audio.setMuted(muted), [muted]);

  const toggle = () => {
    useExp.getState().setMuted(!muted);
    try {
      localStorage.setItem(KEY, muted ? "0" : "1");
    } catch {}
  };

  return (
    <span className="flex flex-col items-end">
      <button
        className={className}
        onClick={toggle}
        aria-pressed={muted}
        aria-label="Mute sound"
        aria-describedby={ios ? "ios-sound-note" : undefined}
      >
        <svg
          aria-hidden
          viewBox="0 0 24 24"
          className="size-5"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M11 5 6 9H3v6h3l5 4z" />
          {muted ? (
            <path d="m16 9 6 6m0-6-6 6" />
          ) : (
            <path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13" />
          )}
        </svg>
      </button>
      {ios && !muted && (
        // Legible on any sky, then fades out of the way (globals.css --animate-note).
        <span
          id="ios-sound-note"
          className="mt-1.5 animate-note rounded-full bg-[#0B3048]/70 px-2.5 py-1 text-[0.7rem] text-[#F5FAFF] backdrop-blur-sm"
        >
          No sound? Check the silent switch.
        </span>
      )}
    </span>
  );
}
