# Recut and Relight, Plan 1: clean start and speed work

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Stages 0 and 1 of the design: a green test baseline, a repeatable M1 stand-in measurement, and the removal of per-frame waste, with no change to what the visitor sees except a sharper opening.

**Architecture:** The scene keeps its structure. One pixel ratio at a time replaces the motion and rest split, and the effect chain's targets follow it. A load level (0, 1, 2) lowered by measured frame time replaces the rest-only governor. Bloom and depth of field stay mounted and are idled by uniforms, never by unmounting. Halos, crater noise, the link mesh and hover picking each get a cheaper implementation behind the same look.

**Tech Stack:** React 18, @react-three/fiber 8, three 0.183, @react-three/postprocessing 2 (postprocessing 6.38), gsap, zustand 5, Vite 6, vitest 3, puppeteer-core 24.

**Spec:** `docs/superpowers/specs/2026-11-22-recut-and-relight-design.md`, sections 5.0, 5.1 and 6. Later stages get their own plans after the owner's review.

## Global Constraints

- Local only. Never push, never deploy. The branch `feat/recut-relight` has no upstream.
- Implementers do not run `git add`, `git commit`, `git stash` or any branch command. The controller commits each finished task.
- No tool or model attribution in code, comments, commit messages or docs.
- No new dependencies.
- Copy rules for any text a person reads: no em dashes, no section-sign symbol, "practice" with a c, IBM Plex Mono only.
- Nothing in `data/` changes. Nothing in `src/MedGalaxy.jsx` or `src/audio/` changes.
- Stage 1 changes nothing the visitor sees, except that the film and tour are drawn at the resting sharpness.
- Each implementer touches only the files its task lists.
- Browser checks use the port the task names, through `tools/with-server.mjs`. Never start a server any other way and never leave one running.
- A test or harness script that pins behaviour this plan changes is updated in the same task, never deleted to pass.
- Tasks in one wave run at the same time in this one folder, on separate files. A failure in a file outside your task (a test of another task, a page error from another task's half-finished edit) is not yours: wait 60 s, retry up to three times, then report it and carry on. Judge your own work by your own tests and checks. The controller runs the whole suite after each wave.
- "Before" stills are captured once by the controller after wave 0, as `docs/verify/recut/before-<name>.png` for `film-4.0`, `film-9.6`, `home`, `deaths`, `select-breast-cancer`, `select-sepsis`, `select-malaria`. Where a task says to capture reference stills on untouched code, use these instead and capture only the "after" set.
- `tools/with-server.mjs` gives each port its own Vite cache folder (`node_modules/.vite-<port>`), so servers on different ports never share one.

## Review Focus

1. A 1x external display (devicePixelRatio 1): the load level still steps down and the pixel ratio never goes below 1. Test in Task 3.
2. The window moves between a 2x and a 1x display mid-session: canvas and render target stay the same size as each other. Harness check in Task 3.
3. The tab is hidden and shown again: the long gap must not count as evidence and must not lower the level. Test in Task 3.
4. A graphics context that cannot bake the crater texture: spheres render without craters, never black. Test in Task 8.
5. A viewer who skips the film during beat 1: the ignition still blooms on the shortened film. Test in Task 4.

---

## Wave 0 (Tasks 1 and 2 in parallel)

### Task 1: Green baseline

**Files:**
- Modify: `tests/legendMethodology.test.js` (the credit expectation near line 55)
- Modify: `tests/timeMachineTour.test.js` (the `buildTourCaptions` cases near lines 565 to 600)

- [ ] **Step 1:** Run `npx vitest run` and confirm exactly 5 failures in these two files.
- [ ] **Step 2:** In the legend test, expect `'Created by Russell James Young'`.
- [ ] **Step 3:** In the tour caption cases, replace every typed-in data number with a value computed from the same fixtures the file already loads (`covid`, `rhd`, `hiv`, the `at(d, year)` helper, `toLocaleString('en-US')`). This covers the detonation line, the 2021 peak (141,953 today), the cooling line, the flatline best year and the micro-line sum (9,905 today). The sentence templates stay typed in. The numbers do not.
- [ ] **Step 4:** Run `npx vitest run`. Expected: 408 passed, 0 failed.
- [ ] **Step 5:** Prove the cases no longer depend on the snapshot: in a scratch copy of the fixture inside the test (not on disk), add 7 to COVID-19's 2020 count and assert the detonation caption changes with it.

### Task 2: Harness tools

**Files:**
- Create: `tools/with-server.mjs`, `tools/perf-standin.mjs`, `tools/shot.mjs`
- Modify: `tools/verify.mjs` and the seven `tools/verify-*.mjs` (one line each: `const URL = process.env.MG_URL || 'http://localhost:5280';`)
- Modify: `package.json` scripts only: add `"perf": "node tools/perf-standin.mjs"`

**Interfaces (Produces):**
- `node tools/with-server.mjs [--port N] [--preview] -- <script> [args]`: starts Vite in this process (`createServer`, or `preview` of `dist/` with `--preview`) on `--port` (default 5280, strict), sets `MG_URL`, runs the script as a child, exits with its exit code, always closes the server.
- `node tools/perf-standin.mjs [--url U] [--standin] [--label L] [--seconds 80] [--start-tour] [--free]`: without `--url` it builds nothing and expects `MG_URL`. Run it as `node tools/with-server.mjs --preview --port 5281 -- tools/perf-standin.mjs ...` after `npm run build`.
- `node tools/shot.mjs --at <film:SEC|home|deaths|select:ID> --out <png> [--mobile]`: one still at 1440 by 900, pixel ratio 2 (or 390 by 844 at 3 with `--mobile`), headless.

**perf-standin behaviour:**
- puppeteer-core, the Chrome at `/Applications/Google Chrome.app/Contents/MacOS/Google Chrome`, headed, with `--disable-backgrounding-occluded-windows --disable-renderer-backgrounding --disable-background-timer-throttling --disable-features=CalculateNativeWinOcclusion --use-gl=angle`.
- Viewport 1440 by 900 at deviceScaleFactor 2, or 3055 by 1909 at 2 with `--standin`.
- Appends `?level=0` to the address unless `--free` (the flag is ignored by the live site and by this branch until Task 3 lands, which is fine).
- A probe installed with `evaluateOnNewDocument` wraps `requestAnimationFrame` (frame interval and script time per frame), counts GL draw and clear calls per frame, counts `createProgram` calls, records the largest `gl.viewport` per frame and every `renderbufferStorageMultisample` size, and logs `[time, key]` whenever the app's state changes. It reads state by subscribing to `window._store` once that exists: `introStarted`, `introPhase`, `overtureActive`, `overtureBeat`, `tmPhase`, `selectedNode`.
- After load it waits 6.5 s, clicks once at 14 percent across and 87 percent down, then touches nothing for `--seconds`. With `--start-tour` it calls `window._store.getState().startTimeMachine(true)` 3 s after the film ends if no tour began by itself.
- Phases, from the logged state: `assembly` (intro started, phase under 5), `beat1`, `beat2`, `beat3` (overture beat while active), `tour` (tmPhase `tour`), `rest` (overture done, tmPhase `idle`, at least 2 s after the last change).
- Prints one row per phase: frames, mean fps, median and 95th percentile frame ms, mean script ms, median draw calls, programs created in the phase, largest viewport. Also the final canvas size, `window.__scene.dprState` and `window.__scene.load` when present. Writes the raw result to `docs/verify/recut/<label>.json`.

- [ ] **Step 1:** Write `with-server.mjs` and change the `URL` line in the eight scripts.
- [ ] **Step 2:** Verify: `node tools/with-server.mjs --port 5290 -- tools/verify.mjs` exits 0 and nothing listens on 5290 afterwards (`lsof -i :5290` prints nothing).
- [ ] **Step 3:** Write `perf-standin.mjs` and `shot.mjs`.
- [ ] **Step 4:** Verify: `npm run build`, then `node tools/with-server.mjs --preview --port 5291 -- tools/perf-standin.mjs --label smoke --seconds 30` prints rows for `assembly`, `beat1`, `beat2`, `beat3` with a mean above 100 fps on this Mac, and `node tools/with-server.mjs --port 5290 -- tools/shot.mjs --at film:9.6 --out docs/verify/recut/smoke.png` writes a non-empty PNG that shows the ignition.
- [ ] **Step 5:** Report the smoke table. Do not run the stand-in gate; the controller runs frame-rate measurements alone on an idle machine.

**Controller, after wave 0:** commit both tasks. Run the normal and stand-in baselines and each `verify-*.mjs` script once, and record the results in `docs/perf/recut-relight.md` (new, tracked): which scripts pass on the live code, and the two fps tables.

---

## Wave 1 (Tasks 3, 5, 6 and 10 in parallel)

### Task 3: One pixel ratio, a load level, and URL flags

**Files:**
- Create: `src/utils/urlFlags.js`, `src/utils/loadLevel.js`, `src/utils/frameStats.js`
- Create: `tests/urlFlags.test.js`, `tests/loadLevel.test.js`, `tests/frameStats.test.js`
- Delete: `src/utils/dprGovernor.js`, `tests/dprGovernor.test.js` (their properties move to the load level tests)
- Modify: `src/components/AdaptiveDpr.jsx`, `src/sceneRefs.js`, `tools/verify-dpr.mjs`
- Modify: `src/components/PostFX.jsx` (one line only: publish the composer)

**Interfaces (Produces):**
- `readFlags(search: string) -> { fps: boolean, level: 0 | 1 | 2 | null, film: boolean }` and `FLAGS` (the flags of the current page; all off outside a browser). `level` is null for anything that is not exactly `0`, `1` or `2`.
- `createLoadGovernor({ maxLevel = 2, budgetMs = 1000 / 55, windowSec = 1, strikes = 3, hitchSec = 0.25 } = {}) -> { sample(deltaSec, valid) -> number | null, reset(), state() -> { level, strikes, lastMeanMs } }`. `sample` returns the new level on the frame it steps and null otherwise. It only ever raises the level.
- `dprForLevel(startDpr: number, level: number) -> number`, equal to `Math.max(1, startDpr - 0.25 * level)`.
- `createFrameStats(windowSec = 1) -> { push(deltaSec), read() -> { fps, ms, worstMs } }`.
- `sceneRefs.load = { level: 0, dpr: 1, locked: false }`, `sceneRefs.frame = { fps: 0, ms: 0, worstMs: 0 }`, `sceneRefs.composer = null` (set by PostFX, read by AdaptiveDpr).
- `sceneRefs.dprState` keeps its shape for the harness: `current` and `rest` both hold the applied ratio, `switches` counts changes, `governor` mirrors `{ rest: dpr, strikes, lastMeanMs }`.

**Behaviour of `AdaptiveDpr.jsx`:**
- Start ratio: `Math.min(window.devicePixelRatio || 1, CFG.dprCap)`, read again on window `resize`, so a move between displays is followed.
- The applied ratio is always `dprForLevel(start, level)`, in every phase. The motion and rest split, `MOTION_DPR`, `SETTLE_SEC` and the read of `sceneRefs.tourArmPending` are removed. (TimeMachine still writes that flag; stage 3 removes it.)
- On any change of the applied ratio: `gl.setPixelRatio(dpr)`, then `sceneRefs.composer?.setSize()`, then `governor.reset()`.
- A frame is valid evidence when the page is visible, the story has begun (`introStarted`), at least 1 s has passed since mount and 0.5 s since the last change, and its delta is at most `hitchSec`.
- `FLAGS.level` not null pins the level and sets `load.locked`; the governor is then not sampled.
- Each frame pushes its delta into frame stats and writes `sceneRefs.frame` once a second.

- [ ] **Step 1: Failing tests.** `loadLevel.test.js`: three consecutive over-budget windows raise the level by one and two do not; an in-budget window clears the strikes; a frame with `valid = false` or a delta above `hitchSec` discards the window; the level never passes `maxLevel` and never falls; `dprForLevel(1.5, 0..2)` is 1.5, 1.25, 1; `dprForLevel(1, 2)` is 1 while the governor still reaches level 2 (Review Focus 1); a run of frames marked invalid for 60 s followed by fast frames leaves the level at 0 (Review Focus 3). `urlFlags.test.js`: `'?fps=1&level=2&film=1'` gives `{ fps: true, level: 2, film: true }`; `'?level=9'`, `'?level='` and `'?level=1.5'` give `level: null`; `''` gives all off. `frameStats.test.js`: 60 pushes of 1/60 read as 60 fps and about 16.7 ms.
- [ ] **Step 2:** Run them, confirm they fail for the missing modules.
- [ ] **Step 3:** Implement the three modules, then `AdaptiveDpr.jsx`, the `sceneRefs` fields, and the one line in `PostFX.jsx`.
- [ ] **Step 4:** `npx vitest run` passes in full.
- [ ] **Step 5:** Update `tools/verify-dpr.mjs`: the drawing buffer is 2160 by 1350 from the first frame of the film to the end of the tour on a 2x viewport; `dprState.switches` is 0 across that run; the largest `gl.viewport` in a frame equals the canvas size (add a probe like the one in `tools/perf-standin.mjs`); the selection depth of field check stays. Add Review Focus 2: after `page.setViewport` with deviceScaleFactor 1 the canvas and the largest viewport are both 1440 by 900 within 1 s. Add a `?level=2` load: canvas 1440 by 900 and `__scene.load.level === 2`.
- [ ] **Step 6:** Run `node tools/with-server.mjs --port 5283 -- tools/verify-dpr.mjs`. Expected: every check passes.

### Task 5: Halos in one draw call

**Files:**
- Modify: `src/components/GlowSprites.jsx`
- Create: `src/utils/glowOpacity.js`, `tests/glowOpacity.test.js`

**Interfaces (Produces):** `glowOpacity({ group, suppress, flying, bright, boost }) -> number`: `group * (1 - suppress)`, times `Math.min(1, bright)` while flying, then `Math.max(that, boost)` when `boost > 0`.

**Requirements:**
- One `InstancedMesh` of a unit quad with a billboard `ShaderMaterial`, per-instance attributes for centre, scale, colour and opacity. Same texture, additive blending, no depth test, no depth write, `renderOrder` -2, `frustumCulled={false}`.
- Same set of nodes (all on the high tier, the 40 with most papers on medium), same size (`nR(papers) * 3.5` world units), same colours, same fades: intro gate, the film's `glowSuppress`, flight position and brightness during assembly, the supernova boost on its one target.
- The output colour must match what `SpriteMaterial` produced, including tone mapping and colour space handling under the effect chain.

- [ ] **Step 1:** Failing test for `glowOpacity` covering the four cases above.
- [ ] **Step 2:** Capture reference stills on the untouched code: `shot.mjs --at film:4.0` and `--at home`, into `docs/verify/recut/glow-before-*.png` (port 5285).
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** `npx vitest run` passes. Capture the same two stills as `glow-after-*.png`. Read both pairs and confirm the halos match in size, colour and strength. Report any visible difference with the crop.
- [ ] **Step 5:** Report the draw calls per frame at home before and after (`window.__scene` or `renderer.info.render.calls`). Expected drop: 152 on the high tier.

### Task 6: The link mesh rests when nothing is lit

**Files:**
- Modify: `src/components/EdgeNetwork.jsx`
- Create: `src/utils/edgesLive.js`, `tests/edgesLive.test.js`

**Interfaces (Produces):** `edgesLive({ opacity, filmAlpha, anyVisible }) -> boolean`: true when `opacity > 0.01` and (`filmAlpha > 0` or `anyVisible`).

**Requirements:**
- Track whether any vertex visibility is above zero where the component already writes visibility.
- When `edgesLive` is false: `mesh.visible = false`, no position rebuild, no `needsUpdate`. On the first live frame, rebuild before drawing so no stale geometry shows.
- The rebuild allocates nothing per frame (reuse scratch arrays).
- Behaviour while live is unchanged: hover, selection, connections mode, the film's standing net in beats 0 and 1.

- [ ] **Step 1:** Failing test for `edgesLive` (all eight input combinations of the three conditions at their thresholds).
- [ ] **Step 2:** Implement.
- [ ] **Step 3:** `npx vitest run` passes.
- [ ] **Step 4:** Browser check on port 5286 with a short puppeteer script of your own under `/tmp` or the scratch folder: at home rest `window.__scene.edgeMesh.geometry.attributes.position.version` does not change over 2 s and `edgeMesh.visible` is false; after `window._store.getState().selectDisease(0)` it becomes visible and the version advances; after `deselect()` it rests again within 3 s. Stills `film:2.0` before and after show the same standing net.

### Task 10: Insights load when the sidebar first opens

**Files:**
- Modify: `src/components/ui/Sidebar.jsx`

**Requirements:** `data/disease-insights.json` is fetched with a dynamic `import()` the first time a disease is selected on desktop, cached in a module variable, and the insight sections render when it resolves. Until then the sidebar shows everything else and no placeholder text. A failed load leaves the insight sections out and logs nothing to the page.

- [ ] **Step 1:** Implement.
- [ ] **Step 2:** `npm run build`. Expected: the entry file `dist/assets/index-*.js` is under 500 kB (921 kB today) and a separate chunk holds the insights.
- [ ] **Step 3:** Browser check on port 5287: select a disease, the insight headings ("What it is" and the rest) appear within 1 s; `npx vitest run` passes.

---

## Wave 2 (Tasks 4, 8 and 9 in parallel, after wave 1 is committed)

### Task 4: Bloom and depth of field idle when they have nothing to show

**Files:**
- Modify: `src/components/PostFX.jsx`
- Create: `src/utils/postfxGate.js`, `tests/postfxGate.test.js`, `tools/scan-bloom.mjs`

**Interfaces (Produces):**
- `bloomWanted(s, fx) -> boolean`: true when any of these holds: `fx.ignite > 0.001`, `s.supernovaPhase !== 'idle'`, `!!s.storyActive`, `!!s.selectedNode`, `s.activeMode === 'connections'`, `s.roulettePhase !== 'idle'`, `s.spotlightActive`. This is deliberately wide: bloom rests only at home with nothing selected, in the Time Machine, and in the film before the burn.
- `dofWanted(bokeh: number) -> boolean`: `bokeh > 0`.
- `sceneRefs.postfx.bloomOn`, `sceneRefs.postfx.dofOn` (booleans, for the harness) and `sceneRefs.postfx.bloomPeak()` (development aid: the largest value in the smallest bloom blur level, read back from the GPU).

**Requirements:**
- The three effects stay mounted in one pass. Nothing is unmounted and no shader is recompiled when an effect rests or wakes: `renderer.info.programs.length` is the same before and after.
- Resting bloom: its `update` does no rendering and its contribution is zero. Resting depth of field: its `update` does no rendering and the pass outputs its input unchanged (a stale blur buffer must never show).
- Bloom keeps running for 0.5 s after `bloomWanted` turns false.

- [ ] **Step 1:** Failing tests: each condition alone makes `bloomWanted` true; none makes it false; `fx.ignite` of 0.5 with `overtureActive` and a compressed (skipped) film state is true (Review Focus 5); `dofWanted(0)` false, `dofWanted(0.02)` true.
- [ ] **Step 2:** With bloom still always on, write `tools/scan-bloom.mjs`: a hands-off run of the film, the tour and 10 s of home rest that prints the largest `bloomPeak()` per phase. Run it on port 5284. Expected: 0 (under 0.001) in assembly, beat 1, the tour and home rest. If any of those is not 0, stop and report which, because the gate would then change the picture.
- [ ] **Step 3:** Implement the gate.
- [ ] **Step 4:** `npx vitest run` passes. Browser check: draw calls per frame at home rest drop by about 25; during the ignition `bloomOn` is true and `shot.mjs --at film:9.6` matches the wave 0 smoke still; `programs.length` is unchanged from before the click to after a selection is made and cleared; skipping at beat 1 (press a key at film second 3) still shows the bloomed ignition (`bloomOn` true while `fx.ignite > 0`).

### Task 8: Craters from a baked texture

**Files:**
- Create: `src/utils/craterMap.js`, `tests/craterMap.test.js`
- Modify: `src/shaders/plasma.frag.glsl`, `src/shaders/plasma.vert.glsl`, `src/components/DiseaseNodes.jsx` (material uniforms and the per-frame uniform block only)

**Interfaces (Produces):**
- `craterSupported(gl: WebGLRenderer) -> boolean` and `bakeCraterMap(gl: WebGLRenderer) -> Texture | null` (null when unsupported or when the bake throws).
- Uniforms on the plasma material: `uCraterMap`, `uCrater` (1 when a map exists, else 0), `uAnimate` (1 at load level 0, else 0, written each frame from `sceneRefs.load.level`).

**Requirements:**
- The bake evaluates the shader's own `voronoi()` at `direction * CRATER_SCALE` once at start, on the high tier only, and stores the nearest distance and the bump gradient. Layout, size and filtering are the implementer's choice; far spheres must not sparkle.
- Each sphere shows its own orientation of the pattern, derived from `aPhase`.
- `main()` in `plasma.frag.glsl` makes no `voronoi()` call at run time. With `uCrater` 0 the sphere is lit without craters (the medium tier look).
- The animated surface block runs only when `usePlasma > 0.5` and `uAnimate > 0.5`.
- No other look change: light, specular, rim, fog, the overture grade and the ember rim are untouched.

- [ ] **Step 1:** Failing tests: reading `plasma.frag.glsl` as text, the body of `main` contains no `voronoi(`; `craterSupported` returns false for a stub renderer whose capabilities lack WebGL2 and `bakeCraterMap` then returns null without throwing (Review Focus 4).
- [ ] **Step 2:** Reference stills on the untouched code, port 5288: `select:breast-cancer`, `select:sepsis`, `home`, into `docs/verify/recut/crater-before-*.png`.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** `npx vitest run` passes. Same stills as `crater-after-*.png`. Read the pairs: craters present, similar size and depth, no seams, no banding, no shimmer on small far spheres. A load with `?level=1` shows a still surface. Report the pairs.

### Task 9: Frame counter

**Files:**
- Create: `src/components/ui/FpsMeter.jsx`
- Modify: `src/components/HtmlOverlay.jsx` (mount it)

**Interfaces (Consumes):** `FLAGS.fps`, `sceneRefs.frame`, `sceneRefs.load`, `sceneRefs.canvasElement`, `TIER`.

**Requirements:** Renders nothing unless `FLAGS.fps`. Otherwise one line of IBM Plex Mono 11 px text at the top left under the header, no box, `pointer-events: none`, refreshed once a second: `60 fps · 16.7 ms · worst 21.0 ms · level 0 · 2160 x 1350 · HIGH`.

- [ ] **Step 1:** Implement and mount.
- [ ] **Step 2:** `npx vitest run` passes. Browser check on port 5289: with `?fps=1` the line shows and its canvas size equals `canvas.width` by `canvas.height`; without the flag the element is absent.

---

## Wave 3 (after wave 2 is committed)

### Task 7: Labels, the compare card and hover picking

**Files:**
- Modify: `src/components/NodeLabels.jsx`, `src/components/ui/CompareCards.jsx`, `src/components/DiseaseNodes.jsx` (picking only)
- Create: `src/utils/raySpheres.js`, `tests/raySpheres.test.js`

**Interfaces (Produces):** `raySpheres(origin: [x,y,z], dir: [x,y,z], centers: Float32Array, radii: Float32Array, count: number) -> Array<{ index, distance }>` sorted nearest first; `dir` is unit length; a ray that starts inside a sphere reports that sphere at distance 0.

**Requirements:**
- The instanced mesh gets its own `raycast` that uses `raySpheres` on the centres and radii the mesh is drawn with this frame, and pushes intersections R3F accepts (`distance`, `point`, `object`, `instanceId`). The handlers and their guards do not change.
- `NodeLabels`: the canvas rectangle is measured on mount and on resize, not every frame. Label placement moves from `left` and `top` to a transform only if every existing use of `left`, `top` and transform on those elements still lays out the same; if that cannot be shown, keep `left` and `top` and report why.
- `CompareCards`: no React state update on frames where the rounded position and visibility are unchanged.

- [ ] **Step 1:** Failing tests for `raySpheres`: a hit, a miss, two spheres in line sorted by distance, a ray starting inside, a zero-radius sphere never hit.
- [ ] **Step 2:** Implement.
- [ ] **Step 3:** `npx vitest run` passes. Browser check on port 5283: hovering three named diseases shows their tooltips; a click selects; labels sit where they did (stills `home` and `select:malaria` before and after); `node tools/with-server.mjs --port 5283 -- tools/verify-fuzz.mjs` passes.

---

## Stage gate (controller)

- [ ] Commit wave 3. Run `npx vitest run`, `npm run build`, and each `tools/verify-*.mjs` that passed at baseline.
- [ ] On an idle machine, run the normal and the stand-in measurements. Target: 70 fps or better in every phase of the stand-in. Record both tables in `docs/perf/recut-relight.md` beside the baseline.
- [ ] One whole-stage review by a fresh reviewer on the most capable model: correctness, the Review Focus list, and anything a visitor could see change. Fix what it confirms.
- [ ] Put in front of the owner: the before and after tables, the opening at the old and new sharpness, and the crater stills. Stop for the owner's review before stage 2.

Not in this plan: the optional 60 fps cap at rest from section 5.1 item 9 of the design. The base M1 MacBooks have 60 Hz displays, so it would not help the machine the request names.
