import type { JourneyEntry } from "./types";

const unknown = { role: null, date: null, location: null, summary: null, projects: [] };

export const journey = [
  { id: "hack-attack", kind: "hackathon", name: "Hack-Attack", outcome: null, ...unknown },
  { id: "swecha", kind: "hackathon", name: "Swecha Hackathon", outcome: null, ...unknown },
  { id: "gfg", kind: "hackathon", name: "GeeksforGeeks Hackathon", outcome: null, ...unknown },
  { id: "techxcelerate", kind: "hackathon", name: "Techxcelerate Hackathon", outcome: null, ...unknown },
  {
    id: "code-beats-top-10",
    kind: "achievement",
    name: "Code-Beats: Top 10 at Techxcelerate",
    outcome: { type: "ranking", detail: null },
    ...unknown,
  },
] as const satisfies readonly JourneyEntry[];
