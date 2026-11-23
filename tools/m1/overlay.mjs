// tools/m1/overlay.mjs
// The M1 run kit's overlay, served by tools/m1-kit.mjs as /__m1/overlay.mjs
// and put into the built page after the probe (tools/lib/perf-probe.mjs).
// It shows a small panel under the frame readout and, after the tester's one
// click on the title, drives the measured run: the film, 15 s of home, the
// tour, a selected disease, the deaths view and "Play one minute", the same
// order and waits as tools/perf-standin.mjs. Then it cuts the phases, shows
// them and sends the result to the Mac that serves the page.
//
// It must not cost frames: no DOM write per frame (the panel's text changes
// at most once a second), the steps are sequenced by store subscriptions and
// timers, and the only per-frame loop is the short "camera at rest" wait.
// Plain modern JavaScript, so it runs in Safari as it does in Chrome.
//
// Address flags (read by this file only):
//   m1auto=1      click the title by itself 3 s after it is up (checks only)
//   m1steps=a,b   run only these steps (film, home, tour, selected, deaths,
//                 minute), in their fixed order (checks only)
import { BASE_PHASES, cutPhases, runFlags } from './perf-phases.mjs';

const MUST = [...BASE_PHASES, 'selected', 'deaths', 'minute'];
const FLOOR = 55;
const ALL_STEPS = ['film', 'home', 'tour', 'selected', 'deaths', 'minute'];
const LABEL = {
  film: 'the opening film', home: 'home', tour: 'the Time Machine tour',
  selected: 'a selected disease (Sepsis)', deaths: 'the deaths view', minute: 'One minute',
};
const q = new URLSearchParams(location.search);
const AUTO = q.get('m1auto') === '1';
const STEPS = q.get('m1steps') ? ALL_STEPS.filter((s) => q.get('m1steps').split(',').includes(s)) : ALL_STEPS;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const now = () => performance.now();
const reducedMotion = () => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; } };

let state = 'waiting';
let tClick = null;
let result = null;
let resultJson = null;
const steps = {};

// ── the panel ─────────────────────────────────────────────────────────────
const panel = document.createElement('div');
panel.setAttribute('data-m1-panel', '');
panel.setAttribute('data-m1-state', 'waiting');
panel.style.cssText = [
  'position:fixed', 'top:124px', 'left:20px', 'z-index:300', 'pointer-events:none',
  "font-family:'IBM Plex Mono', monospace", 'font-size:11px', 'line-height:1.5', 'color:#94a3b8',
  'white-space:pre', 'text-shadow:0 0 4px rgba(0,0,0,0.9)', 'max-width:calc(100vw - 40px)',
].join(';');
const text = document.createElement('div');
panel.appendChild(text);
const extra = document.createElement('div');
panel.appendChild(extra);
(document.body || document.documentElement).appendChild(panel);

// The text and the state attribute change together, at most once a second.
let pending = null, lastWrite = -Infinity, timer = null, shown = '', shownState = '';
function show(st, lines) {
  pending = { st, body: lines.join('\n') };
  if (timer) return;
  timer = setTimeout(flush, Math.max(0, 1000 - (now() - lastWrite)));
}
function flush() {
  timer = null;
  if (!pending) return;
  const { st, body } = pending;
  pending = null;
  if (body !== shown) { text.textContent = body; shown = body; }
  if (st !== shownState) { panel.setAttribute('data-m1-state', st); shownState = st; }
  lastWrite = now();
}
function setState(st, lines) { state = st; show(st, lines); }

// "Copy results": the clipboard, else the JSON in a read-only, selected box.
function offerCopy() {
  extra.textContent = '';
  const b = document.createElement('button');
  b.type = 'button';
  b.textContent = 'Copy results';
  b.style.cssText = "pointer-events:auto;margin-top:6px;font:11px 'IBM Plex Mono', monospace;color:#94a3b8;background:transparent;border:1px solid #475569;border-radius:3px;padding:3px 8px;cursor:pointer";
  b.addEventListener('click', () => {
    const fallback = () => {
      extra.textContent = '';
      const line = document.createElement('div');
      line.textContent = 'Copy this text.';
      const box = document.createElement('textarea');
      box.readOnly = true;
      box.value = resultJson || '';
      box.style.cssText = "pointer-events:auto;display:block;width:360px;height:120px;font:10px 'IBM Plex Mono', monospace;color:#94a3b8;background:rgba(2,6,23,0.85);border:1px solid #475569";
      extra.appendChild(line);
      extra.appendChild(box);
      box.focus();
      box.select();
    };
    try {
      if (!navigator.clipboard || !navigator.clipboard.writeText) { fallback(); return; }
      navigator.clipboard.writeText(resultJson || '').then(() => { b.textContent = 'Copied'; }, fallback);
    } catch (e) { fallback(); }
  });
  extra.appendChild(b);
}

window.__m1 = { state: () => state, result: () => result };

// ── helpers ───────────────────────────────────────────────────────────────
const store = () => window._store;
const S = () => window._store.getState();

// Resolves when pred(state) holds; checked now and on every store change.
function when(pred, timeoutMs, what) {
  return new Promise((res, rej) => {
    if (pred(S())) { res(); return; }
    let to = null;
    const un = store().subscribe((s) => { if (pred(s)) { un(); if (to) clearTimeout(to); res(); } });
    if (timeoutMs) to = setTimeout(() => { un(); rej(new Error(`${what} did not happen within ${Math.round(timeoutMs / 1000)} s`)); }, timeoutMs);
  });
}
// Resolves when check() holds, read every `every` ms (for values outside the store).
function poll(check, every, timeoutMs, what) {
  return new Promise((res, rej) => {
    const t0 = now();
    const tick = () => {
      let ok = false;
      try { ok = check(); } catch (e) { ok = false; }
      if (ok) res();
      else if (now() - t0 > timeoutMs) rej(new Error(`${what} did not happen within ${Math.round(timeoutMs / 1000)} s`));
      else setTimeout(tick, every);
    };
    tick();
  });
}
// The camera at rest: 30 frames in a row moving under 0.05, or 15 s.
function cameraAtRest() {
  return new Promise((res) => {
    let prev = null, calm = 0;
    const t0 = now();
    const tick = () => {
      const cam = window.__scene && window.__scene.camera;
      if (cam) {
        const p = cam.position;
        const cur = [p.x, p.y, p.z];
        calm = prev && Math.hypot(cur[0] - prev[0], cur[1] - prev[1], cur[2] - prev[2]) < 0.05 ? calm + 1 : 0;
        prev = cur;
      }
      if (calm >= 30 || now() - t0 > 15000) res(); else requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
}
const running = (step) => {
  steps[step] = now();
  setState('running', [`Measuring: ${LABEL[step]}. Hands off until this says Done.`]);
};

// ── the run ───────────────────────────────────────────────────────────────
async function begin() {
  setState('waiting', ['Getting ready. Wait for the title.']);
  steps.wait = now();
  await poll(() => window._store && typeof window._store.subscribe === 'function', 100, 120000, 'the page loading');
  const rm = reducedMotion();
  if (rm) {
    // No title with reduced motion: the film starts by itself.
    await when((s) => s.filmStarted, 120000, 'the film starting');
    tClick = now();
  } else {
    await when((s) => s.sceneReady && s.introPhase >= 5, 120000, 'the fly-in landing');
    await poll(() => !!document.querySelector('[data-title-root]') || S().filmStarted, 100, 30000, 'the title');
    if (!S().filmStarted) {
      // The film starts from the title's click handler; the moment is taken
      // in the capture phase, before it, as tools/perf-standin.mjs does.
      const started = new Promise((res) => {
        const onClick = (e) => {
          if (tClick == null && e.target && e.target.closest && e.target.closest('[data-title-root]')) tClick = now();
        };
        document.addEventListener('click', onClick, true);
        const un = store().subscribe((s) => {
          if (s.filmStarted) { if (tClick == null) tClick = now(); un(); document.removeEventListener('click', onClick, true); res(); }
        });
      });
      steps.ready = now();
      setState('ready', ['Ready. Click the title once.']);
      if (AUTO) setTimeout(() => { const el = document.querySelector('[data-title-root]'); if (el && tClick == null) el.click(); }, 3000);
      await started;
    } else if (tClick == null) {
      tClick = now();
    }
  }

  if (STEPS.includes('film')) {
    running('film');
    await when((s) => s.overtureDone, 120000, 'the end of the film');
  }
  if (STEPS.includes('home')) {
    running('home');
    await when((s) => s.overtureDone, 120000, 'the end of the film');
    await wait(15000);
  }
  if (STEPS.includes('tour')) {
    running('tour');
    await when((s) => s.overtureDone && s.tmPhase === 'idle', 120000, 'home');
    S().startTimeMachine(true);
    await when((s) => s.tmPhase !== 'idle', 10000, 'the tour starting');
    await when((s) => s.tmPhase === 'idle', 240000, 'the end of the tour');
    await wait(3000);
  }
  if (STEPS.includes('selected')) {
    running('selected');
    const idx = S().idMap.sepsis;
    if (idx == null) throw new Error('no disease with id "sepsis"');
    S().selectDisease(idx);
    await wait(12000);
    S().deselect();
    await cameraAtRest();
  }
  if (STEPS.includes('deaths')) {
    running('deaths');
    await when((s) => s.overtureDone && s.tmPhase === 'idle', 180000, 'home');
    S().setSizeMode('mortality');
    await wait(14000);
    S().setSizeMode('papers');
    await wait(2000);
  }
  if (STEPS.includes('minute')) {
    running('minute');
    const s0 = S();
    if (s0.selectedNode) s0.deselect();
    if (s0.sizeMode !== 'papers') s0.setSizeMode('papers');
    await when((s) => s.overtureDone && s.tmPhase === 'idle' && !s.storyActive, 180000, 'home');
    const b = Array.prototype.find.call(document.querySelectorAll('button'), (x) => x.textContent.indexOf('Play one minute') >= 0);
    if (!b) throw new Error('no "Play one minute" button on home');
    b.click();
    await poll(() => window.__scene.story && window.__scene.story.on, 50, 10000, 'One minute starting');
    await poll(() => !window.__scene.story.on, 250, 150000, 'the end of One minute');
    await wait(2000);
  }
  steps.done = now();
  return finish();
}

function machine(P) {
  let gpu = null;
  try {
    const gl = P.gl;
    const ext = gl && gl.getExtension('WEBGL_debug_renderer_info');
    if (ext) gpu = String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL));
  } catch (e) { gpu = null; }
  const meter = document.querySelector('[data-fps-meter]');
  const words = meter ? meter.textContent.trim().split(/\s+/) : [];
  return {
    cores: navigator.hardwareConcurrency || null,
    memoryGb: typeof navigator.deviceMemory === 'number' ? navigator.deviceMemory : null,
    screen: [screen.width, screen.height],
    devicePixelRatio: window.devicePixelRatio,
    inner: [window.innerWidth, window.innerHeight],
    gpu,
    tier: words.length ? words[words.length - 1] : null,
    reducedMotion: reducedMotion(),
    secure: window.isSecureContext,
  };
}

const plain = (o) => { try { return o == null ? null : JSON.parse(JSON.stringify(o)); } catch (e) { return null; } };
const f1 = (n) => (Number.isFinite(n) ? n.toFixed(1) : 'n/a');

function invalidReason(flags) {
  const why = [];
  if (flags.hiddenMs > 500) why.push(`the window was hidden for ${(flags.hiddenMs / 1000).toFixed(1)} seconds`);
  if (flags.inputs > 0) why.push('the mouse or keyboard was used during the run');
  return why.length ? why.join('; ') : null;
}
// The same wording as verdictLines in tools/m1/kit-lib.mjs.
function verdictLines(rows, flags, invalid, m) {
  const lines = [];
  if (invalid) lines.push(`Not valid: ${invalid}. Run it again without touching the mouse or keyboard.`);
  if (flags.capped) lines.push(`This browser is capped at about ${flags.refreshHz} frames a second. Turn Low Power Mode or Energy Saver off and run again.`);
  if (m.reducedMotion) lines.push('Reduced motion is on in this browser.');
  if (m.tier === 'LOW') lines.push('This is the phone tier.');
  const has = (r) => r && r.frames > 0;
  const missing = MUST.filter((p) => !has(rows.find((r) => r.phase === p)));
  const failed = rows.filter((r) => MUST.indexOf(r.phase) >= 0 && has(r) && !(r.fps >= FLOOR));
  if (failed.length) lines.push(`Under ${FLOOR} fps: ${failed.map((r) => `${r.phase} ${r.fps.toFixed(1)}`).join(', ')}.`);
  if (missing.length) lines.push(`No frames in: ${missing.join(', ')}.`);
  const pass = !invalid && !failed.length && !missing.length;
  if (pass) lines.push(`Every phase held ${FLOOR} fps or more.`);
  return { pass, failed: failed.map((r) => ({ phase: r.phase, fps: r.fps })), missing, lines };
}

async function finish() {
  const P = window.__probe;
  const end = now();
  const sc = window.__scene || {};
  // Copies, so nothing that happens after the run (the Copy click) reaches them.
  const raw = {
    frames: { t: P.t.slice(), dt: P.dt.slice(), js: P.js.slice(), draws: P.draws.slice(), vp: P.vp.slice(), cb: P.cb.slice(), mn: P.mn.slice() },
    levels: P.levels.slice(), programs: P.programs.slice(), rb: P.rb.slice(), log: P.log.slice(),
    vis: P.vis.slice(), input: P.input.slice(), secure: P.secure, maxSamples: P.maxSamples, hooked: P.hooked,
    tClick, end,
  };
  const { rows, levelSteps } = cutPhases(raw, { phases: MUST });
  const flags = runFlags(raw, rows);
  const invalid = invalidReason(flags);
  const m = machine(P);
  const v = verdictLines(rows, flags, invalid, m);
  result = {
    kit: 1, when: new Date().toISOString(), userAgent: navigator.userAgent, machine: m,
    ...raw, steps, rows, levelSteps, flags, load: plain(sc.load), verdict: v, invalid, capped: !!flags.capped,
  };
  resultJson = JSON.stringify(result);

  const phaseLines = rows.map((r) => (r.frames > 0
    ? `${r.phase} ${f1(r.fps)} fps${r.fps < FLOOR ? ' LOW' : ''}`
    : `${r.phase} no frames`));
  const later = levelSteps.slice(1);
  const levelLine = `Load level: start ${levelSteps.length ? levelSteps[0].level : 'n/a'}; steps: ${later.length
    ? later.map((x) => `${x.level} at ${x.sinceClickSec.toFixed(1)} s`).join(', ') : 'none'}`;

  let sent = false;
  try {
    const ctl = typeof AbortController === 'function' ? new AbortController() : null;
    const to = ctl ? setTimeout(() => ctl.abort(), 60000) : null;
    const r = await fetch('/__m1/result', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: resultJson, signal: ctl ? ctl.signal : undefined,
    });
    if (to) clearTimeout(to);
    const answer = await r.json();
    sent = !!(r.ok && answer && answer.ok);
    if (sent) result.saved = answer.file;
  } catch (e) { sent = false; }

  const lines = [...phaseLines, levelLine, ...v.lines,
    sent ? 'Done. Results sent to the Mac that serves this page.' : 'Done. Could not send the results.'];
  setState(invalid ? 'invalid' : 'done', lines);
  if (!sent) offerCopy();
}

begin().catch((e) => {
  const reason = e && e.message ? e.message : String(e);
  if (result) return;
  result = { kit: 1, error: reason, steps, tClick };
  resultJson = JSON.stringify(result);
  setState('error', [`Stopped: ${reason}.`, 'Reload the page to run again.']);
  offerCopy();
});
