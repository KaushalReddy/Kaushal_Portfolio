import { expect, test } from "vitest";
import { MAX_WAVES, WAVES, displace, heightAt } from "./waves";

test("crests never loop (sum of q·k·A < 1)", () => {
  expect(WAVES.reduce((s, w) => s + w.q * w.k * w.amp, 0)).toBeLessThan(1);
});

test("heightAt matches the displaced surface point that lands on (x, z)", () => {
  for (const [x0, z0, t] of [
    [0, 0, 0],
    [12.3, -7.1, 3.4],
    [-30, 18, 11],
  ]) {
    const p = displace(x0, z0, t, MAX_WAVES);
    expect(heightAt(p.x, p.z, t, MAX_WAVES)).toBeCloseTo(p.y, 3);
  }
});
