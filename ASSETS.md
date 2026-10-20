# Asset ledger

Every file under `public/` that is not code must be listed here before merge.

| File                                                          | Source                                                                                                                                                      | Author                                                                                                                    | Licence          | Attribution  |
| ------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- | ---------------- | ------------ |
| public/audio/placeholder-creak.wav                            | Synthesised for this project (Phase 0 placeholder)                                                                                                          | Project                                                                                                                   | Own work         | —            |
| public/models/ship-pinnace.glb                                | [Poly Haven: Ship Pinnace](https://polyhaven.com/a/ship_pinnace) (2K glTF), optimized as below                                                              | James Ray Cock (model, textures, cleanup), Rico Cilliers (sails), Nicolò Zubbini (original model), Yann Kervran (rigging) | CC0              | Not required |
| public/hdri/kloofendal_48d_partly_cloudy_puresky_1k.hdr       | [Poly Haven: Kloofendal 48d Partly Cloudy (Pure Sky)](https://polyhaven.com/a/kloofendal_48d_partly_cloudy_puresky), 1k HDR: scene lighting and reflections | Greg Zaal (original), Jarod Guest (sky edits)                                                                             | CC0              | Not required |
| public/sky/kloofendal_48d_partly_cloudy_puresky_band_8192.jpg | Same sky, Poly Haven tonemapped JPG (8192×4096, via the files API), cropped to −3°…45° elevation, JPEG q86: 8192×1092, 0.57 MB (high profile backdrop)      | Greg Zaal, Jarod Guest                                                                                                    | CC0              | Not required |
| public/sky/kloofendal_48d_partly_cloudy_puresky_band_4096.jpg | As above, resized (Lanczos) to 4096×546, 0.16 MB (adaptive profile backdrop)                                                                                | Greg Zaal, Jarod Guest                                                                                                    | CC0              | Not required |
| public/basis/basis_transcoder.{js,wasm}                       | Copied from `three/examples/jsm/libs/basis` (three 0.186.1), KTX2 runtime decoder                                                                           | Binomial / three.js authors                                                                                               | Apache-2.0 / MIT | —            |

## Pipeline

Raw sources live in `assets-src/` and are gitignored when large (`assets-src/*.zip`, `assets-src/ship-pinnace/`).

Ship Pinnace (KTX2 ETC1S, Meshopt geometry; interior and details textures 1024, all others 2048; rigging simplified 59,147 → 32,917 triangles at error 0.0006 of the mesh radius ≈ 1.5 cm; 61 MB source → 9.91 MB):

```bash
npx @gltf-transform/cli@4.5.1 optimize assets-src/ship-pinnace/ship_pinnace_2k.gltf step1.glb --compress false --texture-compress false --texture-size 2048
npx @gltf-transform/cli@4.5.1 resize step1.glb r1.glb --width 1024 --height 1024 --pattern "ship_pinnace_interior*"
npx @gltf-transform/cli@4.5.1 resize r1.glb r2.glb --width 1024 --height 1024 --pattern "ship_pinnace_details*"
node assets-src/scripts/simplify-rigging.mjs "$(dirname "$(dirname "$(ls -d ~/.npm/_npx/*/node_modules/@gltf-transform/core | head -1)")")" r2.glb r3.glb 0.0006
npx @gltf-transform/cli@4.5.1 etc1s r3.glb r4.glb --jobs 8
npx @gltf-transform/cli@4.5.1 meshopt r4.glb public/models/ship-pinnace.glb
```

Rigging simplification saves only ~0.25 MB (Meshopt already compresses that geometry well); error 0.001 saved a further 0.07 MB and was not used.

Sky band: source `assets-src/sky/kloofendal_48d_partly_cloudy_puresky_tonemapped.jpg` (md5 3f2b19fa9c14943b34e5d4f480ba13ba). Rows for 45° to −2.988° (rows 1024–2116 of 4096) cropped with PIL, saved progressive JPEG quality 86; the 4096 version is a Lanczos resize of the crop. The photo's sun (from the 1K HDR's brightest pixels: u = 0.5952, 47.8° elevation) is above the crop; `src/scene/environment/sky.ts` derives the directional light from it.

The one-shot `optimize --compress meshopt --texture-compress ktx2` encodes normal and ORM maps as UASTC level 4: it ran over 14 minutes without finishing, and a UASTC level 1 test encode of the normal maps alone came to 3–4 MB per 2K map (34.9 MB total), so ETC1S is used for every slot. Needs KTX-Software (`toktx --version` → v4.4.2).
