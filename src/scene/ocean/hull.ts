import {
  DataTexture,
  FloatType,
  Matrix4,
  RedFormat,
  Vector2,
  Vector3,
  type Object3D,
  type Mesh,
} from "three";

// Half-beam of the hull at the waterline as a function of ship-local z, sampled into a small float texture.
// The ocean uses it for the hold mask, the waterline foam line, contact darkening and the reflection hint.
export const HULL_SAMPLES = 128;
export const HULL_Z: [number, number] = [-19, 21];

/** Ship-local z of the hull's first and last measured waterline points (stern, bow). */
export const hullExtent = new Vector2(-13, 13);

export const hullProfile = new DataTexture(
  new Float32Array(HULL_SAMPLES),
  HULL_SAMPLES,
  1,
  RedFormat,
  FloatType,
);

// Until the ship loads: the ellipse that used to stand in for the hull.
for (let i = 0; i < HULL_SAMPLES; i++) {
  const z = HULL_Z[0] + ((i + 0.5) / HULL_SAMPLES) * (HULL_Z[1] - HULL_Z[0]);
  (hullProfile.image.data as Float32Array)[i] = 3.4 * Math.sqrt(Math.max(0, 1 - (z / 13) ** 2));
}
hullProfile.needsUpdate = true;

/**
 * Measures the hull's half-beam per z bin from vertices within ±`band` of the waterline (ship-local y = `waterline`).
 * `root` is the ship model's root; positions are read in its space (meshopt-quantised attributes are de-quantised).
 */
export function measureHull(root: Object3D, waterline: number, band = 0.35) {
  const data = new Float32Array(HULL_SAMPLES);
  root.updateWorldMatrix(true, true);
  const inverseRoot = new Matrix4().copy(root.matrixWorld).invert();
  const toRoot = new Matrix4();
  const v = new Vector3();
  root.traverse((o) => {
    const mesh = o as Mesh;
    if (!mesh.isMesh || !(mesh.material as { name?: string }).name?.match(/hull|aft|interior/)) return;
    toRoot.multiplyMatrices(inverseRoot, mesh.matrixWorld);
    const pos = mesh.geometry.getAttribute("position");
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(toRoot);
      if (Math.abs(v.y - waterline) > band) continue;
      const bin = Math.floor(((v.z - HULL_Z[0]) / (HULL_Z[1] - HULL_Z[0])) * HULL_SAMPLES);
      if (bin >= 0 && bin < HULL_SAMPLES) data[bin] = Math.max(data[bin], Math.abs(v.x));
    }
  });
  // Fill empty bins between measured ones (sparse vertices), leave the ends at 0 (no hull).
  const measured = [...data.keys()].filter((i) => data[i] > 0);
  if (measured.length < 8) return false; // unexpected model: keep the ellipse
  for (let i = measured[0]; i <= measured.at(-1)!; i++)
    if (data[i] === 0) {
      const a = measured.filter((m) => m < i).at(-1)!;
      const b = measured.find((m) => m > i)!;
      data[i] = data[a] + ((data[b] - data[a]) * (i - a)) / (b - a);
    }
  (hullProfile.image.data as Float32Array).set(data);
  hullProfile.needsUpdate = true;
  const binZ = (i: number) => HULL_Z[0] + ((i + 0.5) / HULL_SAMPLES) * (HULL_Z[1] - HULL_Z[0]);
  hullExtent.set(binZ(measured[0]), binZ(measured.at(-1)!));
  return true;
}
