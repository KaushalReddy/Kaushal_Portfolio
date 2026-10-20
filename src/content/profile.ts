import type { Profile } from "./types";

export const profile: Profile = {
  name: "Kaushal Reddy",
  identity: "Computer Science Engineering student & developer · Anurag University, Hyderabad",
  tagline: null, // TODO(decision N5): pending the owner's choice.
  education: {
    degree: "B.Tech, Computer Science Engineering",
    institution: "Anurag University",
    location: "Hyderabad",
    startYear: null,
    expectedGraduation: 2027,
    cgpa: { value: 8.52, scale: 10, semester: null },
  },
};
