import { expect, test } from "vitest";
import { island } from "@/content/island";
import { districtFocus, islandFocus } from "./archipelago";
import { beginOrbit, islandOrbit, orbitInput, stepOrbit } from "./islandOrbit";

const settle = (ground: (x: number, z: number) => number = () => -Infinity) => {
  let pose = stepOrbit(0.016, ground);
  for (let i = 0; i < 400; i++) pose = stepOrbit(0.016, ground);
  return pose;
};
const foci = [islandFocus(), ...island.districts.map((d) => districtFocus(d, () => 10))];

test("the island and every district can be orbited all the way round, within their zoom and tilt limits", () => {
  for (const focus of foci) {
    beginOrbit(focus);
    const c = focus.centre;
    const seen = new Set<number>();
    for (let i = 0; i < 16; i++) {
      orbitInput.az += (Math.PI * 2) / 16;
      const { position } = settle();
      seen.add(
        Math.round(((Math.atan2(position.x - c.x, position.z - c.z) + Math.PI) / (Math.PI * 2)) * 16) % 16,
      );
    }
    expect(seen.size).toBe(16); // every direction round it
    const lim = focus.limits;
    orbitInput.el += 10;
    orbitInput.zoom *= 100;
    settle();
    expect(islandOrbit.el).toBeCloseTo(lim.maxEl, 3); // no flipping over the top
    expect(islandOrbit.dist).toBeCloseTo(lim.maxDist, 1);
    orbitInput.el -= 10;
    orbitInput.zoom /= 1e4;
    settle();
    expect(islandOrbit.el).toBeCloseTo(lim.minEl, 3);
    expect(islandOrbit.dist).toBeCloseTo(lim.minDist, 1);
  }
});

test("the camera stays clear above the ground and canopy, and Reset returns to the default view", () => {
  const focus = foci[1];
  beginOrbit(focus);
  const start = { ...islandOrbit.target };
  orbitInput.el -= 10;
  const { position } = settle(() => 40); // a 40 m hill under the camera
  expect(position.y).toBeGreaterThanOrEqual(58);
  orbitInput.az += 2;
  settle();
  orbitInput.reset = true;
  settle();
  expect(islandOrbit.target).toEqual(start);
});
