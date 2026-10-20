import type { Tech } from "./types";

export const tech = [
  { id: "react", name: "React", group: "frontend", display: "constellation", usage: null },
  { id: "nextjs", name: "Next.js", group: "frontend", display: "constellation", usage: null },
  { id: "tailwind", name: "Tailwind CSS", group: "frontend", display: "constellation", usage: null },
  { id: "html", name: "HTML", group: "frontend", display: "panel", usage: null },
  { id: "css", name: "CSS", group: "frontend", display: "panel", usage: null },
  { id: "nodejs", name: "Node.js", group: "backend", display: "constellation", usage: null },
  { id: "express", name: "Express", group: "backend", display: "constellation", usage: null },
  { id: "mongodb", name: "MongoDB", group: "data", display: "constellation", usage: null },
  { id: "mysql", name: "MySQL", group: "data", display: "constellation", usage: null },
  { id: "firebase", name: "Firebase", group: "data", display: "constellation", usage: null },
  { id: "python", name: "Python", group: "languages", display: "constellation", usage: null },
  { id: "java", name: "Java", group: "languages", display: "constellation", usage: null },
  { id: "cpp", name: "C++", group: "languages", display: "constellation", usage: null },
  { id: "c", name: "C", group: "languages", display: "panel", usage: null },
  { id: "git", name: "Git/GitHub", group: "tools", display: "constellation", usage: null },
  { id: "linux", name: "Linux", group: "tools", display: "panel", usage: null },
  { id: "windows", name: "Windows", group: "tools", display: "panel", usage: null },
  { id: "vercel", name: "Vercel", group: "tools", display: "panel", usage: null },
] as const satisfies readonly Tech[];

export type TechId = (typeof tech)[number]["id"];
