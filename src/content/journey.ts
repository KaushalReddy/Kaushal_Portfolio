import { profile } from "./profile";
import type { JourneyEntry } from "./types";

const unknown = { role: null, date: null, location: null, summary: null, projects: [] };
const { degree, institution, location, startYear, expectedGraduation, cgpa } = profile.education;
const school = { ...unknown, location: `${institution}, ${location}` };

export const journey = [
  {
    id: "btech-start",
    kind: "education",
    name: `Started ${degree}`,
    outcome: null,
    ...school,
    date: startYear === null ? null : String(startYear),
  },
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
  {
    id: "cgpa",
    kind: "education",
    name: `CGPA ${cgpa.value}/${cgpa.scale}`,
    outcome: { type: "grade", ...cgpa },
    ...school,
  },
  {
    id: "graduation",
    kind: "education",
    name: `Expected graduation: ${degree}`,
    outcome: null,
    ...school,
    date: String(expectedGraduation),
  },
] as const satisfies readonly JourneyEntry[];
