# Project plan: cinematic 3D pirate-ship portfolio

Approved plan (original + revision + revised opening, 2026-10-20), condensed. This is the source of truth between sessions; update the **Status** table when a phase passes its gate.

## Status

| Phase                                                      | State                                                                                                                                                                                                                                                                                                                                                                                        |
| ---------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0: Greybox prototype                                       | ✅ Done (`main`, efefe4a). Vercel deploy and reference-site review still open.                                                                                                                                                                                                                                                                                                               |
| 0.5: Hardening (Vitest, GSAP run lifecycle, typed content) | ✅ Done (merged to `main`). KTX2 proof deferred to Phase 1.                                                                                                                                                                                                                                                                                                                                  |
| 1: Ship and ocean foundation                               | ✅ Done (merged to `main`, 2026-10-22). Glide to the helm, FFT ocean with quality ladder, first-person helm.                                                                                                                                                                                                                                                                                 |
| 2: Helm, intro and sail reveal                             | 2a/2b merged to `main` (2026-10-23), awaiting owner review: 360° orbit from the arrival framing, straight glide to the helm from any view with a camera-proximity dissolve, look-around, wheel turning with DOM mirror and speed-following creak, gulls + ocean/gull ambience, whole-ship shadows on at every quality step. Intro panel and 2c not started (next on a new `phase-2` branch). |
| 3–7                                                        | Not started                                                                                                                                                                                                                                                                                                                                                                                  |

## Working rules

- One phase at a time. Stop at each phase's completion gate, report, and wait for the owner's explicit approval.
- **Never invent personal or project facts.** Unknown = `null` in `src/content/`; `null` never renders in production. Project features are "implemented" only when verified in the repo; everything else goes under "planned".
- **One owner per animated property.** GSAP owns cinematic tweens (camera rig params, route progress, wheel rotation, sail/rope morphs, icon group opacity/scale, wake intensity). `useFrame` owns continuous motion (time uniforms, buoyancy, icon float). Layered motion = nested groups. No other animation libraries (no framer-motion/react-spring/Lenis). CSS transitions only on DOM overlays.
- **No per-frame React state.** `useFrame` reads `useExp.getState()`; React re-renders only on state change.
- **Dependencies:** before adding any package, check `npm view <pkg> peerDependencies`, `npm i --dry-run`, then `npm ls --all` must stay clean. Never upgrade the stack wholesale; never `npm audit fix --force`. Constraints: `react` < 19.4 (R3F 9.8 peer), Vitest 5 needs `@types/node` ≥ 22, `@react-three/postprocessing` 3.2 needs fiber ≥ 9.7.
- Every non-code file in `public/` gets a row in `ASSETS.md` (source, author, licence) before merge.
- Performance figures are **provisional targets** until measured on the reference devices.
- No backend.

## Experience flow (confirmed; revised opening overrides the original)

1. **Arrival:** only the ship (furled cream sails, bobbing, never sailing forward), ocean, sky, and one **Begin Voyage** button. No intro, no icons, no panels. Name stays in `<title>`, metadata and a visually hidden `<h1>`. **Drag to orbit** the ship within limits (see Interactive helm); Begin Voyage stays visible throughout.
2. **Entering the helm:** Begin Voyage → one continuous camera glide to the steering wheel; wheel nudges, rigging creaks. The ship never moves forward. **The glide always auto-plays** as one even motion (no scroll, no stages; Skip jumps to the end). It starts from the current orbit pose (no jump).
3. **Introduction:** when the glide lands, the intro fades in: name, tagline, short introduction, optional résumé link. A hint "Scroll to unfurl the sail" plus an **Unfurl** button. At the helm the visitor can **look around** (mouse move / drag off the wheel) and **turn the wheel** (drag on it, or ←/→ via its DOM mirror).
4. **Sail reveal (scroll-driven):** a deliberate scroll/swipe/key scrubs the reveal: camera helm → mast, ropes tighten, cream sail unfurls and catches wind, synced sounds, and cyan tech icons materialise **as the sail opens** (last ~30% of the reveal).
5. **Tech exploration → Set Sail:** hover/focus/select icons for compact panels; a subtle Set Sail control.
6. **Departure and voyage:** ship accelerates, wake builds, icons recede, camera moves to a cinematic follow view. Then the learning journey (milestones), project ports, and the contact horizon, unchanged.

Global nav (discreet): Skills, Journey, Projects, Contact, Text version (`/lite`). Recruiters never have to play the whole journey. **Default (owner may override):** at arrival, nav is collapsed into a small menu icon plus a sound icon in the corners; Begin Voyage is the only visible button.

### Intro panel

DOM (accessible, indexable) in a reserved screen region: left third on desktop with the helm framed in the right two-thirds; compact panel in the bottom third on phones. Frosted-glass card with a thin brass rule, not a website hero. Not drei `<Html transform>` (text bobbing with the ship hurts readability). Focus moves to the intro when it appears.

### Interactive helm (confirmed 2026-10-20; implemented in Phase 2)

- **Orbit at arrival:** drag to orbit the ship: **a full 360° around it** (owner decision 2026-10-22, was ±60°), starting from the arrival framing after the loading screen (camera (22, 12, -48) aimed at (0, 11, -6), 45° FOV; unchanged). The camera and its aim point swing together about the middle of the ship (from the model's bounds), so the ship keeps the arrival composition from every side. Elevation about 5–40°, no zoom, never below the water. Damped inertia. A custom rig layer, **not** drei OrbitControls: CameraRig stays the sole camera owner. Begin Voyage is always visible.
- **Auto-played glide (`enteringHelm`; owner decision 2026-10-20, replaces the visitor-driven scrub):** Begin Voyage plays the whole glide to the helm as one even motion: a single arc-length-sampled curve, one ease driving position, aim, FOV and the ship hand-over (implemented in Phase 1). No scroll input during the glide; Skip jumps to the end. **Direct glide (owner, 2026-10-22; `sequences/glide.ts`):** from wherever the camera is when Begin Voyage is pressed (default or any orbited view), a straight 3D line to the helm eye. It goes round nothing: no cruise altitude, no sideways offsets, no mast nudges, no terrain following. The one exception: it never goes into the hull (below the hull top: decks, bulwarks, stern castle; `shipDeck.json`, a height map from `assets-src/scripts/ship-deck.mjs`; fittings, masts, rigging and sails are left out because they dissolve). Where the straight line would, it comes in from above instead (owner, 2026-10-23): one smooth arc rising gently from the start, level over the stern castle, then a cosine drop onto the helm. Rise and drop are as long as clearance allows. Only starts from astern need it (arc 0.2–2.9 m; 0.8 m from the default view); bow-side and high starts are dead straight. Sampled at constant speed along the path; one ease (carrying a coasting orbit's speed along the line) for position, view, FOV, the dissolve and the ship hand-over. The view goes from looking at the ship to the helm view as a slerp of heading times pitch (no roll, no flip), the turn spread across the flight, never more than 20° down after the first third (the horizon stays in frame), ≤ 60°/s. Duration 3.5–5 s with distance and turn (measured 3.6–5.0 s). **Proximity dissolve** (`scene/ship/dissolve.ts`): during the glide every ship and helm material except the deck planks (sails, rigging, masts, rails, bulwarks, stern castle and transom, hull, helm and props; the planks never dissolve, so no cabin or hold is shown) dithers out in screen space within 2.5 m of the camera, gone inside 1 m. One shared uniform is patched into those materials once (onBeforeCompile, precompiled by WarmUp, so no shader variant is created at runtime). It is 0 outside the glide, fading in over the first 8% and out over the last 2.2 m. Tested for every 15° × 3 elevations: exact endpoints, dead straight in plan, one-hump arc only where needed, above the hull top, no jumps or speed spikes, view rate, pitch cap, dissolve 0 at both ends. **Shadows (owner, 2026-10-22):** one sun shadow frustum always covers the whole ship (52 m; never blended, moved or resized), 4096 map on the high step, 2048 on the next, below that 1024 redrawn every other frame; normal bias scales with the texel. Shadows are never switched off at runtime (that recompiled every material and made them vanish), and the quality governor changes nothing while a cinematic plays (`enteringHelm`, `travelling`, reveals, departure, docking) or for 3 s after.
- **Look around at the helm (`intro`):** mouse move, or touch-drag that starts off the wheel, offsets the gaze by about ±12° yaw and ±6° pitch, damped, drifting back to centre when idle. Disabled during scrubs.
- **Turn the wheel (`intro`):** a drag that starts on the wheel spins it around its hub, with momentum, damping and a gentle spring back to centre. The creak is one continuous soft loop whose loudness and pitch follow the angular speed (silent at rest; owner, 2026-10-22), not a repeated one-shot. A DOM mirror button supports ←/→ keys.

**Ownership.** CameraRig sums layers, one writer each: GSAP base path (rig position/target) + **orbit offset** (arrival only, written by the orbit controller) + **look offset** (intro only, written by the look controller). Wheel: the **outer group** is GSAP's (the landing nudge), the **inner group** is the user's spin (useFrame physics: velocity, damping, spring).

**Gesture map.**

| State          | Gesture → action                                                                                                               |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `arrival`      | drag → orbit                                                                                                                   |
| `enteringHelm` | none: the glide auto-plays (gestures ignored; Skip button available)                                                           |
| `intro`        | mouse move, or drag starting off the wheel → look; drag starting on the wheel → spin; scroll / vertical swipe → `REVEAL_START` |

The Observer ignores gestures that start on the wheel (raycast hit) or inside panels, so a wheel drag can never start the reveal.

**Reduced motion:** no orbit inertia, no look-around; the glide is a short crossfade to the helm, played automatically; the wheel spins without momentum.

### Scroll interaction: GSAP Observer (not ScrollTrigger)

The site is a fixed full-screen canvas, so ScrollTrigger (needs a real scrolling document) is not used. GSAP **Observer** (in the installed `gsap`, register once) listens to wheel/touch/pointer **only in `intro` and `sailReveal`**:

- Deltas are normalised per input type and clamped, then accumulate a `targetProgress` (0–1); the reveal timeline eases toward it: `gsap.to(revealTl, { progress: target, duration: 0.6, ease: "power2.out" })`.
- **Default (owner may override):** reversible until commit. It commits at 100%, or when progress is above 85% and input pauses for 1 s. After the commit there's no reversing and Observer is disabled.
- Observer enables only after the intro fade-in completes and ignores input for 400 ms after enabling (trackpad momentum guard).
- Alternatives: the Unfurl button and keys (↓, PageDown, Space) play from the current progress to the end at normal speed.
- Mobile: during `intro`/`sailReveal` only, body `overflow: hidden`, `overscroll-behavior: none`, canvas `touch-action: none`. Observer ignores gestures that start inside panels.
- Reduced motion: no Observer; Unfurl = short crossfade to the end pose.
- Reveal progress is **not** React state; it lives in the controller/timeline.

## Stack (pinned)

next 16.4 · react/react-dom ~19.3 · typescript ~5.9 · tailwindcss 4 · three ~0.186 · @react-three/fiber ~9.8 · @react-three/drei ~10.7 · gsap ~3.15 · @gsap/react ~2.1 · howler 2.2.4 · zustand ~5.0 · Dev: vitest 5, @playwright/test, prettier, eslint-config-next.

Scene extras (no packages): a few instanced gulls circling the ship (`scene/environment/Birds.tsx`, 3 draw calls).

Optional later: `@react-three/postprocessing` + `postprocessing` (selective bloom, high profile only), `r3f-perf`, `leva` (dev only). Deferred: WebGPU (needs TSL rewrite of shaders). Not used: physics engines, cloth sim, XState, CMS.

Rendering: WebGL2. Ocean = custom Gerstner shader; buoyancy samples the same wave function on the CPU (`ocean/waves.ts`). Sail = Blender shape key (furled → full) + vertex-shader billow; **fallback** if shape keys stall: a rolled-sail mesh per yard while the open sail scales down from its yard, plus shader wrinkles. Shaders live in `/* glsl */` template strings.

The revised opening adds **no packages**: GSAP Observer ships inside `gsap` 3.15 (`node_modules/gsap/Observer.js`). ScrollTrigger was evaluated and is not used.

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

```
loading ──LOADED──► arrival ──BEGIN_VOYAGE──► enteringHelm ──SEQ_DONE(enteringHelm)──► intro
intro ──REVEAL_START (gesture | Unfurl button | key)──► sailReveal ──SEQ_DONE(sailReveal)──► techExplore{selected?}
techExplore ──SET_SAIL──► departing ──SEQ_DONE──► voyage{milestone?} ──NEXT──► docking ──SEQ_DONE──► port{projectId?}
port ──NEXT──► contactApproach ──SEQ_DONE──► contact
NAVIGATE(target) from arrival, intro, sailReveal, techExplore, voyage, port, contact, travelling ──► travelling{target} ──SEQ_DONE──► target
RESTART ──► arrival · loading ──FAILED──► error ──RETRY──► loading · loading ──NO_WEBGL──► fallback
```

Code changes from Phase 0–1: `helm` → `enteringHelm`; new `intro` state; `WHEEL` → `BEGIN_VOYAGE`; new `REVEAL_START` (valid only in `intro`). `SKIP` is handled by the director in `enteringHelm`, `sailReveal`, `departing`, `docking`, `contactApproach` and `travelling`. Flags outside the machine: paused, muted, quality, reducedMotion. Reduced motion is a flag the director reads to pick variants, not an event.

Guards:

| Risk                                 | Guard                                                                                                                                                                                                                                                                                                                   |
| ------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Sail opens before the intro is shown | `REVEAL_START` valid only in `intro`; Observer enabled only after the intro fade-in, plus the 400 ms momentum guard                                                                                                                                                                                                     |
| Icons before the sail reveal         | Icon visibility belongs to the `sailReveal` timeline (from label `iconsAppear`); icon interaction (raycast, DOM list) enabled only in `techExplore`                                                                                                                                                                     |
| Duplicate clicks                     | Reducer ignores invalid events; buttons render only in their state; director kills the active run first; runIds drop late completions                                                                                                                                                                                   |
| Unintended scroll transitions        | Gestures are observed only in `intro`/`sailReveal`; there's no page scroll elsewhere; panels are excluded                                                                                                                                                                                                               |
| Skip duplicates/sounds               | `progress(1, true)` + replayed onUpdate + one `SEQ_DONE`; no pending cues fire                                                                                                                                                                                                                                          |
| Inconsistent pose after nav          | Every sequence has `endPose()` and `reset()`. NAVIGATE from `arrival`/`intro`/`sailReveal` cancels the run, applies earlier end poses (sail open; icons placed for Skills or receded for later stations), switches camera mode, then plays `travel`. RESTART calls `reset()` on everything (sail furled, icons hidden). |

Interactive-helm states: `arrival` gains the orbit layer; `enteringHelm` stays an auto-played sequence (`SEQ_DONE(enteringHelm)` once on completion or Skip); skip/NAVIGATE/RESTART keep the run-ID rules. `intro` gains the look and wheel-spin layers (no state change; both reset on RESTART).

Camera modes: world space at arrival → **ship-relative** for helm/intro/sailReveal (on deck, follows the bob with damping; CameraRig only _reads_ the ship transform owned by buoyancy) → follow camera for the voyage; `travel` switches modes.

Added ownership: reveal progress, glide progress (auto-played), sail unfurl and rope tension, icon group dissolve/opacity and the wheel nudge (outer wheel group) → GSAP. Orbit offset → orbit controller (arrival only). Look offset → look controller (intro only). Wheel spin (inner wheel group) → useFrame physics. Sail billow → render loop (a shader uniform), with its **strength** tweened by GSAP. Icon float → render-loop child groups. Intro fade → CSS on the DOM.

### Sequence lifecycle (run lifecycle implemented in 0.5, hidden-tab pause in Phase 1; keep it)

- Each run has a `runId`. `SEQ_DONE {seq, runId}`: director drops stale runs; reducer accepts only when `seq` matches the current state.
- **Skip:** `tl.progress(1, true)` (no stray sound cues), replay onUpdate so end values land, dispatch completion once.
- **Cancel** (RESTART/NAVIGATE/unmount): kill the timeline (no onComplete), stop pending one-shots.
- **End pose for direct jumps:** build the timeline paused → `progress(1, true)` → kill.
- Sound cues inside timelines go through a run-checked `play`.
- Tab hidden: pause the GSAP global timeline, suspend Howler, set R3F `frameloop` to `'never'`; restore all three on return. (Implemented in Phase 1, `experience/visibility.ts`; it was not part of 0.5.)

## Phases

Each phase ends with a gate: acceptance met, `npm run check` + `npm run e2e` green, owner sign-off.

| Phase                              | Scope                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | Gate                                                                                                    |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------- |
| **1: Ship and ocean**              | Spectrum-driven Gerstner ocean (owner palette: Deep water #123D69, Main ocean #087FAD, Sunlit water #27B7C5, Sky reflection #80B8E8; Schlick Fresnel F0 0.02, GGX sun, PMREM sky reflection, aerial haze), CPU buoyancy, sky + 2–4 clouds, sun + HDRI + tone mapping, quality profiles, **persistent SoundToggle** (localStorage, guarded), **canvas error boundary** (Retry + /lite), **Nav stubs** dispatching NAVIGATE + Text version link, **full /lite from content**. **Revised opening:** arrival shows only the ship + **Begin Voyage** (rename "Take the helm", event `BEGIN_VOYAGE`), nav collapsed into a menu icon + sound icon; remove the visible hero name/identity from arrival (keep `<title>`, metadata, visually hidden `<h1>`). Begin Voyage still plays the existing glide until Phase 2 replaces it.                                                                                                                                                                       | Owner approves the arrival look; ship rides waves without clipping; arrival shows no intro/icons/panels |
| **2: Helm, intro and sail reveal** | **Blender:** split the wheel (pivot at hub), furled → open sails (`Sail_*` with an `Unfurl` key, or the rolled-sail fallback), `Rope_*`; the Pinnace has none of these separated. **Order:** **2a camera interactivity** (orbit, glide starting from the orbit pose, look-around; no Blender dependency) → **2b wheel turning** (stand-in first, the real wheel after the Blender split) → **2c sail reveal**. **Code:** state machine update (`REVEAL_START`; `enteringHelm`/`intro` already exist since Phase 1); `enteringHelm` auto-played glide to the helm (exists); intro panel; Observer reveal controller; scrubbed `sailReveal` timeline with labels `ropesTight` / `haul` / `unfurl` / `catchWind` / `iconsAppear`; **placeholder icon hook** (a few cyan points) so the hand-off is testable before Phase 3; first-forward-crossing cues + velocity-driven rustle loop; Unfurl button + keys; reduced-motion variant; `endPose()`/`reset()` on every sequence; ship-relative camera. | See Phase 2 acceptance below                                                                            |
| **3: Tech constellation**          | **Starts only after the Phase 2 gate.** Instanced icon planes with cyan Fresnel plug into the `iconsAppear` hook; layout per group; hover/tap + mirrored DOM list, enabled only in `techExplore`; TechPanel; Set Sail                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | Only `display: "constellation"` techs with a usage text render; keyboard reachable                      |
| **4: Sailing and soundscape**      | Route spline + stations, setSail acceleration, wake + foam, icons recede, **follow camera + mode switching in `travel`**, layered audio, `travel` between any stations (NAVIGATE from `arrival`/`intro`/`sailReveal` applies end poses first), optional bloom (measured)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | Nav works from every state; hidden tab pauses everything                                                |
| **5: Learning journey**            | Markers from `journey.ts` by kind, panels, next/prev                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | Adding a data entry adds a marker with no code change                                                   |
| **6: Ports and contact**           | Grand Prix Pier (APEX F1, recorded preview video, not a live iframe), Twin Quays (ReConnect), optional third dock, Captain's Log board for the rest; docking; contact horizon + copy-email; Restart. Record APEX F1 preview footage. **Contact horizon is a golden-hour sunset** (warm sky, cream sails lit gold): the voyage runs midday (arrival) → sunset (contact), so `SUN`, sky colours and fog become time-of-day parameters tweened along the route. The sunset sky uses Poly Haven **"kloppenheim_06_puresky"** (CC0), prepared like the midday sky (sharp LDR band backdrop + 1K HDR environment).                                                                                                                                                                                                                                                                                                                                                                                     | No invented facts; contact one click from anywhere                                                      |
| **7: Release**                     | Device profiling, asset budget, WebGL context-loss recovery, SEO/OG, a11y audit, cross-browser (Chromium, WebKit, Firefox, real iOS), Lighthouse, Vercel production                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | Targets met or gaps documented; owner sign-off                                                          |

### Phase 2 acceptance

| #   | Check                                                                                            | How                                                                                                                                                                                                     |
| --- | ------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Arrival shows no intro, icons or panels; Begin Voyage is the only button (plus menu/sound icons) | Playwright: visible elements, `data-exp-state="arrival"`                                                                                                                                                |
| 2   | Begin Voyage starts one continuous glide; the ship doesn't move forward                          | e2e state sequence; ship x/z unchanged (unit); visual review                                                                                                                                            |
| 3   | Intro appears only after the glide lands                                                         | e2e: hidden in `enteringHelm`, visible in `intro`                                                                                                                                                       |
| 4   | Scroll/swipe starts the reveal; leftover momentum doesn't                                        | Vitest: 400 ms guard; e2e: `page.mouse.wheel` in `intro` → `sailReveal`                                                                                                                                 |
| 5   | Icons appear only as the sail opens                                                              | Vitest: icon opacity 0 before `iconsAppear`, > 0 after                                                                                                                                                  |
| 6   | Touch, Unfurl button and keys work                                                               | Playwright mobile profile with a touch swipe; button and keyboard paths                                                                                                                                 |
| 7   | Reduced motion                                                                                   | e2e with `reducedMotion: "reduce"`: cuts, button-only unfurl                                                                                                                                            |
| 8   | Repeated input and interruption                                                                  | Vitest: double Begin, skip during glide and during reveal, scrubbing back and forth, NAVIGATE and RESTART mid-reveal. One completion each, no stray cues                                                |
| 9   | Accessibility                                                                                    | Keyboard-reachable everything; intro is DOM; axe passes; focus moves to intro                                                                                                                           |
| 10  | Direct navigation from `arrival`/`intro`/`sailReveal` ends consistent                            | Vitest on end poses (sail open, camera mode)                                                                                                                                                            |
| 11  | Performance                                                                                      | Provisional targets on the MacBook Air + owner's phone(s); not claimed until measured                                                                                                                   |
| 12  | Orbit limits hold                                                                                | Vitest: full 360° azimuth, elevation clamped 5–40°, never below the water, no zoom                                                                                                                      |
| 13  | The glide goes directly from the orbit pose to the helm without a jump, from any direction       | Vitest (glide.test.ts), every 15° × 3 elevations: first frame = start pose, straight line (one arc only over the hull top), no jumps or speed spikes, view ≤ 60°/s, ≤ 20° down, dissolve 0 at both ends |
| 14  | Momentum guard                                                                                   | Vitest on the Observer reveal controller: input within 400 ms of enabling is ignored; scroll during `enteringHelm` does nothing                                                                         |
| 15  | A wheel drag never triggers the reveal                                                           | e2e: drag on the wheel in `intro` → still `intro`, wheel rotated                                                                                                                                        |
| 16  | Keyboard/button paths                                                                            | e2e: Begin Voyage and Skip by keyboard for the glide; wheel DOM mirror + ←/→                                                                                                                            |
| 17  | Reduced-motion variants                                                                          | e2e with `reducedMotion: "reduce"`: no orbit inertia, no look-around, glide as an automatic crossfade, wheel spin without momentum                                                                      |

Parallel tracks: **A** art (ship rigging, harbor/landmarks, icon atlas), **B** audio (sourcing, licensing, mastering), **C** content (owner writes descriptions). Phases 5 and 6a can run in parallel after Phase 4.

## Content plan

- **Intro (shown at the helm, not at arrival):** name "Kaushal Reddy"; identity "Computer Science Engineering student & developer · Anurag University, Hyderabad"; tagline pending (candidates: "Building beyond the horizon." (recommended), "Engineering ideas into experiences."); introduction paragraph pending (owner writes it; facts-only draft: "Computer Science and Engineering student at Anurag University, Hyderabad, graduating in 2027."); résumé link optional/pending.
- **Tech groups** (constellation / panel-only): frontend React, Next.js, Tailwind CSS / HTML, CSS · backend Node.js, Express · data MongoDB, MySQL, Firebase · languages Python, Java, C++ / C · tools Git/GitHub / Linux, Windows, Vercel. No mastery levels; panels show usage, contexts (coursework/project/hackathon), linked projects. TypeScript: pending owner decision (GitHub reports it as the main language of all listed repos).
- **Journey markers by kind:** education = lighthouse; hackathon participation = flag buoy; team lead = captain's pennant (only if confirmed); achievement/ranking = bell buoy with gold pennant (only if confirmed); growth = beacon. Entries: B.Tech start (year pending), Hack-Attack, Swecha, GeeksforGeeks, Techxcelerate, Code-Beats Top 10 at Techxcelerate, CGPA 8.52/10 (as-of pending), graduation 2027.
- **Projects (order):** 1 APEX F1 (flagship; repo description lists the vision, verify features), 2 ReConnect (Problem / Solution / Implemented / Planned / Stack / Links), 3 optional pick from MindChain, Healio, Grant Agent System after repo review. Captain's Log: TerraPULSE and the rest. CollaborED, FraudSHIELD, Migrant Health hidden until repo/demo links exist.

## Audio

Opening timeline:

| Moment          | Sound                                                                                                                                               | Rule                                                                                                                                       |
| --------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| Arrival         | **Ocean and gull beds, continuous from page load** (owner decision 2026-10-22, replaces the silent arrival)                                         | Browsers keep audio locked until the first click, tap or key press anywhere; the beds fade in (2 s) from then. RESTART leaves them running |
| Begin Voyage    | One soft wooden creak as the wheel nudges at the end of the glide                                                                                   | Once per run                                                                                                                               |
| Intro           | Ocean only, low                                                                                                                                     | Text stays the focus                                                                                                                       |
| Sail reveal     | Pulley at `ropesTight`, rope tension at `haul`, canvas-rustle loop with volume following scroll speed (silent when still), wind gust at `catchWind` | Cues fire on the **first forward crossing** of a label only; scrubbing back never plays them, and re-crossing never replays them           |
| Icons           | **One** group shimmer at `iconsAppear`                                                                                                              | Never per icon                                                                                                                             |
| Set Sail/voyage | Wind and water beds rise with speed; wake loop                                                                                                      | As below                                                                                                                                   |

Intro and reveal cues preload during `enteringHelm`; if they aren't ready ~2 s after the intro shows, the reveal runs silent. Skip/NAVIGATE cancels pending one-shots and fades the rustle to 0; RESTART stops everything and returns to the silent arrival.

Cue map: ocean + gull beds (from page load, audible from the first interaction), wind bed (later), wheelCreak, hullCreak (random, never during cinematics), ropeTension/pulley, sailUnfurl, windGust, techAppear (one for the group), ui.select, wake loop (scales with speed), discover, dockRope/dockBump, horizon pad. Preload each stage's cues before it starts (play silent after ~2 s timeout); loops pre-started at volume 0 and faded. Sync validated perceptually (screen recordings on reference devices + dev timing overlay). Formats: `.webm` (Opus) + `.m4a` fallback (the ambience ships `.m4a` only for now: no Opus encoder on the build machine; AAC plays in every target browser). Mute persisted; nothing audible before the first interaction (browser rule); iOS silent-switch note on the toggle.

## Performance and accessibility (provisional targets)

|                  | High profile                                 | Adaptive profile                             |
| ---------------- | -------------------------------------------- | -------------------------------------------- |
| FPS target       | 60                                           | steady 30+                                   |
| DPR              | ≤ 2                                          | 1–1.5 (`AdaptiveDpr`, `PerformanceMonitor`)  |
| Draw calls       | < 150                                        | < 80                                         |
| Shadows          | 4096 map                                     | 1024 map, redrawn every other frame          |
| Ship textures    | 2K                                           | 1K + LOD                                     |
| Ocean            | 6 waves + foam                               | 3–4 waves                                    |
| Postprocessing   | selective bloom + SMAA                       | none                                         |
| Initial download | ~12.2 MB measured (provisional; was ≤ ~8 MB) | ~11.8 MB measured (provisional; was ≤ ~5 MB) |

Arrival paints the sky colour and the Begin Voyage button immediately (DOM), before the 3D bundle loads. Every 3D interaction has a DOM mirror; Esc closes panels; focus trapped in panels; reduced motion = cuts/fades; WCAG AA contrast; 44 px touch targets; `/lite` has all content.

## Asset pipeline

Exact commands live in `ASSETS.md` (Meshopt geometry + **ETC1S** KTX2 textures; the one-shot `optimize --texture-compress ktx2` default UASTC encoding of the normal maps was too slow, see the Phase 1 report). KTX2 needs `toktx` (KTX-Software 4.4.2 macOS arm64 `.pkg` from the Khronos GitHub release; not on Homebrew). Verify with `toktx --version`. Runtime: copy the Basis transcoder from `three/examples/jsm/libs/basis` to `public/basis/` and register `KTX2Loader` via `useGLTF`'s extendLoader. Fallback without toktx: `--texture-compress webp`.

Ship: **Poly Haven "Ship Pinnace"** (CC0). Its 7 meshes are merged by material, with no armature and no shape keys; the wheel and sails need the Phase 2 Blender work. Blender is installed at `/Applications/Blender.app` (not on PATH; can run headless with `--background --python`).

## Risks added by the revised opening

| Risk                                           | Severity / likelihood | Mitigation                                                                  |
| ---------------------------------------------- | --------------------- | --------------------------------------------------------------------------- |
| Visitors don't realise they should scroll      | Medium / High         | Hint with subtle motion, Unfurl button, auto-commit above 85%               |
| Trackpad momentum / Magic Mouse quirks         | Medium / Medium       | Normalised and clamped deltas, 400 ms guard, tested on the owner's trackpad |
| Mobile pull-to-refresh / bounce                | Medium / Medium       | `overscroll-behavior` and `touch-action` scoped to intro/reveal             |
| Furled-sail asset work                         | High / High           | Rolled-sail fallback; scripted Blender                                      |
| One extra click before recruiters see the name | Medium / Medium       | Menu icon at arrival, `/lite`, name in title/metadata                       |
| Cue stutter when scrubbing                     | Low / Medium          | First-forward-crossing rule; rustle is volume-driven, not retriggered       |
| Observer touch behaviour on iOS Safari         | Medium / Medium       | Verified on a real iPhone at the Phase 2 gate                               |

## Pending from the owner

Revised-opening defaults to confirm: arrival menu + sound icons (vs strictly one button), reversible sail before commit · introduction paragraph · résumé PDF · Tagline · B.Tech start year · CGPA as-of semester · per hackathon: date, organiser, role, team, project · Code-Beats: team or project, Top 10 of how many · tech usage sentences + linked projects · TypeScript yes/no · third project · APEX F1 / ReConnect implemented vs planned, live URLs, screenshots/video · contact email, LinkedIn, résumé · GitHub repo name + commit email · reference test phones.
