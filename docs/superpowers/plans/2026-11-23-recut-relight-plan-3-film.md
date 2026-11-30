# Recut and Relight, Plan 3: the film

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Stage 3 of the design: the opening becomes one film of at most 25 seconds that ends at home. The comet fly-in plays behind the title before the click, the camera travels to Sepsis and holds still while it ignites and pulses, the film no longer starts the Time Machine, and a returning visitor goes straight to home.

**Architecture:** Two new store flags split what one flag did: `introStarted` now means "the fly-in has begun" and is set by the scene itself once it is ready, and `filmStarted` means "the visitor clicked the title". The film stays the null-rendering state machine in `OvertureSequence.jsx`, on the same three beats, with new times from one pure module (`filmTimeline.js`). The camera's trip to Sepsis and back is a curve computed at run time from the data by a second pure module (`filmCamera.js`) and written to the camera every frame as a function of the film clock, so a seek lands on the same frame as playback. Whether the film plays at all is decided once at load from local storage and `?film=1`.

**Tech Stack:** React 18, @react-three/fiber 8, three 0.183 (WebGL2 only), @react-three/postprocessing 2 (postprocessing 6.38), gsap, zustand 5, Vite 6, vitest 3, puppeteer-core 24, ffmpeg (already on this Mac, for the review recordings only).

**Spec:** `docs/superpowers/specs/2026-11-22-recut-and-relight-design.md`, sections 5.3, 5.6, 5.7 and 6. Stage 1 and 2 results: `docs/perf/recut-relight.md`. How the opening works today, file by file: `.superpowers/sdd/2026-11-22-recut-relight-plan-2-look/scratch/stage3-recon.md` (read the sections your task names). Stages 4 and 5 get their own plans after the owner's review of this stage.

The owner asked for this plan to be built without waiting for a review of the plan itself (2026-11-23), local only.

## Calls made in this plan

The design leaves these open. Each can be changed at the owner's review of the stage.

1. Behind the title the field keeps the look today's fly-in has: drained of colour on the dark assembly ground. Colour arrives in the first second after the click, as it does today when the film begins.
2. After the fly-in lands, "the field then turns slowly" is a slow sway of the camera, at most 8 degrees either side of the fly-in's end seat with a 48 second period, not a full orbit. A full orbit would start the film from an arbitrary side of the field.
3. The camera travels through the field to a seat on the near side of Sepsis and looks outward, so Sepsis is alone against the dark when it ignites. The other choice, swinging around to see the field behind Sepsis, needs a 160 degree swing in 4 seconds.
4. Times inside the design's four rows: colour drains 5.0 to 6.2, spheres resize 6.2 to 9.4, the camera travels 6.8 to 10.6 and is still from 10.6, the Sepsis line and the ignition arrive at 11.0, the "every 3 seconds" line and the first pulse at 14.0, the release starts at 20.0, the film ends at 25.0.
5. "The ignition lands on it alone" is read literally: in the film no other sphere takes any ignition colour.
6. The pulse is a brightness pulse of the ignited sphere, no size change, so Sepsis keeps its share of the frame. Its interval is the seconds in a year divided by Sepsis's yearly deaths (2.87 s today), so the hold shows three pulses.
7. Embers stay out of the film. In the hold the ignition is the only light.
8. Skipping: a skip before the camera has left the wide view shows the thesis from the wide seat, as today. A skip once the camera is travelling finishes the trip in 1.2 seconds and shows the thesis there. A skip after the Sepsis line has been on screen for 2.35 seconds goes straight to the release. Inputs in the first 0.6 seconds after the title click are not skips, so a double click on the title does not shorten the film.
9. Reduced motion: three held frames (the wide view, the Sepsis close-up, home) joined by 300 ms dips through the stage colour. The camera never travels. A reduced-motion visitor's home is now the same home seat everyone else has.
10. Captions lose the box and sit on a soft shade across the bottom of the frame that has no edge. The shade counts as part of the frame behind the words when contrast is measured.
11. Title contrast is measured at the dimmest point of the "Click anywhere to begin" pulse. That line's colour or the depth of its pulse is raised as far as the measure needs.
12. "Replay the opening" sits in the legend bar at every width where the bar keeps its present height, and always in the Methodology panel, which is where a phone finds it.
13. The design's "instant title in `index.html`" is the page's first paint before the app loads (the brand mark and "loading the galaxy..."). A returning visitor does not see it: they see the dark stage, then home.
14. The film is recorded as seen when it ends, skipped or not. Leaving from the title screen does not count.
15. Enter or Space on the title also begins, for keyboard users.
16. A harness-only flag, `?hold=1`, keeps the fly-in waiting so checks can step through it.
17. Not in this plan: the Time Machine button and the story changes (stage 4), the run on a real M1 (stage 5).

## Global Constraints

- Local only. Never push, never deploy, never preview-deploy. The branch `feat/recut-relight` has no upstream.
- Implementers do not run `git add`, `git commit`, `git stash` or any branch or worktree command. The controller commits each finished task.
- No tool or model attribution in code, comments, commit messages or docs.
- No new dependencies. Nothing in `data/`, `src/MedGalaxy.jsx` or `src/audio/` changes. Sound stays off; every existing `playSound` call site stays (a test counts them).
- Copy rules for any text a person reads: the design's strings verbatim where this plan quotes them, no em dashes, no section-sign symbol, "practice" with a c, IBM Plex Mono only, no gradient text, no film grain, no card with a colored stripe on one edge.
- The film's words, exactly: "Where the world's attention goes." with the data line "N diseases, sized by research papers on record."; "But this is who actually dies."; "Sepsis kills 11 million people a year." (name and number from the data) with the papers-to-deaths counter; "That is one person every 3 seconds." (the 3 from the data); "Explore the gap."
- No number on screen that is not computed from the data or the constants at run time. Tests never pin today's data totals as typed-in numbers: `data/diseases.json` is refreshed weekly, so a test computes its expectation from the same file by the same rule.
- The film is at most 25.0 seconds from the title click to `overtureDone`. No more than two sentence lines and one data line are on screen at once.
- The camera is still when the ignition lands and stays still through the hold: no breathing, no parallax, no drift, no rotation between film time 10.6 and 20.0.
- Bloom stays reserved for the ignition. Nothing this plan adds may bloom except the ignited sphere.
- Rings mean papers, motes mean papers, embers mean deaths. None is used as decoration with another meaning.
- Phones (`TIER === 'LOW'`, or a portrait frame) get the recut film with a portrait seat, rings, no particles and no automatic tour.
- Reduced motion (`prefers-reduced-motion`): no camera travel, held frames, 300 ms dissolves; no title screen and no fly-in.
- Durations for page elements come from `DUR` in `src/utils/motion.js`.
- Gate numbers (design section 6): the M1 stand-in holds 60 fps or better in every phase at load level 0; the normal window is not slower than the live site; the entry file stays under 921 kB (it is 486 kB now; a rise past 500 kB is reported); `npx vitest run --exclude '.superpowers/**'` passes in full (570 tests today); every `tools/verify-*.mjs` passes (`verify-wave2` and `verify-wave4` each keep the one failure the live code also has, unless the change to the opening removes its cause).
- Each implementer touches only the files its task lists. A test or harness script that pins an old timing or the automatic tour is updated, never deleted to pass.
- Browser checks use the port the task names, through `tools/with-server.mjs`. Never start a server any other way and never leave one running. Ports 5280, 5281 and 5284 belong to others. Frame-rate measurements are the controller's and run alone.
- Tasks in one wave run at the same time in this one folder, on separate files. A failure in a file outside your task is not yours: wait 60 s, retry up to three times, then report it. Between waves 1 and 3 the older `tools/verify-*.mjs` scripts are expected to fail; only the tasks that own them run them.

## Review Focus

1. A click in the first second (before the scene is ready), a click halfway through the fly-in, and a double click on the title: the film starts once and in full, the camera makes one continuous move with no jump, and the second click is not a skip. Tests in Tasks 1 and 4, check in Task 8.
2. A browser that refuses or throws on local storage, `?film=1` for a returning visitor, and a returning visitor with reduced motion: first-visit behaviour or straight home as the rule says, never a crash and never a title with no fly-in behind it. Tests in Tasks 1 and 6, checks in Task 8.
3. A data refresh that moves Sepsis to another side of the field or changes its deaths: the seat, the path, the pulse interval and the "every N seconds" line follow the data, and the path still clears every sphere. Tests in Task 2 with altered copies of the data.
4. A window that changes shape between the title and the close-up (a phone turned, a desktop window dragged narrow): Sepsis is inside the frame and within its size band for the shape the frame has when the camera sets off. Test in Task 2, check in Task 8.
5. A tab hidden in the middle of the film, so the clock jumps many seconds in one frame: every cue still fires once and in order, the film ends at the home seat with the orbit centre back on the origin, controls on, and nothing left ignited. Test in Task 4.

---

## Execution notes (controller)

- Implementers on the most capable implementer model for Tasks 1, 2, 4, 5, 8, 9 and 10, a mid-tier model for Tasks 3, 6 and 7.
- One reviewer per task for Tasks 1, 2, 4, 5, 6, 7 and 8, as parallel lanes once a wave's implementers have reported. Tasks 3, 9 and 10 are reviewed by the controller against their own outputs.
- After wave 2: stills at film times 1, 3, 6, 7.5, 8.5, 9.5, 10.6, 12, 15, 18, 20.5, 22, 24 and home, desktop and phone, opened and looked at before wave 3 starts.
- At most four browser checks at once. Frame-rate runs wait until nothing else is running.

## Wave 1 (Tasks 1, 2 and 3 in parallel)

### Task 1: Opening state

**Files:**
- Create: `src/utils/filmSeen.js`, `tests/filmSeen.test.js`, `src/utils/sceneReady.js`, `src/components/SceneReady.jsx`, `tests/openingState.test.js`
- Modify: `src/store.js`, `src/utils/urlFlags.js`, `tests/urlFlags.test.js`, `src/App.jsx`, `index.html`

**Read first:** recon sections 1, 6 and 10.

**Interfaces (Produces):**
- `src/utils/urlFlags.js`: new flag `hold: p.get('hold') === '1'` (harness only: the fly-in does not start by itself). `film` keeps its parsing.
- `src/utils/filmSeen.js`:
  - `FILM_SEEN_KEY = 'medgalaxy.opening.seen'`
  - `readFilmSeen(storage?) -> boolean`: true only when the stored value is `'1'`. The default storage is `window.localStorage`, looked up inside the `try`. Any throw gives false.
  - `writeFilmSeen(storage?) -> boolean`: stores `'1'`; false on any throw.
  - `shouldPlayFilm(flagFilm, seen) -> boolean`: `flagFilm || !seen`
  - `PLAY_FILM`: `shouldPlayFilm(FLAGS.film, readFilmSeen())`, evaluated once at module load.
- `src/utils/sceneReady.js` (pure): `READY = { frames: 10, frameMs: 50, timeoutMs: 3000 }`; `readyStep(state, dtMs) -> boolean` where `state` is `{ run, elapsed }`: counts consecutive frames of at most `frameMs`, and returns true once `run` reaches `frames` or `elapsed` reaches `timeoutMs`. The first frame (shader compile) never counts toward `run`.
- `src/components/SceneReady.jsx`: inside the Canvas, null-rendering; calls `markSceneReady()` once when `readyStep` says so. Mounted in `App.jsx`.
- Store (`src/store.js`):
  - `sceneReady: false`; `markSceneReady()`: once only; sets `sceneReady: true`, and also `introStarted: true` when `PLAY_FILM && !FLAGS.hold && !introStarted`.
  - `filmStarted: false`, `filmStartedAt: 0`; `startFilm()`: no effect when `filmStarted` or `overtureDone`; calls `skipIntro()` first when `introPhase < 5` (this is what lands a fly-in in progress); then sets `filmStarted: true` and `filmStartedAt: performance.now()`.
  - `SKIP_GRACE_MS = 600` (exported). `skipOverture()` does nothing unless `filmStarted` and at least `SKIP_GRACE_MS` have passed since `filmStartedAt`.
  - `finishOverture()` also calls `writeFilmSeen()`.
  - When `PLAY_FILM` is false the store starts in the state `finishOverture()` leaves: `introStarted: true, introPhase: 5, introProgress: 1, overtureActive: false, overtureBeat: 3, overtureCaption: null, overtureDone: true, uiRevealed: true, hintsShown: true`, and `sceneRefs.fx` holds the same values `finishOverture()` writes. Use one shared function for both so they cannot drift apart.
  - `introStarted` now means "the fly-in has begun". `setIntroStarted()` and `skipIntro()` keep their behaviour.
- `index.html`: a short inline script in the head that adds the class `mg-returning` to the root element when `localStorage[FILM_SEEN_KEY] === '1'` and the address has no `film=1`, inside try and catch; one style rule hides `.mg-preshell` under that class.

- [ ] **Step 1:** Write failing tests in `tests/filmSeen.test.js`: `readFilmSeen` is false for an empty store, true after `writeFilmSeen` on the same fake store, false for a stored value other than `'1'`, false when `getItem` throws, false when reading the `localStorage` property itself throws; `writeFilmSeen` returns false and does not throw when `setItem` throws; `shouldPlayFilm` for the four combinations; `index.html` contains the literal value of `FILM_SEEN_KEY` and a rule for `.mg-returning .mg-preshell`.
- [ ] **Step 2:** Update `tests/urlFlags.test.js` for `hold` (`?hold=1` true; `?hold=0`, empty and `?hold=true` false) and write the `readyStep` tests in `tests/openingState.test.js`: ten 16 ms frames after the first give true on the tenth; one 80 ms frame in the middle restarts the run; slow frames reach true at 3000 ms; the first frame does not count.
- [ ] **Step 3:** Write failing store tests in `tests/openingState.test.js`, loading the store fresh per case (`vi.resetModules()` with `filmSeen.js` and `urlFlags.js` mocked):
  - first visit: `introStarted` false until `markSceneReady()`, true after; a second `markSceneReady()` changes nothing;
  - `hold` set: `markSceneReady()` sets `sceneReady` only;
  - `startFilm()` before the scene is ready: `filmStarted` true, `introPhase` 5, `introStarted` true (Review Focus 1);
  - `startFilm()` twice: `filmStartedAt` keeps its first value;
  - `skipOverture()` before `startFilm()` leaves `_overtureSkip` false; 100 ms after it, false; 700 ms after it, true (fake timers or a stubbed `performance.now`);
  - `finishOverture()` calls `writeFilmSeen` once;
  - returning visitor (`PLAY_FILM` false): the nine fields above at load, `sceneRefs.fx.desat === 0`, `sceneRefs.fx.ignite === 0`, `sceneRefs.fx.morphOverride === null`, and `markSceneReady()` does not touch `introStarted`'s meaning (it is already true); `startFilm()` has no effect.
- [ ] **Step 4:** Implement. Run the three test files, then the full suite.
- [ ] **Step 5:** On port 5301 with `tools/verify.mjs --eval`, print `sceneReady`, `introStarted`, `filmStarted` two seconds after load for: a plain load (true, true, false), `?hold=1` (true, false, false). Then with local storage set to seen before load (use `page.evaluateOnNewDocument` in a scratch script if `verify.mjs` cannot): `overtureDone` true at the first read and the root element has the class `mg-returning`; with `?film=1` added it does not.

### Task 2: Film numbers and camera maths

**Files:**
- Create: `src/utils/filmTimeline.js`, `tests/filmTimeline.test.js`, `src/utils/filmCamera.js`, `tests/filmCamera.test.js`

**Read first:** recon sections 3 (clock and constants, camera seats) and 9. Both modules are pure: plain numbers and arrays, no three, no store, no window.

**Interfaces (Produces):**
- `src/utils/filmTimeline.js`:
  - `FILM = { B1: 0, B2: 5.0, B3: 20.0, END: 25.0, ATTENTION_IN: 0.5, ATTENTION_OUT: 4.7, DRAIN_END: 6.2, DIES_IN: 6.4, MORPH0: 6.2, MORPH1: 9.4, TRAVEL0: 6.8, TRAVEL1: 10.6, HERO: 11.0, IGNITE_END: 12.4, EVERY: 14.0, GRADE: 1.5, PULL0: 20.0, PULL1: 23.4, UNMORPH0: 21.4, UNMORPH1: 22.6, EXPLORE_IN: 20.6, EXPLORE_OUT: 24.3, HINTS: 24.6 }` (seconds on the film clock, which starts at the title click)
  - `FILM_SKIP = { SUPPRESS: 0.35, MORPH_END: 1.2, HOLD_END: 2.7, THESIS_MIN: 2.35, RELEASE: FILM.END - FILM.B3 }`
  - `REDUCED_DISSOLVE = 0.3`
  - `beatAt(t) -> 1 | 2 | 3` (`t < B2`, `t < B3`, else)
  - `SECONDS_PER_YEAR = 365.25 * 24 * 3600`
  - `secondsPerDeath(deathsPerYear) -> number`: `SECONDS_PER_YEAR / deathsPerYear`; `Infinity` when deaths are not above 0
  - `everyLine(deathsPerYear) -> string | null`: with `n = Math.round(secondsPerDeath(deaths))`: `"That is one person every ${n} seconds."`, `"That is one person every second."` when `n === 1`, null when deaths are not above 0 or `n < 1`
  - `pulseTimes(deathsPerYear, from = FILM.EVERY, until = FILM.B3) -> number[]`: `from + k * secondsPerDeath` for every `k >= 0` that stays below `until`; empty when the interval is not finite or under 0.5 s
  - `PULSE = { rise: 0.18, fall: 1.1 }`; `pulseAt(t, times) -> 0..1`: 0 before the first time; for the latest time `p <= t`, with `x = t - p`: smoothstep up over `rise`, then smoothstep down over `fall`, 0 after; never above 1
- `src/utils/filmCamera.js`:
  - `FOV_DEG = 60`, `HERO_FRAC = 0.33`, `HERO_FRAC_PORTRAIT = 0.30`, `HERO_BAND = [0.30, 0.36]`, `HERO_Y = 0.45`, `HERO_Y_PORTRAIT = 0.38` (the centre of the sphere as a fraction of the frame height from the top), `NEAR_CLEAR = 60`, `CLEAR_MIN = 60`
  - `seatDistance(r, frac, fovDeg = FOV_DEG) -> number`: `r / sin(atan(frac * tan(fov / 2)))`
  - `fracAt(r, dist, fovDeg = FOV_DEG) -> number`: `tan(asin(r / dist)) / tan(fov / 2)`
  - `project(cam, target, point, fovDeg = FOV_DEG) -> { x, y, depth }`: a look-at camera with world up (0, 1, 0); `y` is 0 at the top of the frame and 1 at the bottom, `x` is in frame heights from the centre (so it does not depend on aspect), `depth` is along the view axis
  - `heroSeat({ hero: { pos, r }, from, spheres, portrait }) -> { pos, target, dist, blockers, clearance, path }`
  - `travelPath({ from, fromTarget, to, toTarget, spheres, arrive }) -> { at(u, out) -> { pos, target }, clearance }`
  - `spheres` is `[{ pos: [x, y, z], r }]` for every disease but the hero, `r` being the larger of its papers radius and its deaths radius (the largest it is during the trip)
- Rules:
  - `heroSeat`: `dist = seatDistance(hero.r, portrait ? HERO_FRAC_PORTRAIT : HERO_FRAC)`. Base direction `b = normalize(from - hero.pos)`. Candidates: `b` turned about world up by 0, +15, -15, +30, -30 degrees, each at elevation offsets 0, +10, -10, +20 degrees, in that order (azimuth outer, elevation inner). For a candidate the camera sits at `hero.pos + dir * dist`. A blocker is a sphere nearer the camera than the hero whose angle from the hero's centre is under `1.25 * (hero's angular radius) + (its own angular radius)`, or any sphere whose surface is within `NEAR_CLEAR` of the camera. Among candidates with no blocker, take the one whose `travelPath` from `from` has the largest clearance (earliest wins a tie); if every candidate has a blocker, the one with the fewest. `target` is the hero's centre moved down the camera's up axis by `(0.5 - y) * 2 * tan(fov / 2) * dist`, with `y` being `HERO_Y` or `HERO_Y_PORTRAIT`, so the sphere sits above the middle of the frame and clear of the words.
  - `travelPath`: a cubic Bezier from `from` to `to`. The last control point is `to - a * L` where `L = 0.3 * |to - from|` and `a` is `arrive` when given, else `normalize(toTarget - to)` (the camera arrives along its own line of sight). The first control point is the point a third of the way along the chord, moved sideways or up by 0, 0.15, 0.30 or 0.45 chord lengths (thirteen candidates: none, then four directions at three sizes); take the one with the largest clearance, stopping at the first that reaches `CLEAR_MIN`. `clearance` is the smallest distance from the curve (200 samples) to any sphere's surface. `target` at `u` is the straight line from `fromTarget` to `toTarget` under smoothstep. `at` is a pure function of `u` in 0..1 and writes into `out` when given.

- [ ] **Step 1:** Write failing tests in `tests/filmTimeline.test.js`: the beats tile 0 to `END` and `END <= 25`; `TRAVEL1 < HERO` (the camera is still before the ignition); `HERO + FILM_SKIP.THESIS_MIN < EVERY`; `PULL1 < END`; `secondsPerDeath` and `everyLine` for Sepsis read from `data/diseases.json` (expectation computed in the test by the same rule, and the line matches `/^That is one person every \d+ seconds\.$/`); `everyLine(SECONDS_PER_YEAR)` is "That is one person every second."; `everyLine(0)` is null; `pulseTimes` for Sepsis: first is `FILM.EVERY`, steps equal `secondsPerDeath`, all below `FILM.B3`, and the count equals `ceil((B3 - EVERY) / interval)`; `pulseAt` is 0 before the first pulse, 1 at `rise` after each pulse time, 0 again `rise + fall` after it, and never above 1 over a fine sweep.
- [ ] **Step 2:** Write failing tests in `tests/filmCamera.test.js`, building positions the way the app does (import `computeLayouts` from `src/utils/layout.js` and the data loaders the store uses, or recompute the solar layout rule in the test if importing drags in the store):
  - `fracAt(r, seatDistance(r, f))` returns `f` for f in 0.30, 0.33, 0.36;
  - with today's data, from the desktop wide seat (`seatPos(1120, { m: 1.15, az: 4, el: 10 })`, recomputed in the test) and from the phone one (camDist 1920, `portrait: true`): no blockers; `project` puts Sepsis's centre at `y` within 0.01 of `HERO_Y` (or the portrait value) and `x` within 0.01 of 0; its size by `fracAt` is inside `HERO_BAND`; the path's clearance is at least `CLEAR_MIN`;
  - the way back: `travelPath` from that seat to the rest seat (`seatPos(camDist, { m: 1.0, az: -15, el: 8 })`) with an `arrive` vector clears every sphere by `CLEAR_MIN`, ends exactly at the rest seat with the target exactly at the origin, and its last step moves along `arrive` (dot product above 0.95);
  - Review Focus 3: for copies of the data with Sepsis's papers changed so it lands on three other ranks (pick ranks that put it in three different octants; assert the octants differ), and with its deaths halved: the same assertions hold, and the size band holds for the new radius;
  - Review Focus 4: for the same data and `portrait` true against false, both seats pass, and the two distances differ by the ratio of the two fractions' `seatDistance`;
  - a synthetic field with one sphere placed exactly between `from` and the hero: the base candidate is rejected and the chosen seat has no blocker;
  - `at(0)` and `at(1)` return the end points exactly; `at` is continuous (no step above 2 percent of the chord over 200 samples).
- [ ] **Step 3:** Implement both modules. Run both test files, then the full suite.
- [ ] **Step 4:** In the report, print for desktop and phone with today's data: the chosen candidate (azimuth and elevation offsets), the seat position, its distance from Sepsis, the clearance of the way in and of the way back, and the three nearest spheres to the seat with their distances.

### Task 3: No automatic tour

**Files:**
- Modify: `src/components/TimeMachine.jsx`, `src/sceneRefs.js`, `tests/timeMachineTour.test.js`

**Read first:** recon section 7.

**Requirements:**
- Remove `TOUR_ARM_DELAY`, the arming effect, its re-arm and its cleanup lines for the timer, and `sceneRefs.tourArmPending` with its comment. `tourGate` and `tourPreempted` go if nothing else uses them.
- Nothing in `src/` may call `startTimeMachine(true)` except a handler a person triggers (`Header.jsx`, `HintChips.jsx`) and the dev hook `__tour`.
- The Time Machine itself does not change: the header's first press still plays the narrated tour (`startTimeMachine(!tmTourSeen)`), its exit choreography stays, `__tour.seek` stays.
- The tests of `tourGate` and `tourPreempted` are replaced, not dropped: the new tests read the sources and assert that `TimeMachine.jsx` and `sceneRefs.js` contain none of `TOUR_ARM_DELAY`, `tourArmPending`, `tourGate`, and that the only files under `src/` containing `startTimeMachine(true)` or `startTimeMachine(!` are `Header.jsx`, `HintChips.jsx`, `TimeMachine.jsx` (inside `__tour`) and `store.js`.

- [ ] **Step 1:** Write the replacement tests; watch them fail.
- [ ] **Step 2:** Remove the code. Run `tests/timeMachineTour.test.js`, `tests/timeMachineExit.test.js`, `tests/cameraOwnership.test.js`, then the full suite.
- [ ] **Step 3:** On port 5303: load, leave the title, call `finishOverture()`, wait 8 s: `tmPhase` is `'idle'` the whole time (sample every 250 ms). Then call `startTimeMachine(true)` and confirm `tmPhase` becomes `'tour'`, then stop it.

## Wave 2 (Tasks 4, 5, 6 and 7 in parallel)

Wave 1 is committed before this wave starts. The store has `sceneReady`, `filmStarted`, `startFilm()`; `filmTimeline.js` and `filmCamera.js` exist with the interfaces above.

### Task 4: The film

**Files:**
- Create: `src/components/ui/FilmDip.jsx`, `tests/overtureFilm.test.js`
- Modify: `src/components/OvertureSequence.jsx`, `src/components/CameraRig.jsx`, `src/sceneRefs.js`, `src/components/HtmlOverlay.jsx` (mount `FilmDip` only), `src/components/IdleDrift.jsx` (only if Step 6 shows it is needed), `tests/assembly.test.js` (the `ASM.total + 16.5` line), `tests/timeMachineExit.test.js` (only if an export it reads has to move)

**Read first:** recon sections 2, 3, 4, 5 and 13. `filmTimeline.js`, `filmCamera.js`.

**Interfaces (Consumes):** `FILM`, `FILM_SKIP`, `REDUCED_DISSOLVE`, `beatAt`, `everyLine`, `pulseTimes`, `pulseAt` from `filmTimeline.js`; `heroSeat`, `travelPath` from `filmCamera.js`; `filmStarted`, `startFilm` from the store.

**Interfaces (Produces):**
- `sceneRefs.fx.pulse` (0..1, 0 outside the hold): this frame's pulse. Task 5 draws it.
- `sceneRefs.cameraPose(px, py, pz, tx, ty, tz)`: set by `CameraRig`; kills camera tweens and sets the camera position and the orbit centre in one call. `sceneRefs.cameraJump` keeps its meaning (orbit centre to the origin).
- `sceneRefs.filmDip = { a: 0 }`: 0..1, the opacity of the reduced-motion dip. `FilmDip.jsx` is a full-frame element in the stage colour (`sceneRefs.fx.ground`), `pointer-events: none`, above the canvas and below every caption, whose opacity follows it each frame.
- `window.__overture`: `seek(t)` works at any moment before `overtureDone`: it lands the fly-in if needed, sets `filmStarted`, and holds the film clock at `t` on the normal (or reduced) timeline, with the camera on the exact pose playback has at `t`. `state()` also returns `{ seat: { pos, target, dist }, pulses: number[] }` once the timeline is built.
- Exports that other files import keep their names and values: `SEAT`, `seatPos`, `easeGlide`, `sramp`, `handoverSpeed`, `HANDOVER_LEAD`, `HANDOVER_DECAY`, `REST_ROTATE_SPEED`.

**Requirements:**
- Start. `startOverture()` is still called when the fly-in begins (`introStarted`), so the scene keeps today's fly-in state behind the title (beat 0: drained, assembly ground, hover and labels off). Beat 0 now lasts until `filmStarted && introPhase >= 5`; the film clock starts on that frame.
- Beat 1 (0 to 5.0): as today (colour in over the first second, `attention0` to `attention1`, expo out), caption in at `FILM.ATTENTION_IN`, out at `FILM.ATTENTION_OUT`. The first camera move starts from wherever the camera is on that frame (the title sway, or a fly-in that was cut short) and is one continuous move.
- Beat 2 (5.0 to 20.0): colour drains 5.0 to `DRAIN_END`; "But this is who actually dies." at `DIES_IN`; sizes change `MORPH0` to `MORPH1`; the camera travels `TRAVEL0` to `TRAVEL1` along `heroSeat(...).path` under sine in-out and is then still to `B3`. At `HERO`: the caption becomes the two lines "But this is who actually dies." and the Sepsis line, with the counter (`heroLine` is the Sepsis line's index), the ignition sound call fires, and the ignition ramps to full by `IGNITE_END`. At `EVERY`: the caption becomes the Sepsis line and `everyLine(hero.mortality)` (counter kept, `heroLine` still set), and `fx.pulse = pulseAt(t, pulseTimes(hero.mortality))` runs from here. If `everyLine` is null the caption at `EVERY` does not change and there are no pulses.
- Beat 3 (20.0 to 25.0): controls appear and the release sound call fires at `B3`; colour returns over `GRADE`; the ignition and the pulse fade with it; the ember rim arrives as today; the camera pulls back `PULL0` to `PULL1` along `travelPath` from the seat to `SEAT.rest`, target back to the origin, under `easeGlide`, arriving along the direction the resting turn moves in; sizes return to papers `UNMORPH0` to `UNMORPH1`; "Explore the gap." from `EXPLORE_IN` to `EXPLORE_OUT`; hints at `HINTS`; `finishOverture()` at `END`. The handover into the resting turn keeps today's rule (`HANDOVER_LEAD`, `HANDOVER_DECAY`, `REST_ROTATE_SPEED`), fed by the curve's turn rate about the origin at its end.
- The seat is built once, on the frame the travel starts (or the skip that needs it), from `curPos` and the deaths radius of the hero, the frame's shape then (`portrait` when the frame is taller than wide), and the camera's position then. The hero is `idMap.sepsis`, as today.
- During travel, hold and pull-back the film writes the pose with `sceneRefs.cameraPose` every frame from the clock, so playback and `seek` give the same frame.
- Skip (calls 8): `skipOverture()` already ignores the first 0.6 s. A skip at film time `t`: when `t >= FILM.B3`, finish at once; when the Sepsis line has been up for `FILM_SKIP.THESIS_MIN` or more (`t >= HERO + THESIS_MIN`), jump the clock to `B3` and play the release; otherwise the compressed timeline, as today, with these changes: the camera goes to the wide `morph` seat (or `morphPortrait`) when `t < TRAVEL0`, and finishes its curve to the Sepsis seat in `MORPH_END` seconds when `t >= TRAVEL0`; the thesis caption is the two lines of `HERO` with the counter; the release is `FILM_SKIP.RELEASE` long and pulls back from wherever the camera is. A second skip inside the thesis hold is still ignored.
- Reduced motion: no `cameraPose` or fly target is issued except inside a dip. Held frame 1 is the `attention0` seat (0 to `HERO`), with today's 300 ms steps for colour and size. At `HERO - 0.15` the dip rises over 150 ms, the camera is placed on the Sepsis seat while the dip is opaque, and the dip falls over 150 ms. The same dip at `B3` places the camera on `SEAT.rest` with the orbit centre on the origin. Captions, counter, ignition and pulse keep the normal times; the pulse is drawn (it is a brightness change, not travel). A reduced skip uses the compressed times with a dip in place of each camera move.
- Title sway (`CameraRig.jsx`): while the fly-in is done and the film has not started (`introPhase >= 5 && !filmStarted && !overtureDone`) the camera sways about the fly-in's end seat: azimuth `TITLE_SWAY.deg * sin(2 * pi * s / TITLE_SWAY.period)` with `TITLE_SWAY = { deg: 8, period: 48 }`, `s` starting at 0 on the first such frame so it starts from rest, radius and elevation fixed. Not under reduced motion.
- Returning visitor (`overtureDone` true at mount): the camera starts on `SEAT.rest` with the orbit centre on the origin, the fly-in drift never runs, and the resting turn and breathing behave as they do after a film.
- The clock jump (Review Focus 5): when one frame carries the clock past several cues, each fires once in order, and a frame that lands past `END` leaves exactly the state `finishOverture()` leaves, with the camera on `SEAT.rest` and the orbit centre on the origin.

- [ ] **Step 1:** Write failing tests in `tests/overtureFilm.test.js` on the pure parts you export for them (the cue table builder, the fx function of time, the compressed-timeline chooser): the cue list of the normal film is in time order, starts with beat 1 at 0, ends with finish at `FILM.END`, and holds exactly these caption states in order: attention, none, dies, hero (two lines, counter), every (two lines, counter), explore, none; no caption state has more than two lines; at `EVERY` the first line of the hero state is gone; with a hero whose deaths are 0 the every state is absent and the pulse list is empty; `ignite` is 0 at every `t < HERO` and 1 at `IGNITE_END`; `morph` is 0 before `MORPH0`, 1 from `MORPH1` to `UNMORPH0`, and null (toggle owns size) at `END`; `desat` is 1 at 0, 0 at 1.0, 1 at `DRAIN_END`, 0 at `B3 + GRADE`; the skip chooser returns "finish" at `B3` and after, "release" from `HERO + THESIS_MIN`, "compressed to wide" before `TRAVEL0` and "compressed to seat" from `TRAVEL0`; replaying the cues for a clock that jumps from 3.0 to 26.0 fires each remaining cue once, in order.
- [ ] **Step 2:** Implement the timeline, the camera driving, the skip rules and the dev hook. Update the `ASM.total + 16.5` assertion in `tests/assembly.test.js` to what it now means (the fly-in is `ASM.total` long and the film `FILM.END` long, separately).
- [ ] **Step 3:** Implement the reduced path and `FilmDip`.
- [ ] **Step 4:** Implement the title sway and the returning visitor's start in `CameraRig.jsx`.
- [ ] **Step 5:** Run your test file, `tests/timeMachineExit.test.js`, `tests/cameraOwnership.test.js`, `tests/assembly.test.js`, `tests/postfxGate.test.js`, `tests/audio.test.js`, then the full suite.
- [ ] **Step 6:** On port 5304, with a scratch puppeteer script (the title may not be built yet: call `window._store.getState().startFilm()`), record per frame `{ film time, camera position, orbit centre, fx.desat, fx.ignite, fx.pulse, caption lines }` for a full run and report: the wall time from `startFilm()` to `overtureDone` (25.0 within 0.3 s); the largest camera step between frames in the hold 10.6 to 20.0 (exactly 0); the largest frame-to-frame camera step over the whole film as a multiple of the step before it (no jump: under 3 outside the first frame); Sepsis's position against `curPos` at the hold (if `IdleDrift` moved it before the film, gate `IdleDrift` on `overtureDone` and say so); the orbit centre at the end (the origin); the turn direction for 3 s after `PULL1` (no reversal). Repeat with `startFilm()` called 2.0 s into the fly-in (Review Focus 1), and with a skip at film times 2, 8, 12, 15 and 21.
- [ ] **Step 7:** Stills into `docs/verify/recut/` with `tools/shot.mjs --at film:SEC` for SEC in 1, 6, 8.5, 10.6, 12, 15, 22, desktop and `--mobile`, and `--reduced-motion` at 3, 12 and 22. Open each and say in the report what is in it. In the 12 and 15 stills measure Sepsis's height in pixels against the frame height (30 to 36 percent) and give the numbers.

### Task 5: Ignition on Sepsis alone, and the pulse

**Files:**
- Modify: `src/shaders/plasma.frag.glsl`, `src/shaders/pulse.frag.glsl`, `src/components/DiseaseNodes.jsx` (uniforms only), `src/components/HighlightSystem.jsx` (the phone tier's film colours only), `tests/igniteWeights.test.js` (only if a rule it pins moves)
- Create: `tests/ignitionSolo.test.js`

**Read first:** recon section 3 (ignition) and section 8.

**Interfaces (Consumes):** `sceneRefs.fx.pulse` (0..1; Task 4 writes it; read it as `sceneRefs.fx.pulse ?? 0` so this task runs before Task 4 lands). `sceneRefs.fx.ignite`, `fx.igniteContrast` as today.

**Requirements:**
- Only the hero takes ignition. The hero is the node whose ignite weight is at least 0.999 (the rule both shaders and `HighlightSystem` already use for "hero"). For every other node the ignition term is exactly 0: its colour at any `fx.ignite` equals its colour at `fx.ignite = 0`. The ember rim (`fx.ember`, the standing red rim of the overlooked tenth) is a different channel and does not change.
- The pulse brightens the ignited hero: its emitted colour is multiplied by `1 + PULSE_GAIN * pulse * ignite` with `PULSE_GAIN = 0.6`, in both shaders, through one new uniform `heroPulse`. It changes nothing when `ignite` is 0. No radius change.
- Phone tier (`HighlightSystem.jsx`): only the hero changes colour with `ignite`; between pulses in the hold the hero sits at 0.80 of its ignited colour and rises to the full colour with `pulse`, so the pulse is visible without bloom.
- The white-flash guard from stage 2 stays: no value can become infinite or negative through the new multiply (clamp the input, state the bound in a comment).
- `fx.igniteContrast` and the code that capped other nodes are removed if nothing reads them once only the hero ignites; if anything else reads them, leave them and say what.

- [ ] **Step 1:** Write failing tests in `tests/ignitionSolo.test.js` on the shader sources and on any pure colour function you extract for the phone tier: both fragment shaders declare `heroPulse`; in both, the ignition amount is multiplied by a hero mask derived from the weight at 0.999; the phone-tier colour function returns the unchanged colour for a weight of 0.95 at `ignite = 1` and the ignited colour for a weight of 1, and for the hero at `ignite = 1` returns a colour 0.80 as bright at `pulse = 0` as at `pulse = 1`.
- [ ] **Step 2:** Implement. Run your test file, `tests/igniteWeights.test.js`, `tests/postfxGate.test.js`, then the full suite.
- [ ] **Step 3:** On port 5305 with a scratch script: hold the film at a time in the old film where the field is at deaths size (`__overture.seek(9.6)` works before and after Task 4), set `__fx.ignite = 1` by hand, and read back the mean colour of the discs of COPD and Rheumatic Heart Disease (the two the recon says burned hottest after Sepsis) at `__fx.ignite` 0 and 1: equal within 1 of 255 per channel. Then for Sepsis with `ignite = 1`: mean luminance of its disc at `__fx.pulse` 0 and 1; the second is higher. Repeat the Sepsis reading with `--mobile`. Report the numbers.
- [ ] **Step 4:** `node tools/with-server.mjs --port 5305 -- tools/scan-bloom.mjs --states`: no state at rest blooms (the film phases of that script are Task 9's to repair; report only the states).

### Task 6: Title screen, replay link, skip pill

**Files:**
- Modify: `src/components/ui/LandingOverlay.jsx`, `src/components/ui/Legend.jsx`, `src/components/ui/MethodologyPanel.jsx`, `src/components/ui/SkipPill.jsx`, `src/index.css` (only for a width rule the replay link needs), `tests/legendMethodology.test.js`
- Create: `src/utils/replay.js`, `tests/landingOverlay.test.js`

**Read first:** recon sections 1 and 11.

**Interfaces (Consumes):** `startFilm`, `filmStarted`, `sceneReady`, `overtureDone` from the store; `PLAY_FILM` from `filmSeen.js`.

**Interfaces (Produces):** `src/utils/replay.js`: `replayHref(href) -> string` (the same address with `film=1` set, every other parameter and the hash kept); `replayOpening()` (assigns `window.location` to it).

**Requirements:**
- The title keeps its three lines and their sizes. It is not rendered at all when `PLAY_FILM` is false (decided at first render, not in an effect, so it cannot flash) or under reduced motion.
- A click or tap anywhere, or Enter or Space, calls `startFilm()` once and fades the title out over `DUR.mid`. The element stays findable by `[style*="z-index: 200"]` while it is up (the harness looks for it) and takes no pointer events once clicked.
- Under reduced motion the mount effect calls `skipIntro()` and then `startFilm()`.
- The opaque backdrop goes. In its place: a scrim behind the text block only, darkest behind the words and fading to nothing with no visible edge, no blur, no border. Outside it the canvas shows through. The root still covers the frame so the whole screen is the click target.
- Contrast: each of the three lines holds at least 4.5 to 1 against what is behind it, at every moment of the fly-in and of the sway, the prompt measured at the dimmest point of its pulse (call 11). Measure it in Step 4 and raise the scrim, the prompt's colour or its trough until it holds.
- `SkipPill.jsx`: "skip intro" does not show before `filmStarted`.
- "Replay the opening" (exact words): a link in the legend bar beside "Methodology", same style, shown under the same condition (desktop, rail down), which calls `replayOpening()`. Measure the legend bar's height at the twelve widths stage 2 used (`task-7-report.md` in the stage 2 workspace has the method and the heights): no height may grow. At a width where it would, the link is left out by a width rule. The same link also goes at the foot of the Methodology panel on every device.
- `tests/legendMethodology.test.js`: the row-count test now expects the rail-down row to have two items more than the rail-up row (Methodology and the replay link), with the reason in the test's name.

- [ ] **Step 1:** Write failing tests: `replayHref` keeps other parameters and the hash, sets `film=1`, and does not duplicate it; `tests/landingOverlay.test.js` renders the overlay with a mocked store and `filmSeen.js`: nothing rendered when `PLAY_FILM` is false; a click calls `startFilm` once and a second click does not call it again; Enter and Space call it; under a mocked reduced-motion media query the mount calls `skipIntro` then `startFilm` and renders nothing; the Legend renders a "Replay the opening" link when the rail is down and not when it is up; the Methodology panel renders one.
- [ ] **Step 2:** Implement. Run the tests, then the full suite.
- [ ] **Step 3:** The twelve legend heights, before and after, in the report.
- [ ] **Step 4:** On port 5306 with a scratch script: capture the title at 1.0, 2.5 and 4.0 s into the fly-in and at 3 s and 12 s into the sway, desktop 1440 by 900 and phone 390 by 844, twice per moment: once as drawn and once with the three lines' text made transparent. For each line: the 99th percentile luminance of the pixels in its box in the second capture, the line's own colour as drawn (for the prompt, at the trough of its pulse), and the WCAG ratio between them. Every ratio is 4.5 or more. Put the table in the report and save the 2.5 s and 12 s captures to `docs/verify/recut/` as `t6-title-*.png`. Look at them: the comets are visible around the text and the scrim has no visible edge.
- [ ] **Step 5:** With local storage set to seen before load: no element matches `[style*="z-index: 200"]` on the first frame React renders, and the controls are on.

### Task 7: Captions

**Files:**
- Modify: `src/components/ui/OvertureCaption.jsx`, `src/components/ui/OvertureMicroLabels.jsx`, `src/components/ui/Odometer.jsx`
- Create: `tests/overtureCaption.test.js`

**Read first:** recon section 3 (captions) and section 13.

**Interfaces (Consumes):** the caption object the store carries today: `{ lines: string[], data?: string, odometer?: {...}, heroLine?: number }`. From this stage a caption can hold the Sepsis line first and the "every N seconds" line second.

**Requirements:**
- No box: no background, border, radius, blur or shadow on the caption element. It keeps `data-mg-overture-caption`, its position (bottom centre), `width: max-content` and the phone wrap rules.
- A shade behind it: one full-width element at the bottom of the frame, a vertical gradient from `rgba(3, 4, 9, 0.82)` at the bottom edge to fully clear at its top, 42 percent of the frame tall, no edge, `pointer-events: none`, below the caption and above the canvas, present only while a caption is up and fading with it.
- Sizes: the newest sentence line (the last of `lines`) `clamp(22px, 3vw, 40px)`, weight 500, `#f1f5f9`; an earlier line still on screen `clamp(16px, 2vw, 24px)`, weight 400, `#cbd5e1`; the data line `clamp(12px, 1.2vw, 15px)`, `#cbd5e1`. The counter's digits `clamp(26px, 3.6vw, 44px)`, its unit label `clamp(12px, 1.2vw, 15px)` `#cbd5e1`. A line that stays while another joins or leaves keeps its node and changes size over `DUR.ui`.
- At most two sentence lines and one data line (the data line or the counter, never both) are drawn, whatever the caption object holds.
- Entrances: 300 ms. Under reduced motion they are opacity only (no rise), and the micro-label fades stay 300 ms.
- `OvertureMicroLabels.jsx`: a label is placed outside the sphere as it is drawn this frame (the drawn radius from `sceneRefs.nodeFrame`, row 0), not at its papers radius, so the Sepsis label sits outside the deaths-size sphere in the close-up. It never overlaps the caption or the counter; where it would, it moves above the sphere.
- Contrast is measured in Task 8 on harness frames. Build to pass it: every caption line 4.5 to 1 or better against the frame behind it, shade included.

- [ ] **Step 1:** Write failing tests in `tests/overtureCaption.test.js` (render with a mocked store): a caption of two lines and a counter renders two sentence lines and one counter and no data line; a caption of three lines renders the last two; the last line carries the large size and the earlier one the small size; the caption element's inline style has no `background`, `border`, `boxShadow` or `backdropFilter`; the shade element is present with a caption and absent without; moving from `[dies, hero]` to `[hero, every]` keeps the hero line's DOM node (same element, checked by reference).
- [ ] **Step 2:** Implement. Run the test, then the full suite.
- [ ] **Step 3:** On port 5307, stills with `tools/shot.mjs --at film:SEC` (the old film's times work until Task 4 lands: 1, 7, 9.6, 13; after it lands use 1, 7, 12, 15, 21), desktop and `--mobile`, saved as `docs/verify/recut/t7-*.png`. Open each. Report: no box anywhere, no line wraps on desktop, nothing is cut off at 390 wide, the Sepsis label is outside the sphere and clear of the words.

## Wave 3 (Tasks 8, 9 and 10 in parallel)

Wave 2 is committed and the controller has looked at its stills before this wave starts.

### Task 8: Checks for the new opening, and the recording tool

**Files:**
- Create: `tools/verify-film.mjs`, `tools/verify-film-contrast.mjs`, `tools/record-opening.mjs`
- Modify: `tools/shot.mjs`

**Read first:** `tools/shot.mjs`, `tools/verify-look-rings.mjs` (the house style for a check script: named checks, a pass or fail line each, exit 1 on any fail), `filmTimeline.js`, `filmCamera.js`.

**Interfaces (Produces):**
- `tools/shot.mjs`: new moment `title:SEC` (the title screen SEC seconds after the fly-in began, in real time, nothing clicked); new option `--returning` (local storage holds the seen mark before the page loads); `home` and the moments built on it no longer wait for a tour; the header comment says the film clock starts at the title click.
- `tools/verify-film.mjs [--mobile] [--only name,name]`: the checks below, run on the dev server.
- `tools/verify-film-contrast.mjs [--mobile]`: title and caption contrast.
- `tools/record-opening.mjs --out <mp4> [--mobile] [--reduced-motion] [--skip-at SEC] [--title-seconds N] [--returning]`: records the page from load to 3 s after `overtureDone` at normal speed with `page.screencast`, converts to H.264 mp4 (yuv420p, 30 fps) with ffmpeg, and prints the wall time from the click to `overtureDone` and the recording's length. It waits `--title-seconds` (default 8) on the title before clicking, so the fly-in and the sway are in the recording. Run it on the built site (`--preview`).

**`verify-film.mjs` checks** (expectations come from `FILM`, the data and `__overture.state()`, never typed):
- `length`: wall time from the title click to `overtureDone` is `FILM.END` within 0.4 s, and at most 25.4.
- `title`: before the click the fly-in runs by itself (`introStarted` true within 4 s of load, 153 spheres landed by `ASM.total` + 0.5 s later), `overtureBeat` stays 0, no skip pill, and for 6 s after the fly-in the camera's azimuth stays within 8.5 degrees of the fly-in's end seat while it moves.
- `click-mid-flight`: a click 2.0 s into the fly-in: nothing still in flight 0.6 s later, the film's caption sequence is the full one, and the camera makes no jump.
- `double-click`: two clicks 150 ms apart on the title: the film runs its full length.
- `captions`: sampled every 100 ms, the on-screen caption states appear in the order attention, dies, hero, every, explore with the film's exact strings (computed from the data); never more than two sentence lines and one data line or counter; "But this is who actually dies." is gone within 0.5 s of the "every" line arriving.
- `seat`: with the film held at 12.0 and at 15.0 (a pulse time plus 0.5 s is avoided): Sepsis's disc measured in the pixels of a screenshot (threshold on the ignited sphere) spans 30 to 36 percent of the frame height and its centre is in the upper half; no caption or counter box overlaps it. Desktop and `--mobile`.
- `still`: from `FILM.TRAVEL1` to `FILM.B3` in playback the camera position and orbit centre do not change at all between frames.
- `alone`: at film time 15.0 the mean colour of every other disease's disc that is on screen equals its colour at film time 10.9 within 2 of 255 per channel (nothing else ignites), and bloom is on.
- `pulse`: in playback from 13.5 to 20.0, Sepsis's mean disc luminance sampled every 50 ms has peaks at the times `__overture.state().pulses` gives, within 0.25 s, and the count matches.
- `no-tour`: `tmPhase` is `'idle'` for 8 s after `overtureDone`.
- `skip`: skips at film times 2, 8, 12 and 15: the hero line is on screen for at least 2.3 s in total over the run in every case; the film ends within `FILM_SKIP.HOLD_END + FILM_SKIP.RELEASE + 0.5` s of the skip; at the end the camera is on the rest seat, the orbit centre on the origin, controls on. A skip at 21 ends the film at once.
- `reduced`: with reduced motion: no title element and no fly-in; the camera position changes only while the dip's opacity is above 0.9 (three positions in all); the caption sequence is the full one; the film is `FILM.END` long.
- `returning`: with the seen mark set: `overtureDone` is true on the first frame, no title element ever appears (sample for 2 s), the controls are on, the camera is on the rest seat; with `?film=1` added the title is back. With a `localStorage` that throws on every access (override it with `evaluateOnNewDocument`): the first-visit opening plays and no page error is logged.
- `seen`: a first visit that watches the film to the end, then reloads: the second load is a returning one. A first visit that leaves on the title: the reload shows the title again.
- `replay`: at home on a desktop, clicking "Replay the opening" reloads to an address with `film=1` and the title is up.
- `resize`: with the viewport changed from 1440 by 900 to 600 by 900 at film time 3: at 12.0 Sepsis is wholly inside the frame and within the portrait band.

**`verify-film-contrast.mjs`**: the title measure from Task 6 Step 4, and the same measure for every caption line and the counter at film times 1.0, 3.0, 7.0, 9.0, 12.0, 15.0, 19.0, 21.0 and 23.0 (held with `seek`): 99th percentile luminance behind the glyphs with the text made transparent, against the text colour as drawn; every ratio 4.5 or more.

- [ ] **Step 1:** `shot.mjs` changes; show `--at title:2.5`, `--at home --returning` and `--at film:12 --mobile` stills.
- [ ] **Step 2:** Write `verify-film.mjs`. Run it on port 5308, desktop then `--mobile`. A check that fails because the app is wrong is reported with its numbers, not loosened.
- [ ] **Step 3:** Write `verify-film-contrast.mjs`; run desktop and `--mobile`.
- [ ] **Step 4:** Write `record-opening.mjs`; after `npm run build`, record `docs/verify/recut/opening-test.mp4` on port 5308 with `--preview` and report its length, the wall time it printed and the frame count ffprobe gives.

### Task 9: Measurement and scan tools

**Files:**
- Modify: `tools/perf-standin.mjs`, `tools/scan-bloom.mjs`, `tools/verify-fuzz.mjs`, `tools/verify-dpr.mjs`

**Read first:** recon section 12 for these four.

**Requirements:**
- `perf-standin.mjs`: the run is load, wait for the fly-in to finish, 3 s on the title, click, the film, rest. Phases: `assembly` (the fly-in, now before the click), `title` (new: fly-in done, not yet clicked), `beat1`, `beat2` (5.0 to the hero caption), `hold` (new: beat 2 while a caption with `heroLine` is up), `beat3`, then `tour` only with `--start-tour` (which starts it 3 s after the film), `rest`, and the later phases as today. It fails if no frame landed in `assembly`, `beat1`, `beat2`, `hold` or `beat3`. Default `--seconds` covers the new length.
- `scan-bloom.mjs`: the hands-off run no longer waits for a tour to start by itself; it starts the tour itself 3 s after the film and keeps its report of the tour's peak. Phases follow the new opening (`title`, `assembly`, `beat1`, `beat2`, `hold`, `beat3`, `tour`, `tour-exit`, `rest`). `--states` keeps its states.
- `verify-fuzz.mjs`: `SPAN` is computed from `ASM.total`, `FILM.END` and a 4 s tail, not typed; the 40 clicks are spread over it from the title click; the assertions stay, and "thesis seen" stays. The first click of each run is the title click.
- `verify-dpr.mjs`: no wait for an automatic tour; it starts the tour itself where it needs one; its "Beat 2" line seeks before the film is done (recon says it measures home today).

- [ ] **Step 1:** Update the four scripts.
- [ ] **Step 2:** On port 5309, one at a time: `perf-standin.mjs --seconds 45 --label t9` at the normal window (every film phase has frames; the numbers are not the gate's), `scan-bloom.mjs` hands-off and `--states`, `verify-fuzz.mjs`, `verify-dpr.mjs`. Report each one's last lines and exit code. A failure that is the app's is reported, not loosened.

### Task 10: The older checks

**Files:**
- Modify: `tools/verify-wave3.mjs`, `tools/verify-wave4.mjs`, `tools/verify-r6fix.mjs`, `tools/verify-edges.mjs`, `tools/verify-ring.mjs`, `tools/verify-look-light.mjs`, `tools/verify-look-particles.mjs`, `tools/verify-look-rings.mjs`, `tools/verify-wave2.mjs` and `tools/verify.mjs` (comments, and only what the new opening breaks)

**Read first:** recon section 12 for these scripts.

**Requirements:**
- Each script keeps every assertion that is still about something true, with its times moved to the new film from `FILM` (imported from `src/utils/filmTimeline.js`, not typed): the ignition stillness check moves from 9.6 to a time in the hold; "no ember pixel outside Sepsis's ignition" moves to the hold; the shimmer check stays in beat 1.
- Fly-in checks that step through it (`__assembly.seek`, first-frame integrity) load with `?hold=1`. The fly-in's own timing check becomes: it starts by itself and takes `ASM.total` within 0.4 s; the film's length check moves to `verify-film.mjs` and is removed here with a comment naming where it went.
- No script waits for a tour to start by itself. Where a script needs a tour, it starts one.
- The `skip` check of `verify-wave3.mjs` becomes the click-mid-flight case: identity rotations on the film's first frame and nothing in flight after 0.5 s.
- Do not loosen a bound to pass. A check that fails because the app is wrong is reported with its numbers.

- [ ] **Step 1:** Update the scripts.
- [ ] **Step 2:** On port 5310, one at a time, run all nine. Report each one's summary line and exit code, and for `verify-wave2` and `verify-wave4` whether the one failure each had before this stage is still the same failure.

## Stage gate (controller)

- [ ] Look check: the stills listed in the execution notes, desktop, phone and reduced motion, as contact sheets. Anything that reads wrong goes into the fix round.
- [ ] One whole-stage review on the most capable model, against the design's section 5.3 and this plan's Review Focus. One fix round. One scoped re-review.
- [ ] `npx vitest run --exclude '.superpowers/**'` passes in full. `npm run build`: entry file size reported.
- [ ] Every `tools/verify-*.mjs`, one at a time, on port 5293: `verify-film` (desktop and `--mobile`), `verify-film-contrast` (desktop and `--mobile`), fuzz, r6fix, ring, wave2, wave3, wave4, dpr, edges, look-light, look-rings, look-particles; then `scan-bloom.mjs` hands-off and `--states`.
- [ ] Alone, on the built site (port 5281): the stand-in run and the normal-window run with `--start-tour`, capped; every phase 60 fps or better on the stand-in at load level 0. Results into `docs/perf/recut-relight.md` under "After stage 3, the film".
- [ ] Recordings for the owner into `docs/verify/recut/`: `opening-full.mp4` (page load to home, normal speed), `opening-skipped.mp4` (`--skip-at 8`), `opening-reduced-motion.mp4`, `opening-phone.mp4`. Each one opened and watched for its first and last seconds and the close-up.
- [ ] Rebuild `dist` so the preview on port 5280 shows the stage. Ledger and memory updated. Report to the owner and stop before stage 4.
