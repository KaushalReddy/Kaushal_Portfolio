// Deletes the triangles of one material whose centroid lies inside an axis-aligned box (source units).
// Used to take the Pinnace's merged helm box out of `ship_pinnace_details` so the real helm can stand there.
// usage: node remove-triangles.mjs <node_modules of @gltf-transform/cli@4.5.1> <in> <out> <material> <minX,minY,minZ> <maxX,maxY,maxZ>
const [modules, inp, out, material, minS, maxS] = process.argv.slice(2);
const { NodeIO } = await import(`${modules}/@gltf-transform/core/dist/index.js`);
const { ALL_EXTENSIONS } = await import(`${modules}/@gltf-transform/extensions/dist/index.js`);
const { prune } = await import(`${modules}/@gltf-transform/functions/dist/index.js`);
const [min, max] = [minS, maxS].map((s) => s.split(",").map(Number));

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const doc = await io.read(inp);
for (const mesh of doc.getRoot().listMeshes())
  for (const prim of mesh.listPrimitives()) {
    if (prim.getMaterial()?.getName() !== material) continue;
    const pos = prim.getAttribute("POSITION");
    const indices = prim.getIndices();
    const keep = [];
    const v = [0, 0, 0];
    for (let t = 0; t < indices.getCount(); t += 3) {
      const tri = [indices.getScalar(t), indices.getScalar(t + 1), indices.getScalar(t + 2)];
      const c = [0, 0, 0];
      for (const i of tri) pos.getElement(i, v).forEach((x, k) => (c[k] += x / 3));
      if (!c.every((x, k) => x >= min[k] && x <= max[k])) keep.push(...tri);
    }
    console.log(`${material}: removed ${(indices.getCount() - keep.length) / 3} triangles`);
    indices.setArray(new Uint32Array(keep));
  }
await doc.transform(prune());
await io.write(out, doc);
