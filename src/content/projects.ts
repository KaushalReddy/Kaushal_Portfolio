import type { Project } from "./types";

// Order is voyage order. implemented/planned/live/media stay empty until verified against each repo.
const unverified = {
  summary: null,
  problem: null,
  solution: null,
  stack: [],
  implemented: [],
  planned: [],
  live: null,
  media: [],
};

export const projects = [
  {
    id: "apex-f1",
    name: "APEX F1",
    repo: "https://github.com/KaushalReddy/apex-f1",
    port: "grand-prix-pier",
    ...unverified,
  },
  {
    id: "reconnect",
    name: "ReConnect",
    repo: "https://github.com/KaushalReddy/ReConnect",
    port: "twin-quays",
    ...unverified,
  },
  {
    id: "terra-pulse",
    name: "TerraPULSE",
    repo: "https://github.com/KaushalReddy/terra-pulse-direct",
    port: "log-only",
    ...unverified,
  },
  {
    id: "mind-chain",
    name: "MindChain",
    repo: "https://github.com/KaushalReddy/Mind-Chain",
    port: "log-only",
    ...unverified,
  },
  {
    id: "healio",
    name: "Healio",
    repo: "https://github.com/KaushalReddy/healio-mood-melody-mate",
    port: "log-only",
    ...unverified,
  },
  {
    id: "grant-agent-system",
    name: "Grant Agent System",
    repo: "https://github.com/KaushalReddy/Grant-agent-system",
    port: "log-only",
    ...unverified,
  },
] as const satisfies readonly (Project & { id: ProjectId })[];

// Spelled out (not inferred from `projects`) to break the Tech.projects <-> Project.stack type cycle.
export type ProjectId =
  "apex-f1" | "reconnect" | "terra-pulse" | "mind-chain" | "healio" | "grant-agent-system";
