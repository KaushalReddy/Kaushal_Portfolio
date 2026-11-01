import type { Project } from "./types";

// Order is voyage order. implemented/planned/live/media stay empty until verified against each repo. Summary,
// implemented features and stack say only what the project's own README says (read 2026-10-30), never more.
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
    summary:
      "Race intelligence for Formula 1 fans: replay a Grand Prix on its 3D circuit, lay two drivers' laps over each other and follow the tyre strategy, built on OpenF1 timing data.",
    implemented: [
      "Race Replay: a whole Grand Prix on its 3D circuit, every car where it really was, with race control and weather",
      "Telemetry Lab: two fastest laps trace against trace (speed, throttle, brake, gear, RPM)",
      "Strategy: tyre stints, pit stops and degradation for the whole field",
      "Race Engineer: questions about a race answered by Google Gemini from the race data only",
      "Drivers, teams, standings and every circuit since 2023 rebuilt in 3D",
      "Car Lab: a procedural car per team, taken apart in 3D",
    ],
    stack: ["typescript"],
  },
  {
    id: "reconnect",
    name: "ReConnect",
    repo: "https://github.com/KaushalReddy/ReConnect",
    port: "twin-quays",
    ...unverified,
    summary:
      "An alumni management and engagement platform for students, alumni and faculty: role-based dashboards, alumni profiles, a searchable alumni directory and mentorship requests.",
    implemented: [
      "Authentication with Firebase",
      "Role-based dashboards",
      "Alumni profiles and a searchable alumni directory",
      "Mentorship requests and engagement logging",
    ],
    stack: ["nextjs", "typescript", "tailwind", "firebase"],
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
    port: "dock",
    ...unverified,
    summary:
      "A web application designed to create a more engaging digital experience around mood and personal well-being.",
    // Verified in the repository's code (2026-10-30), beyond its README: src/pages/AiAssistantPage.tsx with
    // supabase/functions/chat, src/components/MusicPlayer.tsx, MoodTracker / JournalEntry / SleepTracker, AuthPage.
    implemented: [
      "Healio assistant: a supportive AI chat that streams its replies, with conversations saved in Supabase",
      "Calming soundscapes (rain, ocean, forest, a meditation drone, piano) generated in the browser, with volume and a sleep timer",
      "Mood, journal and sleep check-ins, with journaling prompts and sleep tips",
      "Sign-in with Supabase authentication",
      "Responsive design for desktop and mobile",
    ],
    stack: ["react", "typescript", "tailwind"],
  },
  {
    id: "grant-agent-system",
    name: "Grant Agent System",
    repo: "https://github.com/KaushalReddy/Grant-agent-system",
    port: "dock",
    ...unverified,
    summary:
      "A multi-agent AI system that turns a research topic into a complete, evaluated and iteratively refined research grant proposal.",
    implemented: [
      "Four agents (CrewAI): proposal drafting, budget and timeline, evaluation and scoring, refinement",
      "Hybrid scoring: a rule engine plus an LLM critique (Google Gemini)",
      "A Streamlit interface with Proposal, Budget, Evaluation and Iteration History views",
      "Proposals and evaluations stored in SQLite",
    ],
    stack: ["python"],
  },
] as const satisfies readonly (Project & { id: ProjectId })[];

// Spelled out (not inferred from `projects`) to break the Tech.projects <-> Project.stack type cycle.
export type ProjectId =
  "apex-f1" | "reconnect" | "terra-pulse" | "mind-chain" | "healio" | "grant-agent-system";
