"use client";

import { useRef } from "react";
import Link from "next/link";
import type { Station } from "@/experience/machine";
import { useExp } from "@/experience/store";
import { SoundToggle } from "./SoundToggle";

const STATIONS: [Station, string][] = [
  ["skills", "Skills"],
  ["journey", "Journey"],
  ["projects", "Projects"],
  ["contact", "Contact"],
];

export const iconButton =
  "inline-flex size-11 items-center justify-center rounded-full border border-white/70 bg-white/75 text-[#0b2a45] shadow-sm backdrop-blur-md transition hover:bg-white/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0b2a45]";
const item =
  "flex min-h-11 w-full items-center rounded-lg px-3 text-left text-sm font-semibold text-[#0b2a45] hover:bg-[#0b2a45]/10 focus-visible:outline-2 focus-visible:outline-[#0b2a45]";

// Collapsed at arrival: a menu icon (native popover: keyboard, Esc and click-outside built in) and the sound icon.
export function Nav() {
  const dispatch = useExp((s) => s.dispatch);
  const menu = useRef<HTMLDivElement>(null);
  const go = (target: Station) => {
    menu.current?.hidePopover();
    dispatch({ type: "NAVIGATE", target });
  };

  return (
    <nav
      aria-label="Sections"
      className="fixed top-0 right-0 z-20 flex items-start gap-2 p-3 pt-[calc(var(--safe-t)+0.75rem)] pr-[calc(var(--safe-r)+0.75rem)]"
    >
      <SoundToggle className={iconButton} />
      <button className={iconButton} popoverTarget="nav-menu" aria-label="Menu">
        <svg
          aria-hidden
          viewBox="0 0 24 24"
          className="size-5"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
        >
          <path d="M4 7h16M4 12h16M4 17h16" />
        </svg>
      </button>
      <div
        ref={menu}
        id="nav-menu"
        popover="auto"
        className="inset-auto top-16 right-3 m-0 w-48 rounded-2xl border border-white/60 bg-white/85 p-2 shadow-lg backdrop-blur-md"
      >
        <ul>
          {STATIONS.map(([target, label]) => (
            <li key={target}>
              <button className={item} onClick={() => go(target)}>
                {label}
              </button>
            </li>
          ))}
          <li>
            <Link href="/lite" className={item}>
              Text version
            </Link>
          </li>
        </ul>
      </div>
    </nav>
  );
}
