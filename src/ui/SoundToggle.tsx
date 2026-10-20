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
      <button className={className} onClick={toggle} aria-describedby={ios ? "ios-sound-note" : undefined}>
        {muted ? "Sound off" : "Sound on"}
      </button>
      {ios && !muted && (
        <span id="ios-sound-note" className="mt-1 text-xs text-[#163f63]">
          No sound? Check the silent switch.
        </span>
      )}
    </span>
  );
}
