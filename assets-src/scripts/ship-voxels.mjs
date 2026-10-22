// Voxelises the Ship Pinnace (every mesh: hull, decks, masts, yards, sails, rigging) into an occupancy grid in
// rest-world metres (model y minus the 1.8 m draft), for the glide clearance tests and the corridor search.
// usage: node assets-src/scripts/ship-voxels.mjs <node_modules of @gltf-transform/cli@4.5.1> <in.gltf> <out.json> [cell m]
// The test fixture is src/experience/sequences/shipVoxels.json at 0.5 m.
const [modules, inp, out] = process.argv.slice(2);
const { NodeIO } = await import(`${modules}/@gltf-transform/core/dist/index.js`);
const { writeFileSync } = await import("node:fs");

const DRAFT = 1.8; // src/scene/ship/buoyancy.ts
const CELL = Number(process.argv[5] ?? 1);
const STEP = CELL / 5;

const doc = await new NodeIO().read(inp);
const tris = [];
for (const node of doc.getRoot().listNodes()) {
  const mesh = node.getMesh();
  if (!mesh) continue;
  const m = node.getWorldMatrix();
  const tf = (v) => [
    m[0] * v[0] + m[4] * v[1] + m[8] * v[2] + m[12],
    m[1] * v[0] + m[5] * v[1] + m[9] * v[2] + m[13] - DRAFT,
    m[2] * v[0] + m[6] * v[1] + m[10] * v[2] + m[14],
  ];
  for (const prim of mesh.listPrimitives()) {
    const pos = prim.getAttribute("POSITION");
    const idx = prim.getIndices();
    const count = idx ? idx.getCount() : pos.getCount();
    for (let i = 0; i < count; i += 3) {
      const v = [0, 1, 2].map((k) => tf(pos.getElement(idx ? idx.getScalar(i + k) : i + k, [])));
      tris.push(v);
    }
  }
}

const min = [Infinity, Infinity, Infinity];
const max = [-Infinity, -Infinity, -Infinity];
for (const t of tris)
  for (const v of t)
    for (let a = 0; a < 3; a++) {
      min[a] = Math.min(min[a], v[a]);
      max[a] = Math.max(max[a], v[a]);
    }
const origin = min.map((x) => Math.floor(x / CELL) * CELL);
const dims = max.map((x, a) => Math.ceil((x - origin[a]) / CELL) + 1);
const bits = new Uint8Array(Math.ceil((dims[0] * dims[1] * dims[2]) / 8));
const mark = (p) => {
  const [i, j, k] = p.map((x, a) => Math.floor((x - origin[a]) / CELL));
  const n = i + dims[0] * (j + dims[1] * k);
  bits[n >> 3] |= 1 << (n & 7);
};
const len = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
for (const [a, b, c] of tris) {
  const nu = Math.max(1, Math.ceil(Math.max(len(a, b), len(a, c)) / STEP));
  for (let u = 0; u <= nu; u++)
    for (let v = 0; v <= nu - u; v++) {
      const s = u / nu, t = v / nu;
      mark([0, 1, 2].map((x) => a[x] + s * (b[x] - a[x]) + t * (c[x] - a[x])));
    }
}
let occupied = 0;
for (const byte of bits) for (let b = 0; b < 8; b++) occupied += (byte >> b) & 1;
writeFileSync(
  out,
  JSON.stringify({ cell: CELL, origin, dims, bits: Buffer.from(bits).toString("base64") }) + "\n",
);
console.log(`${tris.length} triangles → ${occupied} occupied cells, dims ${dims}, bounds ${min.map((x) => x.toFixed(1))} … ${max.map((x) => x.toFixed(1))}`);
