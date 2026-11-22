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
