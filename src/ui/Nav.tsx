"use client";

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

const item =
  "inline-flex min-h-11 items-center rounded-full px-3 text-sm font-medium text-[#0b2a45] transition hover:bg-white/40 focus-visible:outline-2 focus-visible:outline-[#0b2a45]";

// Discreet global nav: recruiters can jump anywhere or read the text version without playing the journey.
export function Nav() {
  const dispatch = useExp((s) => s.dispatch);
  return (
    <nav
      aria-label="Sections"
      className="fixed inset-x-0 top-0 z-20 flex flex-wrap items-start justify-end gap-1 p-3"
    >
      {STATIONS.map(([target, label]) => (
        <button key={target} className={item} onClick={() => dispatch({ type: "NAVIGATE", target })}>
          {label}
        </button>
      ))}
      <Link href="/lite" className={item}>
        Text version
      </Link>
      <SoundToggle className={item} />
    </nav>
  );
}
