# Fly to the edge v2 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A second, faster, more cinematic version of the "Fly to the edge" story, on its own home button labelled v2, with version 1 untouched.

**Architecture:** Version 2 is a third script in the one story engine (`createMinuteEngine` in `src/components/MinuteStory.jsx`), kind `'edge2'`. It reuses version 1's stops, seats and flight paths (`edgeStops`, `edgePlanSteps`, `edgeLabelPlan`) with its own shorter timeline, and writes one channel object, `sceneRefs.cine`, each field a pure function of the story clock. Effect components in `src/components/cine/` and `src/components/ui/` only read that object.

**Tech Stack:** React 18.3, @react-three/fiber 8, three 0.183, zustand, Vite 6, vitest 3 (`npx vitest run --exclude '.superpowers/**'`), puppeteer-core with the installed Google Chrome, Node 22.

**Spec:** `docs/superpowers/specs/2026-11-29-fly-to-the-edge-v2-design.md`

## Global Constraints

- Local only. Never push, deploy or open a pull request. Commit to `feat/recut-relight` only.
- No AI or tool attribution anywhere: no Co-Authored-By trailer, no mention in commits, comments or docs.
- Copy rules for anything a visitor reads and for comments and docs: no em dashes, no section-sign symbol, spell "practice", say "sphere" never "ball", state comparisons with named groups and numbers.
- Never: film grain or speckle, gradient text, a coloured stripe on one edge of a card. Sound stays off.
- Version 1 (`kind 'edge'`), "One minute", the opening film and the short stories must behave exactly as before: `tests/edgeStory.test.js` and every existing test pass unchanged except where a task below names the change.
- Every number a visitor sees comes from the data through `src/utils/captions.js` (`fmtFull`, `fmtWord`) and `src/content/plainWords.js`; no figure is typed into a string.
- Colours on screen never cross the bloom threshold (luminance 1.0 in `PostFX.jsx`): additive effect colours stay under 1.0 per channel after opacity.
- The frame loop does not allocate: no new arrays, objects or closures per frame in `useFrame` or in `edge2Cine`.
- The first built file stays under 921,000 bytes (`npm run build`; today 653,512).
- Shell: start every command with `cd /Users/darwin/Documents/Claude/medgalaxy-next`. In zsh quote globs. No foreground `sleep`. Never start or stop the server on port 5280 and never run `npm run build` while another task may be checking pictures (use the tools' own dev server: `node tools/with-server.mjs --port <your port> -- <script>`).
- Commit only the files your task names, by explicit path (`git add <paths>`). If `git commit` reports the index is locked, wait a moment and try again. A failing test in a file your task does not own is not yours to fix: report it.

## Review Focus

1. Leaving in mid flight (Escape, Space past the last act, a hand on the camera, a sphere click, unmount): the field of view, the bank and every `sceneRefs.cine` field are back at rest. Tests: Task 1 engine tests; Task 5 browser checks.
2. Reduced motion: `warp`, `roll`, `fovAdd`, `push`, `shockI`, `land` stay at rest and `wave` stays -1 for the whole play. Tests: Task 1.
3. A data set that leaves stops out (1, 2 or 3 diseases, or no disease with a worldwide death figure): `edge2Timeline` and `edge2Cine` return finite values and never throw. Tests: Task 1.
4. A held or jumped clock (the harness's seek, Space): every channel at time t is the same however t was reached, so no component may keep its own running state. Tests: Task 1 (pure), Tasks 2 to 4 (components derive everything from `cine.t` and `cineData`).
5. A window resized or turned during the story: bars, counters, streaks and rings follow the new shape. Tests: Task 5.

---

### Task 1: The v2 timeline, channels, engine script, camera moves, and the home button

**Files:**
- Create: `src/utils/edgeStory2.js`, `tests/edgeStory2.test.js`, `tests/edge2Engine.test.js`
- Create (stubs that render nothing, each `export default function X() { return null; }` with a one-line comment saying what it will draw): `src/components/cine/WarpStreaks.jsx`, `src/components/cine/ArrivalShock.jsx`, `src/components/cine/OrbitRings.jsx`, `src/components/cine/RouteLine.jsx`, `src/components/cine/WaveFront.jsx`, `src/components/ui/CineBars.jsx`, `src/components/ui/CineHud.jsx`
- Modify: `src/sceneRefs.js`, `src/minuteStore.js`, `src/components/MinuteStory.jsx`, `src/components/CameraRig.jsx` (only if the bank or field of view must be applied there), `src/components/ui/HomeBand.jsx`, `src/components/ui/StoryClock.jsx` (its comment), `src/components/HtmlOverlay.jsx` and the file that mounts `<MinuteStory />` (mount the stubs), `tests/homeBand.test.js`, `tools/verify-edge.mjs` (its home check: three primary buttons)

**Interfaces:**
- Consumes: `edgeStops`, `edgeRanking`, `edgeCues`, `edgeLabelPlan`, `ordinal` (`src/utils/edgeStory.js`); `paced`, `PROLOGUE` (`src/utils/minuteStory.js`); `readMs`; `plainName`, `plainSource`; `fmtFull`, `fmtWord`; `edgePlanSteps`, `edgePlan`, `lookCaptions` and the engine in `MinuteStory.jsx`.
- Produces (later tasks rely on these exact names):
  - `export const EDGE2` (seconds): `LINE0 0.3, OPEN 0.9, TRAVEL_IN 2.6, HOLD_MIN 3.2, LEG 2.2, GAP 0.2, LOOK_TRAVEL 2.6, SIZE_IN 0.6, MORPH_AFTER 0.3, MORPH_DUR 2.6, PULL_AFTER 1.2, PULL 3.0, UNMORPH0 0.6, UNMORPH1 1.6, TAIL 0.6`, and the shape constants `ROLL_DEG 10, ROLL_LOOK_DEG 14, FOV_LAUNCH 14, FOV_LEG 8, FOV_PULL 10, PUSH_FRAC 0.06, PUSH_OUT 0.5, SHOCK 0.9, LAND 0.5, WAVE_WIDTH 0.18`.
  - `export const EDGE2_WORDS` with the fixed sentences of the spec's Words table (keys `centre`, `edge`, `deaths`, `deathsData`, `distance`, `noSphere`).
  - `edge2Timeline(diseases, stops) -> { captions, T }`: the same shapes as `edgeTimeline` (`T.open1, seats[], outs[], legs[], look0, lookSeat, morph0, morph1, pull0, pull1, unmorph0, unmorph1, end, acts`). Captions per the spec's Words table, built with `paced`. `pull0 = max(distance.t + PULL_AFTER, morph1)`; `end = max(pull1 + TAIL, distance.end + GAP)`.
  - `edge2Fx(t, o, T, base, reduced) -> o`: the contract of `edgeFx` (`desat 0, glowSuppress 0, ember 1, morph`), with `morph` rising linearly 0 to 1 from `morph0` to `morph1` (the wave shapes each sphere's own timing, Task 4) and returning during the flight home as `edgeFx` does.
  - `export const CINE_REST` (the rest values of the spec's Channels table) and `edge2Cine(t, out, T, data, reduced) -> out` writing every field of that table except `on`. Shapes: `warp` a bell over each flight (launch, legs, the pull out to the look back, the flight home), 0 at every seat; `roll` `sin(pi p)` over each flight, alternating sign leg to leg, 0 at both ends; `fovAdd` peaking early in a flight and exactly 0 from 85 percent of the flight on; `push` rising over a close hold and easing to 0 within `PUSH_OUT` after it; `bars` in over the first 0.6 s and out over the last 1.0 s; `hud` in as stop 1 arrives, out over 0.6 s from `look0`; `rank` whole at holds and eased between the stops' ranks on legs, `papers` the count of the disease at `round(rank)`; `land` 1 at each seat decaying over `LAND`; `rings` in as the first leg starts, out over the first 1.2 s of the flight home, `ringRank = rank` (and `n` from the last seat on); `shockI`/`shockK` for `SHOCK` seconds from each seat; `route` 0 to 1 from `lookSeat - 0.4` to `lookSeat + 1.4`, out with the rings; `wave` 0 to 1 from `morph0` to `morph1`, 1 until `unmorph0`, then -1.
  - `edge2Data(diseases, stops, T) -> { stops, n, rankOrder, ringRanks, ringTimes, T }`: `rankOrder` = `edgeRanking(diseases)` as an Int16Array; `ringRanks` = every stop's rank and every 10th rank, sorted, unique; `ringTimes[k]` = the story time at which `rank(t)` first reaches `ringRanks[k]`.
  - `edge2WaveProgress(wave, share) -> 0..1`: a sphere at `share` (its distance from the centre over the rim's) is at this morph progress when the front is at `wave`: -1 for `wave < 0` (no wave); else `smooth01((wave * (1 + WAVE_WIDTH) - share) / WAVE_WIDTH)`, so `wave 1` gives 1 for every share in 0..1.
  - `sceneRefs.cine` (a copy of `CINE_REST`), `sceneRefs.cineData` (null at rest), `export function settleCine()` in `src/utils/edgeStory2.js` or `sceneRefs.js` that puts both at rest.
  - Store: `useMinute.getState().start('edge2')` is accepted; `kind` is `'edge2'` while it plays.
  - Home: `homeBandCopy().edge2 = { label: 'Fly to the edge v2', line: 'The same flight, faster, with effects' }`; a third `.home-band-primary` button with `data-mg-start="edge2"`; `export const playEdge2`.
  - Harness: `window.__minute.seek(t, frames, 'edge2')` works; `window.__minute.state()` during a v2 play carries `times` and `stops` as version 1's does, `kind: 'edge2'`, and `cine` (a plain copy of `sceneRefs.cine`).

- [ ] **Step 1: Write the failing pure tests** in `tests/edgeStory2.test.js` on the real data (`data/diseases.json`), mirroring how `tests/edgeStory.test.js` loads it:
  - `edge2Timeline`: `T.end` is between 36 and 47; `T` has every field `edgeTimeline`'s has, all finite, in order (`open1 < seats[0] < outs[0] <= legs[1] < seats[1] ...  < look0 < lookSeat <= morph0 < morph1 <= pull0 < pull1 <= end`); `acts` equals `[0, ...legs, look0, pull0]`.
  - The reading rule: for every caption, each line stays up at least `readMs(line) / 1000` before the next line or the caption's end, and no two captions overlap.
  - No caption text contains an em dash or the word "ball"; every numeral in a caption equals the data's figure formatted by `fmtFull` or `fmtWord`.
  - `edge2Cine` at 400 evenly spaced times: at every seat time `warp`, `roll` and `fovAdd` are 0 (to 1e-9); `rank` equals the stop's rank exactly during each hold and never decreases before `look0`; `papers` equals `diseases[rankOrder[round(rank) - 1]].papers`; every field is finite and inside its range; at `t <= 0` and `t >= T.end` every field equals `CINE_REST`.
  - Reduced: `warp, roll, fovAdd, push, land` are 0, `shockI` is -1 and `wave` is -1 at all 400 times.
  - `edge2Data`: `ringTimes` are finite, non-decreasing, and `rank(ringTimes[k])` is `ringRanks[k]` within 0.5.
  - `edge2WaveProgress`: -1 for `wave -1`; 0 at `(0, 0.5)`; 1 at `(1, share)` for shares 0, 0.5 and 1; never decreasing in `wave`.
  - Small data sets (the first 1, 2 and 3 diseases, and a set where no disease has a worldwide death figure): nothing throws and every value is finite.
- [ ] **Step 2: Run** `npx vitest run tests/edgeStory2.test.js --exclude '.superpowers/**'`. Expected: FAIL, module not found.
- [ ] **Step 3: Implement `src/utils/edgeStory2.js`** to the interfaces above. Plain numbers and no closures inside `edge2Cine`.
- [ ] **Step 4: Run the same command.** Expected: PASS.
- [ ] **Step 5: Write the failing engine tests** in `tests/edge2Engine.test.js`, driving `createMinuteEngine` on a fake clock the way the existing engine tests do (find them with `grep -ln createMinuteEngine tests`):
  - A v2 play from begin to end: `sceneRefs.cine.on` is true while it runs; at the end `sceneRefs.cine` deep-equals `CINE_REST`, `sceneRefs.cineData` is null, and the store is no longer active.
  - A stop in mid flight (`useMinute.getState().stop()` at a time inside the second leg, then frames until the engine is idle): the same rest. A `claim()` in mid flight: at rest on that very call.
  - With `env.reduced` true, `warp, roll, fovAdd, push` stay 0 on every frame of a whole play.
  - Version 1 untouched: a `'edge'` play never sets `sceneRefs.cine.on`, and its `state().times` equals `edgeTimeline`'s `T` as before.
  - The pose written during a close hold is closer to its target than the plan's own pose by `PUSH_FRAC * push` of that distance (to 1e-6), and equals the plan's pose at every seat instant and from `PUSH_OUT` after each hold.
- [ ] **Step 6: Run** `npx vitest run tests/edge2Engine.test.js --exclude '.superpowers/**'`. Expected: FAIL.
- [ ] **Step 7: Add the script to the engine.** In `MinuteStory.jsx` add `edge2Script` beside `edgeScript` (same `field`, `nearCam`, plan building through `edgePlanSteps`/`edgePlan`, `reducedPose`, `reducedDip`; its own `setup` using `edge2Timeline`, `edge2Data`, `edgeLabelPlan`; `fx` using `edge2Fx`; `channels` writing `sceneRefs.cine` through `edge2Cine`), register it in `SCRIPTS`, and make every place that names `edgeScript` directly (`finishPlan`, `state`, the harness seek) work for both edge scripts. The camera frame band keeps the counter block clear the way it keeps the clock clear for "One minute". Apply `push` to the pose before it is written. During the glide home after a stop, ease the cine fields to rest with the grade (`stepRelease`); put them at rest in `settleMinute` so every exit path, and unmount, is covered. Accept `'edge2'` in `minuteStore.start`.
- [ ] **Step 8: Apply the bank and the field of view.** While `sceneRefs.cine.on`, the camera that is drawn is banked by `cine.roll` about its view axis and its field of view is the resting value plus `cine.fovAdd`. The camera's `up` vector is never changed. The resting field of view is read when a play begins and put back exactly on every exit. The bank must be in place before anything in the same frame projects through the camera (the sphere labels, the card tracker) and must survive the controls' own update; find where `sceneRefs.cameraPose` is written and the order of the `useFrame` callbacks, and say in your report where you applied it and why that order holds.
- [ ] **Step 9: Run** `npx vitest run tests/edge2Engine.test.js tests/edgeStory2.test.js --exclude '.superpowers/**'`. Expected: PASS.
- [ ] **Step 10: The home button, with its tests first.** In `tests/homeBand.test.js` change the expectations to three primary buttons in the order minute, edge, edge2 with the copy above (keep the existing "no tour" expectations), run it to see it fail, then add the button in `HomeBand.jsx`. On a phone the three must all stay readable; choose the layout (for example the third on its own row) and keep `--home-band-top` correct. Update the home check in `tools/verify-edge.mjs` to expect the three buttons.
- [ ] **Step 11: Mount the seven stubs** (the five in `src/components/cine/` inside the canvas next to `<MinuteStory />`, the two in `src/components/ui/` in `HtmlOverlay.jsx` next to `<OvertureCaption />`).
- [ ] **Step 12: Run the whole suite and the build.** `npx vitest run --exclude '.superpowers/**'` (expected: every test passes; 1,733 before this task plus yours) and `npm run build` (expected: first file under 921,000 bytes). This task runs alone, so the build is allowed here.
- [ ] **Step 13: See it move.** Write a short script in your scratch directory (pattern: `tools/shot.mjs` or any `tools/verify-*.mjs`; load `puppeteer-core` with `createRequire(process.cwd() + '/')`, Chrome at `/Applications/Google Chrome.app/Contents/MacOS/Google Chrome`, flags `--use-gl=angle`, set `localStorage['medgalaxy.opening.seen'] = '1'` before load, wait for `window._store.getState().overtureDone`) and run it with `node tools/with-server.mjs --port 5331 -- <script>`: press the v2 button, then with `window.__minute.seek(t, 12, 'edge2')` save stills at the middle of the launch, the first seat, the middle of leg 2, the last seat, the look back after the wave, and 1 s after the end, into `docs/verify/recut/edge2/task1-*.png` (git-ignored). Read `state().cine` at each, and after the end confirm `window.__scene.camera.fov` equals its value before the play and the camera's world up is its unbanked up. Report the numbers and the file names.
- [ ] **Step 14: Commit** the files of this task by path: `git commit -m "Fly to the edge v2: its timeline, channels, camera moves and home button"`.

---

### Task 2: Star streaks and the arrival shockwave

**Files:**
- Modify: `src/components/cine/WarpStreaks.jsx`, `src/components/cine/ArrivalShock.jsx` (replace the stubs)
- Create: `src/utils/cineFlight.js` (pure helpers), `tests/cineFlight.test.js`
- Port for pictures: 5332

**Interfaces:**
- Consumes: `sceneRefs.cine` (`on, t, warp, shockI, shockK`), `sceneRefs.cineData`, `sceneRefs.camera`, the store's `curPos` and `diseases`, `nR` from `src/utils/helpers.js`, the phone tier flag the other scene components use (`TIER`).
- Produces: nothing other tasks read.

- [ ] **Step 1: Write failing tests** in `tests/cineFlight.test.js` for the pure helpers you define in `cineFlight.js`: `streakCount(tier)` (at most 1,400 on a computer, at most 450 on the phone tier); `streakAlpha(warp)` is 0 at 0, rises with warp and never exceeds a peak you set under 0.6; `streakLength(warp, speed)` is 0 at warp 0 and capped; `shockRadius(k, r)` grows from `r` to about `3.2 r` as k goes 0 to 1; `shockAlpha(0)` is its peak and `shockAlpha(1)` is 0. Also source checks: both component files contain no `Math.random` inside `useFrame`, and no `new ` inside `useFrame`.
- [ ] **Step 2: Run** `npx vitest run tests/cineFlight.test.js --exclude '.superpowers/**'`. Expected: FAIL.
- [ ] **Step 3: Implement.** `WarpStreaks`: one draw call (line segments or stretched points in a shader), streaks filling a volume that travels with the camera, each drawn along the camera's motion with length and brightness from `cine.warp` and the camera's speed, a cool white, additive, under the bloom threshold, invisible and skipped when `warp` is 0. Positions are seeded once (a fixed seed), not per frame. `ArrivalShock`: one thin ring that leaves the rim of the sphere `cine.shockI` and grows to about 3.2 radii while fading, facing the camera, in the disease's category colour lightened, driven only by `cine.shockK`; nothing drawn when `shockI` is -1. Read the sphere's radius the way the scene draws it during the story.
- [ ] **Step 4: Run the test file.** Expected: PASS.
- [ ] **Step 5: See it.** With a scratch script on port 5332 (pattern and waits as in Task 1 step 13), hold the story at the middle of the launch, the middle of leg 2, and 0.2 s after the second seat; save `docs/verify/recut/edge2/task2-*.png`; read the stills and confirm streaks are visible in flight, absent at a seat, and the ring is on the right sphere. Also confirm in a still of home after the story that nothing of these two remains.
- [ ] **Step 6: Commit** these four files by path: `git commit -m "Fly to the edge v2: star streaks in flight and a shockwave on arrival"`.

---

### Task 3: Cinema bars and the counter block

**Files:**
- Modify: `src/components/ui/CineBars.jsx`, `src/components/ui/CineHud.jsx` (replace the stubs)
- Create: `src/utils/cineHud.js` (pure helpers), `tests/cineHud.test.js`
- Port for pictures: 5333

**Interfaces:**
- Consumes: `sceneRefs.cine` (`on, bars, hud, rank, papers, land`), `sceneRefs.cineData` (`n`), `ordinal` from `src/utils/edgeStory.js`, `fmtFull` from `src/utils/captions.js`, `isMob` from `src/utils/helpers.js`, `useMinute` (`active`, `kind`).
- Produces: nothing other tasks read.

- [ ] **Step 1: Write failing tests** in `tests/cineHud.test.js`: `hudRank(rank, n)` gives `{ big: '7th', small: 'most studied of 153' }` for (7, 153) and `{ big: '1st', ... }` for (1.2, 153) (it rounds); `hudPapers(803)` is `'803 research papers'` and `hudPapers(1)` is `'1 research paper'`; `barHeight(vh, mob)` is about 7 percent of the height on a computer and about 4.5 percent on a phone, whole pixels; the two component sources write styles through refs in a frame loop and do not call `setState` per frame (source checks: no `useState` setter inside the loop), and contain no gradient on text and no `border-left`/`borderLeft` stripe.
- [ ] **Step 2: Run** `npx vitest run tests/cineHud.test.js --exclude '.superpowers/**'`. Expected: FAIL.
- [ ] **Step 3: Implement.** Both components mount only while a v2 story is active or its channels are still easing out, and drive their elements from `sceneRefs.cine` in one `requestAnimationFrame` loop each (direct style and text writes, text only when it changed). `CineBars`: two black bars sliding in from the top and bottom edges by `bars`, under the caption, the skip control and the counter block, over the canvas; they never take pointer events. `CineHud`: a block with the rank in large IBM Plex Mono numerals (`7th`), under it `most studied of 153` and the research paper line, tabular figures so the width does not jitter while it spins; a small scale punch from `land`; opacity `hud`. On a computer it sits at the top left under the top bar; on a phone it is centred under the top bar. It must not overlap the caption or the skip control at 1440x900, 1280x720, 390x844 and 360x640. It is `aria-hidden` (the captions and labels carry the words).
- [ ] **Step 4: Run the test file.** Expected: PASS.
- [ ] **Step 5: See it.** With a scratch script on port 5333, at 1440x900 and 390x844 (phone user agent and touch, as `tools/verify-edge.mjs --mobile` sets them), hold the story at the first seat, the middle of leg 3 and the last seat; save `docs/verify/recut/edge2/task3-*.png`; measure and report the boxes of the bars, the counter block, the caption and the skip control, and that none overlap.
- [ ] **Step 6: Commit** these four files by path: `git commit -m "Fly to the edge v2: cinema bars and the rank and papers counters"`.

---

### Task 4: Orbit rings, the route line, and the deaths wave

**Files:**
- Modify: `src/components/cine/OrbitRings.jsx`, `src/components/cine/RouteLine.jsx`, `src/components/cine/WaveFront.jsx` (replace the stubs), `src/components/DiseaseNodes.jsx`, and any other file that works out a sphere's drawn radius during a size change (find every user of `morphRadiusAt`, `staggeredEase` and `morphOverride`)
- Create: `src/utils/cineMap.js` (pure helpers), `tests/cineMap.test.js`
- Port for pictures: 5334

**Interfaces:**
- Consumes: `sceneRefs.cine` (`on, t, rings, ringRank, route, wave`), `sceneRefs.cineData` (`stops, n, rankOrder, ringRanks, ringTimes`), `edge2WaveProgress` and `EDGE2` from `src/utils/edgeStory2.js`, the store's `catPos`, `curPos`, `diseases`.
- Produces: nothing other tasks read.

- [ ] **Step 1: Write failing tests** in `tests/cineMap.test.js`: `ringPlane(edgePos)` returns an orthonormal pair spanning a plane through the centre that contains the direction to the edge stop and is as close to level as that allows; `ringRadius(rank, rankOrder, catPos)` is that disease's distance from the centre; `ringGlow(t, crossedAt)` is 0 before the crossing, its peak at it, and settles to a resting glow within 0.6 s; `routePoints(stops, catPos)` starts at the first stop and ends at the last, through each stop in order; `routeDrawn(route, total)` is 0 at 0 and `total` at 1; and the size rule: with `wave` -1 the radius of every sphere at morph progress m equals today's `morphRadiusAt` (same numbers, to 1e-9), with `wave` in 0..1 a sphere's radius is `morphRadiusAt` taken at `edge2WaveProgress(wave, share)` with no lag, so at `wave 1` every sphere is exactly at its deaths radius, and a sphere nearer the centre is never behind one further out.
- [ ] **Step 2: Run** `npx vitest run tests/cineMap.test.js --exclude '.superpowers/**'`. Expected: FAIL.
- [ ] **Step 3: Implement.** `OrbitRings`: thin circles about the map's centre at the distances of `ringRanks`, all in `ringPlane`, one draw call, resting faint, each flashing as `ringRank` passes it (its glow from `cine.t - ringTimes[k]`, so a held or jumped clock shows the right state), layer opacity `rings`. `RouteLine`: one line from the first stop to the last through the stops, drawn on from the centre by `route`, with a small tick at each stop. `WaveFront`: one thin circle in `ringPlane` whose radius is `wave` times the rim's distance, visible only while `wave` is between 0 and 1. The size wave: while `cine.wave >= 0`, every place that draws something at a sphere's size (the sphere, its halo, its label offset, picking) takes that sphere's radius from the wave rule above, so they stay in step; with `wave` -1 nothing changes for anyone.
- [ ] **Step 4: Run** `npx vitest run tests/cineMap.test.js tests/edgeStory.test.js --exclude '.superpowers/**'` and every test file that covers the size change (find them with `grep -ln "morphRadiusAt\|staggeredEase" tests`). Expected: PASS.
- [ ] **Step 5: See it.** With a scratch script on port 5334, hold the story at the middle of leg 2, the last seat, and at four times across the wave (`morph0 + 0.2, + 1.0, + 1.8`, and `morph1 + 0.3`), then 1 s after the end; save `docs/verify/recut/edge2/task4-*.png`; confirm in the stills that the rings read as orbits, the route runs centre to rim, the wave moves outward with the sizes changing behind it, and nothing remains after the end. Read back from the page that at `morph1 + 0.3` every sphere's drawn radius is its deaths radius, and that after the end every radius is its papers radius.
- [ ] **Step 6: Commit** the files of this task by path: `git commit -m "Fly to the edge v2: orbit rings, the route line and the deaths wave"`.

---

### Task 5: The check script, the exits, the phone and reduced motion

**Files:**
- Create: `tools/verify-edge2.mjs`
- Modify: `tools/record-story.mjs` (let it record kind `edge2`), and any v2 file from Tasks 1 to 4 that a check shows to be wrong

**Interfaces:**
- Consumes: `window.__minute` (`seek`, `resume`, `state`), `window._store`, `window.__scene`, the home button `[data-mg-start="edge2"]`, everything Tasks 1 to 4 built.
- Produces: `node tools/with-server.mjs --port 5335 -- tools/verify-edge2.mjs [--mobile]` exits 0 when every check passes and prints one line per check.

- [ ] **Step 1: Write `tools/verify-edge2.mjs`** in the style of `tools/verify-edge.mjs` (read it first; reuse its helpers by copying what you need, do not change that file). Checks, each at 1440x900 and with `--mobile` at 390x844: (a) home shows three primary buttons, minute, edge, edge2, none clipped or overlapping; (b) pressing v2 starts kind `edge2`, and a whole play at real speed ends at home within `T.end + 3` s with no page error and no console error; (c) at every seat the subject sphere is on screen, named, and clear of the bars, the counter block and the caption; (d) every caption line is on screen at least its reading time; (e) the counter shows each stop's rank and research paper count exactly at its hold, and the rank never goes down before the look back; (f) the measured bank (the camera's drawn up against its unbanked up, read in a `requestAnimationFrame` after the scene's frame) is at least 4 degrees somewhere in each leg and under 0.3 degrees at every seat; the field of view is above rest in flight and at rest at every seat; (g) streaks are drawn in flight and not at a seat; (h) after the wave every sphere's drawn radius is its deaths radius, and after the end its papers radius; (i) exits: Escape in mid leg, Space pressed through every act to past the end, a drag on the canvas in mid flight, and a click that selects a sphere: after each, once home is at rest, `sceneRefs.cine` equals its rest, the field of view equals its resting value, the bank is 0, the bars and counter block are gone, and the home band is back; (j) a window resize in mid story (1440x900 to 1100x700) leaves the bars and counter block fitting the new window; (k) with `prefers-reduced-motion: reduce` emulated, a whole play has `warp`, `roll`, `fovAdd`, `push` at 0 on every sampled frame and still ends at home; (l) version 1 still plays: press "Fly to the edge", `kind` is `edge`, `sceneRefs.cine.on` stays false; (m) the average frame time over the v2 play is reported next to version 1's over its play (a report line, not a pass or fail).
- [ ] **Step 2: Run it** on a computer size and with `--mobile` (two runs, port 5335). Fix what fails in the v2 files, with a test for each fix where a unit test can hold it. Run again until both runs exit 0.
- [ ] **Step 3: Version 1's own checks.** Run `node tools/with-server.mjs --port 5335 -- tools/verify-edge.mjs` and the same with `--mobile` (about 7 minutes each; run them in the background and wait for them). Expected: the same results as before this plan (51 of 51 and 25 of 25).
- [ ] **Step 4: Record it.** Make `tools/record-story.mjs` accept kind `edge2` and record one play at 1440x900 to `docs/verify/recut/edge2/edge2-desktop.mp4` (git-ignored). Report the file's length in seconds.
- [ ] **Step 5: The whole suite and the build.** `npx vitest run --exclude '.superpowers/**'` and `npm run build`. Expected: all pass; first file under 921,000 bytes.
- [ ] **Step 6: Commit** by path: `git commit -m "Fly to the edge v2: its check script, and what the checks found"`.
