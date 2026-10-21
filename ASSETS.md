# Asset ledger

Every file under `public/` that is not code must be listed here before merge.

| File                                                                       | Source                                                                                                                                                                                                                                                                                                                                    | Author                                                                                                                    | Licence                                                  | Attribution                            |
| -------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------- | -------------------------------------- |
| public/audio/placeholder-creak.wav                                         | Synthesised for this project (Phase 0 placeholder)                                                                                                                                                                                                                                                                                        | Project                                                                                                                   | Own work                                                 | —                                      |
| public/models/ship-pinnace.glb                                             | [Poly Haven: Ship Pinnace](https://polyhaven.com/a/ship_pinnace) (2K glTF), optimized as below                                                                                                                                                                                                                                            | James Ray Cock (model, textures, cleanup), Rico Cilliers (sails), Nicolò Zubbini (original model), Yann Kervran (rigging) | CC0                                                      | Not required                           |
| public/hdri/kloofendal_48d_partly_cloudy_puresky_1k_sea.hdr                | [Poly Haven: Kloofendal 48d Partly Cloudy (Pure Sky)](https://polyhaven.com/a/kloofendal_48d_partly_cloudy_puresky) 1k HDR, **modified**: lower hemisphere replaced by the mirrored sky × 0.8 (`assets-src/scripts/sea-hdr.py`), so sea reflections and bounce light never sample the photo's dark ground; scene lighting and reflections | Greg Zaal (original), Jarod Guest (sky edits)                                                                             | CC0                                                      | Not required                           |
| public/sky/kloofendal_48d_partly_cloudy_puresky_band_8192.jpg              | Same sky, Poly Haven tonemapped JPG (8192×4096, via the files API), cropped to −3°…45° elevation, JPEG q86: 8192×1092, 0.57 MB (high profile backdrop)                                                                                                                                                                                    | Greg Zaal, Jarod Guest                                                                                                    | CC0                                                      | Not required                           |
| public/sky/kloofendal_48d_partly_cloudy_puresky_band_4096.jpg              | As above, resized (Lanczos) to 4096×546, 0.16 MB (adaptive profile backdrop)                                                                                                                                                                                                                                                              | Greg Zaal, Jarod Guest                                                                                                    | CC0                                                      | Not required                           |
| public/models/helm.glb                                                     | [Sketchfab: "Ship steering wheel. Helm"](https://sketchfab.com/3d-models/ship-steering-wheel-helm-f83afceed8d1483fbe86efcef9265488), **modified**: 33 materials consolidated to 8, rescaled, split into stand + hub-pivoted wheel, textures re-encoded (pipeline below)                                                                   | [aryan_yadav](https://sketchfab.com/aryan_yadav)                                                                          | [CC-BY-4.0](http://creativecommons.org/licenses/by/4.0/) | **Required**: shown on /lite (Credits) |
| public/models/seadogs-compass.glb                                          | [Poly Haven: Seadogs Compass](https://polyhaven.com/a/seadogs_compass) 1k glTF, textures 512, ETC1S + Meshopt (0.25 MB); shown 2.5× on a code-built post                                                                                                                                                                                  | Benny Weimer                                                                                                              | CC0                                                      | Not required                           |
| public/textures/weathered_planks_{nor_gl,rough}_1k.jpg                     | [Poly Haven: Weathered Planks](https://polyhaven.com/a/weathered_planks) 1k normal (GL) + roughness, re-saved JPEG q82 (104 KB + 23 KB); deck detail near the helm                                                                                                                                                                        | Dimitrios Savva (photography), Dario Barresi (processing)                                                                 | CC0                                                      | Not required                           |
| public/textures/ship-4k/ship_pinnace_{deck,interior}_{diff,nor_gl}_4k.ktx2 | [Poly Haven: Ship Pinnace](https://polyhaven.com/a/ship_pinnace) 4K JPGs for the deck and bulwark (interior) materials, `ktx create --encode basis-lz --qlevel 160 --generate-mipmap` (normals `--assign-tf linear`); 8.49 MB, streamed during the Begin Voyage glide                                                                     | James Ray Cock, Rico Cilliers, Nicolò Zubbini, Yann Kervran                                                               | CC0                                                      | Not required                           |
| public/models/wooden-lantern.glb                                           | [Poly Haven: Wooden Lantern 01](https://polyhaven.com/a/wooden_lantern_01) 1k glTF, textures 512, ETC1S + Meshopt (0.30 MB)                                                                                                                                                                                                               | James Ray Cock                                                                                                            | CC0                                                      | Not required                           |
| public/basis/basis_transcoder.{js,wasm}                                    | Copied from `three/examples/jsm/libs/basis` (three 0.186.1), KTX2 runtime decoder                                                                                                                                                                                                                                                         | Binomial / three.js authors                                                                                               | Apache-2.0 / MIT                                         | —                                      |

## Pipeline

Raw sources live in `assets-src/` and are gitignored when large (zips and extracted folders: `ship-pinnace/`, `ship_steering_wheel._helm/`, `seadogs_compass/`, `weathered_planks/`, `sky/`).

Ship Pinnace (KTX2 ETC1S, Meshopt geometry; interior and details textures 1024, all others 2048; rigging simplified 59,147 → 32,917 triangles at error 0.0006 of the mesh radius ≈ 1.5 cm; 61 MB source → 9.91 MB):

```bash
npx @gltf-transform/cli@4.5.1 optimize assets-src/ship-pinnace/ship_pinnace_2k.gltf step1.glb --compress false --texture-compress false --texture-size 2048
npx @gltf-transform/cli@4.5.1 resize step1.glb r1.glb --width 1024 --height 1024 --pattern "ship_pinnace_interior*"
npx @gltf-transform/cli@4.5.1 resize r1.glb r2.glb --width 1024 --height 1024 --pattern "ship_pinnace_details*"
M="$(dirname "$(dirname "$(ls -d ~/.npm/_npx/*/node_modules/@gltf-transform/core | head -1)")")"
# the model's own helm box (in the merged details mesh) makes room for the real helm
node assets-src/scripts/remove-triangles.mjs "$M" r2.glb rb.glb ship_pinnace_details -0.36,5.5,-9.3 0.36,6.62,-8.85
node assets-src/scripts/simplify-rigging.mjs "$M" rb.glb r3.glb 0.0006
npx @gltf-transform/cli@4.5.1 etc1s r3.glb r4.glb --jobs 8
npx @gltf-transform/cli@4.5.1 meshopt r4.glb public/models/ship-pinnace.glb
```

Rigging simplification saves only ~0.25 MB (Meshopt already compresses that geometry well); error 0.001 saved a further 0.07 MB and was not used.

Sky band: source `assets-src/sky/kloofendal_48d_partly_cloudy_puresky_tonemapped.jpg` (md5 3f2b19fa9c14943b34e5d4f480ba13ba). Rows for 45° to −2.988° (rows 1024–2116 of 4096) cropped with PIL, saved progressive JPEG quality 86; the 4096 version is a Lanczos resize of the crop. The photo's sun (from the 1K HDR's brightest pixels: u = 0.5952, 47.8° elevation) is above the crop; `src/scene/environment/sky.ts` derives the directional light from it.

The one-shot `optimize --compress meshopt --texture-compress ktx2` encodes normal and ORM maps as UASTC level 4: it ran over 14 minutes without finishing, and a UASTC level 1 test encode of the normal maps alone came to 3–4 MB per 2K map (34.9 MB total), so ETC1S is used for every slot. Needs KTX-Software (`toktx --version` → v4.4.2).

Helm (33 materials → 8; the 24 spokes, 2 rims and 2 side frames share UV layouts and bakes, so they share one material each; ORM maps and the two base plates at 512, everything else at the source's 1024; 17.3 MB → 2.20 MB):

```bash
node assets-src/scripts/build-helm.mjs "$M" assets-src/ship_steering_wheel._helm/scene.gltf h1.glb
npx @gltf-transform/cli@4.5.1 resize h1.glb h2.glb --width 512 --height 512 --pattern "*_orm"
npx @gltf-transform/cli@4.5.1 resize h2.glb h3.glb --width 512 --height 512 --pattern "helm_[45]_*"
npx @gltf-transform/cli@4.5.1 etc1s h3.glb h4.glb --jobs 8
npx @gltf-transform/cli@4.5.1 meshopt h4.glb public/models/helm.glb
```

With all textures at 1024 the helm was 2.87 MB; the source has no 2K textures, so the 2K cap never applies. Merging further (atlasing to 2–3 materials) would not shrink the download, which is set by texel count.

Compass: `optimize --compress false --texture-compress false` → `resize --width 512 --height 512` → `etc1s` → `meshopt` (2.7 MB → 0.25 MB).

## Reference photos (not deployed)

Used only for side-by-side realism checks; kept in `assets-src/reference/` (gitignored).

| File                                         | Source                                                                                                                                     | Author          | Licence |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ | --------------- | ------- |
| assets-src/reference/foamy-ocean.jpg         | [Wikimedia Commons: Foamy ocean (Unsplash)](<https://commons.wikimedia.org/wiki/File:Foamy_ocean_(Unsplash).jpg>), 1920 px thumbnail       | Alice Mourou    | CC0     |
| assets-src/reference/blue-ocean-rippling.jpg | [Wikimedia Commons: Blue ocean rippling (Unsplash)](<https://commons.wikimedia.org/wiki/File:Blue_ocean_rippling_(Unsplash).jpg>), 1920 px | Tim Marshall    | CC0     |
| assets-src/reference/endless-blue-waters.jpg | [Wikimedia Commons: Endless Blue Waters (Unsplash)](<https://commons.wikimedia.org/wiki/File:Endless_Blue_Waters_(Unsplash).jpg>), 1920 px | Kupono Kuwamura | CC0     |
