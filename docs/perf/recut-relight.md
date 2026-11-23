# Recut and relight: measurements

All runs on the same machine: a MacBook Pro with an M2 Max and a 144 Hz
display, Chrome, production build served locally, hands off after the one
click on the title screen. Tool: `tools/perf-standin.mjs`.

The stand-in run draws 4.5 times the pixels (a 3055 by 1909 window at pixel
ratio 2) to approximate a base M1's graphics. That ratio comes from published
benchmark figures as remembered. It is an estimate until someone runs a real
M1.

## Starting point (live code, commit 481c9ac)

Mean frames per second by phase.

| Phase | Normal window | M1 stand-in | Draw calls per frame |
|---|---|---|---|
| Assembly | 144.0 | 81.5 | 59 |
| Beat 1, attention | 144.0 | 70.6 | 200 |
| Beat 2, the thesis | 144.0 | 76.7 | 59 |
| Beat 3, release | 144.0 | 74.1 | 189 |
| Time Machine tour | 144.0 | 72.9 | 172 |
| Home at rest | 138.4 | 54.3 | 189 |

Notes

- At the normal window the display caps the reading at 144.
- In the stand-in the median frame takes 13.8 to 13.9 ms in the film and the
  tour, which is every second refresh of a 144 Hz display, and 20.0 ms at
  rest, which is every third.
- Through the film and the tour the canvas is 1440 by 900 while the scene is
  drawn at 2160 by 1350. At rest the canvas becomes 2160 by 1350.
- In the stand-in the resting pixel ratio stepped down from 1.5 to 1.25, but
  the scene kept being drawn at the larger size, so the step bought nothing.

## Starting point, uncapped (commit 64bc78e)

The same runs with Chrome's frame limiter off (`--uncapped`), which reads what
the machine can produce instead of a number rounded to the display's refresh
rate. These are the numbers the gates use.

| Phase | Normal window | M1 stand-in |
|---|---|---|
| Assembly | 289.8 | 50.4 (start-up stall, see note) |
| Beat 1, attention | 235.8 | 77.8 |
| Beat 2, the thesis | 294.0 | 82.9 |
| Beat 3, release | 260.6 | 64.3 |
| Time Machine tour | 180.2 | 70.4 |
| Home at rest | 123.2 | 54.4 |

Note: in the stand-in the assembly row includes a stall in its first second
(the median frame there is 0.8 ms and the mean is dragged down by a few very
long frames while the large buffers are created), so read it with care.

## Existing browser checks on the untouched code

| Script | Result |
|---|---|
| `verify-fuzz.mjs` | 38 of 40, both misses caused by a tooling reload, not the site |
| `verify-r6fix.mjs` | 22 pass, 0 fail |
| `verify-ring.mjs` | 30 pass, 0 fail |
| `verify-wave3.mjs` | 3 pass, 0 fail |
| `verify-wave4.mjs` | 2 pass, 1 fail ("the isolated channel stays inside (0.1%, 1.0%) of R0 at every phase") |
| `verify-dpr.mjs` | passes |
| `verify-wave2.mjs` | 4 pass, 1 fail (fails on the untouched code) |

## After stage 1, the speed work (commit 668775d)

Same machine, same tool, pixel ratio 1.5 held in every phase (load level 0).
The new last row holds one disease selected for 10 seconds, which is the
heaviest steady state: the background blur and bloom are both on.

### Frame limiter on (the display caps the reading at 144)

| Phase | Normal before | Normal now | Stand-in before | Stand-in now | Draw calls before | Draw calls now |
|---|---|---|---|---|---|---|
| Assembly | 144.0 | 143.8 | 81.5 | 140.7 | 59 | 9 |
| Beat 1, attention | 144.0 | 144.0 | 70.6 | 123.8 | 200 | 10 |
| Beat 2, the thesis | 144.0 | 144.0 | 76.7 | 119.3 | 59 | 36 |
| Beat 3, release | 144.0 | 144.0 | 74.1 | 128.9 | 189 | 9 |
| Time Machine tour | 144.0 | 144.0 | 72.9 | 106.2 | 172 | 9 |
| Home at rest | 138.4 | 144.0 | 54.3 | 88.2 | 189 | 9 |
| One disease selected | 107.8 | 123.0 | 40.3 | 44.7 | 99 to 110 | 60 |

In the stand-in no frame after the click takes longer than 42 ms in any
phase. The starting point had two 125 ms frames at rest.

### Frame limiter off

| Phase | Normal before | Normal now | Stand-in before | Stand-in now |
|---|---|---|---|---|
| Assembly | 289.8 | 351.3 | 50.4 | not readable, see below |
| Beat 1, attention | 235.8 | 427.9 | 77.8 | 140.8 |
| Beat 2, the thesis | 294.0 | 459.1 | 82.9 | 151.1 |
| Beat 3, release | 260.6 | 499.6 | 64.3 | 173.8 |
| Time Machine tour | 180.2 | 209.4 | 70.4 | 98.4 |
| Home at rest | 123.2 | 168.7 | 54.4 | 95.8 |
| One disease selected | not measured | 192.5 | not measured | 51.9 |

How to read the limiter-off runs. With the limiter off, Chrome hands frames
to the graphics process faster than they are drawn, and a call that has to
wait for the graphics process then blocks for a long time. Single frames of
1 to 5.4 seconds appear at the click, 3.65 s later, and at three points in the
tour. Each one coincides with the first use of a shader program. The same
moments take under 50 ms with the limiter on, and the starting point shows
the same stalls (2.2 s at the click). So the limiter-off assembly reading in
the stand-in (7 frames in 5.5 s in this run) is the stall and not the cost of
drawing. The limiter-on tables are the more reliable evidence. The limiter-off
means are kept as a rough second reading, with every frame counted.

### What changed for the picture

- The film, the tour and every camera move are drawn at the full pixel ratio.
  Before, the canvas was 1440 by 900 during motion while the scene was drawn
  at 2160 by 1350 and scaled down, so the cost was paid and the sharpness was
  thrown away.
- Before, the stand-in's resting pixel ratio had already stepped down to
  between 1.0 and 1.25 without any gain in speed. Now it holds 1.5 at 88 fps.

### Where it is still short

- One disease selected runs at 44.7 fps in the stand-in at pixel ratio 1.5
  (40.3 before). With the quality governor left free, it steps to pixel ratio
  1.25 about 3.4 seconds into the selection and then runs at 57.7 fps. The
  step itself costs one frame of 76 to 96 ms.
- No real M1 and no Safari run exists yet.

### Browser checks at commit 668775d

| Script | Result |
|---|---|
| `npx vitest run` | 490 of 490 |
| `verify-fuzz.mjs` | 40 of 40 |
| `verify-r6fix.mjs` | 22 pass, 0 fail |
| `verify-ring.mjs` | 30 pass, 0 fail |
| `verify-wave3.mjs` | 3 pass, 0 fail |
| `verify-wave4.mjs` | 2 pass, 1 fail (the same failure as on the untouched code) |
| `verify-dpr.mjs` | passes: 3,214 frames from the first film frame to the end of the tour, canvas and effect buffers 2160 by 1350 on every one |
| `verify-wave2.mjs` | 4 pass, 1 fail (the same failure as on the untouched code) |
| `verify-edges.mjs` (new) | 13 pass, 0 fail |

`verify-r6fix.mjs` has one check close to its threshold (HIV/AIDS must lead
the next sphere by 1.30 at its 1996 pause; it reads 1.34 to 1.40). It failed
once at 1.29 to 1.31 while other browser work was running on the machine, so
run these checks alone.

Entry JavaScript file: 921 kB before, 457 kB now. The disease insight text
(479 kB) loads the first time a disease is selected.

## After stage 2, the look (commit 62ab406)

Same machine, same tool, pixel ratio 1.5 held in every phase (load level 0).
New in the picture: a light from the centre, depth haze that follows the
camera, a ring for every disease in the Mortality view, 20,039 motes (1 per
1,000 papers) and 5,839 embers (1 per 10,000 deaths a year). The tool reports
25,878 particles drawn, which is all of them.

Two rows are new. "One disease selected" was measured with Breast Cancer in
stage 1, so that row is repeated with Breast Cancer here; the plan for this
stage asked for Sepsis, which is a smaller sphere on screen in the Papers
view. "Mortality view at rest" holds the Mortality view for 12 seconds with
nothing selected.

### Frame limiter on (the display caps the reading at 144)

| Phase | Normal, stage 1 | Normal, stage 2 | Stand-in, stage 1 | Stand-in, stage 2 | Draw calls, stage 1 | Draw calls, stage 2 |
|---|---|---|---|---|---|---|
| Assembly | 143.8 | 144.0 | 140.7 | 134.4 | 9 | 10 |
| Beat 1, attention | 144.0 | 143.8 | 123.8 | 113.2 | 10 | 11 |
| Beat 2, the thesis | 144.0 | 144.0 | 119.3 | 114.3 | 36 | 38 |
| Beat 3, release | 144.0 | 144.0 | 128.9 | 119.1 | 9 | 11 |
| Time Machine tour | 144.0 | 144.0 | 106.2 | 107.2 | 9 | 10 |
| Home at rest | 144.0 | 144.0 | 88.2 | 80.8 | 9 | 10 |
| One disease selected, Breast Cancer | 123.0 | not measured | 44.7 | 47.9 | 60 | 61 |
| One disease selected, Sepsis | not measured | 144.0 | not measured | 63.6 | not measured | 61 |
| Mortality view at rest | not measured | 144.0 | not measured | 89.2 | not measured | 11 |

The look costs 4 to 11 frames per second in the film and 7 at rest on the
stand-in. Every phase except the selected state stays above 80. No load level
step happened in any run.

### Frame limiter off

| Phase | Normal, stage 1 | Normal, stage 2 | Stand-in, stage 1 | Stand-in, stage 2 |
|---|---|---|---|---|
| Assembly | 351.3 | 332.8 | not readable | not readable (22.9, the same shader stall) |
| Beat 1, attention | 427.9 | 336.4 | 140.8 | 119.0 |
| Beat 2, the thesis | 459.1 | 377.3 | 151.1 | 138.9 |
| Beat 3, release | 499.6 | 413.9 | 173.8 | 154.9 |
| Time Machine tour | 209.4 | 235.3 | 98.4 | 103.3 |
| Home at rest | 168.7 | 181.5 | 95.8 | 90.0 |
| One disease selected, Sepsis | not measured | 179.8 | not measured | 68.8 |
| Mortality view at rest | not measured | 201.4 | not measured | 102.3 |

As in stage 1, the limiter-on table is the more reliable evidence.

### The two options, on the stand-in with the limiter on

| Run | Home at rest | Mortality view at rest | Selected, Sepsis | Selected, Breast Cancer |
|---|---|---|---|---|
| As built (blur drawn at two thirds resolution) | 80.8 | 89.2 | 63.6 | 47.9 |
| Research links faintly visible at rest (`?links=1`) | 76.3 | 83.0 | 68.0 | not measured |
| Background blur at half resolution (`?dofres=0.5`) | 80.2 | 88.7 | 68.1 | 50.5 |

- Links at rest cost about 4.5 frames per second at rest and 6 in the
  Mortality view. In that build the link ribbons are rebuilt on every frame
  while they show.
- The selected state with Sepsis read 63.6, 68.0 and 68.1 across three runs,
  two of them at the built two thirds resolution, so run-to-run spread is about 4.5 and
  the half-resolution blur shows no gain there. With Breast Cancer it gains
  2.6 (47.9 to 50.5).

### Where it is still short

- One large disease selected (Breast Cancer) runs at 47.9 frames per second
  on the stand-in at pixel ratio 1.5. It was 44.7 after stage 1 and 40.3 at
  the start. The half-resolution blur does not fix it.
- No real M1 and no Safari run exists yet.

### Browser checks at commit 62ab406

| Script | Result |
|---|---|
| `npx vitest run --exclude '.superpowers/**'` | 560 of 560 |
| `npm run build` | main script 485.57 kB (456.54 kB after stage 1) |
| `verify-fuzz.mjs` | 40 of 40, twice |
| `verify-r6fix.mjs` | 22 pass, 0 fail |
| `verify-ring.mjs` | 30 pass, 0 fail |
| `verify-wave2.mjs` | 4 pass, 1 fail (the same failure as on the untouched code) |
| `verify-wave3.mjs` | passes |
| `verify-wave4.mjs` | 2 pass, 1 fail (the same failure as on the untouched code) |
| `verify-dpr.mjs` | passes: 3,214 frames, canvas and effect buffers 2160 by 1350 on every one |
| `verify-edges.mjs` | 13 pass, 0 fail |
| `verify-look-light.mjs` (new) | all pass; far third of the field at 0.74 to 0.75 of the near third's brightness, mean of eight camera positions |
| `verify-look-rings.mjs` (new) | all pass, checks a to o |
| `verify-look-particles.mjs` (new) | all pass, checks a to l |
| `scan-bloom.mjs --states` | passes: 0.000 in every state without a pointer; 0.042 and 0.051 on the two pointer hovers (0.035 and 0.031 in the run before) |

The random white flash seen in stage 1 came from one term of the sphere
shader overflowing at sphere edges. It is guarded now: the Time Machine and
the year drag read 0.000 on every frame, where an earlier run read 0.67 and
7.7.

### After the owner's review of stage 2 (2026-11-23)

Two changes were made after the tables above and are not measured again here;
the stage 3 gate measures the result.

- The spheres keep the fixed key light, as on the live site. The light from
  the centre stays in the code as an option (`?light=1`).
- With one disease selected, the blur now focuses on that disease. Before, on
  this branch and on the live site, the blur had no focus point (focus
  distance 0, range 0.04) and the whole frame was blurred equally, the selected
  sphere included. The same passes run as before, so the cost is the same.

## After stage 3, the film (code 3d31305, build of d69eee8)

Same machine, same tool, frame limiter on (the display caps the reading at
144), pixel ratio 1.5 held in every phase (load level 0, no level step in
either run). The opening is now one film of 25 seconds: the fly-in plays
behind the title, the film travels to Sepsis and holds still while it ignites,
and nothing starts the Time Machine tour by itself, so the tour was started by
the tool 3 seconds after the film ended. Two phases are new: "Title" (the wait
on the title screen after the fly-in) and "Hold" (the still close-up of the
ignited sphere, film time 11 to 20). The film's old beats 2 and 3 are not the
same stretches of time as in stage 2, so those rows are not compared.

| Phase | Normal window | Stand-in (3055 by 1909 at pixel ratio 2) | Draw calls |
|---|---|---|---|
| Assembly (the fly-in) | 143.8 | 134.0 | 10 |
| Title | 143.9 | 119.2 | 11 |
| Beat 1, attention | 144.0 | 113.5 | 11 |
| Beat 2, the travel | 144.0 | 131.3 | 10 |
| Hold, the ignition | 143.9 | 119.9 | 38 |
| Beat 3, release | 144.0 | 118.6 | 10 |
| Time Machine tour | 144.0 | 106.7 | 10 |
| Home at rest | 144.0 | 80.8 | 10 |
| One disease selected, Sepsis | 144.0 | 66.1 | 61 |
| Mortality view at rest | 144.0 | 87.8 | 11 |

Every phase is above 60 frames per second on the stand-in. Against stage 2 on
the stand-in: the fly-in 134.0 (134.4), beat 1 113.5 (113.2), the tour 106.7
(107.2), home at rest 80.8 (80.8), Sepsis selected 66.1 (63.6), the Mortality
view 87.8 (89.2). The film added no cost at rest. The entry file is 515.66 kB
(486 kB before the film; the cap is 921 kB).

Raw results: `docs/verify/recut/s3-standin.json` and `s3-normal.json`.

## After stage 4, home, stories and "One minute" (code and build of 1396384)

Same machine, same tool, frame limiter on (the display caps the reading at
144), pixel ratio 1.5 held in every phase (load level 0, no level step in
either run). Stage 4 added the home band, self-playing stories, the push and
burst at 2020 in the Time Machine tour, and a new self-playing story, "One
minute" (60 seconds in real time: a red flash for each death, a white spark
for each new paper). One phase is new: "One minute", the whole story from the
press to its return to home (65 seconds). The tour was started by the tool 3
seconds after the film ended, as in stage 3.

| Phase | Normal window | Stand-in (3055 by 1909 at pixel ratio 2) | Draw calls |
|---|---|---|---|
| Assembly (the fly-in) | 143.8 | 133.3 | 10 |
| Title | 143.7 | 118.0 | 11 |
| Beat 1, attention | 143.8 | 112.1 | 11 |
| Beat 2, the travel | 144.0 | 128.2 | 10 |
| Hold, the ignition | 144.0 | 115.5 | 38 |
| Beat 3, release | 143.8 | 116.1 | 10 |
| Time Machine tour | 144.0 | 123.7 | 10 |
| Home at rest | 144.0 | 81.8 | 10 |
| One disease selected, Sepsis | 144.0 | 65.3 | 61 |
| Mortality view at rest | 144.0 | 87.7 | 11 |
| One minute | 144.0 | 126.8 | 10 |

Every phase is above 60 frames per second on the stand-in. Against stage 3 on
the stand-in: the fly-in 133.3 (134.0), the hold 115.5 (119.9), the tour 123.7
(106.7), home at rest 81.8 (80.8), Sepsis selected 65.3 (66.1), the Mortality
view 87.7 (87.8). "One minute" costs nothing extra: it draws the same 10 calls
as home, and its median frame is 7.0 ms on the stand-in. The lowest phase is
still one disease selected (61 draw calls), as before this stage.

The seat searches for "One minute" are worked out ahead of the press, in
slices of at most 4 ms, starting 1.5 seconds after home comes to rest. In
headless Chrome no slice ran over 4.3 ms and no frame ran over 16.8 ms in the
2 seconds after the film hands over or the 4 seconds after a returning
visitor's home appears (24 runs, desktop and phone emulation). This was not
measured in Safari.

The entry file is 584.82 kB (515.66 kB after stage 3; the cap is 921 kB).

Raw results: `docs/verify/recut/s4-standin.json` and `s4-normal.json`.

## After stage 5, the gate (build of 151e5d6)

The gate ran once, alone on the machine, on the build of commit 151e5d6 with
a clean tree (entry file `index-DPYVy4ET.js`), on 2026-11-23. Tool:
`node tools/gate.mjs`. Record: `docs/verify/recut/gate.json`; one log per
step in `docs/verify/recut/gate/`. 42 of 43 steps passed. Between stage 4 and
this gate the stories were rewritten for a general audience and a third
story, "To the edge", was added, so the gate measures that code too.

### The seven lines of design section 6

| Line | What it asks | Result | Evidence |
|---|---|---|---|
| 1 | Stand-in: 60 fps or better in every phase at load level 0 | PASS by comparison; no direct reading on a quiet machine yet | In paired runs this build was as fast as the stage 4 build in all 11 phases both have (0.997 to 1.021 times), and stage 4 passed this line on a valid reading. Read directly, one phase was under 60 (Sepsis selected, 59.5) while another app was drawing; the stage 4 build read 58.2 and 59.3 in the same minutes. See below. `docs/verify/recut/s5-standin.json`, `s5q-ref4-standin-a.json`, `s5q-ref4-standin-b.json`; `tools/perf-standin.mjs` |
| 2 | Normal window: no phase slower than the live site | PASS | In paired runs with the limiter off this build was 1.28 to 1.58 times as fast as the starting point's build in every phase both have; with the limiter on it held 144 in every phase. See below. `docs/verify/recut/s5-normal-uncapped.json`, `s5q-base-normal-uncapped-a.json`, `s5q-base-normal-uncapped-b.json`, `s5-normal.json`; `tools/perf-standin.mjs` |
| 3 | One real M1 run, 55 fps or better in every phase | OPEN | Not made: it needs a person with an M1. `npm run m1`, see `docs/perf/m1-run.md`; results would land in `docs/verify/recut/m1/` |
| 4 | `npm test` passes, and each `tools/verify-*.mjs` passes | FAIL on one check, which stays open | The suite passes (1602 tests). Every browser check passed except `r6fix-hiv-pause`, an unstable check (see below). `docs/verify/recut/gate/suite.log`, `r6fix.log` |
| 5 | The first file no larger than today's, and the title no later | PASS | `index-DPYVy4ET.js` is 633767 bytes (limit 921000) and 203243 gzipped (limit 277000); the title is 1 ms earlier unthrottled and 396 ms earlier throttled. `docs/verify/recut/gate/build.log`, `title-base.json`, `title-now.json`; `tools/measure-title.mjs` |
| 6 | Phone and reduced-motion frames: no layout change but the listed ones | Not clean | Differences the design does not list, listed below. `docs/verify/recut/s5-mobile-*.png`, `s5-reduced-home.png` against the `live-*` stills; `tools/shot.mjs` |
| 7 | The owner has accepted each stage's visual review | The owner's | Stages 0 to 4 were reviewed at the time. The stories rewrite and "To the edge" have not been reviewed yet |

### The gate's steps

| Step | Result |
|---|---|
| `suite` | pass |
| `minute-desktop`, `minute-mobile`, `minute-720` | pass (54 of 54, 53 of 53, 11 of 11) |
| `edge-desktop`, `edge-mobile` | pass (24 of 24, 25 of 25) |
| `stories` | pass (17 of 17) |
| `film-desktop`, `film-mobile` | pass (26 of 26, 25 of 25) |
| `contrast-desktop`, `contrast-mobile` | pass (41 measurements each, lowest 5.52 and 4.98) |
| `fuzz` | pass (40 of 40) |
| `r6fix` | FAIL: `r6fix-hiv-pause`, lead 1.28 on all four samples |
| `ring` | pass |
| `wave2-*` (10 steps), `wave3-*` (6 steps), `wave4-*` (5 steps, `wave4-stars` included) | all pass |
| `dpr` | pass |
| `edges` | pass (12 checks) |
| `look-light`, `look-rings`, `look-particles` | pass |
| `bloom-handsoff`, `bloom-states` | pass |
| `build` | pass: 633767 bytes (limit 921000), 203243 gzipped (limit 277000) |

The failed check asks that HIV/AIDS lead the next sphere by 1.30 at its 1996
pause in the tour. Run alone, four times each, it passed 3 of 4 times on this
code (leads 1.28 to 1.35) and 2 of 4 times on the stage 4 code, f5d7385
(leads 1.28 to 1.36). The camera's distance at the pause differs from run to
run (966 to 979), and the lead follows it. So the check is unstable, and this
work did not move it; the stage 1 notes above already say it sits close to
its threshold. It is recorded as failed in this run, and the gate was not
rerun until it passed. A fix would start the tour from a camera at rest in the
check, or make the pause's seat independent of where the camera's orbit
stands.

### Frame rate: paired runs (2026-11-24)

The first attempt, on 2026-11-23, was taken while Safari, the owner's
browser, was drawing on the graphics chip. Every phase read about a third
low, phases this work never touched included. Those four files are kept in
`docs/verify/recut/s5-disturbed/` as a record only, and their table is in
this file's history (commit 463a1a9).

On 2026-11-24 Safari's page was closed, but the Mac was still in use: the
ChatGPT app was in front and working. A one-minute test reading of this build
came out 10 to 15 percent under stage 4 in every phase, the fly-in included
(`s5-calib.json`), so a plain rerun would have been spoiled again. The runs
were paired instead: a reference build and this build, measured back to back,
one at a time, the reference before and after. Whatever else the machine is
doing falls on both alike, as long as it is steady over the 12 minutes a pair
takes, and the before and after runs show whether it was.

Three builds were measured: this build (151e5d6, `index-DPYVy4ET.js`), the
stage 4 build (f5d7385) and the starting point's build (64bc78e). Today's tool
cannot drive the starting point's build, so that one was measured with its own
copy of `tools/perf-standin.mjs`. Beside each run, the graphics time of every
other app was recorded (the method of `tools/gpu-by-app.mjs`;
`docs/verify/recut/s5q-graphics-by-app.json`). The display was on for the six
paired runs (01:34 to 01:55).

#### Line 1: the stand-in, limiter on

The stage 4 build's options were this build's without `--edge`, a story it
does not have.

| Phase | Stage 4 build, before | This build | Stage 4 build, after | This build against the two | Stage 4's valid reading |
|---|---|---|---|---|---|
| Assembly (the fly-in) | 119.6 | 121.6 | 121.2 | 1.010 | 133.3 |
| Title | 103.1 | 107.5 | 107.6 | 1.021 | 118.0 |
| Beat 1, attention | 99.7 | 102.7 | 103.1 | 1.012 | 112.1 |
| Beat 2, the travel | 114.1 | 118.3 | 118.5 | 1.017 | 128.2 |
| Hold, the ignition | 104.7 | 107.7 | 108.2 | 1.011 | 115.5 |
| Beat 3, release | 104.7 | 107.5 | 107.4 | 1.014 | 116.1 |
| Time Machine tour | 111.0 | 114.6 | 114.4 | 1.017 | 123.7 |
| Home at rest | 74.1 | 75.2 | 75.8 | 1.003 | 81.8 |
| One disease selected, Sepsis | 58.2 | 59.5 | 59.3 | 1.012 | 65.3 |
| Mortality view at rest | 76.7 | 79.1 | 78.7 | 1.018 | 87.7 |
| One minute | 115.0 | 114.6 | 115.0 | 0.997 | 126.8 |
| To the edge | none | 107.8 | none | none | none |

"Against the two" is this build's reading over the mean of the stage 4
build's two. Against the stage 4 run taken right after it, this build is
within 1 percent in every phase (0.992 to 1.005).

What the pair says: in every phase both builds have, this build is as fast as
the stage 4 build. Stage 4 passed this line on a valid reading (its lowest
phase was Sepsis selected, at 65.3). So this build meets line 1 by
comparison. "One minute" is a longer story now (99.7 s with its lesson,
against 65 s), and it costs the same per frame. "To the edge" has no
reference; it read 107.8 directly.

What the direct reading says: one phase is under 60, Sepsis selected at 59.5.
The stage 4 build read 58.2 and 59.3 in the same minutes, against its valid
65.3, so the conditions cost every phase about 10 percent. During these three
runs the window server held 17 to 18 percent of the graphics chip's time and
the ChatGPT app 2 to 6 percent (10.2 in one 20-second sample).

Line 1 is recorded as passed by comparison, not by a direct reading. A direct
reading needs the display on and no other app drawing, and is one run of
about 5 minutes:

```bash
node tools/gpu-by-app.mjs
```

```bash
node tools/with-server.mjs --preview --port 5281 -- tools/perf-standin.mjs --standin --label s5-standin --floor 60 --select sepsis --deaths-seconds 12 --start-tour --minute --edge
```

#### Line 2: the normal window

Limiter off, the starting point's build before and after. Its tool measures
the film's three beats, the tour and home at rest, so those are the rows a
pair exists for. The last column is this build with the limiter on.

| Phase | Starting point's build, before | This build | Starting point's build, after | This build against the two | Starting point as recorded | This build, limiter on |
|---|---|---|---|---|---|---|
| Assembly (the fly-in) | 301.9 | 438.1 | 306.6 | 1.44 | 289.8 | 144.0 |
| Beat 1 | 241.9 | 315.1 | 246.1 | 1.29 | 235.8 | 144.0 |
| Beat 2 | 301.6 | 408.3 | 307.1 | 1.34 | 294.0 | 144.0 |
| Beat 3 | 269.0 | 396.9 | 275.0 | 1.46 | 260.6 | 144.0 |
| Time Machine tour | 190.4 | 299.0 | 187.4 | 1.58 | 180.2 | 144.0 |
| Home at rest | 130.8 | 167.2 | 130.1 | 1.28 | 123.2 | 143.9 |
| Title | none | 324.3 | none | none | none | 144.0 |
| Hold, the ignition | none | 379.9 | none | none | none | 144.0 |
| One disease selected, Sepsis | none | 200.4 | none | none | none | 144.0 |
| Mortality view at rest | none | 173.0 | none | none | none | 144.0 |
| One minute | none | 350.2 | none | none | none | 144.0 |
| To the edge | none | 339.5 | none | none | none | 144.0 |

This build is 1.28 to 1.58 times as fast as the starting point's build in
every phase both have, and with the limiter on it holds the display's 144 in
every phase with no frame over 25 ms (the worst frame is 21.9 ms, at rest;
8.7 to 14.0 ms elsewhere). Line 2 passes. The starting point's build read 3
to 6 percent above its own recorded table, so the machine was no slower for
this pair than when the starting point was taken. The film was recut in
stage 3, so a beat today is not the same stretch of time as the starting
point's beat. During these runs the window server held 18 to 22 percent of
the graphics chip's time and the ChatGPT app about 2 percent (7.9 in one
20-second sample).

Two things to know when reading a limiter-off figure:

- It measures how many frames the machine can produce, not how evenly they
  arrive. With the limiter off this build's tour is made of bursts: the
  median frame is 0.6 ms, and three or four times a second one frame takes
  200 to 300 ms, most likely while the graphics chip works through the
  frames already sent (this was not looked into further). 96 such frames
  hold 71 percent of the tour's time (62 frames and 67 percent in the
  run of 2026-11-23; 28 and 40 frames, 4 and 6 percent, for the starting
  point's build, whose frames are heavier and do not run ahead). The same
  phase with the limiter on has no frame over 8.7 ms. So evenness is read
  from the limiter-on runs only.
- The limiter-off runs also carry single long stalls while shaders compile,
  as the stage 1 notes describe: 1314.0 ms in the fly-in and 1899.0 ms in
  beat 2 here.

The limiter-on run of the normal window (`s5-normal.json`) started at 01:55.
The display went to sleep at 01:59, 3 minutes 40 seconds into it, so its two
stories were measured with the display asleep.

#### The stand-in with the limiter off: a record only

This run (`s5-standin-uncapped.json`, 02:00 to 02:06) was taken entirely with
the display asleep and nothing else on the graphics chip. Nothing was being
composited, so it is not comparable with the runs above, and no line is read
from it.

| Phase | Stand-in, limiter off |
|---|---|
| Assembly (the fly-in) | 133.5 |
| Title | 144.6 |
| Beat 1, attention | 114.8 |
| Beat 2, the travel | 90.4 |
| Hold, the ignition | 155.8 |
| Beat 3, release | 154.1 |
| Time Machine tour | 125.3 |
| Home at rest | 85.5 |
| One disease selected, Sepsis | 71.1 |
| Mortality view at rest | 102.1 |
| One minute | 126.9 |
| To the edge | 117.8 |

Its fly-in, beat 2 and tour rows include single shader stalls of 3651.2,
5261.3 and 3326.4 ms.

#### What was watched in these runs

- The load level stayed at 0 in the six runs made with today's tool, with
  no step, and none of them had hidden time, an input, a resize, a lost
  graphics context or a page error. The starting point's own tool does not
  record these.
- On the stand-in with the limiter on, frames over 25 ms: home at rest 166
  (the stage 4 build 181 in its first run), the Mortality view 11, "One
  minute" 4, "To the edge" 1, the fly-in and the tour 3 each, beat 2 one. At rest
  nearly all are 27 to 28 ms, four refreshes of a 144 Hz display: frames
  that missed a refresh, not stalls.
- One frame of 152.1 ms on the stand-in, the frame of the press that starts
  "One minute" (41.7 ms in the run of 2026-11-23; 48.5 ms for the stage 4
  build today). It is one frame in one run; the M1 run is the place to look
  for it again.

Raw results: `docs/verify/recut/s5-standin.json`, `s5-normal.json`,
`s5-normal-uncapped.json`, `s5-standin-uncapped.json`,
`s5q-ref4-standin-a.json`, `s5q-ref4-standin-b.json`,
`s5q-base-normal-uncapped-a.json`, `s5q-base-normal-uncapped-b.json`,
`s5-calib.json`; the tool's printed tables in `s5q-logs/`.

### The title time

Median time from navigation to the title's heading, three rounds of five
cold loads each, the live code's build (481c9ac) and this build, alternating.
Tool: `tools/measure-title.mjs`, then `--compare base now`.

| Condition | Live code | This build | Difference | Allowance |
|---|---|---|---|---|
| Unthrottled | 1547 ms | 1546 ms | 1 ms earlier | 50 ms |
| Throttled | 6708 ms | 6312 ms | 396 ms earlier | 50 ms |

Raw results: `docs/verify/recut/title-base.json`, `title-now.json`.

### The M1 kit, and Safari on this Mac

`node tools/verify-m1-kit.mjs`: 69 of 69 checks passed. Its full run (headed
Chrome, normal window, this Mac, automatic click) gave frames in every phase,
"To the edge" included, with no load level step. It is not an M1 reading.
Stills: `docs/verify/recut/m1-kit-running.png`, `m1-kit-done.png`.

One kit run in Safari on this Mac was planned as a first Safari reading. It
was not obtained: the kit printed its start lines and no result arrived in 12
minutes. Nobody could see what the Safari window showed. It is open: look at
that window and run it again with the window in front.

### A capped display

A browser held below 55 frames a second (Low Power Mode in Safari, Energy
Saver in Chrome, a 50 Hz panel) misses the frame budget whatever the site
draws. The load governor (`src/utils/loadLevel.js`) now notices that giving
up quality did not shorten the frame: it returns to level 0, full quality, and
marks the display capped. It checks that return once. The frame readout shows
`level 0 (display capped)`.

The check is a block of `tools/verify-dpr.mjs` (the gate's `dpr` step, pass).
It holds the page to one frame every 33 ms. In the gate's run the level went
from 0 to 1 at 2.8 s, to 2 at 6.3 s and back to 0 at 9.9 s, with capped
true. Ten seconds later it was still level 0, with all 25878 particles drawn
and the 2160 by 1350 buffer back. The un-capped blocks never saw capped true.

### Phone and reduced-motion stills

Compared with the live site's stills. Differences the design lists: rings and
no particles on the phone's deaths view, the story row with its heading, the
three home buttons (asked for by the owner), names with plain descriptions,
the selection framed from further back, motes and the new legend key, and the
"Replay the opening" link. Differences it does not list:

- Home's field is drawn larger than on the live site, on the phone and on the
  desktop, with spheres and names under the header, the hint chips, the
  buttons and the footer. This is the recut's own home as it stood at the
  stage 4 gate: `docs/verify/recut/s4-home-desktop.png` and
  `p6-final-home-desktop.png` show the same framing. It is a point for the
  owner's review, not a change of stage 5.
- Names collide with other names and spheres, and on the phone some are cut
  at the screen edges or drawn into the footer.
- On the phone the hover card runs to the right edge with no margin.
- In the deaths view a name can label a ring with no sphere (Depression).
- No live phone still of a selection exists, so that frame was compared with
  the desktop one.

Stills: `docs/verify/recut/s5-mobile-home.png`, `s5-mobile-deaths.png`,
`s5-mobile-select-sepsis.png`, `s5-reduced-home.png`.
