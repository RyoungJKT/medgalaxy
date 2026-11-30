# Recut and relight, stage 5: the M1 check and close

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Everything the gate in design section 6 asks for is run and written down, the one line that needs a person (a real M1 MacBook run in Chrome and Safari) is reduced to one link and one click, and the items earlier stages handed to this stage are closed.

**Architecture:** The frame probe and the phase cutting that `tools/perf-standin.mjs` already uses move into two shared files. A small local server, the M1 run kit, serves the built site over https on the local network, puts that same probe into the page, drives the same sequence the stand-in drives after the tester's one click, and saves the result on this Mac. No measurement code enters the site. One change to the site itself: the load governor stops lowering quality on a display that is capped below 55 frames a second.

**Tech Stack:** React 18, @react-three/fiber 8, three 0.183, postprocessing 6.38, zustand 5, Vite 6, vitest 3, puppeteer-core 24, Node 22 (`node:https`, `node:http`), `openssl` from the system for the certificate. No new dependencies.

**Spec:** `docs/superpowers/specs/2026-11-22-recut-and-relight-design.md`, section 5.5 (the stage), section 6 (the gate), section 7 (risks).

## Global Constraints

- Local only. Never push, never deploy, never preview-deploy. The branch `feat/recut-relight` has no upstream.
- Implementers do not run `git add`, `git commit`, `git stash` or any branch or worktree command, and never `npm run build`. The controller commits each finished task.
- No tool or model attribution in code, comments, commit messages or docs.
- No new dependencies. Nothing in `data/`, `src/MedGalaxy.jsx` or `src/audio/` changes. Sound stays off.
- Copy rules for any text a person reads (the kit's panel, its printed steps, docs): no em dashes, no section-sign symbol, "practice" with a c, IBM Plex Mono only, no gradient text, no film grain, no card with a colored stripe on one edge. Literal copy: named groups and numbers.
- Tests never pin today's data totals as typed-in numbers: `data/diseases.json` is refreshed weekly.
- Only Task 3 changes files under `src/`. Every other task works in `tools/`, `tests/`, `docs/` and the two config files it names.
- The opening film, the stories, "One minute" and the look are not changed: `tools/verify-film.mjs`, `tools/verify-stories.mjs` and `tools/verify-minute.mjs` must still pass in full.
- Each implementer touches only the files its task lists. A test or script that pins an old behaviour is updated, never deleted to pass.
- Browser checks use the port the task names, through `tools/with-server.mjs`. Never start a server any other way (Task 2's own kit server is the one exception, on its own ports, bound to 127.0.0.1 in every automated run) and never leave one running. Ports 5280, 5281 and 5293 belong to others. Frame-rate measurements are the controller's and run alone.
- The kit's server writes only inside `docs/verify/recut/m1/` and `.m1-kit/`. It never runs a shell command built from request data.

## Calls made in this plan

1. The real M1 run cannot be made from this Mac (an M2 Max). The plan makes the run one link and one click and leaves the gate's third line open until a person with an M1 has made it. No preview deploy is made: that needs the owner's written word.
2. The kit puts the stand-in's own probe into the page it serves, so the M1's numbers are cut by the same rules as the stand-in's, and nothing is added to the site's code.
3. After the tester's one click the kit drives the rest (home at rest, the tour, a selection, the deaths view, "One minute"), because any later input from the tester would skip the film and because the gate says "every phase".
4. The load governor change (Task 3) is made now. Stage 1's ledger handed it here, and a MacBook on battery with Low Power Mode (Safari) or Energy Saver (Chrome) is capped at 30 frames a second, which today takes away every particle and a quarter of the sharpness for no gain.
5. Of the items handed to this stage, three are closed by code (the star check, the hero test, the seat check), one by a small tool fix (home stills) and three are left open with a line in the close-out: reallocation during a live window drag at a lowered level, handling of a lost graphics context, and the brightness step when the animated surface stops (to be looked for on the real M1).
6. "The title screen appears no later than it does today" is measured as the time from navigation start to the first frame with the title's heading visible, median of repeated cold loads, on the stage 0 build (commit 481c9ac) and on this build, alternating.

## Review Focus

1. A tester who moves the mouse, switches tab or covers the window during the run: the kit must call the run invalid and say why, never report it as a slow machine. (Task 2, check `hidden and input` in `tools/verify-m1-kit.mjs` and `runFlags` tests in Task 1.)
2. A browser capped at 30 frames a second: the kit must say "capped at about 30" instead of "fails", and the site must come back to full quality. (Task 1 `runFlags`, Task 3 tests and `tools/verify-dpr.mjs` block.)
3. A result upload that is not JSON, is far too large, or asks for a path outside the results folder: the server answers with an error, writes nothing, and keeps running. (Task 2 `tests/m1Kit.test.js` and the check script.)
4. A machine that is truly too slow must still step down and stay down, including when frames are locked to every second refresh so the first step shows no gain. (Task 3 tests.)
5. The kit opened by a returning visitor, with reduced motion on, or on a phone: the film is forced with `film=1`, reduced motion and the phone tier are written into the result and named in the verdict. (Task 2.)

---

### Task 1: One probe and one phase cutter

**Files:**
- Create: `tools/lib/perf-probe.mjs`, `tools/lib/perf-phases.mjs`
- Modify: `tools/perf-standin.mjs`
- Test: `tests/perfPhases.test.js`

**Interfaces:**
- Produces, `tools/lib/perf-probe.mjs`: `export const PROBE` (a string of plain script, the probe now inside `perf-standin.mjs`, with these additions and no other change: `P.vis`, an array of `[time, 'visible' | 'hidden']` with a first entry at install and one per `visibilitychange`; `P.input`, an array of `[time, type]` for every `pointerdown`, `keydown` and `wheel` the page receives, capture phase, passive; `P.secure = window.isSecureContext`).
- Produces, `tools/lib/perf-phases.mjs` (no imports, so a browser can load it as a module):
  - `export const BASE_PHASES = ['assembly', 'title', 'beat1', 'beat2', 'hold', 'beat3', 'tour', 'rest']`
  - `export function classify(s)`: the state snapshot to a phase name or `null`, exactly as today.
  - `export function cutPhases(raw, { phases = BASE_PHASES } = {})` returns `{ rows, segs, unclassified, levelSteps }`. `raw` is what the probe collects plus `tClick` and `end`. Each row: `{ phase, frames, seconds, fps, medMs, p95Ms, worstMs, over25, jsMs, draws, programs, viewport, composer, composerSizes }`. `worstMs` (the longest frame) and `over25` (frames longer than 25 ms) are new; every other field is computed as today.
  - `export function verdict(rows, { floor = 55, must })` returns `{ pass, failed: [{ phase, fps }], missing: [phase] }`: `missing` lists the `must` phases with no frame; `failed` the ones under `floor`; `pass` is true only when both are empty.
  - `export function runFlags(raw, rows)` returns `{ hiddenMs, inputs, refreshHz, capped }`: `hiddenMs` is the time the page was hidden between `tClick` and `end`; `inputs` counts entries of `raw.input` later than `tClick + 500`; `refreshHz` is 1000 divided by the 5th percentile of the title phase's frame times (of all frames when the title phase is empty), rounded; `capped` is true when `refreshHz < 55`.
  - `export function tableText(rows)` (the console table as printed today, with the two new columns at the end) and `export function tableMarkdown(rows)` (phase, fps, median ms, 95th percentile ms, worst ms, frames).
- Consumes: nothing from other tasks.

- [ ] **Step 1: Write the failing tests** in `tests/perfPhases.test.js`, on a hand-built `raw` (a log of state changes at known times and frames at a fixed interval):
  - `classify` returns each of the eleven phase names for the state that defines it, and `null` during a tour exit.
  - `cutPhases` puts a frame in the phase in force at its start time; `rest`, `selected` and `deaths` begin 2 s after the change; frames with `mn` true are `minute` and are taken out of the phase they would have been in.
  - A phase of 120 frames at 10 ms reads `fps` 100, `medMs` 10, `worstMs` 10, `over25` 0; one 40 ms frame among them gives `worstMs` 40 and `over25` 1.
  - `verdict`: all above the floor passes; one phase at 54.9 fails and is named; a `must` phase with no frame is in `missing`.
  - `runFlags`: a `vis` log hidden for 3 s after the click gives `hiddenMs` 3000; a `keydown` 10 s after the click gives `inputs` 1 and the click itself gives 0; title frames at 33.3 ms give `refreshHz` 30 and `capped` true; at 16.7 ms `refreshHz` 60 and `capped` false.
- [ ] **Step 2: Run them and see them fail.** `npx vitest run tests/perfPhases.test.js`. Expected: fails, module not found.
- [ ] **Step 3: Move the code.** Cut the probe string and the phase code out of `tools/perf-standin.mjs` into the two files and import them back. `perf-standin.mjs` keeps its options, its run, its console output and its JSON; the JSON gains the new row fields and `flags`.
- [ ] **Step 4: Run the tests and see them pass.**
- [ ] **Step 5: Prove nothing moved.** With a scratch script, run `cutPhases` over `docs/verify/recut/s4-standin.json` and `docs/verify/recut/s4-normal.json` (on disk, git-ignored; their `select`, `deathsSeconds` and `minute` fields say which extra phases to ask for) and compare every field of every row with the `rows` stored in the same file. Expected: equal to the last digit for every field that existed. Put the comparison's output in the report.
- [ ] **Step 6: One live run.** `node tools/with-server.mjs --port 5331 -- tools/perf-standin.mjs --label t1-check --seconds 30`. Expected: the table prints with every must phase holding frames, exit 0.

### Task 2: The M1 run kit

**Files:**
- Create: `tools/m1-kit.mjs`, `tools/m1/kit-lib.mjs`, `tools/m1/overlay.mjs`, `tools/verify-m1-kit.mjs`
- Modify: `.gitignore` (add `.m1-kit/`)
- Test: `tests/m1Kit.test.js`

**Interfaces:**
- Consumes from Task 1: `PROBE`, `cutPhases`, `verdict`, `runFlags`, `tableText`, `tableMarkdown`, `BASE_PHASES`.
- Produces, the command: `node tools/m1-kit.mjs [--port 5443] [--http] [--dir dist] [--once] [--report]`.
  - Default: makes a self-signed certificate with `openssl` (key and certificate in `.m1-kit/`, common name `MedGalaxy M1 kit (local test)`, 7 days, alternative names `localhost`, `127.0.0.1`, the machine's `.local` host name and every local IPv4 address), serves `--dir` over https on every interface, and prints the address to open on the M1 (`https://<address>:<port>/?fps=1&film=1`) followed by the tester's steps (below).
  - `--http`: plain http on 127.0.0.1 only, no certificate. For a run in a browser on this same Mac and for the check script.
  - `--once`: exit 0 after the first result is saved.
  - `--report`: no server; print a markdown block for every result in `docs/verify/recut/m1/` (browser, machine line, `tableMarkdown`, load level steps, verdict, flags) and exit.
- Produces, what the server answers:
  - `GET /` and `/index.html`: the built `index.html` with, as the first children of `<head>`, a classic inline script holding `PROBE`, then `<script type="module" src="/__m1/overlay.mjs"></script>`. `Cache-Control: no-store`.
  - `GET /__m1/overlay.mjs`, `/__m1/perf-phases.mjs`: those two files.
  - `GET` of any other path: the file under `--dir` with its content type, or 404. A path that leaves `--dir` is 404.
  - `POST /__m1/result`: a JSON body of at most 25 MB with `frames`, `log` and `tClick`. The server cuts the phases itself, saves `docs/verify/recut/m1/<YYYYMMDD-HHMMSS>-<browser>.json` (the browser name is one of `chrome`, `safari`, `firefox`, `other`, read from the request's user agent; a second file in the same second gets `-2`), prints the table, the flags and the verdict, and answers `{ ok: true, file, verdict, flags }`. Anything else is answered with 400 or 413 and `{ ok: false, error }`, and nothing is written.
  - Any other method: 405.
- Produces, `tools/m1/kit-lib.mjs` (pure helpers, tested): `injectProbe(html, probe)`, `browserOf(userAgent)`, `resultName(date, browser, taken)`, `safePath(root, urlPath)` (the absolute file path, or `null` when it would leave `root`), `lanAddresses(interfaces)` (non-internal IPv4 addresses from `os.networkInterfaces()`), `altNames(addresses, hostname)` (the `subjectAltName` string), `MUST = [...BASE_PHASES, 'selected', 'deaths', 'minute']`, `testerSteps(address)` (the printed steps, an array of lines).
- Produces, in the page: `window.__m1 = { state(), result() }` and a panel `[data-m1-panel]` whose `data-m1-state` is one of `waiting`, `ready`, `running`, `done`, `invalid`, `error`.

**The tester's steps (exact copy, printed by the kit and reused in the docs):**

```
On the M1 MacBook:
1. Plug in the charger. Turn Low Power Mode off (System Settings, Battery). In Chrome turn Energy Saver off (Settings, Performance). Close other apps and tabs.
2. Open the address above in Chrome. The browser warns about the certificate, which this Mac made for this one test: choose Advanced, then Proceed. In Safari choose Show Details, then "visit this website"; Safari asks for that Mac's password to remember the certificate.
3. Make the window fill the screen. When the title is up, click it once.
4. Hands off the mouse and keyboard until the panel says Done. It takes about 4 minutes.
5. Do the same in Safari.
The results arrive on this Mac by themselves. Afterwards the certificate can be removed on the M1 in Keychain Access: search for "MedGalaxy M1 kit".
```

**The run the overlay drives** (the same order and waits as `tools/perf-standin.mjs` with `--start-tour --select sepsis --deaths-seconds 12 --minute`):

| Step | What starts it | It ends when |
|---|---|---|
| wait | page load | the fly-in has landed (`introPhase >= 5`) and the title is up; state `ready` |
| film | the tester's click on the title (with `m1auto=1` in the address the overlay clicks `[data-title-root]` itself 3 s after `ready`) | `overtureDone` |
| home | the film's end | 15 s later |
| tour | `startTimeMachine(true)` | `tmPhase === 'idle'` again, plus 3 s |
| selected | `selectDisease(idMap.sepsis)` | 12 s later; then `deselect()` and the camera at rest (30 frames moving under 0.05, or 15 s) |
| deaths | `setSizeMode('mortality')` | 14 s later; then `setSizeMode('papers')` and 2 s |
| minute | a DOM click on the button whose text holds "Play one minute" | `window.__scene.story.on` false again, plus 2 s |
| done | | the result is cut, shown and sent |

- The panel sits at the left under the frame readout (top 124 px, left 20 px), 11 px IBM Plex Mono, colour `#94a3b8`, no background card, `pointer-events: none` except its one button. Its text changes at most once a second. While `running` it reads `Measuring: <step>. Hands off until this says Done.` When done it shows one line per phase (`<phase> <fps> fps`, with `LOW` after any under 55), the load level steps, and `Done. Results sent to the Mac that serves this page.` or, when the send failed, `Done. Could not send the results.` with a `Copy results` button that puts the result JSON on the clipboard.
- The run is `invalid`, with the reason in the panel and in the saved result, when `runFlags` reports `hiddenMs > 500` ("the window was hidden for N seconds") or `inputs > 0` ("the mouse or keyboard was used during the run"). An invalid result is still sent and saved, marked invalid.
- When `runFlags(...).capped` is true the verdict line reads `This browser is capped at about <refreshHz> frames a second. Turn Low Power Mode or Energy Saver off and run again.` and the result is saved with `capped: true`.
- The saved result holds: `kit: 1`, `when`, `userAgent`, `browser`, `machine: { cores, memoryGb, screen, devicePixelRatio, inner, gpu, tier, reducedMotion, secure }` (`gpu` from `WEBGL_debug_renderer_info` on the probe's context when the browser gives it, else `null`; `tier` from the frame readout's last word), the probe's raw arrays, `tClick`, `end`, `steps` (each step's start time), `rows`, `levelSteps`, `flags`, `verdict`, `invalid` (a reason or `null`).
- With `prefers-reduced-motion` on, or tier `LOW`, the run still goes through; the verdict line names it (`Reduced motion is on in this browser.`, `This is the phone tier.`).

- [ ] **Step 1: Write the failing tests** in `tests/m1Kit.test.js` for `kit-lib.mjs`:
  - `injectProbe` puts the probe script before every other script and before the module script, exactly once, also when called on already injected html; a probe containing `</script>` is refused with an error.
  - `browserOf`: a Chrome, a Safari, a Firefox and an unknown user agent string. Chrome's string contains "Safari" and must read `chrome`.
  - `resultName`: `20261124-091502-safari.json`, and `-2` when that name is in `taken`.
  - `safePath`: `/assets/a.js` resolves inside the root; `/../package.json`, `/%2e%2e/package.json`, `/assets/../../x` and a path with a null byte give `null`.
  - `lanAddresses` drops internal and IPv6 entries; `altNames` gives `DNS:localhost,IP:127.0.0.1,DNS:<host>.local,IP:<each address>`.
  - `testerSteps('https://192.168.1.5:5443/?fps=1&film=1')` contains no em dash and no section sign.
- [ ] **Step 2: Run them and see them fail.**
- [ ] **Step 3: Write `tools/m1/kit-lib.mjs`** and see the tests pass.
- [ ] **Step 4: Write `tools/m1-kit.mjs`** (the server and `--report`) on `node:http`, `node:https`, `node:fs`, `node:os`, `node:child_process` (`execFileSync('openssl', [...])` with a fixed argument array; reuse an existing certificate in `.m1-kit/` when it has more than a day left and covers today's addresses).
- [ ] **Step 5: Write `tools/m1/overlay.mjs`** (the panel and the run in the table above). It imports `./perf-phases.mjs` from the server and reads `window.__probe`, `window._store` and `window.__scene`.
- [ ] **Step 6: Write `tools/verify-m1-kit.mjs`** and run it. The controller has built `dist` before this task starts. The script starts the kit itself as a child process and stops it on every exit path. Checks:
  - `server`: with `--http --port 5332`, `GET /` holds the probe before the first module script; `GET /__m1/overlay.mjs` is 200; `GET /../package.json` is 404; a `PUT` is 405.
  - `upload`: a `POST /__m1/result` of `not json` is 400, of a 26 MB body is 413, and neither writes a file; the server still answers afterwards.
  - `https`: started without `--http` on port 5333, `GET /` over https (certificate not verified by the client) is 200 and the certificate's alternative names hold every address of `lanAddresses`.
  - `run`: headed Chrome (launch options as in `tools/perf-standin.mjs`) opens `http://127.0.0.1:5332/?fps=1&film=1&m1auto=1`, waits up to 7 minutes for `data-m1-state="done"`. Then: exactly one new file in `docs/verify/recut/m1/`; every phase of `MUST` has frames in the page's result and in the saved file, and the two agree on every `fps` to 0.1; `flags.hiddenMs` is 0 and `flags.inputs` is 0; the panel shows one line per phase.
  - `hidden and input`: a second, short run with `m1steps=film` in the address (the overlay then stops after the film; this parameter exists for this check) where the script presses a key 8 s after the click: the state ends `invalid`, the reason names the keyboard, and the saved file has `invalid` set.
  Expected: every check passes, exit 0. The files the check itself saved are deleted at the end.
- [ ] **Step 7: Look at it.** Take one still of the page while `running` and one when `done` (the script saves them to `docs/verify/recut/m1-kit-running.png` and `m1-kit-done.png`), open both, and confirm the panel overlaps no other text.

### Task 3: A capped display must not cost quality

**Files:**
- Modify: `src/utils/loadLevel.js`, `src/components/AdaptiveDpr.jsx`, `src/components/ui/FpsMeter.jsx`, `src/sceneRefs.js`, `tools/verify-dpr.mjs`
- Test: `tests/loadLevel.test.js`, `tests/fpsMeter.test.js` (create it, or extend the file that already tests `fpsLine` if there is one)

**Interfaces:**
- Produces, `createLoadGovernor(opts)`: one new option `gain = 0.9`, and this rule. When the governor steps from level L to L + 1 it keeps `meanAt[L]`, the mean frame time of the strike windows that caused the step. After it reaches `maxLevel` it keeps sampling until it has `strikes` more valid windows and stores their mean as `meanAt[maxLevel]`. If that mean is over `budgetMs` and over `gain * meanAt[0]`, giving up quality did not shorten the frame: the level returns to 0, `capped` becomes true, and `sample` never counts again in this session. Otherwise the level stays at `maxLevel` for good, as today. `sample` returns the new level on the frame it changes (so it can now return 0). `state()` gains `capped` (boolean) and `meanAt` (array, `null` where not yet measured). `reset()` still drops the half-built window and the strikes; it does not drop `meanAt` or `capped`.
- Produces, `export function countsAsEvidence({ visible, introStarted, sinceMountSec, sinceChangeSec, deltaSec, hitchSec })` in `src/utils/loadLevel.js`: the rule `AdaptiveDpr.jsx` now writes inline (visible, the intro started, 1 s after mount, 0.5 s after a change, not a hitch), moved there unchanged. `AdaptiveDpr.jsx` calls it.
- Produces, `sceneRefs.load.capped` (false until the governor says so), declared in `src/sceneRefs.js` with a comment like its neighbours. `fpsLine()` prints `level 0 (display capped)` in place of `level 0` when it is true.
- Consumes: nothing from other tasks.

- [ ] **Step 1: Write the failing tests** in `tests/loadLevel.test.js`. A helper feeds `seconds` of frames of a given length. Cases:
  - Capped at 30: frames of 33.3 ms throughout. The level goes 1, then 2, then back to 0; `capped` is true; 60 more seconds change nothing; `sample` returned 0 exactly once.
  - A 50 Hz panel: frames of 20 ms throughout. Same outcome.
  - A slow machine: 25 ms at level 0, 21 ms at level 1, 17 ms at level 2. Ends at level 2, `capped` false.
  - Slow and still over budget, but shorter: 40 ms, 37 ms, 34 ms. Ends at level 2, `capped` false (34 is under 0.9 times 40).
  - Locked to every second refresh: 33.3 ms, 33.3 ms, then 16.7 ms at level 2. Ends at level 2, `capped` false.
  - Settles at level 1: 19 ms at level 0, 17 ms at level 1. Stays at level 1; `meanAt[2]` stays `null`.
  - A hitch (0.3 s frame) or an invalid frame inside the confirming windows throws that window away and the outcome is the same.
  - `reset()` between the second step and the confirmation keeps `meanAt[0]`, and the capped case still returns to 0.
  - `countsAsEvidence`: true with all five conditions met; false with each one broken in turn.
  The frame length a test feeds at a level follows the governor's own `state().level`, so the test reads the level each frame.
- [ ] **Step 2: Run them and see them fail.**
- [ ] **Step 3: Implement** the rule in `src/utils/loadLevel.js`; in `AdaptiveDpr.jsx` call `countsAsEvidence` and write `sceneRefs.load.capped = governor.state().capped` where the level is written; update `fpsLine()` and its test.
- [ ] **Step 4: Run the tests and see them pass,** then the whole suite once: `npx vitest run --exclude '.superpowers/**'`.
- [ ] **Step 5: Add a block to `tools/verify-dpr.mjs`:** a page whose `requestAnimationFrame` is wrapped before any page script so that callbacks run no more often than every 33 ms (the page then sees about 29 frames a second on this Mac's 144 Hz display). No `level` in the address. After the click: the level reaches 2, then returns to 0 within 20 s of the click; `window.__scene.load.capped` is true; the level is still 0 ten seconds later; `window.__scene.particles.drawn` is back at the count it had at level 0. Also assert the existing un-capped blocks never see `capped` true.
- [ ] **Step 6: Run** `node tools/with-server.mjs --port 5334 -- tools/verify-dpr.mjs`. Expected: PASS, with the new block's level steps printed.

### Task 4: The items handed to this stage

**Files:**
- Modify: `tools/verify-wave4.mjs`, `tools/shot.mjs`
- Test: `tests/filmHero.test.js` (create), and the existing test file that holds `checkSeat` (find it with `grep -rn "checkSeat" tests`)

**Interfaces:** none produced for other tasks.

- [ ] **Step 1: The star check gets a defined pose and a measured bound** (`tools/verify-wave4.mjs`, the `stars` check; the ledger note is line 135 of `.superpowers/sdd/2026-11-23-recut-relight-plan-3-film/progress.md`). Before the reading, put the camera at the resting home pose (a returning visitor at rest, distance `camDist` from the centre, nothing selected, the tour idle and its exit finished) and wait until the camera has moved less than 0.05 for 30 frames. Take the reading 7 times across separate page loads on port 5335 and print all seven. Set the bound to the lowest reading times 0.93 and write the seven readings in the comment above it. Then prove the check can fail: with a scratch edit that draws the three star shells at one radius, the check must fail; restore the file and show both outputs in the report.
- [ ] **Step 2: The film's hero and the ignition's hero are one disease.** Find how the opening film chooses its hero (`src/utils/filmTimeline.js`, `src/components/OvertureSequence.jsx`) and how the ignition's weights choose theirs (`src/utils/igniteWeights.js`). Write `tests/filmHero.test.js`: on `data/diseases.json` as it is, and on three altered copies (the current hero's deaths halved, its papers multiplied by ten, a second disease given the hero's deaths plus one), the two choices name the same disease. If they can differ, that is a finding: report it, do not change `src/`.
- [ ] **Step 3: The seat check survives a data refresh.** The non-strict `checkSeat` compares the module's box-based rival count with a brute-force disc count, which different data could trip without a bug. Make the comparison allow the difference the two methods can legitimately have (a rival whose disc touches the box edge), state that allowance in a comment with the reason, and add a case on a copy of the data with every `papers` scaled by 1.07 that still passes.
- [ ] **Step 4: Home stills from a first visit rest at home** (`tools/shot.mjs --at home` without `--returning`). The tool ends the film by calling the store's `finishOverture()` while the fly-in can still be in flight, and the camera then stays far out. Make it wait for the fly-in to land (`introPhase >= 5`) before it ends the film, then wait for the camera at rest. Check: `node tools/with-server.mjs --port 5335 -- tools/shot.mjs --at home --out docs/verify/recut/t4-home.png`, and the camera distance read in the page is within 2 percent of `camDist`.
- [ ] **Step 5: Run** `npx vitest run --exclude '.superpowers/**'` and `node tools/with-server.mjs --port 5335 -- tools/verify-wave4.mjs`. Expected: both pass, with no check parked.

### Task 5: When the title appears

**Files:**
- Create: `tools/measure-title.mjs`

**Interfaces:**
- Produces: `node tools/with-server.mjs --preview --port N -- tools/measure-title.mjs --label L [--runs 5] [--throttle]` appends one round to `docs/verify/recut/title-<label>.json`: for each run a new browser context with an empty cache, the times in ms from navigation start to `firstContentfulPaint` and to `titleUp` (the first animation frame in which the title's main heading is in the document, inside the viewport, with every ancestor's opacity at 0.99 or more). `--throttle` applies 4 times CPU slowdown and the "Fast 3G" network profile (the conditions of the certified scorecard's load figure).
- Produces: `node tools/measure-title.mjs --compare base now` prints, for each of the two labels and each condition, the median and the range over all rounds, and exits 1 when `now`'s median `titleUp` is later than `base`'s by more than the larger of 50 ms and `base`'s own range.

- [ ] **Step 1: Find the heading.** The title text must be found the same way on today's build and on the stage 0 build (commit 481c9ac, where the title screen may be marked differently). Read `src/components/ui/LandingOverlay.jsx` at both commits (`git show 481c9ac:src/components/ui/LandingOverlay.jsx`) and choose a selector or a text match that both satisfy. Say which in the tool's header comment.
- [ ] **Step 2: Write the tool.** Reduced motion off, viewport 1440 by 900 at pixel ratio 2, headless is fine. The in-page watcher is installed before any page script.
- [ ] **Step 3: Check it on the dev server:** `node tools/with-server.mjs --port 5336 -- tools/measure-title.mjs --label t5-dev --runs 3`. Expected: three runs, each with both times, `titleUp` later than or equal to `firstContentfulPaint`. Delete `docs/verify/recut/title-t5-dev.json` afterwards.

### Task 6: One command for the gate

**Files:**
- Create: `tools/gate.mjs`
- Modify: `package.json` (scripts `"gate": "node tools/gate.mjs"` and `"m1": "node tools/m1-kit.mjs"`)

**Interfaces:**
- Produces: `node tools/gate.mjs [--port 5293] [--only a,b] [--skip-build] [--list]`. It runs, one at a time and in this order: `suite` (`npx vitest run --exclude '.superpowers/**'`), then each browser check through `node tools/with-server.mjs --port <port> -- <script> [args]`, then `build` (`npm run build`, then the entry file `dist/assets/index-*.js` must be at most 921000 bytes and at most 277000 bytes gzipped). The browser checks, by name: `minute-desktop` (`tools/verify-minute.mjs`), `minute-mobile` (`--mobile`), `stories`, `film-desktop`, `film-mobile`, `contrast-desktop`, `contrast-mobile` (`tools/verify-film-contrast.mjs`), `fuzz`, `r6fix`, `ring`, `wave2`, `wave3`, `wave4`, `dpr`, `edges`, `look-light`, `look-rings`, `look-particles`, `bloom-handsoff` (`tools/scan-bloom.mjs`), `bloom-states` (`tools/scan-bloom.mjs --states`).
- Each step's output goes to `docs/verify/recut/gate/<name>.log`. At the end it prints one line per step (name, pass or FAIL, seconds, the last non-empty line of its output cut to 160 characters), writes the same as `docs/verify/recut/gate.json` with the commit and the time, and exits 1 when any step failed. A step that exits 3 (a run made invalid by a reload) is run once more before it counts as failed, and the table says so.
- `--list` prints the step names and exits. `--only` runs the named steps. `--skip-build` leaves the build out.

- [ ] **Step 1: Write the tool** from the stage 4 gate script (`.superpowers/sdd/2026-11-23-recut-relight-plan-4-home-stories/scratch/gate/gate-verify.sh`), which is the list above in shell.
- [ ] **Step 2: Check it:** `node tools/gate.mjs --list` prints 22 names; `node tools/gate.mjs --port 5337 --only wave3,ring --skip-build` runs two steps, prints two lines, writes `gate.json`, exits 0; `node tools/gate.mjs --only nosuch` exits 2 with a message naming the unknown step.

### Task 7: The gate, measured (the controller runs this; no implementer)

- [ ] Build, then `node tools/gate.mjs`. Every step passes.
- [ ] Alone on a quiet machine: `tools/perf-standin.mjs --standin` and the normal window, each with `--select sepsis --deaths-seconds 12 --start-tour --minute`, labels `s5-standin` and `s5-normal`; then the same two with `--uncapped`, labels `s5-standin-uncapped` and `s5-normal-uncapped`. Gate line 1: 60 or better in every stand-in phase. Gate line 2: no phase of `s5-normal-uncapped` slower than the starting point's uncapped figure for the same phase.
- [ ] `tools/verify-m1-kit.mjs`. Then one kit run in Safari on this Mac (`node tools/m1-kit.mjs --http --once`, the page opened with `m1auto=1`), kept as the first Safari reading. It is an M2 Max, not the M1 run.
- [ ] The title time: a throwaway worktree at 481c9ac, built there; three rounds each of `base` and `now`, alternating, with and without `--throttle`; then `--compare base now`.
- [ ] Phone and reduced-motion frames: `tools/shot.mjs` stills of home, the deaths view and one selection with `--mobile`, and home with `--reduced-motion`, beside the `live-*` stills in `docs/verify/recut/`; every difference named and tied to a line of the design.

### Task 8: The close-out, written down

**Files:**
- Modify: `docs/perf/recut-relight.md`, `docs/verify/scorecard.md`, `docs/superpowers/specs/2026-11-22-recut-and-relight-design.md` (the status line only)
- Create: `docs/perf/m1-run.md`

- [ ] **Step 1:** `docs/perf/recut-relight.md` gains "After stage 5, the gate": the seven lines of design section 6, each with its result and where the evidence is; the stand-in and normal-window tables; the title times; the Safari reading on this Mac; the capped-display rule and its check.
- [ ] **Step 2:** `docs/perf/m1-run.md`: what the M1 run is, the command (`npm run m1`), the tester's steps (the exact copy from Task 2), how to read the result (`npm run m1 -- --report`), what to look for by eye (a jump in brightness when the level line goes from 0 to 1), and the order of cuts from design section 7 if the run falls short.
- [ ] **Step 3:** `docs/verify/scorecard.md` gains a dated section, "Recut and relight (2026-11-22 to 2026-11-23, local branch, not live)": one paragraph per stage, the gate table, and "Open at close" (the M1 run, the owner's review of each stage, the items left open by call 5, the wording points raised at stage 4). The 9.26 certification is not re-scored.
- [ ] **Step 4:** The design's status line reads: approved by the owner on 2026-11-22; stages 0 to 4 built; stage 5 done except the run on a real M1.
