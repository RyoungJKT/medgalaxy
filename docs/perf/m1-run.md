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
Mac over the local network, on port 5443, over https. It reads
`dist/index.html` once, at start, so a rebuild while it serves cannot mix two
builds in one result, and it prints the build it serves: the entry script's
file name, the commit, and whether the working tree was clean. It makes a self-signed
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
result in `docs/verify/recut/m1/` (or the folder `--out` names) as
`<YYYYMMDD-HHMMSS>-<browser>.json` (browser is `chrome`, `safari`, `firefox`
or `other`), and prints its table and verdict in the terminal. One start of
the kit saves at most 50 results. Press Ctrl+C to stop the server.

Each saved result holds, besides the frames and the table:

- where it came from: the sender's address (`from`), the mode (`http` or `https`), and `local`, true when the sender is this Mac itself (its loopback address or one of its own addresses);
- the page's address flags (`m1auto`, `m1steps`, `m1fail`, below);
- the build that was served (`build`: the entry script, the commit, whether the tree was clean);
- the machine as the page saw it, the window size and the screen's free area included;
- every resize of the window, every lost graphics context, and the count of page errors (uncaught errors and unhandled rejections) with the first message;
- whether the screen wake lock was granted (`wakeLock`: `granted`, `refused` or `not available`).

The kit keeps only these known fields, each in its known shape, and refuses
an upload that is larger than its limits (for example 400000 frames, or a
state log of 20000 entries).

Flags, passed after `--` (for example `npm run m1 -- --once`):

- `--port <n>`: the port to serve on (default 5443).
- `--http`: plain http on 127.0.0.1 only, no certificate; for a browser on this same Mac. Not for the M1: plain http makes Safari slow.
- `--host <address>`: the address to bind in https mode (default 0.0.0.0, every network interface).
- `--dir <folder>`: the built site to serve (default `dist`).
- `--out <folder>`: the folder results are saved in (default `docs/verify/recut/m1`); the only place the kit writes results. `tools/verify-m1-kit.mjs` passes a folder of its own under `.m1-kit/`.
- `--openssl <file>`: the `openssl` program to use (default the one on the PATH).
- `--once`: stop once the first result is saved.
- `--report`: start no server; print every saved result and stop (with `--out`, the results in that folder).

An unknown flag, or one of `--port`, `--dir`, `--out`, `--host`, `--openssl`
with no value, prints the usage and stops the kit (exit 2).

The page also reads three address flags, `m1auto`, `m1steps` and `m1fail`.
They exist for the kit's own checks (`tools/verify-m1-kit.mjs`). Do not use
them for the M1 run: the page sends them with the result, and a result that
used one is marked so.

## The tester's steps

This is the exact text the kit prints, from `testerSteps` in
`tools/m1/kit-lib.mjs`. The address in it is the one the kit printed.

```
Open this address on the M1 MacBook:
  <the address>

On the M1 MacBook:
1. Plug in the charger. Turn Low Power Mode off (System Settings, Battery). In Chrome turn Energy Saver off (Settings, Performance). Close other apps and tabs. If the panel says the wake lock was refused, set the display to stay on for ten minutes or more (System Settings, Lock Screen).
2. Open Chrome and make its window fill the screen.
3. In that window, open the address above. The browser warns about the certificate, which this Mac made for this one test: choose Advanced, then Proceed. In Safari choose Show Details, then "visit this website"; Safari asks for that Mac's password to remember the certificate.
4. Wait until the small panel at the top left says Ready, then click the title once.
5. Hands off the mouse and keyboard until the panel says Done. It takes about 5 minutes.
6. Do the same in Safari.
The results arrive on this Mac by themselves. Afterwards the certificate can be removed on the M1 in Keychain Access: search for "MedGalaxy M1 kit".
```

The window fills the screen before the address is opened because the fly-in
and the title are measured from the page's first frame: a resize after the
panel says Ready makes the run not valid.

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
about 5 minutes.

With reduced motion on, the site plays no fly-in and no title, so the run
cannot pass. The panel stops at once, says to turn it off (System Settings,
Accessibility, Display, Reduce motion) and reload the page; nothing is
measured and nothing is sent.

At the click the page asks the browser for a screen wake lock, so the display
does not sleep during the five hands-off minutes, and lets it go when the run
is done. The browser may not have one or may refuse it; when it is refused
the panel says so in one line, and the tester sets the display to stay on
(step 1). The result says whether it was granted.

Then the panel shows one line per phase, the load level steps, the verdict,
and "Done. Results sent to the Mac that serves this page." If the send
failed it says so and offers a "Copy results" button instead.

## How to read the result

```bash
npm run m1 -- --report
```

It starts with how many results there are and how many of them came from
another machine, were made on this Mac, or were saved before the kit recorded
the sender. Then it prints one block per saved result, named by its path in
this folder: the browser, the time, where it came from (the address, http or
https, "made on this Mac" or "another machine", the address flags), the build,
any error and any page errors and lost graphics context (above the table),
the machine (cores, memory, screen and its free area, pixel ratio, window
size, graphics chip, tier, reduced motion, whether the page was secure), a
table, then five lines.

The table has one row per phase. The phases are `assembly` (the fly-in),
`title` (the title screen, before the click), `beat1`, `beat2`, `hold`,
`beat3` (the film), `tour`, `rest` (home), `selected`, `deaths`, `minute` and
`edge`. Home, selected and deaths start counting 2 seconds after the last
change, so a move into them is not counted as rest. Its columns:

- fps: frames a second, 1000 over the mean frame time. This is the number the verdict checks.
- median ms: the middle frame time; half the frames were faster.
- 95th percentile ms: 95 of every 100 frames were this fast or faster.
- worst ms: the single longest frame.
- draws: the middle count of draw calls per frame; a phase that drew nothing shows it.
- frames: how many frames the phase had.

The terminal prints the same block when a result arrives, with a table that
has more columns: secs (the phase's length), js ms (script time per frame),
progs (shader programs built in the phase), the largest viewport, the
composer buffer (the size the scene was drawn at), and over 25 (frames longer
than 25 ms, which a viewer can see as a stutter).

The five lines:

- Load level: the level at the start, then each step and when it came, in seconds after the click.
- Load governor: the level, the pixel ratio and whether the governor gave up lowering quality at the end of the run.
- Flags: hidden (seconds the window was hidden, counted from the page's first frame), inputs (mouse or keyboard events after the click), resizes (all of them, and those after Ready), graphics context lost (how many times), refresh about N Hz (the display's refresh, estimated from the frames of the title screen), whether that refresh is under 55, and the wake lock.
- Invalid.
- Verdict.

PASS means: no error, no page error, the run is valid, every phase has frames,
and every phase held 55 frames a second or more. FAIL names each phase under
55 and any phase with no frames; a run with a page error is never a PASS, and
the verdict names the count and the first message. Not valid means the numbers
cannot be used, whatever they say; run it again. A run is not valid when:

- the title was clicked before the panel said Ready;
- the window was hidden for more than half a second, counted from the page's first frame (the fly-in and the title are measured before the click);
- the mouse or keyboard was used during the run (the first half second after the click is not counted);
- the window changed size after the panel said Ready (a resize before it is only printed);
- the graphics context was lost, so the page stopped drawing (every later frame would be fast and blank);
- reduced motion was on;
- the site drew its phone tier: the window was narrower than 768 px or the screen is a touch screen.

When the window was clearly smaller than the screen (narrower than 90 percent
of the screen's free width), the verdict adds a line saying so. That is not a
failure, but the next run should fill the screen.

A result made on this Mac, by the automatic click, or from part of the run
never prints as a bare PASS or FAIL: the verdict carries "made on this Mac",
"automatic click", "only some steps (m1steps)" or "a step failed on purpose
(m1fail)" beside it, and a result saved before the kit recorded the sender
says "sender not recorded". Only a verdict with none of these is an M1
reading.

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
