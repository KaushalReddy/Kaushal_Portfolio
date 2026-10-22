import { MeshBasicMaterial, MeshPhysicalMaterial, ShaderLib, type WebGLRenderer } from "three";
import { expect, test } from "vitest";
import { addDissolve, dissolve } from "./dissolve";

test("the dissolve patches the fragment shader once, shares one uniform and keys its own program", () => {
  const mat = new MeshPhysicalMaterial();
  const plainKey = mat.customProgramCacheKey();
  addDissolve(mat);
  addDissolve(mat); // idempotent
  const shader = { ...ShaderLib.physical, uniforms: {} } as Parameters<typeof mat.onBeforeCompile>[0];
  mat.onBeforeCompile(shader, {} as WebGLRenderer);
  expect(shader.fragmentShader.match(/uniform float uDissolve;/g)).toHaveLength(1);
  expect(shader.fragmentShader).toContain("discard");
  expect(shader.uniforms.uDissolve).toBe(dissolve);
  expect(mat.customProgramCacheKey()).not.toBe(plainKey);

  const clone = mat.clone(); // a clone (the 4K texture fade overlay) needs its own patch
  addDissolve(clone);
  expect(clone.customProgramCacheKey()).toBe(mat.customProgramCacheKey()); // one program for all: no variants

  const basic = new MeshBasicMaterial(); // no vViewPosition: left alone
  const basicKey = basic.customProgramCacheKey();
  addDissolve(basic);
  expect(basic.customProgramCacheKey()).toBe(basicKey);
});
