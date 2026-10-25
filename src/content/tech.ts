import type { Tech } from "./types";

// The owner's list (2026-10-24). "constellation" techs float round the mast after the sail reveal, in this order; the rest are under "Explore all skills". Descriptions: React, TypeScript and MongoDB are the
// owner's wording; the others are neutral drafts of what each technology is (no claims about the owner's use) for the
// owner to replace.
export const tech = [
  {
    id: "react",
    name: "React",
    group: "frontend",
    display: "constellation",
    description: "A component-based library I use to build reusable, interactive user interfaces.",
  },
  {
    id: "nextjs",
    name: "Next.js",
    group: "frontend",
    display: "constellation",
    description:
      "A React framework for full-stack web applications, with routing and server rendering built in.",
  },
  {
    id: "typescript",
    name: "TypeScript",
    group: "frontend",
    display: "constellation",
    description: "Adds static typing to JavaScript, helping me structure code and catch errors earlier.",
  },
  {
    id: "nodejs",
    name: "Node.js",
    group: "backend",
    display: "constellation",
    description: "A JavaScript runtime for running code outside the browser, on servers and in tooling.",
  },
  {
    id: "python",
    name: "Python",
    group: "languages",
    display: "constellation",
    description: "A general-purpose language known for its readable syntax and wide library ecosystem.",
  },
  {
    id: "java",
    name: "Java",
    group: "backend",
    display: "constellation",
    description: "A statically typed, object-oriented language that runs on the Java Virtual Machine.",
  },
  {
    id: "mongodb",
    name: "MongoDB",
    group: "data",
    display: "constellation",
    description: "A document database I use to store and retrieve application data.",
  },
  {
    id: "tailwind",
    name: "Tailwind CSS",
    group: "frontend",
    display: "panel", // seven nodes in the sky (owner, 2026-10-25); listed under "Explore all skills"
    description: "A utility-first CSS framework for styling interfaces directly in the markup.",
  },
  {
    id: "html",
    name: "HTML",
    group: "frontend",
    display: "panel",
    description: "The markup language that structures content on the web.",
  },
  {
    id: "css",
    name: "CSS",
    group: "frontend",
    display: "panel",
    description: "The style sheet language for the layout and look of web pages.",
  },
  {
    id: "express",
    name: "Express",
    group: "backend",
    display: "panel",
    description: "A minimal web framework for Node.js, for building servers and APIs.",
  },
  {
    id: "mysql",
    name: "MySQL",
    group: "data",
    display: "panel",
    description: "A relational database that stores data in tables, queried with SQL.",
  },
  {
    id: "firebase",
    name: "Firebase",
    group: "data",
    display: "panel",
    description: "Google's app platform for authentication, real-time databases and hosting.",
  },
  {
    id: "cpp",
    name: "C++",
    group: "languages",
    display: "panel",
    description:
      "A compiled language that extends C with classes and templates, for performance-critical software.",
  },
  {
    id: "c",
    name: "C",
    group: "languages",
    display: "panel",
    description: "A low-level compiled language for systems programming.",
  },
  {
    id: "git",
    name: "Git/GitHub",
    group: "tools",
    display: "panel",
    description:
      "Version control for tracking changes, with GitHub for hosting and collaborating on repositories.",
  },
  {
    id: "vercel",
    name: "Vercel",
    group: "tools",
    display: "panel",
    description: "A cloud platform for deploying and hosting web applications.",
  },
  {
    id: "linux",
    name: "Linux",
    group: "tools",
    display: "panel",
    description: "An open-source family of operating systems, common on servers and development machines.",
  },
  {
    id: "windows",
    name: "Windows",
    group: "tools",
    display: "panel",
    description: "Microsoft's desktop operating system.",
  },
] as const satisfies readonly Tech[];

export type TechId = (typeof tech)[number]["id"];

/**
 * Shown when the visitor selects MY STACK, the centre of the constellation. A neutral description of the list above
 * (no levels, years or claims) for the owner to replace with their own words.
 */
export const stackOverview: { name: string; description: string | null } = {
  name: "My stack",
  description:
    "The technologies I work with, across frontend, backend, databases and services, languages, and tools. Select a node for a short note on each, or open “Explore all skills” for the full list.",
};

/** Section titles for the tech groups (the owner's grouping). */
export const TECH_GROUPS: Record<Tech["group"], string> = {
  frontend: "Frontend",
  backend: "Backend",
  data: "Databases and services",
  languages: "Languages",
  tools: "Tools",
};
