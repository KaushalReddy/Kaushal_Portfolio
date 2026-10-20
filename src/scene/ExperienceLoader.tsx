"use client";

import dynamic from "next/dynamic";

// The 3D bundle is client-only; the DOM hero renders on the server before it arrives.
const Experience = dynamic(() => import("./Experience"), { ssr: false });

export function ExperienceLoader() {
  return <Experience />;
}
