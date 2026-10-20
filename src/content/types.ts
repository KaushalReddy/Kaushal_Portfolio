// Content contract. `null` = not yet verified; null fields must never render (see content.test.ts for the pending list).
import type { ProjectId } from "./projects";
import type { TechId } from "./tech";

export type Profile = {
  name: string;
  identity: string;
  tagline: string | null;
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
  usage: string | null;
};

export type JourneyEntry = {
  id: string;
  kind: "hackathon" | "achievement";
  name: string;
  role: string | null;
  date: string | null;
  location: string | null;
  summary: string | null;
  outcome: { type: "ranking"; detail: string | null } | null;
  projects: ProjectId[];
};

export type Project = {
  id: string;
  name: string;
  repo: string;
  /** Dock in the voyage, or "log-only" for the captain's-log list. */
  port: string;
  summary: string | null;
  stack: TechId[];
  implemented: string[];
  planned: string[];
  live: string | null;
  media: string[];
};

export type Contact = {
  github: string;
  email: string | null;
  linkedin: string | null;
  resume: string | null;
};
