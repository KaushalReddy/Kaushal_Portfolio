import type { Profile } from "./types";

export const profile: Profile = {
  name: "Kaushal Reddy",
  identity: "Computer Science Engineering student & developer · Anurag University, Hyderabad",
  tagline: "Building beyond the horizon.",
  introduction:
    "I’m a Computer Science student and developer who enjoys exploring new technologies, solving problems, and building interactive experiences that turn ideas into practical projects.",
  // Shown at the helm, top right (owner's wording, 2026-10-23); the first line is the label.
  details: [
    "Computer Science · Developer",
    "B.Tech CSE · Anurag University",
    "Hyderabad, India · Class of 2027",
  ],
  education: {
    degree: "B.Tech, Computer Science Engineering",
    institution: "Anurag University",
    location: "Hyderabad",
    startYear: null,
    expectedGraduation: 2027,
    cgpa: { value: 8.52, scale: 10, semester: null },
  },
};
