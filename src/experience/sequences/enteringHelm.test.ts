import { Vector3 } from "three";
import { expect, test } from "vitest";
import { DRAFT } from "@/scene/ship/buoyancy";
import { ORBIT_LIMITS, arrivalElevation, orbitAround } from "@/scene/controls";
import { ARRIVAL_CAMERA, HELM_CAMERA, approach, glidePath } from "./enteringHelm";

// Obstacles in rest-world metres (ship-local minus the draft), from the Pinnace's geometry.
const deckY = 5.56 - DRAFT; // quarterdeck
const inCastle = (p: Vector3) =>
  Math.abs(p.x) < 4.3 && p.z > -18.4 && p.z < -12.8 && p.y < 9.38 - DRAFT + 0.2;
const nearMizzen = (p: Vector3) => Math.hypot(p.x, p.z + 11.3) < 0.45;
const belowEyeLevelOverDeck = (p: Vector3) => Math.abs(p.x) < 4.6 && Math.abs(p.z) < 17 && p.y < deckY + 1.2;

test("the glide is one even motion: equal time covers equal distance", () => {
  const steps = Array.from({ length: 20 }, (_, i) =>
    approach.getPointAt(i / 20).distanceTo(approach.getPointAt((i + 1) / 20)),
  );
  expect(Math.max(...steps) / Math.min(...steps)).toBeLessThan(1.05);
});

test("the glide never passes through the stern castle, the mizzen mast or the deck, and ends at the helm", () => {
  for (let i = 0; i <= 400; i++) {
    const p = approach.getPointAt(i / 400);
    expect(inCastle(p), `castle at ${p.toArray()}`).toBe(false);
    expect(nearMizzen(p), `mizzen at ${p.toArray()}`).toBe(false);
    expect(belowEyeLevelOverDeck(p) && i < 400, `deck at ${p.toArray()}`).toBe(false);
  }
  expect(approach.getPointAt(1).distanceTo(HELM_CAMERA.position)).toBeLessThan(1e-6);
});

test("from anywhere on the 360° orbit the glide stays clear of the ship and above the water", () => {
  const els = [
    ORBIT_LIMITS.minElevation - arrivalElevation(),
    ORBIT_LIMITS.maxElevation - arrivalElevation(),
  ];
  for (let deg = -180; deg <= 180; deg += 10)
    for (const el of els) {
      const from = { az: (deg * Math.PI) / 180, el };
      const path = glidePath(from);
      for (let i = 0; i <= 400; i++) {
        const u = i / 400;
        const p = path.point(u, new Vector3());
        const at = `az ${deg}° el ${el}: ${p.toArray()}`;
        expect(inCastle(p), at).toBe(false);
        expect(nearMizzen(p), at).toBe(false);
        expect(belowEyeLevelOverDeck(p) && i < 400, at).toBe(false);
        expect(p.y, at).toBeGreaterThan(3);
        // While still swinging round, outside the ship's whole box (hull, bowsprit and masts).
        if (p.distanceTo(HELM_CAMERA.position) > 25)
          expect(Math.abs(p.x) > 5 || Math.abs(p.z + 3) > 25 || p.y > 32, at).toBe(true);
      }
      expect(
        path
          .point(0, new Vector3())
          .distanceTo(orbitAround(ARRIVAL_CAMERA.position, from.az, el, new Vector3())),
      ).toBeLessThan(1e-6);
      expect(path.point(1, new Vector3()).distanceTo(HELM_CAMERA.position)).toBeLessThan(1e-6);
    }
});

test("from the bow the glide is still one even motion", () => {
  const path = glidePath({ az: Math.PI, el: 0 });
  const steps = Array.from({ length: 40 }, (_, i) =>
    path.point(i / 40, new Vector3()).distanceTo(path.point((i + 1) / 40, new Vector3())),
  );
  expect(Math.max(...steps) / Math.min(...steps)).toBeLessThan(1.05);
});
