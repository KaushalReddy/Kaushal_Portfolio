"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useExp } from "@/experience/store";

const SLOW_MS = 10_000;
const RING = 2 * Math.PI * 70;

/**
 * Server-rendered with the initial "loading" state, so it is on screen before any JavaScript or 3D asset arrives.
 * Shows real asset progress once the 3D bundle reports it, then "Readying the sea" while shaders compile, and fades
 * out on arrival (visibility flips after the fade, so it never blocks clicks or the accessibility tree afterwards).
 */
export function LoadingScreen() {
  const loading = useExp((s) => s.state.name === "loading");
  const progress = useExp((s) => s.loadProgress);
  const [slow, setSlow] = useState(false);
  // Gone once faded out: Safari 26 tints its glass bars from fixed elements' backgrounds, and an invisible full-screen
  // gradient would keep tinting the bottom bar (the scene itself should show behind them).
  const [gone, setGone] = useState(false);

  useEffect(() => {
    if (!loading) return;
    const id = setTimeout(() => setSlow(true), SLOW_MS);
    return () => clearTimeout(id);
  }, [loading]);

  useEffect(() => {
    if (loading) return;
    const id = setTimeout(() => setGone(true), 800); // after the 700 ms fade
    return () => clearTimeout(id);
  }, [loading]);

  if (!loading && gone) return null;
  const pct = progress === null ? null : Math.round(progress);
  const label =
    pct === null ? "Loading the voyage…" : pct < 100 ? "Loading the ship and sky" : "Readying the sea…";

  return (
    <div
      aria-hidden={!loading}
      className={`fixed inset-0 z-40 flex flex-col items-center justify-center gap-6 bg-gradient-to-b from-[#3f7fc0] via-[#80b8e8] to-[#087fad] px-4 text-center transition-[opacity,visibility] duration-700 ${loading ? "visible opacity-100" : "pointer-events-none invisible opacity-0"}`}
    >
      <div
        role="progressbar"
        aria-label="Loading the 3D voyage"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={pct ?? undefined}
        className="relative size-40"
      >
        <svg viewBox="0 0 160 160" className="absolute inset-0 size-full -rotate-90" aria-hidden>
          <circle cx="80" cy="80" r="70" fill="none" stroke="rgba(255,255,255,0.25)" strokeWidth="3" />
          <circle
            cx="80"
            cy="80"
            r="70"
            fill="none"
            stroke="#fff"
            strokeWidth="3"
            strokeLinecap="round"
            strokeDasharray={pct === null ? `${RING * 0.18} ${RING}` : RING}
            strokeDashoffset={pct === null ? 0 : RING * (1 - pct / 100)}
            className={
              pct === null
                ? // fill-box: rotate about the circle's own centre (Safari otherwise uses the SVG viewport's origin)
                  "origin-center animate-[spin_1.4s_linear_infinite] [transform-box:fill-box] motion-reduce:animate-none"
                : "transition-[stroke-dashoffset] duration-500"
            }
          />
        </svg>
        {/* Ship's wheel: eight spokes with handles, turning slowly. */}
        <svg
          viewBox="-50 -50 100 100"
          className="absolute inset-6 animate-[spin_8s_linear_infinite] text-[#123d69] motion-reduce:animate-none"
          aria-hidden
        >
          <g stroke="currentColor" strokeLinecap="round" fill="none">
            {Array.from({ length: 8 }, (_, i) => (
              <g key={i} transform={`rotate(${i * 45})`}>
                <line x1="0" y1="-9" x2="0" y2="-36" strokeWidth="4" />
                <line x1="0" y1="-38" x2="0" y2="-47" strokeWidth="6" />
              </g>
            ))}
            <circle r="30" strokeWidth="6" />
            <circle r="9" strokeWidth="5" />
          </g>
          <circle r="4" fill="#c9a24a" />
        </svg>
      </div>

      <div role="status" aria-live="polite" className="text-[#0b2a45]">
        <p className="text-lg font-medium">{label}</p>
        {/* Always takes its line, so the wheel above never shifts when the percentage appears or goes. */}
        <p className={`mt-1 text-sm tabular-nums opacity-80 ${pct !== null && pct < 100 ? "" : "invisible"}`}>
          {pct ?? 0}%
        </p>
      </div>

      {slow && loading && (
        <p className="absolute inset-x-4 bottom-[calc(var(--safe-b)+3rem)] text-sm text-[#0b2a45]">
          Taking longer than usual.{" "}
          <Link href="/lite" className="font-semibold underline">
            Open the text version
          </Link>
        </p>
      )}
    </div>
  );
}
