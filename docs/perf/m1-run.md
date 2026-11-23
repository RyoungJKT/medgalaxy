# Recut and relight: the M1 run

This page is for the person who is about to run the frame-rate check on a real
Apple M1 MacBook, or who has just come back with the result.

## What the run is, and why it is still open

The design's gate (section 6 of
`docs/superpowers/specs/2026-11-22-recut-and-relight-design.md`) asks for one
run on a real M1 MacBook: 55 frames a second or better in every phase, at
whatever load level the machine settles on, with the level reported. A phase
is one stretch of the visit, such as the opening film or home at rest. The
load level is the site's own quality setting: 0 is full quality, and the site
raises it to 1 or 2 by itself when frames take too long.

The work was built on a MacBook Pro with an M2 Max. Every number so far comes
from a stand-in on that Mac: the window drawn at 4.5 times the pixels (3055 by
1909 at pixel ratio 2) to approximate a base M1's graphics. The stand-in also
asks for 60 frames a second in every phase. It is evidence, not the run
itself, and the ratio behind it is an estimate (see
`docs/perf/recut-relight.md`). So the real M1 run is the one open item of the
stage.

## The command

The site must be built first:

```bash
npm run build
```

Then, on the Mac that holds this folder:

```bash
npm run m1
```

This runs `tools/m1-kit.mjs`. It serves the built site in `dist/` from this
Mac over the local network, on port 5443, over https. It makes a self-signed
certificate with `openssl` (a certificate this Mac signs for itself, valid 7
days, kept in `.m1-kit/` and reused while it has more than a day left). It
puts the frame probe (the small script that records the time of every frame)
and a run panel into the page it serves. Nothing is added to the site's own
code.

It then prints the address to open on the M1, of the form
`https://<this Mac's address>:5443/?fps=1&film=1`, other addresses of this
Mac, the same address by name (`<name>.local`), and the tester's steps below.
The M1 must be on the same network as this Mac.

On the M1 the tester clicks the title once. From there the page drives the
whole measured run itself and sends the result back. This Mac saves each
result in `docs/verify/recut/m1/` as `<YYYYMMDD-HHMMSS>-<browser>.json`
(browser is `chrome`, `safari`, `firefox` or `other`), and prints its table
and verdict in the terminal. Press Ctrl+C to stop the server.

Flags, passed after `--` (for example `npm run m1 -- --once`):

- `--port <n>`: the port to serve on (default 5443).
- `--http`: plain http on 127.0.0.1 only, no certificate; for a browser on this same Mac. Not for the M1: plain http makes Safari slow.
- `--host <address>`: the address to bind in https mode (default 0.0.0.0, every network interface).
- `--dir <folder>`: the built site to serve (default `dist`).
- `--openssl <file>`: the `openssl` program to use (default the one on the PATH).
- `--once`: stop once the first result is saved.
- `--report`: start no server; print every saved result and stop.

The page also reads three address flags, `m1auto`, `m1steps` and `m1fail`.
They exist for the kit's own checks (`tools/verify-m1-kit.mjs`). Do not use
them for the M1 run.

## The tester's steps

This is the exact text the kit prints, from `testerSteps` in
`tools/m1/kit-lib.mjs`. The address in it is the one the kit printed.

```
Open this address on the M1 MacBook:
  <the address>

On the M1 MacBook:
1. Plug in the charger. Turn Low Power Mode off (System Settings, Battery). In Chrome turn Energy Saver off (Settings, Performance). Close other apps and tabs.
2. Open the address above in Chrome. The browser warns about the certificate, which this Mac made for this one test: choose Advanced, then Proceed. In Safari choose Show Details, then "visit this website"; Safari asks for that Mac's password to remember the certificate.
3. Make the window fill the screen. Wait until the small panel at the top left says Ready, then click the title once.
4. Hands off the mouse and keyboard until the panel says Done. It takes about 5 minutes.
5. Do the same in Safari.
The results arrive on this Mac by themselves. Afterwards the certificate can be removed on the M1 in Keychain Access: search for "MedGalaxy M1 kit".
```

So one visit to the M1 gives two results: one from Chrome, one from Safari.

## What the run plays

The panel sits under the frame readout at the top left. While the page loads
it says "Getting ready. Do not click yet." Once the fly-in has landed and the
title is up it says "Ready". After the click it names each step as it runs.
The steps, in order, from `tools/m1/overlay.mjs`, with the times from the
comment above `testerSteps` in `tools/m1/kit-lib.mjs`:

| Step | What happens | About how long |
|---|---|---|
| The opening film | starts from the click, runs to its end | 25 s |
| Home at rest | nothing is touched | 15 s |
| The Time Machine tour | the tour plays to its end, then a pause | about 35 s, its exit, and 3 s |
| A selected disease | Sepsis is selected, then let go, then the camera comes to rest | 12 s, then up to 15 s for the camera |
| The deaths view | sizes switch to deaths, then back to papers | 14 s and 2 s |
| "One minute" | the story plays from its button on home | about 94 s with its prologue, its glide home, and 2 s |
| "To the edge" | the story plays from its button on home | about 80 s, its glide home, and 2 s |

The stories' lengths follow the data, so these are rounded. Together this is
about 5 minutes. With reduced motion on there is no title: the film starts by
itself and the run goes on.

Then the panel shows one line per phase, the load level steps, the verdict,
and "Done. Results sent to the Mac that serves this page." If the send
failed it says so and offers a "Copy results" button instead.

## How to read the result

```bash
npm run m1 -- --report
```

This prints one block per saved result: the browser, the time, the machine
(cores, memory, screen, pixel ratio, window size, graphics chip, tier, reduced
motion, whether the page was secure), a table, then four lines.

The table has one row per phase. The phases are `assembly` (the fly-in),
`title` (the title screen, before the click), `beat1`, `beat2`, `hold`,
`beat3` (the film), `tour`, `rest` (home), `selected`, `deaths`, `minute` and
`edge`. Home, selected and deaths start counting 2 seconds after the last
change, so a move into them is not counted as rest. Its columns:

- fps: frames a second, 1000 over the mean frame time. This is the number the verdict checks.
- median ms: the middle frame time; half the frames were faster.
- 95th percentile ms: 95 of every 100 frames were this fast or faster.
- worst ms: the single longest frame.
- frames: how many frames the phase had.

The table the terminal prints when a result arrives has more columns: secs
(the phase's length), js ms (script time per frame), draws (draw calls per
frame), progs (shader programs built in the phase), the largest viewport, the
composer buffer (the size the scene was drawn at), and over 25 (frames longer
than 25 ms, which a viewer can see as a stutter).

The four lines:

- Load level: the level at the start, then each step and when it came, in seconds after the click.
- Load governor: the level, the pixel ratio and whether the governor gave up lowering quality at the end of the run.
- Flags: hidden (seconds the window was hidden after the click), inputs (mouse or keyboard events after the click), refresh about N Hz (the display's refresh, estimated from the frames of the title screen), and whether that refresh is under 55.
- Invalid and Verdict.

PASS means: no error, the run is valid, every phase has frames, and every
phase held 55 frames a second or more. FAIL names each phase under 55 and any
phase with no frames. Not valid means the numbers cannot be used, whatever
they say; run it again. A run is not valid when the title was clicked before
the panel said Ready, when the window was hidden for more than half a second
after the click, or when the mouse or keyboard was used during the run (the
first half second after the click is not counted). The verdict also names
reduced motion and the phone tier when either was on.

A display capped below 55 frames a second (Low Power Mode in Safari, Energy
Saver in Chrome, a 50 Hz panel) holds every frame over budget whatever the
site draws. The verdict then says "This browser is capped at about N frames a
second. Turn Low Power Mode or Energy Saver off and run again." Such a run is
not an M1 reading. The site guards against it too (`src/utils/loadLevel.js`):
the governor raises the level only on sustained evidence (three 1-second
windows over 1000/55 ms). At level 2 it measures three more windows. If those
are still over budget and not clearly faster than level 0 was (more than 0.9
times level 0's frame time), giving up quality did not shorten the frame, so
it goes back to level 0 and marks the display capped. The frame readout then
reads `level 0 (display capped)`. It checks that return once; if full
quality turns out clearly slower, it goes back to level 2 for good.

## What to look for by eye

The frame readout at the top left reads frames a second, frame time, worst
frame, the level, the canvas size and the tier. Watch it, and the picture:

- A jump in brightness when the level goes from 0 to 1. At level 1 the animated surface of the spheres stops, the particles halve and the pixel ratio drops by 0.25 (at level 2 the particles go and it drops by 0.5; never below 1).
- Disease names that cover a caption.
- A story that stalls.

Write down when each one happened. The result file does not record them.

## If the run falls short

Section 7 of the design gives the order of cuts if the real run is worse than
the stand-in predicts:

1. Particles to half.
2. The film's pixel ratio down one step.
3. The animated surface noise off.

The rings and the recut stay.
