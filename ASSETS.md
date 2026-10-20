# Asset ledger

Every file under `public/` that is not code must be listed here before merge.

| File                               | Source                                                     | Author  | Licence  | Attribution |
| ---------------------------------- | ---------------------------------------------------------- | ------- | -------- | ----------- |
| public/audio/placeholder-creak.wav | Synthesised for this project (Phase 0 placeholder)         | Project | Own work | —           |
| public/models/sample-crate.glb     | Generated (`assets-src/sample-crate.gltf`), pipeline proof | Project | Own work | —           |

## Pipeline

```bash
npx @gltf-transform/cli@4.5.1 optimize assets-src/<name>.gltf public/models/<name>.glb --compress meshopt
```

KTX2 textures (`--texture-compress ktx2`) additionally need KTX-Software (`toktx`) installed locally. Not yet proven: `toktx` was not installed at Phase 0.5.
