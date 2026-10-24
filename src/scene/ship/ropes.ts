import {
  CatmullRomCurve3,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  TubeGeometry,
  Vector3,
  type BufferAttribute,
  type Object3D,
  type WebGLProgramParametersWithUniforms,
} from "three";

// The two braces running from beside the helm up to the main yard are 3–4 straight segments in the source model, so at
// standing height they show sharp kinks and read as thick black lines. Their centrelines (ship-model metres, measured
// from the mesh) are replaced by smooth, lightly sagging hemp ropes through the same anchors.
const BRACES: [number, number, number][][] = [
  [
    [2.707, 6.867, -10.344],
    [4.519, 11.59, -1.537],
  ],
  [
    [-2.707, 6.867, -10.344],
    [-4.518, 11.59, -1.537],
  ],
];
/** Polyline the source rope follows (its kinked shape), for finding its triangles. */
type V3 = [number, number, number];
const STARBOARD_PATH: V3[] = [
  [2.707, 6.867, -10.344],
  [2.65, 8.036, -7.325],
  [3.033, 8.724, -5.78],
  [3.783, 10.107, -3.571],
  [4.152, 10.765, -2.617],
  [4.519, 11.59, -1.537],
];
/** Polylines the source ropes follow (their kinked shape), for finding their triangles. */
const SOURCE_PATHS: V3[][] = [STARBOARD_PATH, STARBOARD_PATH.map(([x, y, z]): V3 => [-x, y, z])];
const SAG = 0.12; // metres at mid-span: braces are hauled taut

/** Extra mid-span sag (metres) while the sail is furled; the sail reveal (GSAP) hauls it to 0. */
export const BRACE_SLACK = 0.45;
export const braces = { slack: { value: BRACE_SLACK } };
const MATCH = 0.14; // vertices within this distance of a source path belong to that rope

const segmentDistance = (p: Vector3, a: Vector3, b: Vector3) => {
  const ab = b.clone().sub(a);
  const t = Math.min(1, Math.max(0, p.clone().sub(a).dot(ab) / ab.lengthSq()));
  return p.distanceTo(a.clone().addScaledVector(ab, t));
};

/** Removes the kinked braces from the rigging mesh and returns smooth replacements (add them to `root`). */
export function smoothBraces(root: Object3D) {
  root.updateWorldMatrix(true, true);
  const toRoot = new Matrix4();
  const inverseRoot = root.matrixWorld.clone().invert();
  const paths = SOURCE_PATHS.map((p) => p.map((v) => new Vector3(...v)));
  let radius = 0;
  let counted = 0;
  root.traverse((o) => {
    const mesh = o as Mesh;
    if (!mesh.isMesh || (mesh.material as MeshStandardMaterial).name !== "ship_pinnace_rigging") return;
    toRoot.multiplyMatrices(inverseRoot, mesh.matrixWorld);
    const pos = mesh.geometry.getAttribute("position") as BufferAttribute;
    const index = mesh.geometry.index!;
    const near = new Uint8Array(pos.count);
    const v = new Vector3();
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(toRoot);
      for (const path of paths) {
        let d = Infinity;
        for (let s = 0; s < path.length - 1; s++) d = Math.min(d, segmentDistance(v, path[s], path[s + 1]));
        if (d < MATCH) {
          near[i] = 1;
          radius += d;
          counted++;
          break;
        }
      }
    }
    const keep: number[] = [];
    for (let t = 0; t < index.count; t += 3) {
      const a = index.getX(t),
        b = index.getX(t + 1),
        c = index.getX(t + 2);
      if (!(near[a] && near[b] && near[c])) keep.push(a, b, c);
    }
    mesh.geometry.setIndex(keep);
  });
  // Mean distance of the rope's surface vertices from its centreline ≈ its radius.
  const r = counted ? Math.min(0.04, Math.max(0.015, radius / counted)) : 0.025;
  const material = new MeshStandardMaterial({ color: "#7d6a4e", roughness: 0.95 });
  // Slack hangs as a parabola along the rope (TubeGeometry's u runs along it), on top of the taut sag.
  material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms) => {
    shader.uniforms.uSlack = braces.slack;
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nuniform float uSlack;")
      .replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\ntransformed.y -= uSlack * 4.0 * uv.x * (1.0 - uv.x);",
      );
  };
  material.customProgramCacheKey = () => "braceSlack";
  return BRACES.map(([a, b]) => {
    const A = new Vector3(...a);
    const B = new Vector3(...b);
    const pts = Array.from({ length: 9 }, (_, i) => {
      const t = i / 8;
      return A.clone()
        .lerp(B, t)
        .add(new Vector3(0, -SAG * 4 * t * (1 - t), 0));
    });
    const rope = new Mesh(new TubeGeometry(new CatmullRomCurve3(pts), 64, r, 8), material);
    rope.castShadow = true;
    rope.name = "Brace";
    return rope;
  });
}
