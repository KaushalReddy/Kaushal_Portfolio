import { profile } from "./profile";
import type { JourneyEntry } from "./types";

// The learning journey (docs/PLAN.md Phase 5): education, hackathons, achievement and growth, one cinematic screen
// each, in this order. Projects are not journey entries (they dock at the ports in Phase 6). Owner-supplied copy and
// facts (2026-10-29); anything unconfirmed is null and never shown.

const { degree, institution, location, startYear, expectedGraduation, cgpa } = profile.education;
const event = (name: string) => ({ name, date: null, organiser: null, team: null, project: null });

export const journey = [
  {
    id: "btech",
    kind: "education",
    name: `Started ${degree}`,
    subtitle: `${institution}, ${location}`,
    role: null,
    date: startYear === null ? null : String(startYear),
    summary:
      "My journey into software engineering began with Computer Science and Engineering at Anurag University. Through coursework and practical development, I'm building my technical foundation and turning what I learn into working software.",
    facts: [`Class of ${expectedGraduation}`, `CGPA ${cgpa.value}`],
    events: [],
    projects: [],
  },
  {
    id: "hackathons",
    kind: "hackathon",
    name: "Hackathons",
    subtitle: null, // the events themselves are listed (ui/JourneyReel)
    role: "team-lead",
    date: null,
    summary:
      "Hackathons were part of my journey into collaborative software development and problem-solving. As a team lead, I gained experience working with a team under time constraints, coordinating efforts, and turning ideas into practical progress.",
    facts: [],
    events: [
      event("Hack-Attack"),
      event("Swecha Hackathon"),
      event("GeeksforGeeks Hackathon"),
      event("Techxcelerate Hackathon"),
      event("Code-Beats"), // a hackathon of its own (owner, 2026-10-29), not a team
    ],
    projects: [],
  },
  {
    id: "techxcelerate-top-10",
    kind: "achievement",
    name: "Top 10",
    subtitle: "Code-Beats · Techxcelerate",
    role: "team-lead",
    date: null,
    summary:
      "Achieved a Top 10 finish at the Code-Beats hackathon at Techxcelerate. This milestone stands out in my hackathon journey and represents the team's work toward a competitive result, along with the collaboration and coordination involved in building under pressure.",
    facts: [],
    events: [],
    projects: [],
  },
  {
    id: "always-building",
    kind: "growth",
    name: "Always Building",
    subtitle: "Learning · Experimenting · Engineering",
    role: null,
    date: null,
    summary:
      "My journey continues through learning new technologies, experimenting with ideas, building practical software, and refining my approach to engineering. Each project and new challenge adds another step to the voyage.",
    facts: [],
    events: [],
    projects: [],
  },
] as const satisfies readonly JourneyEntry[];
