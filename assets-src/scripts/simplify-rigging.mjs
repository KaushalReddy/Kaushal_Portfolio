// Simplifies only the Pinnace rigging mesh (the CLI `simplify` command has no per-mesh filter).
// usage: node assets-src/scripts/simplify-rigging.mjs <node_modules of @gltf-transform/cli@4.5.1> <in.glb> <out.glb> <error>
// The node_modules dir is the npx cache of the CLI, e.g. $(dirname $(dirname $(ls -d ~/.npm/_npx/*/node_modules/@gltf-transform/core)))
const [modules, inp, out, error] = process.argv.slice(2);
const { NodeIO } = await import(`${modules}/@gltf-transform/core/dist/index.js`);
const { ALL_EXTENSIONS } = await import(`${modules}/@gltf-transform/extensions/dist/index.js`);
const { simplifyPrimitive } = await import(`${modules}/@gltf-transform/functions/dist/index.js`);
const { MeshoptSimplifier } = await import(`${modules}/meshoptimizer/index.js`);

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const doc = await io.read(inp);
await MeshoptSimplifier.ready;
for (const mesh of doc.getRoot().listMeshes())
  for (const prim of mesh.listPrimitives()) {
    if (prim.getMaterial()?.getName() !== "ship_pinnace_rigging") continue;
    const before = prim.getIndices().getCount() / 3;
    simplifyPrimitive(prim, { simplifier: MeshoptSimplifier, ratio: 0, error: Number(error), lockBorder: false });
    console.log(`${mesh.getName()}: ${before} → ${prim.getIndices().getCount() / 3} triangles`);
  }
await io.write(out, doc);
