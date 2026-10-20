import { NoColorSpace, RepeatWrapping, Vector2, type MeshStandardMaterial, type Texture } from "three";

// Poly Haven "Weathered Planks" (CC0) normal + roughness, tiled in ship space over the Pinnace's 2K deck texture,
// which is ~2 cm per texel and reads soft from the helm. Fades out with distance from the helm.
export const DECK_DETAIL = {
  normal: "/textures/weathered_planks_nor_gl_1k.jpg",
  roughness: "/textures/weathered_planks_rough_1k.jpg",
};
const TILE = 2.0; // metres per texture repeat (the source covers 2 × 2 m)
const STRENGTH = 1.8;

export function prepareDetailTexture(t: Texture, anisotropy: number) {
  t.colorSpace = NoColorSpace; // data, not colour
  t.wrapS = t.wrapT = RepeatWrapping; // default filtering already uses mipmaps (trilinear)
  t.anisotropy = anisotropy;
}

/** Adds the detail to the deck material near `helm` (ship-local xz). Planks run along the ship (local z). */
export function addDeckDetail(
  mat: MeshStandardMaterial,
  normal: Texture,
  roughness: Texture,
  helm: [number, number],
) {
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, {
      uDetailNormal: { value: normal },
      uDetailRough: { value: roughness },
      uHelm: { value: new Vector2(...helm) },
    });
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        "#include <common>\nvarying vec3 vDeckPos;\nvarying float vUp;\nvarying vec3 vAlong;\nvarying vec3 vAcross;",
      )
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
        vDeckPos = position;
        vUp = normal.y;
        vAlong = normalize(normalMatrix * vec3(0.0, 0.0, 1.0));
        vAcross = normalize(normalMatrix * vec3(1.0, 0.0, 0.0));`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
        uniform sampler2D uDetailNormal;
        uniform sampler2D uDetailRough;
        uniform vec2 uHelm;
        varying vec3 vDeckPos;
        varying float vUp;
        varying vec3 vAlong;
        varying vec3 vAcross;`,
      )
      .replace(
        "#include <normal_fragment_maps>",
        `#include <normal_fragment_maps>
        // Only on walkable deck surfaces near the helm; the texture's u runs along the planks (ship z).
        float detail = smoothstep(0.85, 0.97, vUp) * (1.0 - smoothstep(4.0, 9.0, distance(vDeckPos.xz, uHelm)));
        vec2 duv = vDeckPos.zx / ${TILE.toFixed(1)};
        vec2 dn = texture2D(uDetailNormal, duv).xy * 2.0 - 1.0;
        normal = normalize(normal + (vAlong * dn.x + vAcross * dn.y) * ${STRENGTH.toFixed(2)} * detail);
        roughnessFactor = mix(roughnessFactor, roughnessFactor * (0.65 + 0.7 * texture2D(uDetailRough, duv).r), detail);`,
      );
  };
  mat.needsUpdate = true;
}
