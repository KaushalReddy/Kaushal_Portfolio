import { Euler, Matrix4 } from "three";
import { expect, test } from "vitest";
import { SKY_YAW, SUN, equirectDir } from "./sky";

test("the directional sun is where the rotated environment map shows the photo's sun", () => {
  // three.js: envMapRotation = transpose(rotation(environmentRotation)); lookup dir = envMapRotation · worldDir.
  const lookup = SUN.clone().applyMatrix4(
    new Matrix4().makeRotationFromEuler(new Euler(0, SKY_YAW, 0)).transpose(),
  );
  const photoSun = equirectDir(0.5952, 47.81);
  expect(lookup.distanceTo(photoSun)).toBeLessThan(1e-6);
});

test("the sun sits behind the arrival camera (camera looks towards +z, sun towards -z) and well above the horizon", () => {
  expect(SUN.z).toBeLessThan(-0.3);
  expect(SUN.y).toBeGreaterThan(0.7);
});
