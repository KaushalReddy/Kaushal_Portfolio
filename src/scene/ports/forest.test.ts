import { expect, test } from "vitest";
import { island } from "@/content/island";
import { FOREST_SPECIES, buildProjectIsland } from "./islands";

// The island's forest (owner, 2026-11-01: real trees of several species by elevation, natural clusters and clearings,
// never on the districts, the harbour or the roads).
const built = buildProjectIsland();
const t = built.terrain;
const trees = FOREST_SPECIES.flatMap((species) =>
  built.forest[species].map((m) => ({ species, x: m.elements[12], y: m.elements[13], z: m.elements[14] })),
);

test("a forest of every species, thousands of trees (impostor species and, near the districts, models)", () => {
  expect(trees.length + built.props.broadleaf.length + built.props.pine.length).toBeGreaterThan(2500);
  expect(built.props.broadleaf.length).toBeGreaterThan(100);
  expect(built.props.pine.length).toBeGreaterThan(10);
  for (const species of FOREST_SPECIES) expect(built.forest[species].length).toBeGreaterThan(20);
});

test("every tree stands on natural ground above the sea, at most in the soft edge of built ground", () => {
  for (const { x, y, z } of trees) {
    expect(t.built(x, z)).toBeLessThanOrEqual(0.3);
    expect(t.height(x, z)).toBeGreaterThan(2.5);
    expect(Math.abs(y - (t.height(x, z) - 0.3))).toBeLessThan(0.01); // on the ground there, a little sunk
  }
});

test("firs grow only up the mountain or round the hillside temple, and nothing grows above the treeline", () => {
  const temple = island.districts.find((d) => d.theme === "japanese")!;
  for (const { species, x, z } of trees) {
    const h = t.height(x, z);
    expect(h).toBeLessThan(195);
    const byTemple = Math.hypot(x - temple.at[0], z - temple.at[1]) < temple.radius * 1.5;
    if (species.startsWith("fir") && !byTemple) expect(h).toBeGreaterThan(70);
  }
});

test("the trees cast their shade on the ground: some of the forest floor in shade, most of the island in sun", () => {
  const { data } = built.shade;
  let shaded = 0;
  for (const v of data) if (v > 100) shaded++;
  expect(shaded / data.length).toBeGreaterThan(0.02);
  expect(shaded / data.length).toBeLessThan(0.4);
});
