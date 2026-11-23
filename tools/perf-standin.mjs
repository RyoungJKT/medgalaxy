// tools/perf-standin.mjs
// Frame-rate measurement of the untouched opening: the fly-in behind the
// title, the wait on the title, the film, an optional tour and home rest, in a
// headed Chrome window that a covered or minimised window
// cannot throttle. A probe installed before any page script records every
// frame; the phases are cut from the app's own state, never from fixed times.
//
//   node tools/with-server.mjs --preview --port 5281 -- tools/perf-standin.mjs \
//     [--url U] [--standin] [--label L] [--seconds N] [--start-tour] [--free] [--uncapped]
//     [--select ID [--select-seconds 12]] [--query "k=v&k=v"] [--deaths-seconds N] [--minute]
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
//             input event) and record the whole story; reported as an extra
//             phase, `minute`: every frame drawn while window.__scene.story.on
//             is true (read per frame by the probe, so it works on the built
//             site). The run waits up to 120 s for the story to end, then 2 s.
//             Exits 1 when the minute phase has no frame.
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
//
// Exits 1 when the store was never hooked or any of assembly, beat1, beat2,
// hold or beat3 recorded no frame: such a run did not measure the opening. Exits 3 when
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
const label = get('--label') || `${standin ? 'standin' : 'normal'}${uncapped ? '-uncapped' : ''}`;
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
if (args.includes('--query') && !queryArg) {
  console.error('--query expects "k=v&k=v"');
  process.exit(2);
}
const target = new URL(base);
if (!free) target.searchParams.set('level', '0');
if (queryArg) for (const [k, v] of new URLSearchParams(queryArg)) target.searchParams.set(k, v);
const VIEW = standin ? { width: 3055, height: 1909, deviceScaleFactor: 2 } : { width: 1440, height: 900, deviceScaleFactor: 2 };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// Installed with evaluateOnNewDocument, so it wraps the page's first
// requestAnimationFrame and its first WebGL2 context.
const PROBE = `(() => {
  if (window.__probe) return;
  const KEYS = ['introStarted', 'introPhase', 'filmStarted', 'overtureActive', 'overtureBeat', 'heroUp', 'overtureDone', 'tmPhase', 'selectedNode', 'sizeMode'];
  const P = window.__probe = {
    t: [], dt: [], js: [], draws: [], vp: [],   // one entry per frame
    cb: [],                                     // per frame: composer input buffer [w, h], or null
    mn: [],                                     // per frame: window.__scene.story.on (the minute story)
    levels: [],                                 // [time, level] per change of __scene.load.level
    programs: [],                               // createProgram call times
    rb: [],                                     // [time, samples, w, h] per renderbufferStorageMultisample
    log: [],                                    // [time, key, value] per state change
    maxSamples: null, hooked: false,
  };
  // A frame's viewport is the largest of the one in effect at its start (the
  // last one set; GL state persists and three.js skips repeat calls) and any set in it.
  let draws = 0, vpMax = [0, 0], vpCur = [0, 0];
  const arm = (gl) => {
    P.maxSamples = gl.getParameter(gl.MAX_SAMPLES);
    for (const name of ['clear', 'drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced', 'drawRangeElements']) {
      const orig = gl[name];
      if (typeof orig !== 'function') continue;
      gl[name] = function () { draws++; return orig.apply(this, arguments); };
    }
    const ov = gl.viewport;
    gl.viewport = function (x, y, w, h) { vpCur = [w, h]; if (w * h > vpMax[0] * vpMax[1]) vpMax = [w, h]; return ov.call(this, x, y, w, h); };
    const orb = gl.renderbufferStorageMultisample;
    gl.renderbufferStorageMultisample = function (t, s, f, w, h) { P.rb.push([performance.now(), s, w, h]); return orb.call(this, t, s, f, w, h); };
    const ocp = gl.createProgram;
    gl.createProgram = function () { P.programs.push(performance.now()); return ocp.call(this); };
  };
  const origGet = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (type, ...a) {
    const ctx = origGet.call(this, type, ...a);
    if (ctx && type === 'webgl2' && !P.gl) { P.gl = ctx; P.canvas = this; arm(ctx); }
    return ctx;
  };
  // heroUp is derived: a caption carrying heroLine is on screen (the hold).
  const val = (k, v, s) => k === 'selectedNode' ? (v ? v.index : null)
    : k === 'heroUp' ? !!(s.overtureCaption && s.overtureCaption.heroLine != null) : v;
  const hook = () => {
    const st = window._store;
    if (P.hooked || !st || typeof st.subscribe !== 'function') return;
    P.hooked = true;
    const prev = {};
    const read = (s) => {
      const now = performance.now();
      for (const k of KEYS) {
        const v = val(k, s[k], s);
        if (!(k in prev) || prev[k] !== v) { prev[k] = v; P.log.push([now, k, v]); }
      }
    };
    read(st.getState());
    st.subscribe((s) => read(s));
  };
  const raf = window.requestAnimationFrame.bind(window);
  let lastT = 0, frameJs = 0, lastLevel;
  // Read after the frame has rendered: the composer's buffer that frame drew
  // into, and the load level it ran at.
  const readScene = () => {
    const sc = window.__scene;
    const c = sc && sc.composer;
    const ib = c && c.inputBuffer;
    const lv = sc && sc.load ? sc.load.level : undefined;
    if (lv !== undefined && lv !== lastLevel) { lastLevel = lv; P.levels.push([performance.now(), lv]); }
    return ib ? [ib.width, ib.height] : null;
  };
  window.requestAnimationFrame = (cb) => raf((t) => {
    if (t !== lastT) {
      if (lastT) { P.t.push(lastT); P.dt.push(t - lastT); P.js.push(frameJs); P.draws.push(draws); P.vp.push(vpMax); P.cb.push(readScene());
        const sc = window.__scene; P.mn.push(!!(sc && sc.story && sc.story.on)); }
      lastT = t; frameJs = 0; draws = 0; vpMax = vpCur;
      if (!P.hooked) hook();
    }
    const a = performance.now();
    try { cb(t); } finally { frameJs += performance.now() - a; }
  });
})();`;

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

  raw = await page.evaluate(() => {
    const P = window.__probe;
    const sc = window.__scene || {};
    const cv = sc.canvasElement || P.canvas;
    const plain = (o) => { try { return o == null ? null : JSON.parse(JSON.stringify(o)); } catch { return String(o); } };
    return {
      frames: { t: P.t, dt: P.dt, js: P.js, draws: P.draws, vp: P.vp, cb: P.cb, mn: P.mn },
      levels: P.levels,
      programs: P.programs, rb: P.rb, log: P.log, maxSamples: P.maxSamples, hooked: P.hooked,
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
} finally {
  await browser.close();
}

// ── phases, from the logged state ──────────────────────────────────────────
// Replays the state log into segments. A frame belongs to the phase in force
// at its start time. Rest (and selected, deaths) begin 2 s after the last logged change.
const PHASES = ['assembly', 'title', 'beat1', 'beat2', 'hold', 'beat3', 'tour', 'rest', ...(selectId ? ['selected'] : []), ...(deathsSeconds ? ['deaths'] : []), ...(minute ? ['minute'] : [])];
const classify = (s) => {
  if (s.tmPhase === 'tour') return 'tour';
  if (s.introStarted && s.introPhase < 5) return 'assembly';
  if (s.introPhase >= 5 && !s.filmStarted && !s.overtureDone) return 'title';
  if (s.overtureActive && s.overtureBeat === 2 && s.heroUp) return 'hold';
  if (s.overtureActive && s.overtureBeat >= 1 && s.overtureBeat <= 3) return `beat${s.overtureBeat}`;
  if (s.overtureDone && s.tmPhase === 'idle') {
    if (s.selectedNode != null) return 'selected';
    return s.sizeMode === 'mortality' ? 'deaths' : 'rest';
  }
  return null;
};
const segs = [];
{
  const s = {};
  const log = raw.log;
  let i = 0;
  while (i < log.length) {
    const t = log[i][0];
    while (i < log.length && log[i][0] === t) { s[log[i][1]] = log[i][2]; i++; }
    const t1 = i < log.length ? log[i][0] : raw.end;
    const ph = classify(s);
    const t0 = ph === 'rest' || ph === 'selected' || ph === 'deaths' ? t + 2000 : t;
    if (ph && t1 > t0) segs.push([t0, t1, ph]);
  }
}
const phaseAt = (t) => { for (const [a, b, p] of segs) if (t >= a && t < b) return p; return null; };
// A frame's phase: the minute story wherever the probe saw it on, else the
// phase cut from the state log.
const frameIsMinute = (i) => !!(raw.frames.mn && raw.frames.mn[i]);
const framePhase = (i) => (frameIsMinute(i) ? 'minute' : phaseAt(raw.frames.t[i]));

const pct = (a, p) => { if (!a.length) return NaN; const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.ceil(p * s.length) - 1)]; };
const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : NaN);
const F = raw.frames;
const rows = PHASES.map((name) => {
  const idx = [];
  for (let i = 0; i < F.t.length; i++) if (framePhase(i) === name) idx.push(i);
  const dt = idx.map((i) => F.dt[i]);
  const span = name === 'minute'
    ? idx.reduce((n, i) => n + F.dt[i], 0)
    : segs.filter((g) => g[2] === name).reduce((n, [a, b]) => n + (b - a), 0)
      // time the minute story took out of this phase's segments
      - F.t.reduce((n, t, i) => (frameIsMinute(i) && phaseAt(t) === name ? n + F.dt[i] : n), 0);
  let vp = [0, 0];
  for (const i of idx) if (F.vp[i][0] * F.vp[i][1] > vp[0] * vp[1]) vp = F.vp[i];
  // The composer's input buffer, read directly: the largest in the phase, and
  // whether it ever differed (null where no frame had a composer).
  let cbuf = null;
  const cbSizes = new Set();
  for (const i of idx) {
    const c = F.cb[i];
    if (!c) continue;
    cbSizes.add(`${c[0]}x${c[1]}`);
    if (!cbuf || c[0] * c[1] > cbuf[0] * cbuf[1]) cbuf = c;
  }
  return {
    phase: name,
    frames: idx.length,
    seconds: span / 1000,
    fps: dt.length ? 1000 / mean(dt) : NaN,
    medMs: pct(dt, 0.5),
    p95Ms: pct(dt, 0.95),
    jsMs: mean(idx.map((i) => F.js[i])),
    draws: pct(idx.map((i) => F.draws[i]), 0.5),
    programs: raw.programs.filter((t) => phaseAt(t) === name).length,
    viewport: vp,
    composer: cbuf,
    composerSizes: [...cbSizes],
  };
});

const f = (n, d = 1) => (Number.isFinite(n) ? n.toFixed(d) : 'n/a');
console.log(`\n== ${label}: ${target.href}  viewport ${raw.inner.join('x')} at ${raw.devicePixelRatio}  ${seconds} s after the click${uncapped ? '  (uncapped)' : ''}`);
console.log('phase      frames    secs   fps  med ms  p95 ms  js ms  draws  progs  largest viewport  composer buffer');
for (const r of rows) {
  console.log(
    r.phase.padEnd(9),
    String(r.frames).padStart(7),
    f(r.seconds).padStart(7),
    f(r.fps).padStart(5),
    f(r.medMs, 2).padStart(7),
    f(r.p95Ms, 2).padStart(7),
    f(r.jsMs, 2).padStart(6),
    String(Number.isFinite(r.draws) ? r.draws : 'n/a').padStart(6),
    String(r.programs).padStart(6),
    ` ${r.viewport.join('x')}`.padEnd(17),
    ` ${r.composer ? r.composer.join('x') : 'none'}${r.composerSizes.length > 1 ? ` (varied: ${r.composerSizes.join(', ')})` : ''}`,
  );
}
const levelSteps = (raw.levels || []).map(([t, level]) => ({ sinceClickSec: Math.round((t - raw.tClick) / 10) / 100, level }));
// The first entry is the starting level, not a step; a step is any later change.
const steps = levelSteps.slice(1);
console.log(`load level at start: ${levelSteps.length ? levelSteps[0].level : 'n/a'}; level steps: ${steps.length
  ? steps.map((x) => `${x.level} at ${x.sinceClickSec.toFixed(2)} s`).join(', ')
  : 'none'}`);
const unclassified = F.t.filter((t, i) => t >= raw.tClick && !framePhase(i)).length;
console.log(`frames after the click in no phase (tour exit, settling): ${unclassified}`);
console.log(`programs created in all: ${raw.programs.length}; multisample buffers: ${raw.rb.map(([, s, w, h]) => `${w}x${h}@${s}`).join(' ') || 'none'} (max samples ${raw.maxSamples})`);
console.log(`final canvas: ${raw.canvas ? raw.canvas.join('x') : 'n/a'}`);
if (raw.dprState) console.log(`__scene.dprState: ${JSON.stringify(raw.dprState)}`);
if (raw.load) console.log(`__scene.load: ${JSON.stringify(raw.load)}`);
if (raw.particles !== undefined) console.log(`__scene.particles.drawn: ${raw.particles}`);
if (!raw.hooked) console.log('WARNING: window._store never appeared; no phases could be cut.');
if (errors.length) console.log(`page errors: ${errors.length}\n  ${errors.slice(0, 5).join('\n  ')}`);

const outDir = resolve(ROOT, 'docs/verify/recut');
mkdirSync(outDir, { recursive: true });
const out = resolve(outDir, `${label}.json`);
writeFileSync(out, JSON.stringify({
  label, url: target.href, viewport: VIEW, seconds, startTour, standin, free, uncapped,
  select: selectId, selectSeconds: selectId ? selectSeconds : null, deathsSeconds, minute, query: queryArg,
  rows, levelSteps: steps, levelLog: levelSteps, segments: segs, errors, navigationsAfterFirstLoad: Math.max(0, navigations - 1), ...raw,
}));
console.log(`raw result: ${out}`);

if (navigations > 1) {
  console.error(`RUN INVALID: the page navigated ${navigations - 1} time(s) after the first load`);
  process.exit(3);
}
const MUST = ['assembly', 'beat1', 'beat2', 'hold', 'beat3'];
const empty = rows.filter((r) => MUST.includes(r.phase) && !r.frames).map((r) => r.phase);
if (!raw.hooked) {
  console.error('perf-standin: FAILED: window._store never appeared, so no phase could be measured.');
  process.exit(1);
}
if (minute && !rows.find((r) => r.phase === 'minute').frames) {
  console.error('perf-standin: FAILED: --minute was asked for and the minute phase recorded no frame.');
  process.exit(1);
}
if (empty.length) {
  console.error(`perf-standin: FAILED: no frames in ${empty.join(', ')} (every one of ${MUST.join(', ')} must have frames).`);
  process.exit(1);
}
