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
| 1 | Stand-in: 60 fps or better in every phase at load level 0 | OPEN | The reading was disturbed (see below). `docs/verify/recut/s5-standin.json`, `s5-standin-uncapped.json`; `tools/perf-standin.mjs` |
| 2 | Normal window: no phase slower than the live site | OPEN | The same disturbed reading. `docs/verify/recut/s5-normal.json`, `s5-normal-uncapped.json`; `tools/perf-standin.mjs` |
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

### Frame rate: a disturbed reading, not a gate result

These four runs were taken while Safari, the owner's browser, was drawing on
the graphics chip before the first run and through all four. Its graphics
process used 36 to 56 percent of a processor in every sample, and the window
server 77 to 98 percent. The tool's own flags did not fire (hidden 0, inputs
0, page errors 0). But every phase dropped against stage 4 on the same tool
and machine, phases this work never touched included, and home is unchanged
from stage 4. So these numbers say nothing reliable either way, and gate
lines 1 and 2 are neither passed nor failed. They are kept as a record only.

| Phase | Normal window | Stand-in | Stand-in at stage 4 | Normal, limiter off | Stand-in, limiter off | Draw calls |
|---|---|---|---|---|---|---|
| Assembly (the fly-in) | 142.5 | 85.5 | 133.3 | 304.7 | 88.2 | 10 |
| Title | 143.7 | 78.2 | 118.0 | 239.8 | 104.2 | 11 |
| Beat 1, attention | 144.0 | 75.2 | 112.1 | 208.4 | 76.9 | 11 |
| Beat 2, the travel | 144.0 | 85.1 | 128.2 | 297.1 | 65.4 | 10 |
| Hold, the ignition | 144.0 | 73.4 | 115.5 | 255.2 | 106.7 | 38 |
| Beat 3, release | 144.0 | 75.9 | 116.1 | 287.2 | 102.0 | 10 |
| Time Machine tour | 143.8 | 78.6 | 123.7 | 210.1 | 78.6 | 10 |
| Home at rest | 104.9 | 52.3 | 81.8 | 113.0 | 57.2 | 10 |
| One disease selected, Sepsis | 107.4 | 41.9 | 65.3 | 150.3 | 36.2 | 61 |
| Mortality view at rest | 117.0 | 55.4 | 87.7 | 116.4 | 60.2 | 11 |
| One minute | 144.0 | 79.1 | 126.8 | 243.0 | 83.3 | 10 |
| To the edge | 143.9 | 74.9 | none | 224.5 | 76.1 | 10 |

The normal window no longer held 144 at rest (104.9 against 144.0 at stage
4), and the median frame in the stand-in film is 13.7 to 13.9 ms, every
second refresh. That pattern points at a shared graphics chip, not at one
change in the code. The limiter-off assembly, beat 2 and tour rows include the
single long shader stalls described in the stage 1 notes (5590.5, 4370.7 and
5385.4 ms on the stand-in).

What must be done: one rerun of the four runs with Safari idle or quit, about
25 minutes, one at a time, from the build of the commit to be gated:

```bash
node tools/with-server.mjs --preview --port 5281 -- tools/perf-standin.mjs --standin --label s5-standin --floor 60 --select sepsis --deaths-seconds 12 --start-tour --minute --edge
```

```bash
node tools/with-server.mjs --preview --port 5281 -- tools/perf-standin.mjs --label s5-normal --select sepsis --deaths-seconds 12 --start-tour --minute --edge
```

```bash
node tools/with-server.mjs --preview --port 5281 -- tools/perf-standin.mjs --label s5-standin-uncapped --standin --uncapped --floor 60 --select sepsis --deaths-seconds 12 --start-tour --minute --edge
```

```bash
node tools/with-server.mjs --preview --port 5281 -- tools/perf-standin.mjs --label s5-normal-uncapped --uncapped --select sepsis --deaths-seconds 12 --start-tour --minute --edge
```

Line 1 is then read from `s5-standin` (60 or better in every phase), and line
2 from `s5-normal-uncapped` against the starting point's uncapped table above.
The film was recut in stage 3, so beat 1 today is not the same stretch of time
as the starting point's beat 1.

What was watched in these runs:

- The load level stayed at 0 in all four runs, with no step, the first
  seconds of "To the edge" included.
- On the stand-in, "One minute" had 323 frames over 25 ms (the worst 41.7 ms,
  the press frame) and "To the edge" 205 (the worst 50.3 ms). Nearly all of
  them are 27 to 28 ms, four refreshes of a 144 Hz display, so they are
  frames that missed a refresh, not stalls. The normal window had none, except
  one frame of 533.9 ms 1.18 s into the minute on the limiter-off run.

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
