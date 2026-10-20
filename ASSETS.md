# Asset ledger

Every file under `public/` that is not code must be listed here before merge.

| File                                                    | Source                                                                                                                  | Author                                                                                                                    | Licence          | Attribution  |
| ------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- | ---------------- | ------------ |
| public/audio/placeholder-creak.wav                      | Synthesised for this project (Phase 0 placeholder)                                                                      | Project                                                                                                                   | Own work         | —            |
| public/models/ship-pinnace.glb                          | [Poly Haven: Ship Pinnace](https://polyhaven.com/a/ship_pinnace) (2K glTF), optimized as below                          | James Ray Cock (model, textures, cleanup), Rico Cilliers (sails), Nicolò Zubbini (original model), Yann Kervran (rigging) | CC0              | Not required |
| public/hdri/kloofendal_48d_partly_cloudy_puresky_1k.hdr | [Poly Haven: Kloofendal 48d Partly Cloudy (Pure Sky)](https://polyhaven.com/a/kloofendal_48d_partly_cloudy_puresky), 1k | Greg Zaal (original), Jarod Guest (sky edits)                                                                             | CC0              | Not required |
| public/basis/basis_transcoder.{js,wasm}                 | Copied from `three/examples/jsm/libs/basis` (three 0.186.1), KTX2 runtime decoder                                       | Binomial / three.js authors                                                                                               | Apache-2.0 / MIT | —            |

## Pipeline

Raw sources live in `assets-src/` and are gitignored when large (`assets-src/*.zip`, `assets-src/ship-pinnace/`).

Ship Pinnace (KTX2 ETC1S, Meshopt geometry; interior and details textures 1024, all others 2048; 61 MB source → 10.2 MB):

```bash
npx @gltf-transform/cli@4.5.1 optimize assets-src/ship-pinnace/ship_pinnace_2k.gltf step1.glb --compress false --texture-compress false --texture-size 2048
npx @gltf-transform/cli@4.5.1 resize step1.glb r1.glb --width 1024 --height 1024 --pattern "ship_pinnace_interior*"
npx @gltf-transform/cli@4.5.1 resize r1.glb r2.glb --width 1024 --height 1024 --pattern "ship_pinnace_details*"
npx @gltf-transform/cli@4.5.1 etc1s r2.glb r3.glb --jobs 8
npx @gltf-transform/cli@4.5.1 meshopt r3.glb public/models/ship-pinnace.glb
```

The one-shot `optimize --compress meshopt --texture-compress ktx2` encodes normal and ORM maps as UASTC level 4: it ran over 14 minutes without finishing, and a UASTC level 1 test encode of the normal maps alone came to 3–4 MB per 2K map (34.9 MB total), so ETC1S is used for every slot. Needs KTX-Software (`toktx --version` → v4.4.2).
