import {
  LessEqualDepth,
  Mesh,
  SRGBColorSpace,
  type MeshStandardMaterial,
  type Texture,
  type WebGLRenderer,
} from "three";
import { DECK_MATERIAL, addDissolve } from "./dissolve";
import { ktx2For } from "./gltf";

// Poly Haven Ship Pinnace 4K maps for the two materials seen up close at the helm (deck planks, bulwark inner faces).
// Streamed once the Begin Voyage glide starts, so arrival never waits for them (+8.5 MB; see ASSETS.md).
const MAPS = {
  ship_pinnace_deck: ["ship_pinnace_deck_diff_4k", "ship_pinnace_deck_nor_gl_4k"],
  ship_pinnace_interior: ["ship_pinnace_interior_diff_4k", "ship_pinnace_interior_nor_gl_4k"],
} as const;
const FADE_SECONDS = 0.6;

type Fade = { overlay: Mesh; start: number; old: Texture[] };

/** Loads the 4K maps; resolves to a swap function once all are on the GPU-ready side. */
export async function loadHelmTextures(gl: WebGLRenderer) {
  const loader = ktx2For(gl);
  const entries = await Promise.all(
    Object.entries(MAPS).map(async ([material, [diff, nor]]) => {
      const [map, normalMap] = await Promise.all(
        [diff, nor].map((name) => loader.loadAsync(`/textures/ship-4k/${name}.ktx2`)),
      );
      map.colorSpace = SRGBColorSpace;
      for (const t of [map, normalMap]) t.anisotropy = gl.capabilities.getMaxAnisotropy();
      return [material, { map, normalMap }] as const;
    }),
  );
  return new Map(entries);
}

/**
 * Puts the 4K maps on the ship's materials without a pop: the old material stays on a copy of each mesh, drawn over
 * the upgraded one (same geometry, LessEqual depth) and faded out. Returns the fades for `updateFades`.
 */
export function swapHelmTextures(
  scene: { traverse: (f: (o: unknown) => void) => void },
  maps: Map<string, { map: Texture; normalMap: Texture }>,
  now: number,
) {
  const fades: Fade[] = [];
  // Collect first: the overlays added below carry the same material names and must not be visited.
  const targets: Mesh[] = [];
  scene.traverse((o) => {
    const mesh = o as Mesh;
    if (mesh.isMesh && maps.has((mesh.material as MeshStandardMaterial).name)) targets.push(mesh);
  });
  for (const mesh of targets) {
    const mat = mesh.material as MeshStandardMaterial;
    const hi = maps.get(mat.name)!;
    const old = mat.clone();
    old.transparent = true;
    old.depthWrite = false;
    old.depthFunc = LessEqualDepth;
    if (mat.name !== DECK_MATERIAL) addDissolve(old); // a clone does not carry the patch
    const overlay = new Mesh(mesh.geometry, old);
    overlay.renderOrder = 1;
    mesh.add(overlay);
    fades.push({ overlay, start: now, old: [mat.map, mat.normalMap].filter(Boolean) as Texture[] });
    mat.map = hi.map;
    mat.normalMap = hi.normalMap;
    mat.needsUpdate = true;
  }
  return fades;
}

/** Advances the fades; returns the ones still running. */
export function updateFades(fades: Fade[], now: number) {
  return fades.filter((f) => {
    const t = (now - f.start) / FADE_SECONDS;
    (f.overlay.material as MeshStandardMaterial).opacity = Math.max(0, 1 - t);
    if (t < 1) return true;
    f.overlay.removeFromParent();
    (f.overlay.material as MeshStandardMaterial).dispose();
    for (const tex of f.old) tex.dispose();
    return false;
  });
}
