// Consolidates Sketchfab "Ship steering wheel. Helm" (aryan_yadav, CC-BY-4.0) into a game-ready helm:
// 33 per-part materials → 8 (the 24 spokes, 2 rims and 2 side frames share UV layouts and bakes), scaled to a 1.5 m wheel,
// split into a static `HelmStand` and a `Wheel` node pivoted at the hub (spokes + rims + hub rotate as one about z).
// usage: node assets-src/scripts/build-helm.mjs <node_modules of @gltf-transform/cli@4.5.1> <scene.gltf> <out.glb>
const [modules, inp, out] = process.argv.slice(2);
const { NodeIO } = await import(`${modules}/@gltf-transform/core/dist/index.js`);
const { ALL_EXTENSIONS } = await import(`${modules}/@gltf-transform/extensions/dist/index.js`);
const { joinPrimitives, transformPrimitive, prune, dedup } = await import(`${modules}/@gltf-transform/functions/dist/index.js`);

const SPOKES = new Set([6, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33]);
const group = (n) =>
  SPOKES.has(n) ? ["Wheel", 27] : n === 34 || n === 2 ? ["Wheel", 34] : n === 7 ? ["Wheel", 7] : n === 21 || n === 3 ? ["HelmStand", 21] : ["HelmStand", n];

const SOURCE_WHEEL_DIAMETER = 13.8; // handle tip to handle tip, source units
const S = 1.5 / SOURCE_WHEEL_DIAMETER;
const HUB = [0, 8.38, 0]; // axle centre, source units
const scaleThen = (t) => [S, 0, 0, 0, 0, S, 0, 0, 0, 0, S, 0, (t[0] ?? 0) * S, (t[1] ?? 0) * S, (t[2] ?? 0) * S, 1];

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const doc = await io.read(inp);
const root = doc.getRoot();
const materials = new Map(root.listMaterials().map((m) => [Number(m.getName().match(/lambert(\d+)SG/)[1]), m]));

const buckets = new Map(); // "Wheel|27" → primitives
for (const node of root.listNodes()) {
  const mesh = node.getMesh();
  if (!mesh) continue;
  for (const prim of mesh.listPrimitives()) {
    const id = Number(prim.getMaterial().getName().match(/lambert(\d+)SG/)[1]);
    const [part, matId] = group(id);
    // Source root transforms cancel out (Z-up → Y-up and back), so source coordinates are final.
    transformPrimitive(prim, part === "Wheel" ? scaleThen(HUB.map((v) => -v)) : scaleThen([0, 0, 0]));
    prim.setMaterial(materials.get(matId));
    const key = `${part}|${matId}`;
    buckets.set(key, [...(buckets.get(key) ?? []), prim]);
  }
}

const scene = doc.createScene("Helm");
const parts = { Wheel: doc.createNode("Wheel").setTranslation(HUB.map((v) => v * S)), HelmStand: doc.createNode("HelmStand") };
for (const [part, node] of Object.entries(parts)) {
  const mesh = doc.createMesh(part);
  for (const [key, prims] of buckets) {
    if (!key.startsWith(part + "|")) continue;
    const joined = joinPrimitives(prims);
    mesh.addPrimitive(joined);
  }
  node.setMesh(mesh);
  scene.addChild(node);
}
for (const s of root.listScenes()) if (s !== scene) s.dispose();
root.setDefaultScene(scene);
for (const m of root.listMaterials()) {
  m.setName(m.getName().replace("lambert", "helm_").replace("SG", ""));
  // Named per material and slot so later CLI steps can target them with --pattern (e.g. "*_orm").
  m.getBaseColorTexture()?.setName(`${m.getName()}_color`);
  m.getNormalTexture()?.setName(`${m.getName()}_normal`);
  m.getMetallicRoughnessTexture()?.setName(`${m.getName()}_orm`);
}
await doc.transform(prune(), dedup());
console.log("materials", root.listMaterials().length, "textures", root.listTextures().length, "meshes", root.listMeshes().map((m) => `${m.getName()}:${m.listPrimitives().length}`).join(" "));
await io.write(out, doc);
