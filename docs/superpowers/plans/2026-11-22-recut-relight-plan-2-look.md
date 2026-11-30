# Recut and Relight, Plan 2: the look

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Stage 2 of the design: spheres lit from the galaxy's centre, depth haze, a papers ring for every disease in the deaths view, counted motes and embers, a legend key that names them, and two option stills (links at rest, blur cost) for the owner's pick.

**Architecture:** The frame loop in `DiseaseNodes.jsx`, which already places all 153 spheres every frame, becomes the single writer of a 153 by 3 float texture: where each sphere is and how big it is drawn, how far it has moved from its papers size, whether it is present, how much it is dimmed, and its colour this frame. Rings (one instanced draw) and particles (one points draw) read that texture in their vertex shaders, so they follow every mode the spheres follow with no per-node script work of their own. The sphere shader's key light direction becomes a per-sphere value computed in the vertex stage, and the haze range follows the camera's distance to the centre.

**Tech Stack:** React 18, @react-three/fiber 8, three 0.183 (WebGL2 only), @react-three/postprocessing 2 (postprocessing 6.38), gsap, zustand 5, Vite 6, vitest 3, puppeteer-core 24.

**Spec:** `docs/superpowers/specs/2026-11-22-recut-and-relight-design.md`, sections 5.2, 5.6, 5.7, 6, 8 and 9. Stage 1 results: `docs/perf/recut-relight.md`. Stages 3 to 5 get their own plans after the owner's review of this stage.

## Calls made in this plan

The design leaves these open, or stage 1 raised them. Each can be changed at the owner's review of this plan or of the stage.

1. A ring's visibility follows the size difference between the sphere and its papers size: invisible under 2 percent difference, fully drawn from 10 percent. This is the design's "invisible when the two match", read literally.
2. In the opening film as it stands today: rings show in the second beat, motes lose their colour with the field, embers stay off until the film ends. Stage 3 recuts the film and decides whether embers join it.
3. A mote takes its sphere's colour this frame. That is the category colour at rest, and it follows dimming (filters, search, hover) and the Attention Map recolour.
4. A ring with no sphere can be hovered and clicked across its whole disc. Without this, 45 diseases cannot be picked in the deaths view.
5. The legend key tells the truth at every load level: at level 1, where every second particle is drawn, it reads 2,000 papers and 20,000 deaths; at level 2 it drops the mote and ember items. Below 1280 wide the key shows only its first item.
6. While the Time Machine is open the key reads "Sphere = papers published that year" and nothing else, because rings and motes are hidden there.
7. The ignition gets a guard so it looks the same on every run. That is the tight look most runs already show. No deliberately wide version is built unless the owner asks.
8. The blur behind a selected disease is produced at half resolution as an option still with numbers. The default is unchanged until the owner picks.
9. Phones dim the 21 "no global estimate" spheres as a step when Mortality is chosen, not as a blend, and not during the film.
10. "No sphere" keeps today's size rule (radius 0.06, under one pixel at home). Sphere sizes do not change in this stage.
11. New Methodology copy written for this plan, for the owner to read: the "Reading the picture" lines in Task 7 that the design does not word.
12. Not in this plan: the rule for displays capped below 55 Hz (stage 5), when the load level settles (stage 3), the 2020 detonation and bloom (stage 4).

## Global Constraints

- Local only. Never push, never deploy, never preview-deploy. The branch `feat/recut-relight` has no upstream.
- Implementers do not run `git add`, `git commit`, `git stash` or any branch or worktree command. The controller commits each finished task.
- No tool or model attribution in code, comments, commit messages or docs.
- No new dependencies. Nothing in `data/`, `src/MedGalaxy.jsx` or `src/audio/` changes. Sound stays off.
- Copy rules for any text a person reads: the design's strings verbatim where this plan quotes them, no em dashes, no section-sign symbol, "practice" with a c, IBM Plex Mono only, no gradient text, no film grain, no card with a colored stripe on one edge.
- Meaning rules (design 5.6): rings mean papers, motes mean papers, embers mean deaths. None of them is used as decoration with another meaning.
- Bloom stays reserved for the ignition. Nothing this plan adds may write a value of 0.85 or more in any channel of the scene buffer. Rings and particles use normal blending, never additive.
- No number on screen that is not computed from the data or the constants at run time. No caption or count is derived from "sphere larger than ring".
- The picture must not suggest that research on a disabling but rarely fatal disease is wasted. The dashed ring, the ring with no sphere and the dimmed 21 are the guard; none may be dropped to save time.
- Haze fades toward the stage colour and toward transparency only, and rings, particles and halos take the same haze as the spheres they belong to.
- One draw call for all rings and one for all particles. At home in the Papers view the page draws 10 calls (9 after stage 1, plus particles); in the Mortality view 11.
- Load: level 1 draws every second particle, level 2 none. The phone tier (`TIER === 'LOW'`) gets rings, no particles and no centre light.
- Reduced motion (`prefers-reduced-motion`): motes and embers hold still. Rings appear the same way.
- Tests never pin today's data totals as typed-in numbers. `data/diseases.json` is refreshed weekly; a test computes its expectation from the same file by the same rule.
- Gate numbers (design section 6): the M1 stand-in holds 60 fps or better in every phase at load level 0; the normal window is not slower than the live site; the entry file stays under 921 kB (it is 457 kB now, and a rise past 500 kB is reported); `npx vitest run --exclude '.superpowers/**'` passes in full; every `tools/verify-*.mjs` that passed at the end of stage 1 still passes (`verify-wave2` and `verify-wave4` each keep their one failure that the live code also has).
- Each implementer touches only the files its task lists. A test or harness script that pins behaviour this plan changes is updated in the same task, never deleted to pass.
- Browser checks use the port the task names, through `tools/with-server.mjs`. Never start a server any other way and never leave one running. Frame-rate measurements are the controller's and run alone on an idle machine; capped runs are the evidence.
- Tasks in one wave run at the same time in this one folder, on separate files. A failure in a file outside your task is not yours: wait 60 s, retry up to three times, then report it. Never delete a file in the shared scratch folder that you did not create.
- Reference stills are captured once by the controller after wave 0 into `docs/verify/recut/` (git-ignored): `live-<name>.png` from the live code (origin/main at 9974cf3, the commit this branch was cut from) and `pre-<name>.png` from this branch before the look (e59effc), for `home`, `deaths`, `select-breast-cancer`, `select-sepsis`, `deaths-select-sepsis`, `mobile-home`, `mobile-deaths`, `reduced-home`.

## Review Focus

1. A disease selected in the Mortality view, with the blur on: its ring, motes and embers stay as sharp as its sphere, and a ring with no sphere (Depression) can be hovered and clicked. Checks in Tasks 2, 5 and 6.
2. A category filter, a search and a hover that dim other diseases: a dimmed disease's ring and particles dim with it, and never sit bright around a dark sphere. Checks in Tasks 5 and 6.
3. A fast double toggle (Mortality, then Papers 100 ms later) and a toggle while the Time Machine is open: no ring is left showing in the Papers view, and rings, motes and embers are gone while the rail is up and return after it leaves. Test in Task 2, checks in Tasks 5 and 6.
4. A machine at load level 1 or 2 (`?level=1`, `?level=2`): half the particles, then none, and the legend key says what is on screen. Check in Task 6, test in Task 7.
5. A 1x display, a 2x display and a 1280 wide window: the ring line and the particles keep their size in CSS pixels at both ratios, and the legend bar keeps its present height. Checks in Tasks 5, 6 and 7.

---

## Execution notes (controller)

- Implementers on the most capable model for Tasks 2, 4, 5 and 6 (integration and shader work), a mid-tier model for Tasks 1, 3 and 7.
- One reviewer per task for Tasks 2 to 7, run as parallel lanes once a wave's implementers have reported. Task 1 is reviewed by the controller.
- At most four browser checks at once. Frame-rate runs wait until nothing else is running.

## Wave 0

### Task 1: Tools for this stage

**Files:**
- Modify: `tools/shot.mjs`, `tools/perf-standin.mjs`, `tools/scan-bloom.mjs`

**Interfaces (Produces):**
- `tools/shot.mjs`: new options `--query "<k=v&k=v>"` (appended to the address), `--size <W>x<H>` (default 1440x900), `--dpr <N>` (default 2), `--reduced-motion` (emulates `prefers-reduced-motion: reduce` before the page loads); new moment `deaths-select:ID` (Mortality view, wait 2 s, then select, wait 2.5 s). `--mobile` no longer prints "RUN INVALID" on a valid run.
- `tools/perf-standin.mjs`: `--query "<k=v&k=v>"`; `--deaths-seconds N` adds a phase `deaths` (after the other phases, set the size mode to mortality, wait 2 s, measure N seconds with nothing selected); the report prints `window.__scene.particles.drawn` when present.
- `tools/scan-bloom.mjs --states`: two more states, the Mortality view at rest for 4 s and a selection made in the Mortality view.

- [ ] **Step 1:** Find why `--mobile` counts one extra navigation on a valid run (it does so on the live code too) and fix the count or the cause. Show one `--mobile` still that exits 0.
- [ ] **Step 2:** Add the options and the moment. Unknown options and a malformed `--size` exit 2 with the usage line.
- [ ] **Step 3:** Verify on port 5290: `--at deaths-select:sepsis --out <scratch>/t1-a.png` saves a still with the sidebar open on Sepsis and the toggle on Mortality; `--at home --size 1280x800 --dpr 1 --query "level=1"` saves a 1280 by 800 still and `window.__scene.load.level` was 1 (print it).
- [ ] **Step 4:** Verify `perf-standin.mjs --seconds 40 --deaths-seconds 8 --label t1` prints a `deaths` row with frames in it, and `scan-bloom.mjs --states` prints the two new states.

**After wave 0 (controller):** commit, then capture the reference stills named in Global Constraints. The live set comes from a scratch worktree of 9974cf3 with these tools copied in.

## Wave 1 (Tasks 2 and 3 in parallel)

### Task 2: The shared look state

**Files:**
- Create: `src/utils/lookState.js`, `tests/lookState.test.js`, `src/utils/nodeFrame.js`, `tests/nodeFrame.test.js`, `src/utils/haze.js`, `tests/haze.test.js`
- Modify: `src/components/DiseaseNodes.jsx`, `src/components/HighlightSystem.jsx`, `src/sceneRefs.js`

**Interfaces (Consumes):** `FLAGS.light` and `store.storyView` from Task 3. Read both so the code is right before Task 3 lands: the light is on unless `FLAGS.light === 0`, and an undefined `storyView` means "follow the toggle".

**Interfaces (Produces):**
- `src/utils/lookState.js` (pure, no three import):
  - `PAPERS_PER_MOTE = 1000`, `DEATHS_PER_EMBER = 10000`
  - `GROUP = { GLOBAL: 0, NOT_GLOBAL: 1, NO_FIGURE: 2, ZERO_DEATHS: 3 }`
  - `ringGroup(disease) -> 0 | 1 | 2 | 3`: with `no = isNoGlobalEstimate(disease.mortalitySource)`, deaths above 0 gives `no ? NOT_GLOBAL : GLOBAL`, otherwise `no ? NO_FIGURE : ZERO_DEATHS`
  - `ringDashed(group) -> boolean` (true for `NOT_GLOBAL` and `NO_FIGURE`); `hasSphere(group) -> boolean` (true for `GLOBAL` and `NOT_GLOBAL`)
  - `moteCount(disease) -> integer`: `Math.round(papers / 1000)`; `emberCount(disease) -> integer`: `Math.round(mortality / 10000)` for `GLOBAL`, else 0
  - `ringVisibility(r, ringR) -> 0..1`: `smoothstep(0.02, 0.10, |r - ringR| / ringR)`, 0 when `ringR` is not above 0
  - `pickRadius(drawnR, ringR, ringVis, group) -> number`: `drawnR` when `hasSphere(group)`, else `max(drawnR, ringR * ringVis)`
  - `perParticle(level) -> { papers, deaths } | null`: level 0 gives 1000 and 10000, level 1 gives 2000 and 20000, level 2 or more gives null
- `src/utils/nodeFrame.js`:
  - `NODE_ROWS = 3`; `createNodeFrame(count) -> { count, data: Float32Array(count * 4 * 3), texture }` where `texture` is a `THREE.DataTexture(data, count, 3, RGBAFormat, FloatType)` with nearest filtering
  - row 0: `x, y, z, r` (world-space centre; `r` is the radius the sphere is drawn with this frame, hover and breathing included)
  - row 1: `deaths, ring, show, dim` (each 0..1: this sphere's own progress from papers size to deaths size; `ringVisibility`; presence; highlight factor)
  - row 2: `r, g, b, 0` (the sphere's instance colour this frame, linear)
  - `writeNode(frame, i, x, y, z, r, deaths, ring, show, dim)`, `writeNodeColor(frame, i, r, g, b)`, `readNode(frame, i) -> { x, y, z, r, deaths, ring, show, dim, color }`
  - shaders read it with `texelFetch(uNodes, ivec2(int(aNode + 0.5), row), 0)`
- `src/utils/haze.js`: `hazeRange(camToCentre, fieldRadius, out) -> out` as `[near, far]`; `hazeAt(depth, near, far) -> 0..1` (the shader's `smoothstep`); `fieldRadiusOf(positions) -> number` (largest distance of a centre from the origin)
- `sceneRefs`: `nodeFrame` (null until `DiseaseNodes` mounts), `nodeDim` (a `Float32Array(count)` written by `HighlightSystem`), `haze: { near, far }` (the range applied this frame), `rings: null`, `particles: null`
- On the plasma and pulse materials: uniforms `uCentre` (vec3, the origin) and `uCentreLight` (float, 1, or 0 when `FLAGS.light === 0`); an instanced attribute `aDim` (float). Task 4 uses them in the shaders; until then they have no effect.

**Requirements:**
- `DiseaseNodes` frame loop, per sphere, using values it already computes: `e = staggeredEase(morphT, lag[i])`; while the Time Machine owns radius (`tm.active || tm.exit > 0`) `e` and `ring` are 0; `ring = ringVisibility(r, nR(papers))` from the radius before hover and breathing; `show = (flying in ? 0 : intro scale) * fieldFade`, where `fieldFade` moves toward 0 during the fly-in and while the Time Machine owns radius and toward 1 otherwise, reaching its target in about 0.4 s; `dim = sceneRefs.nodeDim[i]` (1 when absent). After the loop copy the instance colours into row 2 and mark the texture for upload once.
- `aDim[i] = e` for `NOT_GLOBAL`, 0 otherwise. Upload it only on frames where a value changed.
- The morph target honours a story's view: `fx.morphOverride ?? (storyView === 'deaths' ? 1 : storyView === 'papers' ? 0 : toggle)`, with the existing 0.06 drift. `morphRadiusAt` and its tests do not change.
- Picking uses `pickRadius` for each sphere, so a ring with no sphere is pickable across its disc when the ring is showing.
- Haze: every frame the rest range is `hazeRange(distance from the camera to uCentre, fieldRadiusOf(current positions))`; the fly-in keeps `fogRangeAt`, fed this frame's rest range. The applied range is published to `sceneRefs.haze`. Measure first (Step 1), then choose the constants inside `hazeRange` so the targets in Step 5 hold. If Step 1 shows today's fixed range already meets those targets at home, keep its strength there: the change is then that the range follows the camera. Task 4 owns how the far side reads on screen once the light is on, and may tune the constants.
- `HighlightSystem`: in its colour loop publish `nodeDim[i] = clamp(largest channel after its multiplies / largest channel before, 0, 1)`. On the phone tier only, after that value is taken, multiply the colour of `NOT_GLOBAL` diseases by 0.4 while `sizeMode` is `'mortality'`.

- [ ] **Step 1:** On port 5282, at the settled home view, print for all 153 spheres the view depth and today's fog factor, and the means of the nearest third and the farthest third. Put the numbers in the report.
- [ ] **Step 2:** Write failing tests in `tests/lookState.test.js`: the four groups partition every record of `data/diseases.json` (counts sum to the file's length, and each record's group matches the rule recomputed in the test); `moteCount` and `emberCount` equal the rounded quotients for Sepsis, Breast Cancer and Heart Failure read from the file (Heart Failure's embers are 0 because its group is `NOT_GLOBAL`); `ringVisibility(r, r) === 0`, `ringVisibility(0.99 * r, r) === 0`, `ringVisibility(0.85 * r, r) === 1`, `ringVisibility(1.5 * r, r) === 1`, `ringVisibility(5, 0) === 0`; it is 0 at morph progress 0 for every record (`morphRadiusAt(d, 0, L)` against `nR(d.papers)`); `pickRadius` returns the drawn radius for a `GLOBAL` disease and the ring radius for a `ZERO_DEATHS` disease at full ring visibility; `perParticle` for levels 0, 1, 2.
- [ ] **Step 3:** Write failing tests in `tests/nodeFrame.test.js`: a written node reads back exactly; node `i` does not disturb node `i + 1`; the texture is `count` wide and 3 high and holds the same array.
- [ ] **Step 4:** Write failing tests in `tests/haze.test.js` for a field of radius `R` seen from `1.4 * R` (the desktop home distance): `hazeAt` is 0 at depth `0.4 * R`, between 0.10 and 0.30 at `1.4 * R`, between 0.55 and 0.90 at `2.4 * R`, and never decreases with depth; from `0.3 * R` (camera inside the field) `near` is above 0 and `far` is above `near`.
- [ ] **Step 5:** Implement the three modules and the component changes. Then, on port 5282, repeat Step 1's print with the new range: the nearest third's mean fog is 0.08 or less and the farthest third's mean is between 0.45 and 0.65, at the home distance and again after zooming to half and to double that distance. Adjust the constants and the Step 4 bounds together if the still looks wrong, and say so in the report.
- [ ] **Step 6:** Browser checks on port 5282: `window.__scene.nodeFrame` exists; in the Papers view every `ring` is 0 and every `deaths` is 0; 3 s after choosing Mortality, `deaths` is 1 for every disease and `ring` is 1 for Sepsis and Breast Cancer; choosing Mortality and Papers 100 ms apart ends with every `ring` at 0 within 3 s; with the Time Machine open (`startTimeMachine(false)`) every `show` reaches 0 within 0.6 s and returns to 1 after the exit; in the Mortality view a click at Depression's centre selects Depression.
- [ ] **Step 7:** `npx vitest run --exclude '.superpowers/**'` passes; `tools/verify-fuzz.mjs` and `tools/verify-r6fix.mjs` pass on port 5282, run one at a time.

### Task 3: Flags, store fields, mount points, and the two option switches

**Files:**
- Create: `src/components/Rings.jsx`, `src/components/DataParticles.jsx` (each a component that returns null, replaced in wave 2), `src/utils/storyView.js`, `tests/storyView.test.js`
- Modify: `src/utils/urlFlags.js`, `tests/urlFlags.test.js`, `src/store.js`, `src/components/AdaptiveDpr.jsx`, `src/App.jsx`, `src/components/StoryEngine.jsx`, `src/components/EdgeNetwork.jsx`, `src/shaders/edge.frag.glsl`, `src/utils/edgesLive.js`, `tests/edgesLive.test.js`, `src/components/PostFX.jsx`

**Interfaces (Produces):**
- `FLAGS.light`: 0 when the address has `light=0`, else null. `FLAGS.links`: 1 when it has `links=1`, else null. `FLAGS.dofres`: a number when `dofres` parses to a value from 0.25 to 1, else null.
- Store: `loadLevel: 0` with `setLoadLevel(n)`; `storyView: null` with `setStoryView(v)` where `v` is `'papers'`, `'deaths'` or null.
- `storyViewFor(kind, previous) -> 'papers' | 'deaths' | null`: `'papers'` for `'papers'`, `'deaths'` for `'deaths'` and `'ratio'`, `previous` for `'none'` or anything else.
- `<Rings />` and `<DataParticles />` mounted in `App.jsx` directly after `<DiseaseNodes />`, in that order. `<AdaptiveDpr />` moves to be the first child of the `Suspense` block, so the load level is published before any other frame callback reads it.

**Requirements:**
- `AdaptiveDpr` calls `setLoadLevel` only when the level changes (at most twice a session, or once at mount when `?level=N` pins it).
- `StoryEngine`: each step sets `storyView` with `storyViewFor(step.kind, current)`; the end of a story and every path that clears `storyActive` set it to null. The toggle's own state is never written.
- Links at rest: with `FLAGS.links === 1`, after the film and while the Time Machine is closed, every link is drawn at a standing alpha of 0.035 (uniform `uRestAlpha`, times the existing end taper), as a floor under the hover alpha, never added to it. `edgesLive` takes `restAlpha` and is true when it is above 0. Without the flag nothing changes and the link mesh still rests.
- Blur option: `FLAGS.dofres`, when set, replaces `DOF_RES_SCALE` in `PostFX.jsx`. Without the flag nothing changes.

- [ ] **Step 1:** Failing tests: `readFlags` for `light=0`, `light=1`, `links=1`, `links=0`, `dofres=0.5`, `dofres=2`, `dofres=abc`, and no flags; `storyViewFor` for the four kinds with each previous value; `edgesLive` with `restAlpha` 0 and 0.035.
- [ ] **Step 2:** Implement. `npx vitest run --exclude '.superpowers/**'` passes.
- [ ] **Step 3:** Browser checks on port 5283: `?level=1` gives `loadLevel` 1 in the store; starting "Biggest Killers" sets `storyView` to `'deaths'` while `sizeMode` stays `'papers'`, and closing the story returns it to null; `?links=1` at home draws exactly one more call than without it and `uRestAlpha` reads 0.035; without the flag the home draw-call count is what it was; `tools/verify-edges.mjs` and `tools/verify-dpr.mjs` pass, run one at a time.
- [ ] **Step 4:** Stills on port 5283: `home` with and without `--query "links=1"` as `docs/verify/recut/s2-links-on.png` and `s2-links-off.png`. Labels must read as easily in both. If 0.035 is not "very faint" in the still, change it and report the value.

## Wave 2 (Tasks 4, 5, 6 and 7 in parallel, after wave 1 is committed)

### Task 4: Light from the centre, haze on the halos, the dimmed 21, the ignition guard

**Files:**
- Modify: `src/shaders/plasma.vert.glsl`, `src/shaders/plasma.frag.glsl`, `src/shaders/pulse.vert.glsl`, `src/shaders/pulse.frag.glsl`, `src/components/GlowSprites.jsx`
- Create: `tools/verify-look-light.mjs`
- May modify: `src/utils/haze.js` and `tests/haze.test.js` (constants only, with the reason in the report)

**Interfaces (Consumes):** uniforms `uCentre`, `uCentreLight`, attribute `aDim`, and `sceneRefs.haze` from Task 2.

**Requirements:**
- Key light: in the vertex stage compute, per sphere, `toCentre = uCentre - centre` and `k = uCentreLight * smoothstep(radius, 2.0 * radius, length(toCentre))`, and pass the key direction `normalize(mix(KEY_DIR, normalize(toCentre), k))` and `k` to the fragment stage. The fragment stage uses that direction wherever it uses `KEY_DIR` today. No texture read is added.
- Fill and ambient: `mix(today's value, a raised value, k)`, starting at 0.34 for fill and 0.16 for ambient. With `k` at 0 (Heart Disease at the centre, or `?light=0`) the lighting is exactly today's.
- Floor: with the light on, the camera-facing centre of a near-side sphere keeps at least 40 percent of the brightness it has with the light off, and crater relief is still readable on it.
- The dimmed 21: both sphere shaders take `aDim` to the fragment stage and, after the haze and before the film's grade, apply `col = mix(col, fogColor, 0.6 * dim)` and `alpha *= 1.0 - 0.35 * dim`. The numbers may be tuned from the still: Heart Failure must read as stepped back and still be visible.
- Halos: `GlowSprites` fades each halo by the same haze its sphere gets, `opacity *= 1.0 - 0.85 * smoothstep(near, far, depth)`, reading `sceneRefs.haze` every frame.
- Ignition guard: read `.superpowers/sdd/2026-11-22-recut-relight-plan-1-speed/ignition-investigation.md`. Find the term in the ignite block that lets one antialiasing sample on Sepsis's edge overflow the half-float buffer, guard it (the base of every `pow` is never negative, no division by a value that can reach 0), and cap the final colour at 16.0 in each channel.

- [ ] **Step 1:** Write `tools/verify-look-light.mjs` first, and run it on port 5284 against the code as it stands, to see it fail where it should. It checks: (a) at film time 9.6, over 40 camera positions each moved a fraction of a pixel, the largest value read back from the scene buffer before bloom is under 64; (b) at home, with `uCentreLight` switched between 0 and 1 in the same session, Heart Disease's disc differs by a mean of under 1 in 255; (c) for the three nearest spheres at least 12 CSS px in radius, the 5 by 5 patch at the screen centre keeps 40 percent or more of its light-off brightness; (d) in the Mortality view Heart Failure's disc is between 35 and 60 percent of its Papers-view brightness and Breast Cancer's is within 10 percent of its own; (e) at home with the light on, over the spheres at least 4 CSS px in radius, the mean brightness at the centres of the farthest third (by view depth) is 70 percent or less of the nearest third's, which is the design's "far side clearly dimmer than the near side".
- [ ] **Step 2:** Implement. The script passes (a) to (e).
- [ ] **Step 3:** Stills on port 5284: `home` as `s2-light-on.png` and with `--query "light=0"` as `s2-light-off.png`; `deaths` and `select:breast-cancer`; `film:9.6` three times, all three showing the same ignition. Look at each next to its `pre-` still and report anything that reads worse (a sphere that went black, a far side that vanished, halos brighter than their spheres).
- [ ] **Step 4:** `npx vitest run --exclude '.superpowers/**'` passes. Phone stills `--mobile --at home` and `--mobile --at deaths` differ from `pre-mobile-home.png` and `pre-mobile-deaths.png` only by the 21 dimmed spheres in the second.

### Task 5: Rings

**Files:**
- Modify: `src/components/Rings.jsx` (replaces the stub)
- Create: `src/shaders/ring.vert.glsl`, `src/shaders/ring.frag.glsl`, `tools/verify-look-rings.mjs`

**Interfaces (Consumes):** `sceneRefs.nodeFrame`, `sceneRefs.haze`, `ringGroup`, `ringDashed` and `nR` (ring radius is `nR(papers)`). **Produces:** `sceneRefs.rings = { mesh }`.

**Requirements:**
- One `InstancedMesh` of 153 camera-facing quads, static attributes only (node index, ring radius, dashed or solid). Position, sphere radius, visibility, presence and dim come from the node texture in the vertex stage. No per-node script work per frame. The mesh is not drawn at all on frames where no ring is visible.
- Opacity is `ring * show * dim` times the line's own alpha, then the same haze as the spheres.
- Line: 1.5 CSS px wide at every zoom and pixel ratio, never under one device pixel, antialiased from screen-space derivatives. Start with colour `#e2e8f0` at alpha 0.6 for solid and 0.5 for dashed, 48 dashes around the ring at a 50 percent duty. Colour, width and dash pattern are yours to tune from the stills, within: readable over the dark stage and over its own sphere's face, and under 0.85 in every channel.
- Depth: the ring takes the depth of its own sphere's nearest point, so it is drawn in front of its own sphere and behind anything nearer. It is drawn after the spheres. With a disease selected (blur on) its ring is as sharp as its sphere: write depth for the pixels the line covers and discard the rest, or show another way that meets the check.
- Works on the phone tier.

- [ ] **Step 1:** Write `tools/verify-look-rings.mjs` and run it on port 5285 to see it fail. Checks: (a) Papers view at home: the ring mesh is not drawn and the draw-call count is the same as with the stub; (b) 3 s after choosing Mortality: exactly one more draw call; (c) Breast Cancer (sphere smaller than its ring): line pixels are found at the ring's radius at 8 angles around its centre; (d) Sepsis (sphere larger): line pixels are found on the sphere's face at the ring's radius at 8 angles; (e) Heart Failure (dashed): of 96 angles sampled at the ring's radius, between 30 and 70 percent hold line; (f) Depression: a ring and no visible sphere, and a pointer move to its centre sets the hovered disease to Depression; (g) with the Cancer category switched off, Breast Cancer's line is under 8 percent of its full contrast; (h) with the Time Machine open no line pixel is found for Breast Cancer, and after the exit it is back; (i) Mortality then Papers 100 ms apart: no line pixel for any of the five named diseases 3 s later; (j) with Sepsis selected in the Mortality view the line's width at half its peak is within 1.5 times its unselected width; (k) at `--dpr 1` and `--dpr 2` the line's width is the same in CSS px within half a pixel; (l) with `--mobile`, check (b) and (c) hold.
- [ ] **Step 2:** Implement until the script passes.
- [ ] **Step 3:** Stills on port 5285: `deaths`, `deaths-select:sepsis`, `deaths-select:breast-cancer`, `film:9.0` (the second beat, rings in), `--mobile --at deaths`. Look at them: rings must read as outlines of where each sphere was, not as orbits or targets. Report what you tuned and why.
- [ ] **Step 4:** `npx vitest run --exclude '.superpowers/**'` passes. `tools/verify-ring.mjs` (the supernova ring, a different thing) still passes.

### Task 6: Motes and embers

**Files:**
- Modify: `src/components/DataParticles.jsx` (replaces the stub)
- Create: `src/utils/particleLayout.js`, `tests/particleLayout.test.js`, `src/shaders/particle.vert.glsl`, `src/shaders/particle.frag.glsl`, `tools/verify-look-particles.mjs`

**Interfaces (Consumes):** `sceneRefs.nodeFrame`, `sceneRefs.haze`, `sceneRefs.load.level`, `sceneRefs.fx.desat`, `moteCount`, `emberCount`, `nR`, and `hashAt` from `src/utils/assembly.js` for repeatable random values.
**Produces:**
- `buildParticles(diseases) -> { count, half, motes, embers, node: Float32Array(count), kind: Float32Array(count), radius: Float32Array(count), seed: Float32Array(count * 4) }`. `kind` is 0 for a mote and 1 for an ember; `radius` is the disease's `nR(papers)`; the same list in gives the same arrays out. Order: the first `half` entries hold particles number 0, 2, 4 and so on of every disease and kind, the rest hold 1, 3, 5 and so on, so drawing the first `half` draws every second particle of every disease.
- `sceneRefs.particles = { points, total, half, drawn }`, with `drawn` updated every frame; it stays null on the phone tier.

**Requirements:**
- One `THREE.Points`, one draw call. Level 0 draws `count`, level 1 draws `half`, level 2 hides the object. On the phone tier the component builds nothing and returns null.
- Motes: each sits in a shell from 1.03 to 1.30 times its disease's ring radius and turns slowly about its own axis (a full turn in 60 to 140 s). Colour is the sphere's colour from the node texture, each channel capped at 0.85, drained by `fx.desat` with the same formula as section 8 of `plasma.frag.glsl`. Opacity is `show` times a base alpha, starting at 0.5. Visible in both views.
- Embers: each starts on its sphere's drawn surface and rises along a mix of the outward direction and world up, over a life of 2.5 to 4.5 s, travelling half the sphere's radius plus 2 units, fading in over the first tenth of its life and out over the rest, then repeating. Colour is the red rim's colour in `plasma.frag.glsl` (`vec3(1.0, 0.23, 0.08)`) times 0.8. Opacity is `deaths * show * dim`, and 0 while the opening film is running.
- Size: motes 1.6 CSS px and embers 2.0 CSS px at the home distance, scaled by distance, held between 1.0 and 3.5 CSS px, multiplied by the applied pixel ratio every frame the way `BackgroundParticles.jsx` does for its stars.
- Normal blending, depth tested against the spheres, the same haze as the spheres. With a disease selected (blur on) the motes around it are as sharp as it is.
- Reduced motion: the time fed to the shader is held at 0.
- Motion, size and brightness are yours to tune from the stills, within the meaning rules and "never bright enough to bloom".

- [ ] **Step 1:** Failing tests in `tests/particleLayout.test.js`, with every expectation computed from `data/diseases.json` by the rule: `motes` is the sum of `moteCount`, `embers` the sum of `emberCount`, `count` their sum; for Sepsis, Breast Cancer and Heart Failure the number of entries of each kind equals the rule's count; within the first `half` entries every disease has `ceil(n / 2)` of each kind; no ember belongs to a disease outside `GROUP.GLOBAL`; two builds of the same list are equal element for element.
- [ ] **Step 2:** Implement `buildParticles`; the tests pass.
- [ ] **Step 3:** Write `tools/verify-look-particles.mjs` and run it on port 5286 to see it fail. Checks: (a) `particles.total` equals the count recomputed in the page from the store's diseases; (b) at home, exactly one more draw call than with the stub; (c) `?level=1` draws `half`, `?level=2` draws 0 and adds no draw call, `--mobile` leaves `sceneRefs.particles` null; (d) Papers view: within 1.35 ring radii of Breast Cancer's centre and outside its sphere, the count of pixels brighter than the same region in a frame with the particles hidden is above 100, and for the Time Machine open it is under 5; (e) Mortality view: Sepsis has ember-coloured pixels above its sphere and Heart Failure and Depression have none; (f) during the film (film time 9.6) no ember-coloured pixel outside Sepsis's ignition; (g) with the Cancer category off, check (d) for Breast Cancer gives under 5; (h) with bloom forced on, `window.__scene.postfx.bloomPeak()` over 5 s of each view is no higher with the particles shown than with them hidden; (i) point size at `--dpr 1` and `--dpr 2` is the same in CSS px within half a pixel; (j) with reduced motion emulated, two frames 1 s apart are identical where only particles are; (k) with Breast Cancer selected (blur on), the count from check (d) around it is still above 100.
- [ ] **Step 4:** Implement the component and shaders until the script passes.
- [ ] **Step 5:** Stills on port 5286: `home`, `deaths`, `select:breast-cancer`, `deaths-select:sepsis`, `film:4.0`. Look at them: at home the motes must read as dust that belongs to each sphere and labels must stay readable; in the Mortality view Sepsis's embers must be the loudest thing after the spheres themselves. Report what you tuned and why.
- [ ] **Step 6:** `npx vitest run --exclude '.superpowers/**'` passes.

### Task 7: The legend key and the Methodology lines

**Files:**
- Create: `src/utils/legendKey.js`, `tests/legendKey.test.js`
- Modify: `src/components/ui/Legend.jsx`, `src/components/ui/MethodologyPanel.jsx`, `src/index.css` (append only), `tests/legendMethodology.test.js`, `tests/methodology.test.js`

**Interfaces (Consumes):** `perParticle(level)` from `lookState.js`; store fields `sizeMode`, `storyView`, `loadLevel`, `tmPhase`; `MAX_PAPERS`, `MAX_MORT`, `fmt`.
**Produces:** `legendKey({ view, level }) -> string[]`, where `view` is `'papers'`, `'deaths'` or `'tm'` and numbers are formatted with `toLocaleString('en-US')`:
- papers, level 0: `['Sphere = papers on record', '1 mote = 1,000 papers']`
- deaths, level 0: `['Sphere = deaths a year', 'Ring = papers on record', '1 ember = 10,000 deaths a year']`
- level 1: the same with `2,000` and `20,000`, computed from `perParticle(1)`; level 2: the mote and ember items are absent
- tm: `['Sphere = papers published that year']`

**Requirements:**
- Legend, desktop: the "Node size = ..." span becomes the key, its items joined by " · ". The view is `'tm'` while `tmPhase` is not `'idle'`, else `storyView` when set, else from `sizeMode`; the level is the store's `loadLevel`. Every item after the first sits in an inner span with class `legend-key-more`, hidden under 1280 px wide by a rule appended to `src/index.css`. The phone legend does not change.
- The legend bar's height does not change, with the rail down and with it up, at 1024, 1280 and 1440 wide, in both views. If the Mortality key grows the bar at 1280, the ember item leaves the legend at every width (the design's fallback) and stays in the panel. Report which happened.
- Methodology panel: a new block "Reading the picture" directly after "Size mapping", in the panel's existing text style, with these lines. The first three quoted lines are the design's and are verbatim:
  - "Dashed ring: no global death estimate."
  - "Ring with no sphere: no deaths attributed directly to this cause."
  - "Red rim: the lowest tenth by papers per death, among diseases with a death figure."
  - "Sphere: papers on record in the Papers view, deaths a year in the Mortality view."
  - "Ring: papers on record, at the size the sphere has in the Papers view. Rings show in the Mortality view."
  - Not on a phone: "1 mote = 1,000 papers. 1 ember = 10,000 deaths a year, for the diseases with a global death figure." with both numbers from `perParticle(loadLevel)`, and the line absent at level 2.
  - "Each scale is relative to its own largest value: rings against the most papers (about {fmt(MAX_PAPERS)}), spheres in the Mortality view against the most deaths (about {fmt(MAX_MORT)}). A sphere larger than its ring does not mean more deaths than papers."
- The existing "Size mapping" text and every other block stay as they are.

- [ ] **Step 1:** Failing tests in `tests/legendKey.test.js` for the eight cases above (three views at level 0, papers and deaths at levels 1 and 2, tm at level 2), with the level 1 numbers computed from `perParticle(1)`.
- [ ] **Step 2:** Extend `tests/legendMethodology.test.js`: the rendered desktop legend contains the papers key at `sizeMode: 'papers'`, the deaths key at `'mortality'`, the deaths key when `storyView` is `'deaths'` while `sizeMode` is `'papers'`, the tm key when `tmPhase` is `'scrub'`, and never the text "Node size"; the phone legend is unchanged; the existing five tests still hold. Extend `tests/methodology.test.js`: the panel's markup contains the three verbatim lines and the scale line with `fmt(MAX_PAPERS)` and `fmt(MAX_MORT)` computed in the test.
- [ ] **Step 3:** Before changing anything, on port 5287 record the legend bar's height at 1024 by 768, 1280 by 800 and 1440 by 900, rail down and rail up (`startTimeMachine(false)`), in both views. Then implement, and record the same twelve heights again. They must match.
- [ ] **Step 4:** Stills on port 5287: `home` and `deaths` at `--size 1280x800`, and the open Methodology panel scrolled to the new block. `npx vitest run --exclude '.superpowers/**'` passes.

---

## Stage gate (controller)

- [ ] Commit wave 2. Take `home`, `deaths`, `select:breast-cancer` and `deaths-select:sepsis` stills and look at them before any review. If the look has an obvious fault (motes too loud, a ring that cannot be read, a near side gone dark), send one tuning round to the task that owns it. Send the owner one progress sheet (home and the Mortality view, live beside new) without stopping.
- [ ] `npx vitest run --exclude '.superpowers/**'`, `npm run build` (report the entry file's size), every `tools/verify-*.mjs` one at a time, including `verify-look-light`, `verify-look-rings` and `verify-look-particles`, and `tools/scan-bloom.mjs --states` (the largest resting peak stays at or under 0.05).
- [ ] On an idle machine, alone: `tools/perf-standin.mjs` at the normal window and with `--standin`, capped and uncapped, each with `--select sepsis --deaths-seconds 12`. Then the stand-in again with `--query "links=1"`, and with `--query "dofres=0.5"`. Record all of it in `docs/perf/recut-relight.md` under "After stage 2", beside stage 1.
- [ ] If rest on the stand-in is under 70 fps with the look on, spend one investigation on the periodic slow frames stage 1 saw at rest (a third of frames at 12 to 21 ms) before proposing any cut.
- [ ] If a phase of the stand-in is under 60 fps at level 0, do not cut anything silently. The design's order of cuts is particles to half, then the film's pixel ratio down one step, then the animated surface off; rings stay. Put the numbers and the proposed cut to the owner.
- [ ] One whole-stage review by a fresh reviewer on the most capable model: correctness, the Review Focus list, the meaning rules, and anything a visitor could read wrongly. One fix round for what it confirms, then a scoped re-review.
- [ ] Put in front of the owner: sheets of home, the Mortality view with rings and embers, and one selected disease, each beside the same frame from the live site; the phone sheet and the reduced-motion still beside their references; the light on and off pair; the two links stills and the two blur stills with their numbers; the stand-in table with the look on; the calls from the top of this plan that are now visible. Stop for the owner's review before stage 3.

Not in this plan: the film recut and embers in the film (stage 3), self-playing stories and the 2020 detonation (stage 4), the capped-display rule, context loss and the real M1 run (stage 5).
