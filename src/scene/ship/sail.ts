import {
  BufferAttribute,
  Matrix4,
  MeshDepthMaterial,
  RGBADepthPacking,
  Vector3,
  type Material,
  type Mesh,
  type MeshStandardMaterial,
  type Object3D,
  type WebGLProgramParametersWithUniforms,
} from "three";

// The sail reveal (docs/PLAN.md, Phase 2c). The Pinnace's sails are one static mesh with no shape keys or clips, so the
// main topsail (the one framed from the helm, ship-model box below) is furled and let fall in the vertex shader: each
// vertex knows how far down the sail it hangs (0 at the yard, 1 at the foot) and the yard and foot points of its
// column. Furled, the canvas is gathered up under the yard in loose folds; unfurling lets the foot fall (clews first,
// the buntlines holding the middle a moment longer) while the belly the model already has is held flat, then filled
// as the sail catches the wind. Shadows use the same deformation (customDepthMaterial).

/** Shader inputs. GSAP (sequences/sailReveal.ts) owns unfurl, belly and luff; the render loop owns time. */
export const sail = {
  /** 0 furled under the yard … 1 fully let fall. */
  unfurl: { value: 0 },
  /** Fraction of the modelled belly: low while the canvas falls, past 1 as the wind fills it, then 1. */
  belly: { value: 0.2 },
  /** Flutter of the loose canvas before it fills (metres at the foot). */
  luff: { value: 0 },
  time: { value: 0 },
  /** Geometry units per metre (the compressed mesh is stored scaled; set by prepareSail). */
  unit: { value: 1 },
};

/** The furled-in-place state at arrival (RESTART); end state is { unfurl: 1, belly: 1, luff: 0 }. */
export function furlSail() {
  sail.unfurl.value = 0;
  sail.belly.value = 0.2;
  sail.luff.value = 0;
}

/** Main topsail in ship-model metres (the only open sail between y 11 and 19 near the main mast). */
export const TOPSAIL_BOX = { min: new Vector3(-5, 11, -1.8), max: new Vector3(5, 18.8, 2.6) };
const BINS = 16; // across the sail, for the foot line (it has a roach, so not a straight fit)
const HEAD = 0.3; // metres below the highest point still counted as on the yard

/** Least-squares line y = a + b·x through the points. */
function fitLine(xs: number[], ys: number[]) {
  const n = xs.length;
  const mx = xs.reduce((a, b) => a + b, 0) / n;
  const my = ys.reduce((a, b) => a + b, 0) / n;
  let sxy = 0;
  let sxx = 0;
  for (let i = 0; i < n; i++) {
    sxy += (xs[i] - mx) * (ys[i] - my);
    sxx += (xs[i] - mx) ** 2;
  }
  const b = sxx ? sxy / sxx : 0;
  return (x: number) => my + b * (x - mx);
}

/**
 * Per-vertex attributes for the furl: aSail = (drop 0…1, distance from the centre line 0…1), or (-1, 0) for the other
 * sails; aTop / aFoot = where the vertex's column meets the yard and the foot (geometry space). Measured from the
 * geometry (ship-model metres), not the texture: the sail's hems are separate texture islands. Exported for tests.
 */
export function sailAttributes(mesh: Mesh, root: Object3D) {
  root.updateWorldMatrix(true, true);
  const toRoot = new Matrix4().multiplyMatrices(root.matrixWorld.clone().invert(), mesh.matrixWorld);
  const fromRoot = toRoot.clone().invert();
  const pos = mesh.geometry.getAttribute("position");
  const n = pos.count;
  const ids: number[] = [];
  const pts: Vector3[] = [];
  for (let i = 0; i < n; i++) {
    const v = new Vector3().fromBufferAttribute(pos, i).applyMatrix4(toRoot);
    if (v.x < TOPSAIL_BOX.min.x || v.y < TOPSAIL_BOX.min.y || v.z < TOPSAIL_BOX.min.z) continue;
    if (v.x > TOPSAIL_BOX.max.x || v.y > TOPSAIL_BOX.max.y || v.z > TOPSAIL_BOX.max.z) continue;
    ids.push(i);
    pts.push(v);
  }
  const xs = pts.map((p) => p.x);
  const x0 = Math.min(...xs);
  const x1 = Math.max(...xs);
  const centre = (x0 + x1) / 2;
  const half = (x1 - x0) / 2;
  // The head is laced to a straight yard: a line through the top vertices, over the yard's own span.
  const yMax = Math.max(...pts.map((p) => p.y));
  const head = pts.filter((p) => p.y > yMax - HEAD);
  const headX = head.map((p) => p.x);
  const yardHalf = (Math.max(...headX) - Math.min(...headX)) / 2;
  const yardY = fitLine(
    headX,
    head.map((p) => p.y),
  );
  const yardZ = fitLine(
    headX,
    head.map((p) => p.z),
  );
  // The foot: the lowest point in each strip across the sail, joined up.
  const bin = (x: number) => Math.min(BINS - 1, Math.max(0, ((x - x0) / (x1 - x0)) * BINS - 0.5));
  const foot: Vector3[] = Array.from({ length: BINS }, () => new Vector3(0, Infinity, 0));
  for (const p of pts) {
    const b = Math.round(bin(p.x));
    if (p.y < foot[b].y) foot[b].copy(p);
  }
  const footAt = (x: number, out: Vector3) => {
    const t = bin(x);
    const a = Math.floor(t);
    return out.lerpVectors(foot[a], foot[Math.min(BINS - 1, a + 1)], t - a).setX(x);
  };

  const aSail = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) aSail[i * 2] = -1;
  const aTop = new Float32Array(n * 3);
  const aFoot = new Float32Array(n * 3);
  const T = new Vector3();
  const F = new Vector3();
  ids.forEach((i, k) => {
    const p = pts[k];
    // Furled, the canvas gathers along the yard: columns beyond its ends draw in towards them.
    const tx = centre + ((p.x - centre) * yardHalf) / half;
    T.set(tx, yardY(tx), yardZ(tx));
    footAt(p.x, F);
    aSail[i * 2] = Math.min(1, Math.max(0, (T.y - p.y) / Math.max(0.01, T.y - F.y)));
    aSail[i * 2 + 1] = Math.abs(p.x - centre) / half;
    T.applyMatrix4(fromRoot).toArray(aTop, i * 3);
    F.applyMatrix4(fromRoot).toArray(aFoot, i * 3);
  });
  // Geometry units per model metre (Meshopt quantisation stores the mesh scaled down; the node scales it back).
  const unit = 1 / new Vector3().setFromMatrixScale(toRoot).x;
  return { aSail, aTop, aFoot, unit, count: ids.length };
}

const VERTEX_HEAD = /* glsl */ `
  uniform float uUnfurl;
  uniform float uBelly;
  uniform float uLuff;
  uniform float uSailTime;
  uniform float uUnit;
  attribute vec2 aSail;
  attribute vec3 aTop;
  attribute vec3 aFoot;
  const float FOLDS = 9.0;
  const float FOLD_DEPTH = 0.22; // metres, furled
  // How far this vertex's column has fallen: the clews (corners) lead, the middle follows.
  float sailDrop() {
    return clamp(uUnfurl * (1.0 + 0.4 * aSail.y * aSail.y), 0.0, 1.0);
  }
  vec3 sailPosition(vec3 p) {
    float s = aSail.x;
    float drop = sailDrop();
    vec3 chord = mix(aTop, aFoot, s);
    vec3 open = vec3(p.xy, chord.z + (p.z - chord.z) * uBelly); // the belly bulges forward (+z)
    // Canvas above the falling foot hangs between the yard and it; the rest is gathered just under the yard.
    vec3 q = aTop + (open - aTop) * mix(0.05, 1.0, drop);
    float gathered = 1.0 - drop;
    float fold = sin(s * 3.14159 * FOLDS + aSail.y * 2.0);
    q.z += uUnit * gathered * FOLD_DEPTH * fold * (0.7 + 0.3 * sin(aSail.y * 17.0));
    q.y -= uUnit * gathered * 0.12 * fold * fold; // festoons sag between the gaskets
    // Loose canvas flutters until the wind fills it (more towards the foot).
    q.z += uUnit * uLuff * s * drop * sin(uSailTime * 7.0 + s * 6.0 + aSail.y * 4.0);
    return q;
  }
`;

const patched = new WeakSet<Material>();

/** Adds the furl to a sail material (or its depth material), keeping any onBeforeCompile it already has. */
export function addSailFurl(mat: Material) {
  if (patched.has(mat)) return;
  patched.add(mat);
  const previous = mat.onBeforeCompile.bind(mat);
  const key = mat.customProgramCacheKey();
  mat.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms, renderer) => {
    previous(shader, renderer);
    shader.uniforms.uUnfurl = sail.unfurl;
    shader.uniforms.uBelly = sail.belly;
    shader.uniforms.uLuff = sail.luff;
    shader.uniforms.uSailTime = sail.time;
    shader.uniforms.uUnit = sail.unit;
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\n${VERTEX_HEAD}`)
      .replace(
        "#include <beginnormal_vertex>",
        `#include <beginnormal_vertex>
        if (aSail.x >= 0.0) {
          // Tilt the normal along the folds so the gathered canvas shades as creases, not a flat band.
          float g = 1.0 - sailDrop();
          float slope = g * cos(aSail.x * 3.14159 * FOLDS + aSail.y * 2.0);
          objectNormal = normalize(objectNormal + vec3(0.0, slope * 1.6, 0.0));
        }`,
      )
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
        if (aSail.x >= 0.0) transformed = sailPosition(transformed);`,
      );
  };
  mat.customProgramCacheKey = () => `${key}|sailFurl`;
  mat.needsUpdate = true;
}

/** Prepares the sail mesh: attributes, the furl on its material and a matching shadow (depth) material. */
export function prepareSail(mesh: Mesh, root: Object3D) {
  if (mesh.geometry.getAttribute("aSail")) return;
  const { aSail, aTop, aFoot, unit } = sailAttributes(mesh, root);
  sail.unit.value = unit;
  mesh.geometry.setAttribute("aSail", new BufferAttribute(aSail, 2));
  mesh.geometry.setAttribute("aTop", new BufferAttribute(aTop, 3));
  mesh.geometry.setAttribute("aFoot", new BufferAttribute(aFoot, 3));
  addSailFurl(mesh.material as MeshStandardMaterial);
  const depth = new MeshDepthMaterial({ depthPacking: RGBADepthPacking });
  addSailFurl(depth);
  mesh.customDepthMaterial = depth;
}
