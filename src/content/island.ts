import type { ProjectId } from "./projects";

// The project island (docs/PLAN.md Phase 6; owner, 2026-10-30, replacing the four separate islands): ONE island with
// ONE harbour where the ship docks once, and four project districts on it, each with a few physical checkpoints. Only
// geography and staging live here; everything shown about a project (its name, summary, features, stack, links) comes
// from content/projects.ts, and each checkpoint points at one of that project's verified `implemented` features by
// index, so a landmark can never claim more than the repository does. Each district is one entry: moving, turning or
// re-checkpointing it needs no change to the island engine (scene/ports/islands.ts).
//
// Island-local metres: the origin is the island's centre, x to port (left, seen arriving from the open sea), z away
// from the ship's approach; the harbour is on the near (−z) coast. y is height above the sea.

export type IslandTheme = "motorsport" | "japanese" | "wellness" | "research";

export type Checkpoint = {
  /** Stable id (URLs, tests, analytics). */
  id: string;
  /** The landmark's name (a place, not a claim about the project). */
  name: string;
  /** Index into the project's `implemented` features: the feature this landmark presents. */
  feature: number;
  /** Where it stands in its district's own frame (m). */
  at: [number, number];
  /** Height of the camera's focus above the ground there (m): the landmark's middle. */
  lift: number;
  /** Camera distance for its cinematic (m). */
  distance: number;
};

export type District = {
  project: ProjectId;
  /** Terrain grading, architecture and vegetation (scene/ports/islands.ts). */
  theme: IslandTheme;
  /** The district's label on the island overview. */
  label: string;
  /** Its centre on the island (island-local) and its turn there (radians; its developed side faces the harbour). */
  at: [number, number];
  turn: number;
  /** Metres its graded ground and buildings stand above their design level (a hillside district sits higher). */
  rise: number;
  /** Its size (m): the scale its architecture is laid out at, and how far its orbit view stands back. */
  radius: number;
  checkpoints: Checkpoint[];
};

export const island = {
  /** Where the island's centre lies in the projects frame (experience/archipelago.ts: ahead along the route). */
  at: [0, 1000] as [number, number],
  /** Mean radius of its coast (m). */
  radius: 430,
  harbour: {
    /**
     * The ship's berth alongside the main pier's east face (island-local; owner Task 2: sized to the ship): her centre
     * 10.4 m east of the pier's centre line (pier half-width 6 + 1 m of fenders + her 3.4 m waterline half-beam), her
     * bow pointing up the harbour (+z); her 39.8 m (bowsprit to taffrail) lie within the pier's length.
     */
    berth: [10.4, -390] as [number, number],
    /** The harbour mouth between the breakwater heads, where she comes in. */
    mouth: [0, -478] as [number, number],
    /** The quay and plaza at the head of the harbour, where the roads to the districts start. */
    plaza: [0, -318] as [number, number],
  },
  districts: [
    {
      project: "apex-f1",
      theme: "motorsport",
      label: "Motorsport district",
      at: [230, 110],
      turn: Math.PI, // pits and paddock along the west coast, the circuit's back to the central massif
      rise: 6,
      radius: 175,
      checkpoints: [
        { id: "race-control", name: "Race control", feature: 0, at: [-108, 60], lift: 30, distance: 90 },
        { id: "pit-garages", name: "Pit garages", feature: 1, at: [-100, 0], lift: 6, distance: 80 },
        { id: "pit-wall", name: "Pit wall", feature: 2, at: [-88, -30], lift: 2, distance: 60 },
        { id: "engineering-hub", name: "Engineering hub", feature: 5, at: [-22, -48], lift: 8, distance: 85 },
      ],
    },
    {
      project: "reconnect",
      theme: "japanese",
      label: "Japanese quarter",
      at: [-220, 150],
      turn: 1.117,
      rise: 16,
      radius: 150,
      checkpoints: [
        { id: "temple-gate", name: "Temple gate", feature: 0, at: [63, -7.5], lift: 8, distance: 55 },
        { id: "main-hall", name: "Main hall", feature: 1, at: [16, 12.5], lift: 8, distance: 70 },
        { id: "pagoda", name: "Pagoda", feature: 2, at: [26, -33.5], lift: 22, distance: 90 },
        { id: "garden-bridge", name: "Garden bridge", feature: 3, at: [93, 33], lift: 3, distance: 60 },
      ],
    },
    {
      project: "healio",
      theme: "wellness",
      label: "Wellness lagoon",
      at: [230, -180],
      turn: -0.481,
      rise: 0,
      radius: 150,
      checkpoints: [
        { id: "sanctuary", name: "Sanctuary pavilion", feature: 0, at: [-46, 9], lift: 4, distance: 70 },
        { id: "music-pavilion", name: "Music pavilion", feature: 1, at: [3, -60], lift: 6, distance: 70 },
        { id: "reflection-deck", name: "Reflection deck", feature: 2, at: [15, 93], lift: 2, distance: 60 },
        {
          id: "lagoon-boardwalk",
          name: "Lagoon boardwalk",
          feature: 3,
          at: [-104, -17],
          lift: 2,
          distance: 65,
        },
      ],
    },
    {
      project: "grant-agent-system",
      theme: "research",
      label: "Innovation campus",
      at: [-240, -160],
      turn: 0.528,
      rise: 0,
      radius: 160,
      checkpoints: [
        { id: "agent-wings", name: "Agent wings", feature: 0, at: [19, 47], lift: 30, distance: 90 },
        { id: "evaluation-dome", name: "Evaluation dome", feature: 1, at: [16, 3], lift: 28, distance: 80 },
        { id: "studio-wing", name: "Studio wing", feature: 2, at: [100, 0], lift: 14, distance: 85 },
        { id: "archive", name: "Archive", feature: 3, at: [19, -41], lift: 30, distance: 80 },
      ],
    },
  ] satisfies District[],
};

export const districtOf = (project: string) => island.districts.find((d) => d.project === project);

/** District-local (x, z) → island-local, through the district's place and turn. */
export function districtToIsland(d: District, x: number, z: number): [number, number] {
  const c = Math.cos(d.turn);
  const s = Math.sin(d.turn);
  return [d.at[0] + x * c + z * s, d.at[1] - x * s + z * c];
}
/** Island-local → district-local. */
export function islandToDistrict(d: District, x: number, z: number): [number, number] {
  const dx = x - d.at[0];
  const dz = z - d.at[1];
  const c = Math.cos(d.turn);
  const s = Math.sin(d.turn);
  return [dx * c - dz * s, dx * s + dz * c];
}
