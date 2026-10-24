// Content contract. `null` = not yet verified; null fields must never render (see content.test.ts for the pending list).
import type { ProjectId } from "./projects";
import type { TechId } from "./tech";

export type Profile = {
  name: string;
  identity: string;
  tagline: string | null;
  introduction: string | null;
  details: string[];
  education: {
    degree: string;
    institution: string;
    location: string;
    startYear: number | null;
    expectedGraduation: number;
    cgpa: { value: number; scale: number; semester: string | null };
  };
};

export type TechGroup = "frontend" | "backend" | "data" | "languages" | "tools";

export type Tech = {
  id: string;
  name: string;
  group: TechGroup;
  /** constellation = a star in the 3D sky; panel = listed in the group's text panel only. */
  display: "constellation" | "panel";
  /** One or two sentences: what it is and, optionally, what the owner uses it for. Shown when the tech is selected. */
  description: string | null;
};

export type JourneyEntry = {
  id: string;
  kind: "education" | "hackathon" | "achievement" | "growth";
  name: string;
  role: "participant" | "team-lead" | null;
  date: string | null;
  location: string | null;
  summary: string | null;
  outcome:
    | { type: "ranking"; detail: string | null }
    | { type: "grade"; value: number; scale: number; semester: string | null }
    | null;
  projects: ProjectId[];
};

export type Project = {
  id: string;
  name: string;
  repo: string;
  /** Dock in the voyage, or "log-only" for the captain's-log list. */
  port: "grand-prix-pier" | "twin-quays" | "dock" | "log-only";
  summary: string | null;
  problem: string | null;
  solution: string | null;
  stack: TechId[];
  implemented: string[];
  planned: string[];
  live: string | null;
  media: { src: string; alt: string; kind: "image" | "video"; poster?: string }[];
};

export type Contact = {
  github: string;
  email: string | null;
  linkedin: string | null;
  resume: string | null;
};
