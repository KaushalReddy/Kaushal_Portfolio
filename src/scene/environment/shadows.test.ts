import { expect, test } from "vitest";
import { Vector3 } from "three";
import { FADE_SECONDS, ShadowFade, lightBasis, snapToTexels } from "./shadows";
import { SUN } from "./sky";

const DT = 1 / 60;

/** Runs `frames` frames towards `target`, returning [value, mapDrawn] per frame. */
function run(fade: ShadowFade, target: number, frames: number) {
  return Array.from({ length: frames }, () => {
    const drawn = fade.update(target, DT);
    return [fade.value, drawn] as const;
  });
}

test("fading out is monotonic, takes ~1.5 s, never jumps, and stops the map only once at 0", () => {
  const fade = new ShadowFade(1);
  const frames = run(fade, 0, 120);
  const values = frames.map(([v]) => v);
  for (let i = 1; i < values.length; i++) {
    expect(values[i]).toBeLessThanOrEqual(values[i - 1]);
    expect(values[i - 1] - values[i]).toBeLessThan(2.5 * (DT / FADE_SECONDS));
  }
  const zeroAt = values.indexOf(0);
  expect(zeroAt * DT).toBeCloseTo(FADE_SECONDS, 1);
  frames.forEach(([v, drawn]) => expect(drawn).toBe(v > 0));
});

test("fading in draws one fresh map at intensity 0 first, then rises monotonically to 1", () => {
  const fade = new ShadowFade(0);
  expect(run(fade, 0, 10).every(([, drawn]) => !drawn)).toBe(true); // off: no map
  const frames = run(fade, 1, 120);
  expect(frames[0]).toEqual([0, true]); // the map is drawn before any shadow shows
  for (let i = 1; i < frames.length; i++) {
    expect(frames[i][1]).toBe(true);
    expect(frames[i][0]).toBeGreaterThanOrEqual(frames[i - 1][0]);
    expect(frames[i][0] - frames[i - 1][0]).toBeLessThan(2.5 * (DT / FADE_SECONDS));
  }
  expect(frames.at(-1)![0]).toBe(1);
});

test("a new target mid-fade continues from the current value", () => {
  const fade = new ShadowFade(1);
  run(fade, 0, 45);
  const mid = fade.value;
  expect(mid).toBeGreaterThan(0.1);
  expect(mid).toBeLessThan(0.9);
  const back = run(fade, 1, 120).map(([v]) => v);
  expect(Math.abs(back[0] - mid)).toBeLessThan(1e-3);
  for (let i = 1; i < back.length; i++) expect(back[i]).toBeGreaterThanOrEqual(back[i - 1]);
  expect(back.at(-1)).toBe(1);
});

test("the shadow camera's position across the light is always a whole number of texels", () => {
  const { right, up } = lightBasis(SUN);
  for (const texel of [52 / 4096, 52 / 2048]) {
    for (let i = 0; i < 200; i++) {
      // a bobbing, drifting ship
      const centre = new Vector3(Math.sin(i) * 3, Math.sin(i * 0.37) * 0.8, i * 0.11);
      const snapped = snapToTexels(centre, SUN, texel);
      const lightPos = snapped.clone().addScaledVector(SUN, 100);
      for (const axis of [right, up]) {
        const n = lightPos.dot(axis) / texel;
        expect(Math.abs(n - Math.round(n))).toBeLessThan(1e-6);
      }
      expect(snapped.distanceTo(centre)).toBeLessThan(texel); // moved by under a texel
      expect(snapped.dot(SUN)).toBeCloseTo(centre.dot(SUN), 9); // depth untouched
    }
  }
});

test("nothing switches shadows on or off at runtime (castShadow / renderer shadow map)", async () => {
  const { readdirSync, readFileSync } = await import("node:fs");
  const files = readdirSync("src", { recursive: true, encoding: "utf8" }).filter(
    (f) => /\.tsx?$/.test(f) && !f.endsWith(".test.ts"),
  );
  for (const f of files) {
    const src = readFileSync(`src/${f}`, "utf8");
    expect(src, f).not.toMatch(/shadowMap\.enabled|castShadow\s*=\s*false|castShadow=\{/);
  }
});
