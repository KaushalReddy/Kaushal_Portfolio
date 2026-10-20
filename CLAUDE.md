@AGENTS.md
@docs/PLAN.md

## How to work in this repo

- Follow `docs/PLAN.md`: work one phase at a time, stop at the phase gate and wait for the owner's approval. When a phase passes, update the Status table there.
- Never invent personal or project facts; unknown content stays `null` in `src/content/`.
- Before reporting a phase done: `npm run check` and `npm run e2e` must pass.
- Commit each phase on its own branch (`phase-<n>`), not on `main`.
