// tools/perf-standin.mjs
// Frame-rate measurement of the untouched opening: the fly-in behind the
// title, the wait on the title, the film, an optional tour and home rest, in a
// headed Chrome window that a covered or minimised window
// cannot throttle. A probe installed before any page script records every
// frame; the phases are cut from the app's own state, never from fixed times.
//
//   node tools/with-server.mjs --preview --port 5281 -- tools/perf-standin.mjs \
//     [--url U] [--standin] [--label L] [--seconds N] [--start-tour] [--free] [--uncapped]
//     [--select ID [--select-seconds 12]] [--query "k=v&k=v"] [--deaths-seconds N] [--minute] [--edge]
//     [--floor N]
//
// --standin   3055 by 1909 CSS px at pixel ratio 2 (the large-display stand-in)
//             instead of 1440 by 900 at 2.
// --label     names the raw result, docs/verify/recut/<label>.json.
// --seconds   how long to record after the single click (default: the film,
//             FILM.END from src/utils/filmTimeline.js, plus 15 s of rest; with
//             --start-tour, plus the 3 s wait and 50 s for the tour, its exit
//             and rest).
// --start-tour  start the narrated tour 3 s after the film ends (nothing starts
//             a tour by itself any more).
// --free      do not append ?level=0 to the address.
// --uncapped  launch Chrome with --disable-gpu-vsync --disable-frame-rate-limit
//             so frame times are not quantised to the display refresh; adds
//             -uncapped to the default label.
// --select    after the run's rest phase, select the disease with this id
//             through the store and hold it; reported as an extra phase,
//             `selected` (its first 2 s, the fly-to, are left out like rest's).
// --select-seconds  how long to hold the selection (default 12).
// --query     extra query parameters for the address, for example "level=1";
//             they are added to the address (and override ?level=0 for a
//             key given in both).
// --deaths-seconds  after everything else (after the selected phase when
//             --select was used, which is cleared first with deselect() and
//             given time for the camera to settle), set the size mode to
//             mortality through the store and measure N seconds with nothing
//             selected; reported as an extra phase, `deaths` (its first 2 s are
//             left out like rest's). The phase is cut from the app's own
//             state: sizeMode 'mortality', film done, Time Machine idle,
//             nothing selected. If --seconds ended before the tour did, the
//             run waits (up to 3 minutes) for the tour to end first.
// --minute    after everything else (the selection cleared and the size mode
//             set back to papers first, then 2 s to settle), press "Play one
//             minute" on the home band (a DOM click on the button, not an
//             input event) and record the whole story, its teaching prologue
//             (before the story's clock starts) included; reported as an extra
//             phase, `minute`: every frame drawn while window.__scene.story.on
//             is true after that press (read per frame by the probe, so it
//             works on the built site; the probe tells the two stories apart
//             by how each started: the minute's home button, the edge's seek). The run waits up to 120 s
//             for the story to end, then 2 s. Exits 1 when the minute phase
//             has no frame.
// --edge      after everything else (after the minute when --minute is given,
//             home first in the same way), start "Fly to the edge" through
//             window.__minute (home has no button for it: a seek to 0 with
//             kind 'edge', then resume) and record the whole story; reported
//             as an extra phase, `edge`, cut as `minute` is: every frame
//             drawn while window.__scene.story.on is true after that start. The run waits up to 120 s for the story to
//             end, then 2 s. Exits 1 when the edge phase has no frame.
// --floor N   the verdict: the shared verdict() of tools/lib/perf-phases.mjs
//             over every phase the run was asked for (the base phases, the
//             tour only with --start-tour, and selected, deaths, minute, edge
//             when asked). Prints the phases under N frames a second and any
//             with no frame, and exits 1 when there is one.
//
// Always printed: the flags line (time hidden from the first frame, inputs
// after the click, resizes, the refresh estimate) and the page errors. Exits 1
// when the window was hidden for more than half a second, when the graphics
// context was lost, or when a phase the run was asked for (--start-tour,
// --select, --deaths-seconds, --minute, --edge) recorded no frame, naming it.
//
// Each row also reports the effect chain's render target, read directly from
// window.__scene.composer.inputBuffer (the largest seen in the phase; "none"
// where there is no composer, as on the LOW tier), beside the largest
// gl.viewport. Every change of window.__scene.load.level is logged with its
// time since the click and printed after the table. When window.__scene.particles
// exists, its `drawn` count is printed too (nothing is printed when it does not).
//
// The run: load, wait for the fly-in to land by itself, 3 s on the title, the
// click, the film, then rest. Phases, cut from the app's state:
//   assembly  the fly-in (behind the title, before the click)
//   title     fly-in landed, title still up, not yet clicked
//   beat1     the film's first beat
//   beat2     5.0 s to the hero caption, and beat 2 whenever no hero caption is up
//   hold      beat 2 while a caption carrying heroLine is up (the Sepsis hold)
//   beat3     the release
//   tour      only with --start-tour
//   rest, selected, deaths  as before
//   minute    only with --minute (it takes precedence over rest and deaths)
//   edge      only with --edge (the same)
//
// Exits 1 when the store was never hooked or any of assembly, beat1, beat2,
// hold or beat3 recorded no frame: such a run did not measure the opening.
// Every reason for exit 1 is printed, not only the first. Exits 3 when
// the page navigated again after its first load (a reload mid-run makes every
// number invalid); the JSON is written first either way.
//
// The run sends exactly one input, a click on the title screen at 14 percent
// across and 87 percent down (the title covers the frame, and no disease
// sphere will ever be there), because any later input skips the film.
import puppeteer from 'puppeteer-core';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { FILM } from '../src/utils/filmTimeline.js';
import { PROBE } from './lib/perf-probe.mjs';
import { BASE_PHASES, cutPhases, runFlags, tableText, verdict, errorsLine } from './lib/perf-phases.mjs';

const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const get = (f) => { const i = args.indexOf(f); return i >= 0 ? args[i + 1] : null; };
const standin = args.includes('--standin');
const free = args.includes('--free');
const startTour = args.includes('--start-tour');
const uncapped = args.includes('--uncapped');
const seconds = Number(get('--seconds') || (FILM.END + (startTour ? 3 + 50 : 15)));
const selectId = get('--select');
const selectSeconds = Number(get('--select-seconds') || 12);
const deathsSeconds = args.includes('--deaths-seconds') ? Number(get('--deaths-seconds')) : null;
const queryArg = get('--query');
const minute = args.includes('--minute');
const edge = args.includes('--edge');
const label = get('--label') || `${standin ? 'standin' : 'normal'}${uncapped ? '-uncapped' : ''}`;
const floor = args.includes('--floor') ? Number(get('--floor')) : null;
const base = get('--url') || process.env.MG_URL;
if (!base) {
  console.error('perf-standin: no address. Pass --url U or run it through tools/with-server.mjs (sets MG_URL).');
  process.exit(2);
}
if (!Number.isFinite(seconds) || seconds <= 0) {
  console.error('--seconds expects a positive number');
  process.exit(2);
}
if (args.includes('--select') && !selectId) {
  console.error('--select expects a disease id');
  process.exit(2);
}
if (!Number.isFinite(selectSeconds) || selectSeconds <= 0) {
  console.error('--select-seconds expects a positive number');
  process.exit(2);
}
if (args.includes('--deaths-seconds') && !(Number.isFinite(deathsSeconds) && deathsSeconds > 0)) {
  console.error('--deaths-seconds expects a positive number');
  process.exit(2);
}
if (args.includes('--floor') && !(Number.isFinite(floor) && floor > 0)) {
  console.error('--floor expects a positive number of frames a second');
  process.exit(2);
}
if (args.includes('--query') && !queryArg) {
  console.error('--query expects "k=v&k=v"');
  process.exit(2);
}
const target = new URL(base);
if (!free) target.searchParams.set('level', '0');
if (queryArg) for (const [k, v] of new URLSearchParams(queryArg)) target.searchParams.set(k, v);
const VIEW = standin ? { width: 3055, height: 1909, deviceScaleFactor: 2 } : { width: 1440, height: 900, deviceScaleFactor: 2 };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));


const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: false,
  defaultViewport: null,
  args: [
    `--window-size=${VIEW.width},${VIEW.height + 90}`,
    '--disable-backgrounding-occluded-windows',
    '--disable-renderer-backgrounding',
    '--disable-background-timer-throttling',
    '--disable-features=CalculateNativeWinOcclusion',
    '--use-gl=angle',
    ...(uncapped ? ['--disable-gpu-vsync', '--disable-frame-rate-limit'] : []),
  ],
});

let raw;
const errors = [];
let navigations = 0;
try {
  const [page] = await browser.pages();
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('framenavigated', (fr) => { if (fr === page.mainFrame()) navigations++; });
  await page.setViewport(VIEW);
  await page.evaluateOnNewDocument(PROBE);
  await page.goto(target.href, { waitUntil: 'load', timeout: 60000 });
  // The fly-in starts by itself once the scene is ready and plays behind the
  // title; wait for it to land, then sit on the title for 3 s.
  await page.waitForFunction(
    'window._store && window._store.getState().sceneReady && window._store.getState().introPhase >= 5',
    { timeout: 60000, polling: 100 },
  );
  await wait(3000);
  const titleUp = await page.evaluate(() => !!document.querySelector('[data-title-root]'));
  if (!titleUp) console.log('WARNING: no title ([data-title-root]) on screen before the click (returning visitor or reduced motion?)');

  const cx = Math.round(VIEW.width * 0.14), cy = Math.round(VIEW.height * 0.87);
  const tClick = await page.evaluate(() => performance.now());
  await page.mouse.click(cx, cy);
  if (startTour) {
    // In the page, not by polling from here: 3 s after the film ends, start
    // the tour. No input is sent.
    await page.evaluate(() => {
      const st = window._store;
      let fired = false;
      const go = () => {
        if (fired) return; fired = true;
        setTimeout(() => {
          const s = st.getState();
          if (s.tmPhase === 'idle') s.startTimeMachine(true);
        }, 3000);
      };
      if (st.getState().overtureDone) go();
      else st.subscribe((s) => { if (s.overtureDone) go(); });
    });
  }
  await wait(seconds * 1000);

  let tSelect = null, tDeaths = null;
  if (selectId) {
    // The same call tools/shot.mjs makes for select:ID.
    const idx = await page.evaluate((id) => window._store.getState().idMap[id], selectId);
    if (idx == null) throw new Error(`no disease with id "${selectId}" in idMap`);
    tSelect = await page.evaluate((i) => { window._store.getState().selectDisease(i); return performance.now(); }, idx);
    await wait(selectSeconds * 1000);
  }
  if (deathsSeconds) {
    if (selectId) {
      // Nothing selected for this phase: clear it, then wait for the camera to
      // come back to rest before the size mode changes.
      await page.evaluate(() => window._store.getState().deselect());
      await page.evaluate(() => new Promise((res) => {
        let prev = null, calm = 0;
        const t0 = performance.now();
        const tick = () => {
          const p = window.__scene.camera.position;
          const cur = [p.x, p.y, p.z];
          calm = prev && Math.hypot(cur[0] - prev[0], cur[1] - prev[1], cur[2] - prev[2]) < 0.05 ? calm + 1 : 0;
          prev = cur;
          if (calm >= 30 || performance.now() - t0 > 15000) res(); else requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      }));
    }
    // The phase needs the film done and the Time Machine idle: when --seconds
    // ended inside the film or the tour, wait for the tour to finish by itself
    // (no input is sent) and give the camera 2 s to settle.
    const idleBefore = await page.evaluate(() => { const s = window._store.getState(); return s.overtureDone && s.tmPhase === 'idle'; });
    if (!idleBefore) {
      await page.waitForFunction('window._store.getState().overtureDone && window._store.getState().tmPhase === "idle"', { timeout: 180000, polling: 250 });
      await wait(2000);
    }
    tDeaths = await page.evaluate(() => { window._store.getState().setSizeMode('mortality'); return performance.now(); });
    await wait(deathsSeconds * 1000 + 2000);
  }

  let tMinute = null;
  if (minute) {
    // Home first: nothing selected, the papers sizes, the tour done.
    await page.evaluate(() => { const s = window._store.getState(); if (s.selectedNode) s.deselect(); if (s.sizeMode !== 'papers') s.setSizeMode('papers'); });
    await page.waitForFunction('window._store.getState().overtureDone && window._store.getState().tmPhase === "idle" && !window._store.getState().storyActive', { timeout: 180000, polling: 250 });
    await wait(2000);
    tMinute = await page.evaluate(() => {
      const b = [...document.querySelectorAll('button')].find((x) => x.textContent.includes('Play one minute'));
      if (!b) return null;
      b.click();
      return performance.now();
    });
    if (tMinute == null) throw new Error('no "Play one minute" button on home');
    await page.waitForFunction('window.__scene.story && window.__scene.story.on', { timeout: 10000, polling: 16 });
    await page.waitForFunction('!window.__scene.story.on', { timeout: 120000, polling: 100 });
    await wait(2000);
  }

  let tEdge = null;
  if (edge) {
    await page.evaluate(() => { const s = window._store.getState(); if (s.selectedNode) s.deselect(); if (s.sizeMode !== 'papers') s.setSizeMode('papers'); });
    await page.waitForFunction('window._store.getState().overtureDone && window._store.getState().tmPhase === "idle" && !window._store.getState().storyActive', { timeout: 180000, polling: 250 });
    // The band is back once any story before it has gone home.
    await page.waitForFunction('!(window.__scene.story && window.__scene.story.on) && !!window.__minute && !!document.querySelector(\'.home-band-primary[data-mg-start="minute"]\')', { timeout: 20000, polling: 100 });
    await wait(2000);
    // No home button for it: through window.__minute (the probe learns the
    // kind from this seek).
    tEdge = await page.evaluate(async () => {
      const t = performance.now();
      if (!(await window.__minute.seek(0, 1, 'edge'))) return null;
      window.__minute.resume();
      return t;
    });
    if (tEdge == null) throw new Error('window.__minute.seek(0, 1, "edge") returned false');
    await page.waitForFunction('window.__scene.story && window.__scene.story.on', { timeout: 10000, polling: 16 });
    await page.waitForFunction('!window.__scene.story.on', { timeout: 120000, polling: 100 });
    await wait(2000);
  }

  raw = await page.evaluate(() => {
    const P = window.__probe;
    const sc = window.__scene || {};
    const cv = sc.canvasElement || P.canvas;
    const plain = (o) => { try { return o == null ? null : JSON.parse(JSON.stringify(o)); } catch { return String(o); } };
    return {
      frames: { t: P.t, dt: P.dt, js: P.js, draws: P.draws, vp: P.vp, cb: P.cb, mn: P.mn, sk: P.sk },
      levels: P.levels,
      programs: P.programs, rb: P.rb, log: P.log, maxSamples: P.maxSamples, hooked: P.hooked,
      vis: P.vis, input: P.input, resize: P.resize, lost: P.lost, errors: P.errors, secure: P.secure,
      canvas: cv ? [cv.width, cv.height] : null,
      inner: [innerWidth, innerHeight], devicePixelRatio,
      dprState: plain(sc.dprState), load: plain(sc.load),
      particles: sc.particles && sc.particles.drawn !== undefined ? sc.particles.drawn : undefined,
      end: performance.now(),
    };
  });
  raw.tClick = tClick;
  raw.tSelect = tSelect;
  raw.tDeaths = tDeaths;
  raw.tMinute = tMinute;
  raw.tEdge = tEdge;
} finally {
  await browser.close();
}

// ── phases, from the logged state (tools/lib/perf-phases.mjs) ─────────────
const PHASES = [...BASE_PHASES, ...(selectId ? ['selected'] : []), ...(deathsSeconds ? ['deaths'] : []), ...(minute ? ['minute'] : []), ...(edge ? ['edge'] : [])];
const { rows, segs, unclassified, levelSteps } = cutPhases(raw, { phases: PHASES });
const flags = runFlags(raw, rows);

console.log(`\n== ${label}: ${target.href}  viewport ${raw.inner.join('x')} at ${raw.devicePixelRatio}  ${seconds} s after the click${uncapped ? '  (uncapped)' : ''}`);
console.log(tableText(rows));
// The first entry is the starting level, not a step; a step is any later change.
const steps = levelSteps.slice(1);
console.log(`load level at start: ${levelSteps.length ? levelSteps[0].level : 'n/a'}; level steps: ${steps.length
  ? steps.map((x) => `${x.level} at ${x.sinceClickSec.toFixed(2)} s`).join(', ')
  : 'none'}`);
console.log(`frames after the click in no phase (tour exit, settling): ${unclassified}`);
console.log(`programs created in all: ${raw.programs.length}; multisample buffers: ${raw.rb.map(([, s, w, h]) => `${w}x${h}@${s}`).join(' ') || 'none'} (max samples ${raw.maxSamples})`);
console.log(`final canvas: ${raw.canvas ? raw.canvas.join('x') : 'n/a'}`);
if (raw.dprState) console.log(`__scene.dprState: ${JSON.stringify(raw.dprState)}`);
if (raw.load) console.log(`__scene.load: ${JSON.stringify(raw.load)}`);
if (raw.particles !== undefined) console.log(`__scene.particles.drawn: ${raw.particles}`);
if (!raw.hooked) console.log('WARNING: window._store never appeared; no phases could be cut.');
console.log(`flags: hidden ${(flags.hiddenMs / 1000).toFixed(1)} s from the first frame, inputs after the click ${flags.inputs}, resizes ${flags.resizes} (after the click ${flags.resizesAfterReady}), graphics context lost ${flags.lost}, refresh about ${Number.isFinite(flags.refreshHz) ? flags.refreshHz : 'n/a'} Hz${flags.capped ? ' (under 55)' : ''}`);
// Page errors: the browser's own list (every uncaught error the page threw),
// printed in the one form every frame-rate tool uses.
const errLine = errorsLine(errors.length, errors[0]);
if (errLine) console.log(`${errLine}${errors.length > 1 ? `\n  ${errors.slice(1, 5).join('\n  ')}` : ''}`);

const outDir = resolve(ROOT, 'docs/verify/recut');
mkdirSync(outDir, { recursive: true });
const out = resolve(outDir, `${label}.json`);
writeFileSync(out, JSON.stringify({
  label, url: target.href, viewport: VIEW, seconds, startTour, standin, free, uncapped,
  select: selectId, selectSeconds: selectId ? selectSeconds : null, deathsSeconds, minute, edge, query: queryArg,
  rows, flags, levelSteps: steps, levelLog: levelSteps, segments: segs, errors, navigationsAfterFirstLoad: Math.max(0, navigations - 1), ...raw,
}));
console.log(`raw result: ${out}`);

if (navigations > 1) {
  console.error(`RUN INVALID: the page navigated ${navigations - 1} time(s) after the first load`);
  process.exit(3);
}
const MUST = ['assembly', 'beat1', 'beat2', 'hold', 'beat3'];
// The phases the run was asked for: the base phases (the tour only with
// --start-tour) and every extra phase a flag added.
const ASKED = PHASES.filter((p) => p !== 'tour' || startTour);
const fails = [];
if (!raw.hooked) fails.push('window._store never appeared, so no phase could be measured');
const empty = rows.filter((r) => MUST.includes(r.phase) && !r.frames).map((r) => r.phase);
if (empty.length) fails.push(`no frames in ${empty.join(', ')} (every one of ${MUST.join(', ')} must have frames)`);
const FLAG_OF = { tour: '--start-tour', selected: '--select', deaths: '--deaths-seconds', minute: '--minute', edge: '--edge' };
const emptyAsked = ASKED.filter((p) => FLAG_OF[p] && !rows.find((r) => r.phase === p).frames);
for (const p of emptyAsked) fails.push(`${FLAG_OF[p]} was asked for and the ${p} phase recorded no frame`);
if (flags.hiddenMs > 500) fails.push(`the window was hidden for ${(flags.hiddenMs / 1000).toFixed(1)} s (more than half a second)`);
if (flags.lost > 0) fails.push('the graphics context was lost, so the page stopped drawing');
if (floor != null) {
  const v = verdict(rows, { floor, must: ASKED });
  if (v.failed.length) fails.push(`under ${floor} fps: ${v.failed.map((r) => `${r.phase} ${r.fps.toFixed(1)}`).join(', ')}`);
  const noFrames = v.missing.filter((p) => !empty.includes(p) && !emptyAsked.includes(p));
  if (noFrames.length) fails.push(`no frames in ${noFrames.join(', ')} (the floor is checked over ${ASKED.join(', ')})`);
  if (v.pass) console.log(`verdict: every phase asked for (${ASKED.join(', ')}) held ${floor} fps or more.`);
}
if (fails.length) {
  for (const f of fails) console.error(`perf-standin: FAILED: ${f}.`);
  process.exit(1);
}
