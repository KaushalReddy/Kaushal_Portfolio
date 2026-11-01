import { expect, test } from "vitest";
import { districtToIsland, island } from "@/content/island";
import { APEX_TRACK, TRACK_HALF, apexLevel, buildProjectIsland, samplePath } from "./islands";

// APEX F1's circuit (owner, 2026-10-30): one continuous track built into a graded plateau, never floating or cut into.
const district = island.districts.find((d) => d.theme === "motorsport")!;
const k = district.radius / 175;
const { terrain: islandTerrain } = buildProjectIsland();
// The island's ground seen from the district's own frame and design level.
const terrain = {
  height: (x: number, z: number) => islandTerrain.height(...districtToIsland(district, x, z)) - district.rise,
};
const track = samplePath(APEX_TRACK, true, k);

test("the ground under the track, its kerbs, gravel and barriers is the plateau plane the track is laid on", () => {
  for (const s of track)
    for (const o of [-TRACK_HALF - 17, -TRACK_HALF, 0, TRACK_HALF, TRACK_HALF + 17]) {
      const x = s.x + s.nx * o * k;
      const z = s.z + s.nz * o * k;
      expect(Math.abs(terrain.height(x, z) - apexLevel(x, k))).toBeLessThan(0.05);
      expect(apexLevel(x, k)).toBeGreaterThan(3); // well above the sea
    }
});

test("one continuous loop of even width, its sections never closer than a safe gap", () => {
  for (let i = 0; i < track.length; i++) {
    const a = track[i];
    const b = track[(i + 1) % track.length];
    expect(Math.hypot(b.x - a.x, b.z - a.z)).toBeLessThan(2); // no jumps (the closing join included)
    for (let j = 0; j < track.length; j++) {
      const sep = Math.min(Math.abs(i - j), track.length - Math.abs(i - j)) * 1.5;
      if (sep < 60) continue;
      const d = Math.hypot(track[j].x - a.x, track[j].z - a.z);
      expect(d).toBeGreaterThan(2 * TRACK_HALF * k + 8); // asphalt, kerbs and a strip of grass between
    }
  }
}, 60_000);
