// The island's ground, for code that frames the camera (experience/archipelago.ts foci, the orbit's clearance) without
// importing the scene: filled once the island is built (scene/ports/Archipelago.tsx).

/** The surface height (ground or canopy, m) at world (x, z), −∞ in open water: the orbit camera keeps above it. */
export const surface = { at: (() => -Infinity) as (x: number, z: number) => number };

/** Island-local ground height (district and checkpoint foci). */
export const heights = { at: (() => 0) as (x: number, z: number) => number };
