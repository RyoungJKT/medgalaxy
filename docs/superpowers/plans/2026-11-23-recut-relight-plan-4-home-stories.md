# Recut and relight, plan 4: home, stories, the Time Machine, and "One minute"

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Home gets two primary buttons and a tidier band, stories play by themselves, the Time Machine's 2020 moment gets force and its labels get a cap, and one new cinematic story, "One minute", shows deaths and new papers at their real rate without using the Time Machine.

**Architecture:** "One minute" is built like the opening film: pure functions of one clock for every continuous channel, cues fired once, the camera written every frame on paths from `filmCamera.js`, and a `window.__minute` hook so a held frame equals a played frame. Its picture uses three new per-disease channels in the scene (flash, spark, lit) that stay under the bloom threshold except `lit`, which is the ignition. Everything else in this plan is a change inside the component that already owns the behaviour.

**Tech Stack:** React 18, @react-three/fiber 8, three 0.183, postprocessing 6.38, gsap, zustand 5, Vite 6, vitest 3, puppeteer-core 24, ffmpeg.

**Spec:** `docs/superpowers/specs/2026-11-22-recut-and-relight-design.md`, section 5.4 (with 5.6 and 5.7). Recon with line numbers: `.superpowers/sdd/2026-11-23-recut-relight-plan-3-film/scratch/stage4-recon.md`.

The owner's instruction for this stage (2026-11-23): "continue to stage 4 after this without getting my permission, also please make alternative story that doesnt use time machine, please make the alternative story cinematic, dramatic, impressive. You dont need to ask my permission, but keep everything local for me to preview after you are done."

## Calls made in this plan (the owner can change any of them at review)

1. "Alternative story" is read as one new self-playing story offered at home beside the Time Machine tour, not a replacement for the tour.
2. The story is "One minute": 60 seconds of real time. A red flash on a sphere is one death from that disease, a white spark is one new paper, both at the rate the data gives. It has two close passes, one high wide shot, a finale where the diseases with the fewest papers per death ignite, and a release to home at 65 s.
3. Home has two primary buttons, not the design's one: "Play 1990 to 2024" (small line "35 years of papers in 30 seconds") and "Play one minute" (small line "Deaths and new papers at their real rate").
4. No summed death figure is ever stated: the sources overlap (sepsis-associated deaths, for one). The story counts flashes and sparks, which are what the visitor saw, and says "Some figures overlap."
5. Flashes run for the 87 diseases with a global death figure. Sparks are spaced evenly at the whole map's paper rate for the last full year in the data and land on diseases in proportion to their papers that year.
6. Close pass A is the disease with the most papers (Heart Disease today); close pass B is the lowest papers per death among diseases with a global figure, leaving out the opening film's hero (COPD today).
7. The finale ignites the red-rim group (the lowest tenth by papers per death, 11 today): the same rule the Methodology panel states.
8. The 2020 detonation gets its force from motion (neighbours pushed out and sprung back, a mote burst, a larger flash) and the flash is held under the bloom threshold, as the design asks. Today's flash does cross it.
9. A story step lasts its reveal (2.45 s) plus a reading time of 1.2 s + 55 ms per character, at least 3.5 s.
10. "See the Mismatch" loses "Now toggle Mortality at the top of the page." (the story already holds that view) and ends on the two computed papers-per-death figures.
11. A selected disease is framed at 8 radii of the sphere as drawn in the current view (today 5 radii of the papers sphere), and link ribbons are 0.5 wide at most (today 0.8).
12. After "Replay the opening" the address loses `film=1` when the film ends, so a later reload does not replay it.

## Global Constraints

- Local only. Never push, never deploy, never preview-deploy. The branch `feat/recut-relight` has no upstream.
- Implementers do not run `git add`, `git commit`, `git stash` or any branch or worktree command, and never `npm run build`. The controller commits each finished task.
- No tool or model attribution in code, comments, commit messages or docs.
- No new dependencies. Nothing in `data/`, `src/MedGalaxy.jsx` or `src/audio/` changes. Sound stays off; every existing `playSound` call site stays.
- Copy rules for any text a person reads: strings quoted in this plan verbatim, no em dashes, no section-sign symbol, "practice" with a c, IBM Plex Mono only, no gradient text, no film grain, no card with a colored stripe on one edge. Literal copy: named groups and numbers.
- No number on screen that is not computed from the data or constants at run time. Tests never pin today's data totals as typed-in numbers; they compute expectations from `data/diseases.json` by the same rule.
- Meaning rules: rings mean papers, motes mean papers, embers and ember red mean deaths, bloom means the gap between attention and deaths. Nothing this plan adds may exceed luminance 0.85 except the ignition (`lit`).
- The opening film is not changed: `tools/verify-film.mjs` must still pass in full.
- Phones (`TIER === 'LOW'`) have no particles and no bloom; every feature must still read on them. Reduced motion: no camera travel, held frames, 300 ms dips.
- Durations for page elements come from `DUR` in `src/utils/motion.js`.
- Each implementer touches only the files its task lists. A test or script that pins an old behaviour is updated, never deleted to pass.
- Browser checks use the port the task names, through `tools/with-server.mjs`. Ports 5280, 5281, 5284 and 5312 belong to others. Frame-rate measurements are the controller's.
- M1 budget: nothing added may run a per-frame layout read, a per-frame React render, or a per-frame allocation in the scene loop.

## Review Focus

1. Starting one experience while another runs (minute during a story, tour during the minute, a story chip during the tour, selection during any): each `start` refuses or cleanly ends the other, and home is always reachable. Tests in Tasks 2, 3, 7.
2. Leaving "One minute" at any second (Escape, skip pill, tab hidden for 5 minutes, resize to portrait): the scene's channels are all back at rest, the camera is home, no sphere stays red or lit. Tests in Tasks 3, 7; `verify-minute` in Task 8.
3. A data refresh that changes the subjects (another disease has the most papers, the decile changes size, a disease loses its global figure): captions, seats and schedules follow the data. Tests in Task 3 on altered copies of the data.
4. A story left to play by itself must end at home with chips back, and a key pressed during a reveal must not leave a disease selected. Tests in Task 2; `verify-stories` in Task 8.
5. The detonation's push must put every sphere back exactly where it was, also after a skip or a scrub at that moment. Test in Task 5.

## Execution notes

Waves: 1 = Tasks 1 to 6 in parallel on disjoint files; 2 = Tasks 7 and 8; then the stage gate. `src/store.js` belongs to Task 1 in wave 1 and Task 7 in wave 2. `src/App.jsx` belongs to Task 2 in wave 1 and Task 7 in wave 2. `src/components/CameraRig.jsx` belongs to Task 7. Task 3 writes `src/minuteStore.js` first (its interface is below) because Tasks 1 and 6 import it.

Shared interface, fixed here:

```js
// src/minuteStore.js (zustand): useMinute
{ active: false, caption: null, clock: 0, act: 0, tally: { deaths: 0, papers: 0 },
  start(), stop(), next(),                 // visitor's actions
  _set(patch) }                            // the engine's writes
// caption: { lines: string[], data?: string } ; clock: whole seconds 0..60 shown as m:ss
// tally: flashes and sparks shown so far, drawn under the clock as "deaths 37 · papers 1"
// start() returns false and does nothing while overtureActive, tmPhase !== 'idle',
// storyActive, roulettePhase !== 'idle', a supernova is live, or active.
// sceneRefs.story = { on: false, flash: Float32Array(n), spark: Float32Array(n), lit: Float32Array(n), litMax: 0 }
// sceneRefs.nodeOffset = null | Float32Array(n * 3): added to every sphere's position while set
//   (Task 4 reads it in DiseaseNodes, so rings, motes and labels follow; Task 5 writes it and nulls it)
// window.__story = { start(id), step(n), hold(), state() } (Task 2): hold() stops self-advance for a still
```

---

## Wave 1

### Task 1: Home band, hint chips, selection framing

**Files:** Create `src/components/ui/HomeBand.jsx`, `tests/homeBand.test.js`, `src/utils/framing.js`, `tests/framing.test.js`. Modify `src/components/ui/StoryChips.jsx`, `src/components/ui/HintChips.jsx`, `src/components/HtmlOverlay.jsx`, `src/store.js` (`selectDisease` only), `src/components/SupernovaReveal.jsx` (prefocus distance only), `src/components/EdgeNetwork.jsx`, `src/index.css`, and the tests that pin them.

**Read first:** recon sections 1 and 3.

- [ ] **Step 1 (tests first):** `HomeBand` renders two `<button>`s: "Play 1990 to 2024" with the small line "35 years of papers in 30 seconds", and "Play one minute" with "Deaths and new papers at their real rate". The 1990, 2024 and 35 come from the Time Machine's year table, the 30 from the tour timeline's end rounded to the nearest 5; a test computes all four from the same modules. The first calls `startTimeMachine(true)`, the second `useMinute.getState().start()`. Under them the story row keeps its seven chips under the heading "Stories in the data". The band, the story row and the hint chips are not rendered while a disease is selected, a story, the tour or the minute story runs, or the opening is active.
- [ ] **Step 2:** Build it. Desktop: the two buttons side by side, centred above the heading and the chip row, the whole band clear of the legend bar and never taller than 150 px at 1440 by 900; phone: buttons stacked, full width less 16 px gutters, chips keep their grid. The buttons are the only filled controls on the page; the chips stay outlined. Keys: the buttons are in the tab order after the header.
- [ ] **Step 3:** Remove the hint chip "Try the Time Machine" and its dismissal rule; the other two chips stay. Delete the six unused `desc` strings in `StoryChips.jsx`.
- [ ] **Step 4:** `frameDistance({ rDrawn, ringR, mobile, fovDeg })` in `src/utils/framing.js`: on desktop the larger of 8 times the radius the sphere is drawn with in the current view and the distance at which the papers ring spans 84 percent of the frame height; 12 times the drawn radius on a phone as today, with the same ring rule. `selectDisease` and the story reveal's prefocus both use it (`sceneRefs.nodeRadius`, falling back to `nR(papers)`; the ring radius from the node frame). Tests: with fov 60 and no larger ring the sphere spans 0.21 to 0.23 of the frame height on desktop; a ring 3 times the sphere stays inside the frame. Link ribbons: `MAX_W` 0.5, `MIN_W` 0.1.
- [ ] **Step 5:** Port 5321. Stills into `docs/verify/recut/`: `s4-home-desktop.png`, `s4-home-phone.png`, `s4-selected-desktop.png` (Breast Cancer), `s4-selected-deaths.png` (Sepsis in the Mortality view: sphere and ring both in frame). Report the band's height and that no label, chip or button overlaps another at 1440, 1280, 1040 and 390 px wide.

### Task 2: Stories play by themselves

**Files:** Create `src/utils/storyTiming.js`, `tests/storyTiming.test.js`, `tests/storySequences.test.js`. Modify `src/components/StoryEngine.jsx`, `src/components/ui/StoryCaption.jsx`, `src/App.jsx` (the Escape handler and the film's key rule below only).

**Read first:** recon section 2 and section 12's story lines.

- [ ] **Step 1 (tests first, pure):** `readMs(caption)` = `max(3500, 1200 + 55 * characters)`; `stepMs(step)` = reveal (2450 for a subject step, 0 for a closing line) + `readMs`. `buildSequences` (exported): "Biggest Killers" is Sepsis, Heart Disease, Stroke, COPD, closing; "Most Researched" is Heart Disease, Breast Cancer, Lung Cancer, Type 2 Diabetes, closing. `killersClosing(diseases, subjects)` (exported, used by the engine at run time): for each subject, count the whole categories other than its own whose summed deaths (global-figure rows only) are smaller than the subject's own figure. If every subject beats at least 3 categories the closing line is "Each of these alone outranks entire categories of disease."; otherwise it is "The four largest death figures in the data." A test computes the counts from the data by the same rule and checks which line is used, and checks the fallback on an altered copy of the data. Mismatch closing becomes two lines: `A ${ratio}x research gap.` and `Papers per death: Cystic Fibrosis ${a}, Rheumatic Heart Disease ${b}.` with all three numbers computed.
- [ ] **Step 2:** The engine advances by itself after `stepMs`. Space, the right arrow, or a click on the caption moves on at once; during a reveal the request is remembered and applied when the reveal completes. Escape leaves: one listener only (in `App.jsx`), and leaving at any moment, mid-reveal included, ends with nothing selected, the camera flying home and the chips back. The timer stops while the tab is hidden. A story left alone ends at home.
- [ ] **Step 3:** `StoryCaption`: step dots (one per step, the current one filled, `aria-hidden`), and the hint line "space for next, esc to exit" (phone: "tap for next"). The per-frame border pulse loop is removed (a CSS animation instead). No "click to continue".
- [ ] **Step 4:** `window.__story = { start(id), step(n), hold(), state() }`: `start` begins a story as its chip does, `step(n)` shows step n, `hold()` stops self-advance so a still can be taken, `state()` returns `{ id, step, steps, phase, elapsedMs, stepMs }`. (Framing the subject with its ring is Task 1's.)
- [ ] **Step 5:** `App.jsx`: a key pressed on a focused control between film time 20.0 and 25.0 reaches the control (the skip listener ignores keys whose target is a button, link or input).
- [ ] **Step 6:** Port 5322: play "Biggest Killers" hands-off and report each step's start time against `stepMs`; press Escape mid-reveal and report the end state; stills `s4-story-killers-1.png` (Sepsis) and `s4-story-dots.png`.

### Task 3: "One minute": the numbers, the schedule, the store

**Files:** Create `src/minuteStore.js` (first), `src/utils/minuteStory.js`, `tests/minuteStory.test.js`, `tests/minuteStore.test.js`.

**Read first:** recon sections 5, 6 and 8; `src/utils/filmTimeline.js`.

**Produces (exact names):**
- `MINUTE` = `{ CLOCK: 60, END: 65, DRAIN_END: 2.0, MORPH0: 1.0, MORPH1: 4.5, OPEN_LINE: 0.5, A_TRAVEL0: 5.0, A_SEAT: 9.0, A_LINE: 9.4, A_OUT: 17.0, B_SEAT: 21.0, B_LINE: 21.4, B_OUT: 30.0, WIDE_SEAT: 36.0, WIDE_LINE: 36.4, WIDE_OUT: 49.0, LIT0: 49.5, LIT_STEP: 0.45, LIT_RISE: 1.2, LIT_LINE: 50.0, PULL0: 60.0, PULL1: 63.6, UNMORPH0: 61.2, UNMORPH1: 62.6, LINE2_AFTER: 2.2 }` and `MINUTE_ACTS = [0, 5.0, 17.0, 30.0, 49.5, 60.0]`.
- `lastYear(diseases)` (the year of the last value of `yearlyPapers`), `deathInterval(d)` and `paperInterval(d)` in seconds (`SECONDS_PER_YEAR` over `mortality`, over the last yearly papers value; `Infinity` for 0).
- `intervalWords(seconds)`: under 10 s one decimal unless it is .0 ("3.5 seconds", "9 seconds"); under 90 s whole seconds; under 90 min whole minutes; under 10 h "H hours M minutes" (no "0 minutes"); under 36 h whole hours; else whole days. Singular forms correct ("1 hour 33 minutes").
- `minuteSubjects(diseases)` -> `{ a, b, hero, lit: number[] }` (indices): `hero` = largest deaths with a global figure; `a` = most papers; `b` = lowest papers per death with a global figure, not `hero`, not `a`; `lit` = the ember decile of `igniteWeights`, ordered by papers per death ascending.
- `flashSchedule(diseases)` -> `{ t, i }[]` sorted, for global-figure diseases: first event at `phase(i) * interval` (a fixed hash in 0..1), then every `interval`, up to 60 s. `sparkSchedule(diseases)` -> `{ t, i }[]`: events at `(k + 0.5) / rate` where `rate` is the map's papers per second in the last year; the disease is a weighted pick by that year's papers using a fixed hash of `k`.
- `flashAt(t, times)` 0..1: the largest of the envelopes (rise 0.18, fall 1.1) of the events at or before `t`. `sparkAt(t, times)`: rise 0.1, fall 0.9. `litAt(t, order)` 0..1: a 1.2 s ramp starting at `LIT0 + order * LIT_STEP`, back to 0 across `PULL0` to `UNMORPH1`.
- `minuteFx(t, out)`: `desat`, `morph`, `glowSuppress`, `ember` as pure functions of `t` (drained and in deaths sizes from `MORPH1` to `UNMORPH0`, all at rest at 0 and at `END`).
- `minuteCaptions(diseases, subjects, counts, low)` -> the six captions with their times: (1) at 0.5: "One minute, in real time." with the data line "A red flash is one death. A white spark is one new paper." (`low`: "A flash is one death, at each disease's own rate."); (2) at `A_LINE`: `${label}. One death every ${words}.` then, 2.2 s later, a second line `One new paper every ${words}.`, data line `${mortalitySourceLabel} · PubMed, ${lastYear}`; (3) the same for B at `B_LINE`; (4) at `WIDE_LINE`: "The same minute, across the whole map." with `${n} diseases with a global death figure. Some figures overlap.`; (5) at `LIT_LINE`: `${n} diseases get the fewest papers for each death.` with "The lowest tenth by papers per death."; (6) at 60.0: `In that minute: ${flashes} deaths across ${n} diseases, ${sparks} new papers.` (singular "1 new paper") with `Figures for different diseases can overlap. Papers: PubMed, ${lastYear}.` Captions (2) to (5) end at their `_OUT` times; (5) ends at 60.0; (6) ends at 64.3.
- `minuteCues(captions)`, `actAt(t)`, `nextActTime(t)`, `tallyAt(t, flashes, sparks)` -> `{ deaths, papers }` (events at or before `t`).
- `useMinute` as in the shared interface. `start()` also clears the main store's selection, active mode and spotlight and hides the story row; `stop()` and the engine's end restore `storyVisible`.

- [ ] **Step 1:** Write `src/minuteStore.js` with its tests (refusal cases, `start` twice, `stop` restores).
- [ ] **Step 2 (tests first):** every function above. Altered copies of the data: another disease given the most papers, a decile member losing its global figure, a disease with 0 papers last year, all deaths halved. The captions carry no number that the test cannot recompute; no em dash; every count in caption (6) equals the schedules' lengths.
- [ ] **Step 3:** Implement. Report today's subjects, intervals in words, schedule sizes, and the six captions as they read today.

### Task 4: Scene channels: flash, spark, lit

**Files:** Modify `src/sceneRefs.js`, `src/components/DiseaseNodes.jsx`, `src/shaders/plasma.frag.glsl`, `src/shaders/plasma.vert.glsl`, `src/shaders/pulse.frag.glsl`, `src/shaders/pulse.vert.glsl`, `src/utils/nodeFrame.js`, `src/components/DataParticles.jsx`, `src/shaders/particle.vert.glsl`, `src/components/Rings.jsx`, `src/components/HighlightSystem.jsx`, `src/utils/igniteColor.js`, `src/utils/postfxGate.js`, `src/components/PostFX.jsx`. Create `tests/storyChannels.test.js`.

**Read first:** recon sections 6 and 7; `tests/ignitionSolo.test.js` for the house style of shader source tests.

- [ ] **Step 1:** `sceneRefs.story` as in the shared interface. While `story.on` is false nothing in the frame loop changes and no buffer is uploaded (prove it: draw calls and uploads at home unchanged).
- [ ] **Step 2:** Spheres (both shaders, same rule): a per-instance attribute carries `flash` and `lit`. `flash` mixes the colour toward ember red `(1.0, 0.23, 0.08) * 0.84`, never above 0.85 in any channel. `lit` ignites that sphere exactly as the film's hero ignites at the resting level: `ig = max(heroMask * igniteAmount, lit)`; the pulse terms apply only to the film's hero. Phone tier: `HighlightSystem` applies the same two rules to instance colours while `story.on`.
- [ ] **Step 3:** Particles and rings read `flash` and `spark` per disease from the node texture (add a row or use a free channel; say which). Embers of a flashing disease brighten and grow (still at most 0.84 and 3.5 px); motes of a sparking disease turn white at 0.84 and its ring brightens to at most 0.84 with a 1 px wider line. Embers must be visible whenever the spheres are at deaths size during the story (today they are held off by `uFilm` only in the opening).
- [ ] **Step 4:** Bloom gate: `bloomWanted` is also true while `story.litMax > 0.001`. Nothing else in this task wakes it.
- [ ] **Step 4b:** `sceneRefs.nodeOffset`: while it is a `Float32Array(n * 3)`, `DiseaseNodes` adds it to each sphere's position before the matrix and the node frame are written; `null` costs nothing. A spark also swells that disease's ring by up to 15 percent for its 0.9 s.
- [ ] **Step 5:** Port 5324, a scratch script that sets the arrays by hand through `window.__scene.story`: stills `s4-chan-flash.png`, `s4-chan-spark.png`, `s4-chan-lit.png` (desktop) and `s4-chan-phone.png`; `tools/scan-bloom.mjs`-style peak reading with flash and spark at 1 on every disease (must read under 0.1) and with `lit` at 1 on three diseases (bloom on those three only). `tools/verify-film.mjs --only seat,pulse,alone` still passes.

### Task 5: The Time Machine's 2020 moment and its labels

**Files:** Modify `src/components/TimeMachine.jsx`, `src/components/NodeLabels.jsx`, `src/utils/labelLayout.js`. Create `src/utils/detonation.js`, `src/components/TourBurst.jsx` (the mote burst: its own small `THREE.Points` with its own material, mounted by `TimeMachine.jsx`). Not yours: `DiseaseNodes.jsx`, the particle files and `postfxGate.js` (Task 4). The push reaches the spheres through `sceneRefs.nodeOffset` (shared interface above), which Task 4 reads; until Task 4's reader lands the push is invisible, which is expected. Tests: `tests/timeMachineTour.test.js`, `tests/timeMachineDetonation.test.js` (new), `tests/labelLayout.test.js`.

**Read first:** recon section 4.

- [ ] **Step 1 (tests first, pure):** `detonationPush(positions, centreIdx, t, out)` in `src/utils/detonation.js` -> offsets (x, y, z per sphere, written into `out`): spheres within 0.45 of the layout radius of COVID-19 move outward along their ray from it by up to 0.12 of the layout radius times a falloff, on a damped spring that is back within 0.5 units by 1.4 s and exactly 0 from 1.6 s; a skip, a scrub or an exit at any moment returns exact zeros. `burstCount(papersThatYear)` = `round(papers / PAPERS_PER_MOTE)` (95 today, computed in the test). Tour labels: at most 12 on screen, the current pause's subject always among them, none overlapping the subject's disc or the caption band.
- [ ] **Step 2:** The detonation: the push; a flash twice today's size whose colour and opacity keep the frame under the bloom threshold (peak reading under 0.1), timed in milliseconds (200 ms) not frames; a burst of `burstCount` motes in the motes' own look flying out over 1.2 s (one extra draw call alive only for that time; none on the phone tier). The tour's timeline, captions and end time do not change.
- [ ] **Step 3:** Labels as tested. Port 5325: `tools/verify-wave2.mjs` and `tools/verify-r6fix.mjs` still pass; stills `s4-tour-2020-a.png` (peak of the push), `s4-tour-2020-b.png` (0.8 s later), `s4-tour-labels.png` (the 1996 pause); the bloom peak across the 2020 moment.

### Task 6: Captions for any story, and the loose ends

**Files:** Modify `src/components/ui/OvertureCaption.jsx`, `tests/overtureCaption.test.js`, `src/components/ui/ExplodeOverlay.jsx`, `src/components/ui/MethodologyPanel.jsx`, `src/components/ui/Legend.jsx`, `src/utils/replay.js`, `src/utils/igniteWeights.js` (comment only), `tests/legendMethodology.test.js`. Create `src/components/ui/StoryClock.jsx`.

- [ ] **Step 1:** `OvertureCaption` draws the opening's caption while the opening is active and otherwise `useMinute`'s caption while it is active: same boxless style, shade and sizes. A line that leaves fades out over `DUR.ui` and the line that stays moves up with a transform transition instead of jumping (this also fixes the one-frame jump at film time 14.0). `StoryClock` shows `useMinute.clock` as `0:07`, top centre, 13 px, with the tally under it as `deaths 37 · papers 1` (11 px, the word "deaths" in ember red, "papers" in white), only while the minute story is active; no layout read per frame. `src/index.css` is Task 1's: style with inline styles or a `<style>` tag of your own. Tests: the film's captions render as before; the minute's caption renders; the counter still survives the line change.
- [ ] **Step 2:** `ExplodeOverlay` title "Research Gap". The "Sound" section of the Methodology panel is removed. The legend's "Methodology" is a real `<button>`. `igniteWeights.js` comment corrected without a typed papers number.
- [ ] **Step 3:** After "Replay the opening": `replayOpening()` marks the replay in session storage (inside try and catch); when the film ends on such a load the address loses `film=1` through `history.replaceState`. A hand-typed `?film=1` stays. Test both.
- [ ] **Step 4:** Port 5326: `tools/verify-film.mjs --only captions,skip,reduced,replay` and `tools/verify-film-contrast.mjs` still pass; a still of the film at 14.2.

## Wave 2

### Task 7: "One minute": the engine

**Files:** Create `src/components/MinuteStory.jsx`, `tests/minuteEngine.test.js`. Modify `src/components/CameraRig.jsx` (ownership flags only), `src/App.jsx` (mount, Escape), `src/store.js` (only what `start` guards need), `src/components/ui/SkipPill.jsx`, `src/components/NodeLabels.jsx` (hidden while the story runs), `src/components/HtmlOverlay.jsx` (mount `StoryClock`).

**Read first:** recon section 5; `OvertureSequence.jsx` for the pattern (channels, cues, `cameraPose`, the tail, the seat fallback, `__overture`); Task 3's and Task 4's reports.

- [ ] **Step 1 (tests first, pure parts exported from the component file):** the camera plan `minutePlan({ from, fromTarget, field, rest, portrait, aspect })` -> seats A and B from `heroSeat` (hero share 0.26 of the frame height, a fallback to a wide seat as the film has), a high wide seat (elevation 50 degrees, the whole layout sphere inside 80 percent of the shorter frame side), and paths between them from `travelPath` with clearance; `minutePose(plan, t, out)` pure: travel on the paths, a 4 percent push-in with a 3 degree arc during each close hold, a 12 degree turn during the wide hold, the pull-back to the rest seat with the film's handover; a held `seek(t)` equals playback at `t`. The end state after any exit: every `sceneRefs.fx` field at rest, `story.on` false, the three arrays zero, `useMinute.active` false.
- [ ] **Step 2:** The engine: on `active`, build the plan on the first frame, then each frame write the pose with `sceneRefs.cameraPose`, the fx channels, `story.flash/spark/lit`, the clock and due cues. Escape or the skip pill ("skip story") releases at once (a 1.2 s glide home, channels eased to rest); Space or the right arrow jumps to the next act; a tab hidden past the end lands in the end state. The hand: a drag or scroll takes the camera as in the film's tail and the story then ends cleanly. CameraRig treats the story as directed (no breathing, parallax or auto-rotate; owner 'tween'). The page's chrome (header, filter bar, legend, sidebar, tooltips, labels) is out of the picture for the story the way it is for the opening film: find the film's switch and use the same one, and list every file it made you touch in the report. The tally is written from `tallyAt` only when it changes. Reduced motion: five held frames (home, A, B, wide, home) joined by 300 ms dips. Phone: portrait seats, no sparks in the caption.
- [ ] **Step 3:** `window.__minute = { seek(t, frames), resume(), state() }` (`state`: `t`, `act`, `plan` seats, counts, `fx`, the largest `lit`).
- [ ] **Step 4:** Port 5327: per-frame recording of a full run (65.0 s on the wall within 0.2, camera clearance from every sphere at least 60 on every path, no frame over 50 ms after the first second); exits at 3, 12, 33, 52 and 61 s; stills every 5 s into `docs/verify/recut/s4-minute-{d,m}-SS.png` and `s4-minute-reduced-*.png`.

### Task 8: Tools for stage 4

**Files:** Modify `tools/shot.mjs`, `tools/perf-standin.mjs`, `tools/scan-bloom.mjs`, `tools/verify-ring.mjs`. Create `tools/verify-minute.mjs`, `tools/verify-stories.mjs`, `tools/record-story.mjs`.

- [ ] **Step 1:** `shot.mjs`: `--at minute:SEC` (through `__minute.seek`), `--at story:ID:STEP`, `--at tour:PAUSE`. `record-story.mjs --story minute|tour|ID --out x.mp4 [--mobile] [--reduced-motion]`: from home (a returning visitor), 2 s of home, the start, to 3 s after it ends, built on `record-opening.mjs`'s recorder.
- [ ] **Step 2:** `verify-minute.mjs [--mobile]`: length; captions in order with the strings recomputed from the data; flashes only on global-figure diseases and at the scheduled times within 0.15 s; the count in the last caption equals the events shown; bloom peak under 0.1 before `LIT0` and on from then; every exit of Review Focus 2 ends at rest; starting it during a story or the tour is refused; reduced motion; the phone tier.
- [ ] **Step 3:** `verify-stories.mjs`: each of the six stories plays by itself to home within the sum of `stepMs` plus 4 s; Space, right arrow and Escape; Escape mid-reveal leaves nothing selected; dots follow the step. `verify-ring.mjs` `story` task updated for self-play.
- [ ] **Step 4:** `perf-standin.mjs --minute` adds a `minute` phase (and fails if it has no frames); `scan-bloom.mjs --states` gains the minute story at 10, 25, 40 and 55 s.
- [ ] **Step 5:** Port 5328: run each new or changed script once and report its last lines. Then run every older `tools/verify-*.mjs` once and update whatever pins a behaviour this plan changed on purpose (the removed hint chip, click-to-continue stories, 5 radii, the label cap of 40, the panel title, a fuzz run that can now press "Play one minute"); each change is named in the report with the old and new rule. A failure that is not explained by this plan is reported, not edited away.

## Stage gate (controller)

- [ ] Look check: contact sheets of home, a selection, a story, the 2020 moment and "One minute" (desktop, phone, reduced motion). Anything that reads wrong goes into the fix round.
- [ ] One whole-stage review on the most capable model against design 5.4 and this plan's Review Focus. One fix round. One scoped re-review.
- [ ] `npx vitest run --exclude '.superpowers/**'` in full; `npm run build` and the entry file size.
- [ ] Every `tools/verify-*.mjs`, one at a time, then `scan-bloom.mjs` hands-off and `--states`.
- [ ] Alone, on the built site: stand-in and normal-window runs with `--start-tour` and `--minute`, capped; every phase 60 fps or better on the stand-in at load level 0. Into `docs/perf/recut-relight.md` under "After stage 4".
- [ ] Recordings into `docs/verify/recut/`: `s4-home-and-story.mp4`, `s4-tour.mp4`, `s4-one-minute.mp4`, `s4-one-minute-phone.mp4`, `s4-one-minute-reduced.mp4`.
- [ ] Rebuild `dist` for the preview on port 5280. Ledger and memory updated. Report to the owner and stop before stage 5.
