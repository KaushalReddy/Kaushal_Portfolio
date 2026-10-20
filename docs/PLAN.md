# Project plan: cinematic 3D pirate-ship portfolio

Approved plan (original + revision), condensed. This is the source of truth between sessions; update the **Status** table when a phase passes its gate.

## Status

| Phase | State |
|---|---|
| 0: Greybox prototype | ✅ Done (`main`, efefe4a). Vercel deploy and reference-site review still open. |
| 0.5: Hardening (Vitest, GSAP run lifecycle, typed content) | ✅ Done (merged to `main`). KTX2 proof deferred to Phase 1. |
| 1: Ship and ocean foundation | On branch `phase-1`. First review: not approved, look pass requested; look pass committed, awaiting owner review. Ship GLB 10.2 MB. |
| 2–7 | Not started |

## Working rules

- One phase at a time. Stop at each phase's completion gate, report, and wait for the owner's explicit approval.
- **Never invent personal or project facts.** Unknown = `null` in `src/content/`; `null` never renders in production. Project features are "implemented" only when verified in the repo; everything else goes under "planned".
- **One owner per animated property.** GSAP owns cinematic tweens (camera rig params, route progress, wheel rotation, sail/rope morphs, icon group opacity/scale, wake intensity). `useFrame` owns continuous motion (time uniforms, buoyancy, icon float). Layered motion = nested groups. No other animation libraries (no framer-motion/react-spring/Lenis). CSS transitions only on DOM overlays.
- **No per-frame React state.** `useFrame` reads `useExp.getState()`; React re-renders only on state change.
- **Dependencies:** before adding any package, check `npm view <pkg> peerDependencies`, `npm i --dry-run`, then `npm ls --all` must stay clean. Never upgrade the stack wholesale; never `npm audit fix --force`. Constraints: `react` < 19.4 (R3F 9.8 peer), Vitest 5 needs `@types/node` ≥ 22, `@react-three/postprocessing` 3.2 needs fiber ≥ 9.7.
- Every non-code file in `public/` gets a row in `ASSETS.md` (source, author, licence) before merge.
- Performance figures are **provisional targets** until measured on the reference devices.
- No backend.

## Experience flow (confirmed)

1. **Arrival and helm:** ship floats, sails furled; name, identity line, tagline visible. Click the wheel (or the "Take the helm" button).
2. **Take command:** wheel turns, creak, camera glides helm → mast in one continuous shot. The ship never moves.
3. **Sail reveal:** ropes tighten, sail unfurls, canvas catches wind; synced sound; cyan tech icons materialise.
4. **Tech exploration → Set Sail:** hover/select icons for panels; a subtle Set Sail control starts the voyage.
5. **Learning journey:** milestone markers along the route open concise panels.
6. **Project ports:** ship slows and docks; each project has its own destination.
7. **Contact horizon:** illuminated horizon with contact links.

Global nav (discreet): Skills, Journey, Projects, Contact, Text version (`/lite`). Recruiters never have to play the whole journey.

## Stack (pinned)

next 16.4 · react/react-dom ~19.3 · typescript ~5.9 · tailwindcss 4 · three ~0.186 · @react-three/fiber ~9.8 · @react-three/drei ~10.7 · gsap ~3.15 · @gsap/react ~2.1 · howler 2.2.4 · zustand ~5.0 · Dev: vitest 5, @playwright/test, prettier, eslint-config-next.

Optional later: `@react-three/postprocessing` + `postprocessing` (selective bloom, high profile only), `r3f-perf`, `leva` (dev only). Deferred: WebGPU (needs TSL rewrite of shaders). Not used: physics engines, cloth sim, XState, CMS.

Rendering: WebGL2. Ocean = custom Gerstner shader; buoyancy samples the same wave function on the CPU (`ocean/waves.ts`). Sail = Blender shape key (furled → full) + vertex-shader billow. Shaders live in `/* glsl */` template strings.

## Architecture

```
src/
  app/            page.tsx (server: Hero + ExperienceLoader), lite/page.tsx, layout.tsx
  content/        types.ts, profile.ts, tech.ts, journey.ts, projects.ts, contact.ts (+ content.test.ts lists pending fields)
  experience/     machine.ts (pure reducer), store.ts (zustand), director.tsx (only GSAP ↔ state bridge),
                  sequences/*.ts (timeline factories), route.ts (voyage spline + stations), quality.ts
  scene/          Experience.tsx (Canvas), ExperienceLoader.tsx (client, dynamic ssr:false), CameraRig.tsx (sole camera owner),
                  environment/, ocean/, ship/, tech/, journey/, ports/ (lazy), horizon/
  ui/             Hero, Controls, Nav, SoundToggle, InfoPanel (desktop side panel / mobile bottom sheet), panels, Fallback
  audio/          audio.ts (Howler manager), cues.ts
  lib/            webgl.ts, motion.ts
assets-src/       raw Blender/audio sources (never deployed)
```

### State machine

States: `loading → arrival → helm → sailReveal → techExplore{selected?} → departing → voyage{milestone?} → docking → port{projectId?} → contactApproach → contact`, plus `travelling{target}` (nav jumps), `error`, `fallback`. Flags outside the machine: paused, muted, quality, reducedMotion.

### Sequence lifecycle (run lifecycle implemented in 0.5, hidden-tab pause in Phase 1; keep it)

- Each run has a `runId`. `SEQ_DONE {seq, runId}`: director drops stale runs; reducer accepts only when `seq` matches the current state.
- **Skip:** `tl.progress(1, true)` (no stray sound cues), replay onUpdate so end values land, dispatch completion once.
- **Cancel** (RESTART/NAVIGATE/unmount): kill the timeline (no onComplete), stop pending one-shots.
- **End pose for direct jumps:** build the timeline paused → `progress(1, true)` → kill.
- Sound cues inside timelines go through a run-checked `play`.
- Tab hidden: pause the GSAP global timeline, suspend Howler, set R3F `frameloop` to `'never'`; restore all three on return. (Implemented in Phase 1, `experience/visibility.ts`; it was not part of 0.5.)

## Phases

Each phase ends with a gate: acceptance met, `npm run check` + `npm run e2e` green, owner sign-off.

| Phase | Scope | Gate |
|---|---|---|
| **1: Ship and ocean** | Gerstner ocean (Fresnel sapphire → turquoise, sun specular, env reflection), CPU buoyancy, sky + 2–4 clouds, sun + HDRI + tone mapping, quality profiles, **persistent SoundToggle** (localStorage, guarded), **canvas error boundary** (Retry + /lite), **Nav stubs** dispatching NAVIGATE + Text version link, **full /lite from content**. Greybox ship until the real model lands. | Owner approves the arrival look; ship rides waves without clipping |
| **2: Helm and sail reveal** | Real/rigged ship objects (`Wheel`, `Sail_*` with `Unfurl` key, `Rope_*`), ropes → unfurl → billow, cues at labels, reduced-motion variant (crossfade cuts) | Ship still; no camera jump; skip safe; owner approves feel |
| **3: Tech constellation** | Instanced icon planes with cyan Fresnel, dissolve-in, layout per group, hover/tap + mirrored DOM list, TechPanel, Set Sail | Only `showcase: "constellation"` techs with a usage text render; keyboard reachable |
| **4: Sailing and soundscape** | Route spline + stations, setSail acceleration, wake + foam, icons recede, layered audio, `travel` between any stations, optional bloom (measured) | Nav works from every state; hidden tab pauses everything |
| **5: Learning journey** | Markers from `journey.ts` by kind, panels, next/prev | Adding a data entry adds a marker with no code change |
| **6: Ports and contact** | Grand Prix Pier (APEX F1, recorded preview video, not a live iframe), Twin Quays (ReConnect), optional third dock, Captain's Log board for the rest; docking; contact horizon + copy-email; Restart. Record APEX F1 preview footage. **Contact horizon is a golden-hour sunset** (warm sky, cream sails lit gold): the voyage runs midday (arrival) → sunset (contact), so `SUN`, sky colours and fog become time-of-day parameters tweened along the route. | No invented facts; contact one click from anywhere |
| **7: Release** | Device profiling, asset budget, WebGL context-loss recovery, SEO/OG, a11y audit, cross-browser (Chromium, WebKit, Firefox, real iOS), Lighthouse, Vercel production | Targets met or gaps documented; owner sign-off |

Parallel tracks: **A** art (ship rigging, harbor/landmarks, icon atlas), **B** audio (sourcing, licensing, mastering), **C** content (owner writes descriptions). Phases 5 and 6a can run in parallel after Phase 4.

## Content plan

- **Opening:** name "Kaushal Reddy"; identity "Computer Science Engineering student & developer · Anurag University, Hyderabad"; tagline pending. Options: "Building beyond the horizon." (recommended), "Engineering ideas into experiences.", "Exploring the intersection of code and creativity.", "Charting a course from idea to interface.", "Steady at the helm of new ideas."
- **Tech groups** (constellation / panel-only): frontend React, Next.js, Tailwind CSS / HTML, CSS · backend Node.js, Express · data MongoDB, MySQL, Firebase · languages Python, Java, C++ / C · tools Git/GitHub / Linux, Windows, Vercel. No mastery levels; panels show usage, contexts (coursework/project/hackathon), linked projects. TypeScript: pending owner decision (GitHub reports it as the main language of all listed repos).
- **Journey markers by kind:** education = lighthouse; hackathon participation = flag buoy; team lead = captain's pennant (only if confirmed); achievement/ranking = bell buoy with gold pennant (only if confirmed); growth = beacon. Entries: B.Tech start (year pending), Hack-Attack, Swecha, GeeksforGeeks, Techxcelerate, Code-Beats Top 10 at Techxcelerate, CGPA 8.52/10 (as-of pending), graduation 2027.
- **Projects (order):** 1 APEX F1 (flagship; repo description lists the vision, verify features), 2 ReConnect (Problem / Solution / Implemented / Planned / Stack / Links), 3 optional pick from MindChain, Healio, Grant Agent System after repo review. Captain's Log: TerraPULSE and the rest. CollaborED, FraudSHIELD, Migrant Health hidden until repo/demo links exist.

## Audio

Cue map: ocean + wind beds (start on first gesture), wheelCreak, hullCreak (random, never during cinematics), ropeTension/pulley, sailUnfurl, windGust, techAppear (one for the group), ui.select, wake loop (scales with speed), discover, dockRope/dockBump, horizon pad. Preload each stage's cues before it starts (play silent after ~2 s timeout); loops pre-started at volume 0 and faded. Sync validated perceptually (screen recordings on reference devices + dev timing overlay). Formats: `.webm` (Opus) + `.m4a` fallback. Mute persisted; nothing before first gesture; iOS silent-switch note on the toggle.

## Performance and accessibility (provisional targets)

| | High profile | Adaptive profile |
|---|---|---|
| FPS target | 60 | steady 30+ |
| DPR | ≤ 2 | 1–1.5 (`AdaptiveDpr`, `PerformanceMonitor`) |
| Draw calls | < 150 | < 80 |
| Ship textures | 2K | 1K + LOD |
| Ocean | 6 waves + foam | 3–4 waves |
| Postprocessing | selective bloom + SMAA | none |
| Initial download | ≤ ~8 MB | ≤ ~5 MB |

Hero text is DOM (LCP target < 2.5 s). Every 3D interaction has a DOM mirror; Esc closes panels; focus trapped in panels; reduced motion = cuts/fades; WCAG AA contrast; 44 px touch targets; `/lite` has all content.

## Asset pipeline

```bash
npx @gltf-transform/cli@4.5.1 optimize assets-src/<name>.glb public/models/<name>.glb --compress meshopt --texture-compress ktx2
```

KTX2 needs `toktx` (KTX-Software 4.4.2 macOS arm64 `.pkg` from the Khronos GitHub release; not on Homebrew). Verify with `toktx --version`. Runtime: copy the Basis transcoder from `three/examples/jsm/libs/basis` to `public/basis/` and register `KTX2Loader` via `useGLTF`'s extendLoader. Fallback without toktx: `--texture-compress webp`.

Ship: owner will build in Blender or choose a free model (licence must allow web use: CC0/CC-BY; needs separate wheel and sail objects).

## Pending from the owner

Tagline · B.Tech start year · CGPA as-of semester · per hackathon: date, organiser, role, team, project · Code-Beats: team or project, Top 10 of how many · tech usage sentences + linked projects · TypeScript yes/no · third project · APEX F1 / ReConnect implemented vs planned, live URLs, screenshots/video · contact email, LinkedIn, résumé · GitHub repo name + commit email · install KTX-Software · reference test phones · ship model.
