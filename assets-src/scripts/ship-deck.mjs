// The Ship Pinnace's hull top as a height map, for the Begin Voyage glide (it never goes below it): per 0.5 m column
// (x, z), the highest point of the hull, decks, bulwarks and stern castle, in rest-world metres (model y minus the
// 1.8 m draft). Deck fittings, masts, yards, rigging and sails are left out: the glide passes through those while
// they dissolve.
// usage: node assets-src/scripts/ship-deck.mjs <node_modules of @gltf-transform/cli@4.5.1> <in.gltf> <out.json>
// Output: src/experience/sequences/shipDeck.json.
const [modules, inp, out] = process.argv.slice(2);
const { NodeIO } = await import(`${modules}/@gltf-transform/core/dist/index.js`);
const { writeFileSync } = await import("node:fs");

const DRAFT = 1.8; // src/scene/ship/buoyancy.ts
const CELL = 0.5;
const STEP = 0.1;
const SOLID = new Set(["ship_pinnace_hull", "ship_pinnace_deck", "ship_pinnace_interior", "ship_pinnace_aft"]);
const [X0, Z0, NX, NZ] = [-5, -19, 21, 81]; // covers the model (x ±4.8, z -18.9…20.9)

const top = new Float32Array(NX * NZ).fill(-Infinity);
const len = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const doc = await new NodeIO().read(inp);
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
    const name = prim.getMaterial()?.getName();
    if (!SOLID.has(name)) continue;
    const pos = prim.getAttribute("POSITION");
    const idx = prim.getIndices();
    for (let i = 0; i < idx.getCount(); i += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => tf(pos.getElement(idx.getScalar(i + k), [])));
      const nu = Math.max(1, Math.ceil(Math.max(len(a, b), len(a, c)) / STEP));
      for (let u = 0; u <= nu; u++)
        for (let v = 0; v <= nu - u; v++) {
          const p = [0, 1, 2].map((x) => a[x] + (u / nu) * (b[x] - a[x]) + (v / nu) * (c[x] - a[x]));
          const ix = Math.floor((p[0] - X0) / CELL);
          const iz = Math.floor((p[2] - Z0) / CELL);
          if (ix < 0 || iz < 0 || ix >= NX || iz >= NZ) continue;
          top[ix + NX * iz] = Math.max(top[ix + NX * iz], p[1]);
        }
    }
  }
}
// -99: no solid surface in that column (outside the hull).
const heights = Array.from(top, (h) => (h === -Infinity ? -99 : Math.round(h * 100) / 100));
writeFileSync(out, JSON.stringify({ cell: CELL, origin: [X0, Z0], dims: [NX, NZ], heights }) + "\n");
