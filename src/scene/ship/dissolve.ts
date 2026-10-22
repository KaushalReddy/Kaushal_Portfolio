import type { Material, MeshStandardMaterial, WebGLProgramParametersWithUniforms } from "three";

// Camera-proximity dissolve for the Begin Voyage glide: fragments of the ship and helm near the camera (sails, rigging,
// masts, rails, bulwarks, stern castle, transom, hull, helm props) drop out with a screen-space dither (gone inside
// `strength` m, untouched beyond 2.5 × `strength` m), so the straight glide passes through them. Only the deck planks
// never dissolve: the glide never goes below them, so the hold and the cabins are never shown. One uniform for every
// patched material; the shader code is the same at any strength, so the programs compile once (WarmUp) and nothing
// recompiles during the glide.

/** Dissolve strength, written by the glide (enteringHelm.ts) only; 0 outside it. */
export const dissolve = { value: 0 };

/** The one ship material that never dissolves: the deck seen from above. */
export const DECK_MATERIAL = "ship_pinnace_deck";

/** Materials already patched (not userData: clone() copies that, but not the patch). */
const patched = new WeakSet<Material>();

/** Adds the dissolve to a standard/physical material, keeping any onBeforeCompile it already has. Idempotent. */
export function addDissolve(mat: Material) {
  if (!(mat as MeshStandardMaterial).isMeshStandardMaterial || patched.has(mat)) return;
  patched.add(mat);
  const previous = mat.onBeforeCompile.bind(mat);
  const key = mat.customProgramCacheKey();
  mat.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms, renderer) => {
    previous(shader, renderer);
    shader.uniforms.uDissolve = dissolve;
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
        uniform float uDissolve;`,
      )
      .replace(
        "#include <clipping_planes_fragment>",
        `#include <clipping_planes_fragment>
        if (uDissolve > 0.0) {
          // Interleaved gradient noise: a fine, stable screen-space dither.
          float dither = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
          if (smoothstep(uDissolve, 2.5 * uDissolve, length(vViewPosition)) <= dither) discard;
        }`,
      );
  };
  mat.customProgramCacheKey = () => `${key}|dissolve`;
  mat.needsUpdate = true;
}
