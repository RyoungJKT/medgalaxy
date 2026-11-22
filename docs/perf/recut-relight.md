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
