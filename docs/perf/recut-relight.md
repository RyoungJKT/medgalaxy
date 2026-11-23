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
