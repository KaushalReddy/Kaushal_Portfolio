# Pirate-ship portfolio

Cinematic 3D portfolio (Next.js 16, React Three Fiber, GSAP, Howler). Currently at **Phase 0: greybox prototype**.

| Command | What it does |
|---|---|
| `npm run dev` | Dev server on http://localhost:3000 (`/lite` is the no-3D version) |
| `npm run check` | Lint, type check, unit tests, production build |
| `npm run e2e` | Playwright end-to-end tests (builds and serves on port 3100) |

- Experience flow: `src/experience/machine.ts` (pure reducer) → `store.ts` → `director.tsx` (starts GSAP sequences).
- Content lives in `src/content/`. Asset licences go in `ASSETS.md`.
- `?test=fast` runs every timeline 50× faster.
- Keep `react` below 19.4 until `@react-three/fiber` widens its peer range.
