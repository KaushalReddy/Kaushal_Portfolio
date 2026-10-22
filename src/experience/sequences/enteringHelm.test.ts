import { Vector3 } from "three";
import { expect, test } from "vitest";
import { DRAFT } from "@/scene/ship/buoyancy";
import { HELM_CAMERA, approach } from "./enteringHelm";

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
