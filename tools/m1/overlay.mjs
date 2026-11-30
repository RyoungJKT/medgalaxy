// tools/m1/overlay.mjs
// The M1 run kit's overlay, served by tools/m1-kit.mjs as /__m1/overlay.mjs
// and put into the built page after the probe (tools/lib/perf-probe.mjs).
// It shows a small panel under the frame readout and, after the tester's one
// click on the title, drives the measured run: the film, 15 s of home, the
// tour, a selected disease, the deaths view, "Play one minute" and "Fly to
// the edge" (no button for it: started through window.__minute), the same
// order and waits as tools/perf-standin.mjs. Then it cuts the phases, shows
// them and sends the result to the Mac that serves the page.
//
// It must not cost frames: no DOM write per frame (the panel's text changes
// at most once a second), the steps are sequenced by store subscriptions and
// timers, and the only per-frame loop is the short "camera at rest" wait.
// Plain modern JavaScript, so it runs in Safari as it does in Chrome.
//
// With reduced motion on, the page plays no fly-in and no title, so the run
// cannot pass: the panel stops at once, says which setting to turn off, and
// nothing is measured or sent. At the click it asks for a screen wake lock
// (released when the run finishes) so the display does not sleep; the result
// says whether it was granted, and the panel says when it was refused.
//
// Address flags (read by this file only, and sent with the result so the
// Mac that saves it can mark it):
//   m1auto=1      click the title by itself 3 s after it is up (checks only)
//   m1steps=a,b   run only these steps (film, home, tour, selected, deaths,
//                 minute, edge), in their fixed order (checks only)
//   m1fail=step   that step is run and its wait fails at once, so the error
//                 path can be checked (checks only)
import { BASE_PHASES, cutPhases, runFlags, verdict } from './perf-phases.mjs';

const MUST = [...BASE_PHASES, 'selected', 'deaths', 'minute', 'edge'];
const FLOOR = 55;
const ALL_STEPS = ['film', 'home', 'tour', 'selected', 'deaths', 'minute', 'edge'];
const LABEL = {
  film: 'the opening film', home: 'home', tour: 'the Time Machine tour',
  selected: 'a selected disease (Sepsis)', deaths: 'the deaths view', minute: 'One minute', edge: 'To the edge',
};
const q = new URLSearchParams(location.search);
const AUTO = q.get('m1auto') === '1';
const FAIL = q.get('m1fail');
const STEPS = q.get('m1steps') ? ALL_STEPS.filter((s) => q.get('m1steps').split(',').includes(s) || s === FAIL) : ALL_STEPS;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const now = () => performance.now();
const reducedMotion = () => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; } };

let state = 'waiting';
let tClick = null;
let early = false;
// The screen wake lock: 'granted', 'refused' or 'not available'; null before the click.
let wakeLock = null, wakeSentinel = null;
const WAKE_REFUSED = 'The wake lock was refused, so the display may sleep: set it to stay on for ten minutes (System Settings, Lock Screen).';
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
function setState(st, lines) {
  state = st;
  show(st, wakeLock === 'refused' && st !== 'waiting' && st !== 'ready' && st !== 'stopped' ? [...lines, WAKE_REFUSED] : lines);
}
let lastLines = [];
const say = (st, lines) => { lastLines = lines; setState(st, lines); };

// Asked for at the click; may not exist (older browsers, plain http on another
// address) or may be refused.
function askWakeLock() {
  try {
    if (!navigator.wakeLock || typeof navigator.wakeLock.request !== 'function') { wakeLock = 'not available'; return; }
    navigator.wakeLock.request('screen').then((s) => {
      wakeSentinel = s;
      wakeLock = 'granted';
      if (state === 'done' || state === 'invalid' || state === 'error') s.release().catch(() => {});
    }, () => {
      wakeLock = 'refused';
      if (state === 'running') setState(state, lastLines);
    });
  } catch (e) { wakeLock = 'refused'; }
}
function releaseWakeLock() {
  try { if (wakeSentinel) wakeSentinel.release().catch(() => {}); } catch (e) { /* already gone */ }
  wakeSentinel = null;
}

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

// The tester's click on the title, taken in the capture phase from the start,
// so a click during the fly-in (the title is on screen from mount, and a
// click there starts the film) is caught too and makes the run invalid.
// Note: this time is the click event's, a little later than the time
// tools/perf-standin.mjs reads before its press. The gap is far inside the
// 500 ms margin runFlags leaves after the click for inputs, and the phases are
// cut from the state log, not from this time.
document.addEventListener('click', (e) => {
  if (tClick != null || !e.target || !e.target.closest || !e.target.closest('[data-title-root]')) return;
  tClick = now();
  if (state === 'waiting') early = true;
  askWakeLock();
}, true);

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
  say('running', [`Measuring: ${LABEL[step]}. Hands off until this says Done.`]);
  if (step === FAIL) throw new Error(`the wait in ${step} failed on purpose (m1fail)`);
};
// The film started while the panel still said to wait: the run ends now.
const startedEarly = () => {
  if (!S().filmStarted && !early) return false;
  if (tClick == null) tClick = now();
  early = true;
  return true;
};

// ── the run ───────────────────────────────────────────────────────────────
async function begin() {
  if (reducedMotion()) {
    // No fly-in and no title with reduced motion (the film starts by itself),
    // so two phases the run must measure never happen: stop now.
    setState('stopped', [
      'Stopped: reduced motion is on, so this run cannot pass (no fly-in and no title).',
      'Turn it off in System Settings, Accessibility, Display, Reduce motion, then reload this page.',
      'Nothing was measured or sent.',
    ]);
    return;
  }
  setState('waiting', ['Getting ready. Do not click yet. Wait until this says Ready.']);
  steps.wait = now();
  await poll(() => window._store && typeof window._store.subscribe === 'function', 100, 120000, 'the page loading');
  await when((s) => (s.sceneReady && s.introPhase >= 5) || s.filmStarted, 120000, 'the fly-in landing');
  if (startedEarly()) return finish();
  await poll(() => !!document.querySelector('[data-title-root]') || S().filmStarted || early, 100, 30000, 'the title');
  if (startedEarly()) return finish();
  // The film starts from the title's click handler; the click's time is
  // taken by the capture listener above, else when filmStarted turns true.
  const started = when((s) => s.filmStarted, 0, 'the click on the title').then(() => { if (tClick == null) tClick = now(); });
  steps.ready = now();
  setState('ready', ['Ready. Click the title once, then hands off.']);
  if (AUTO) setTimeout(() => { const el = document.querySelector('[data-title-root]'); if (el && tClick == null) el.click(); }, 3000);
  await started;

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
    // 150 s leaves room for the story's length with its prologue (about 95 s), which follows the data.
    await poll(() => !window.__scene.story.on, 250, 150000, 'the end of One minute');
    await wait(2000);
  }
  if (STEPS.includes('edge')) {
    running('edge');
    const s0 = S();
    if (s0.selectedNode) s0.deselect();
    if (s0.sizeMode !== 'papers') s0.setSizeMode('papers');
    await when((s) => s.overtureDone && s.tmPhase === 'idle' && !s.storyActive, 180000, 'home');
    // Home has no "Fly to the edge" button any more: once the minute's glide
    // home has ended (the band's "Play one minute" is back), the story starts
    // through window.__minute (MinuteStory.jsx, on the built site too): a
    // seek to 0 with kind 'edge', then resume. The probe learns the kind from
    // that seek (tools/lib/perf-probe.mjs).
    await poll(() => !(window.__scene.story && window.__scene.story.on) && !!window.__minute && !!document.querySelector('.home-band-primary[data-mg-start="minute"]'), 100, 20000, 'home at rest, with window.__minute');
    if (!(await window.__minute.seek(0, 1, 'edge'))) throw new Error('window.__minute.seek(0, 1, "edge") returned false');
    window.__minute.resume();
    await poll(() => window.__scene.story && window.__scene.story.on, 50, 10000, 'To the edge starting');
    // 150 s leaves room for the story's length (about 80 s), which follows the data.
    await poll(() => !window.__scene.story.on, 250, 150000, 'the end of To the edge');
    await wait(2000);
  }
  steps.done = now();
  return finish();
}

function machine(P) {
  let gpu = null;
  try {
    const gl = P && P.gl;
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
    avail: [screen.availWidth, screen.availHeight],
  };
}

const plain = (o) => { try { return o == null ? null : JSON.parse(JSON.stringify(o)); } catch (e) { return null; } };
const f1 = (n) => (Number.isFinite(n) ? n.toFixed(1) : 'n/a');

// The same rule and wording as invalidReason and verdictLines in
// tools/m1/kit-lib.mjs (tests/m1Kit.test.js keeps the two the same); the
// failed and missing phases come from the shared verdict(). The panel uses
// this copy only when the result could not be sent.
function invalidReason(flags, early, m) {
  const why = [];
  const fl = flags || {};
  const mm = m || {};
  if (early) why.push('the title was clicked before the panel said Ready');
  if (fl.hiddenMs > 500) why.push(`the window was hidden for ${(fl.hiddenMs / 1000).toFixed(1)} seconds`);
  if (fl.inputs > 0) why.push('the mouse or keyboard was used during the run');
  if (fl.resizesAfterReady > 0) why.push('the window changed size after the panel said Ready');
  if (fl.lost > 0) why.push('the graphics context was lost, so the page stopped drawing');
  if (mm.reducedMotion) why.push('reduced motion is on, so the page plays no fly-in and no title');
  if (mm.tier === 'LOW') why.push('the site treated this as a phone (its phone tier): the window is narrower than 768 px or the screen is a touch screen');
  return why.length ? why.join('; ') : null;
}
function verdictLines(rows, flags, invalid, m, error) {
  const lines = [];
  const fl = flags || {};
  const mm = m || {};
  if (error) lines.push(`The run ended with an error: ${error}.`);
  const errs = fl.pageErrors > 0 ? fl.pageErrors : 0;
  if (errs) lines.push(`${errs} page error${errs === 1 ? '' : 's'} during the run. The first: ${String(fl.firstError || 'no message').replace(/\.+$/, '')}.`);
  if (invalid) lines.push(`Not valid: ${invalid}. Run it again.`);
  if (fl.capped) lines.push(`This browser is capped at about ${fl.refreshHz} frames a second. Turn Low Power Mode or Energy Saver off and run again.`);
  if (Array.isArray(mm.inner) && Array.isArray(mm.avail) && mm.inner[0] < 0.9 * mm.avail[0]) {
    lines.push(`The window was ${mm.inner[0]} px wide on a screen ${mm.avail[0]} px wide. Make it fill the screen next time.`);
  }
  const v = verdict(rows, { floor: FLOOR, must: MUST });
  if (v.failed.length) lines.push(`Under ${FLOOR} fps: ${v.failed.map((r) => `${r.phase} ${r.fps.toFixed(1)}`).join(', ')}.`);
  if (v.missing.length) lines.push(`No frames in: ${v.missing.join(', ')}.`);
  const pass = !error && !errs && !invalid && v.pass;
  if (pass) lines.push(`Every phase held ${FLOOR} fps or more.`);
  return { pass, failed: v.failed, missing: v.missing, lines };
}

// Cuts, shows and sends whatever the probe holds: at the end of the run, after
// an early click, or after a step failed (`error`).
async function finish(error = null) {
  const P = window.__probe || {};
  const end = now();
  if (tClick == null) tClick = end;
  releaseWakeLock();
  const sc = window.__scene || {};
  const arr = (a) => (Array.isArray(a) ? a.slice() : []);
  // Copies, so nothing that happens after the run (the Copy click) reaches them.
  const raw = {
    frames: { t: arr(P.t), dt: arr(P.dt), js: arr(P.js), draws: arr(P.draws), vp: arr(P.vp), cb: arr(P.cb), mn: arr(P.mn), sk: arr(P.sk) },
    levels: arr(P.levels), programs: arr(P.programs), rb: arr(P.rb), log: arr(P.log),
    vis: arr(P.vis), input: arr(P.input), resize: arr(P.resize), lost: arr(P.lost),
    errors: P.errors ? { count: P.errors.count, first: P.errors.first } : { count: 0, first: null },
    secure: P.secure, maxSamples: P.maxSamples, hooked: P.hooked,
    tClick, end, steps: Object.assign({}, steps),
  };
  const { rows, levelSteps } = cutPhases(raw, { phases: MUST });
  const flags = runFlags(raw, rows);
  const m = machine(P);
  const invalid = invalidReason(flags, early, m);
  const v = verdictLines(rows, flags, invalid, m, error);
  const addressFlags = { m1auto: AUTO, m1steps: q.get('m1steps'), m1fail: FAIL };
  result = {
    kit: 1, when: new Date().toISOString(), userAgent: navigator.userAgent, machine: m,
    ...raw, early, error, rows, levelSteps, flags, load: plain(sc.load), verdict: v, invalid, capped: !!flags.capped,
    wakeLock, addressFlags,
  };
  resultJson = JSON.stringify(result);

  const phaseLines = rows.map((r) => (r.frames > 0
    ? `${r.phase} ${f1(r.fps)} fps${r.fps < FLOOR ? ' LOW' : ''}`
    : `${r.phase} no frames`));
  const later = levelSteps.slice(1);
  const levelLine = `Load level: start ${levelSteps.length ? levelSteps[0].level : 'n/a'}; steps: ${later.length
    ? later.map((x) => `${x.level} at ${x.sinceClickSec.toFixed(1)} s`).join(', ') : 'none'}`;

  let sent = false, verdictShown = v.lines;
  const ctl = typeof AbortController === 'function' ? new AbortController() : null;
  const to = ctl ? setTimeout(() => ctl.abort(), 60000) : null;
  try {
    const meta = document.querySelector('meta[name="m1-token"]');
    const r = await fetch('/__m1/result', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-M1-Token': meta ? meta.getAttribute('content') : '' },
      body: resultJson,
      signal: ctl ? ctl.signal : undefined,
    });
    const answer = await r.json();
    sent = !!(r.ok && answer && answer.ok);
    if (sent) {
      result.saved = answer.file;
      // The Mac's own wording, from the numbers it cut itself.
      if (answer.verdict && Array.isArray(answer.verdict.lines)) verdictShown = answer.verdict.lines.map(String);
    }
  } catch (e) {
    sent = false;
  } finally {
    if (to) clearTimeout(to);
  }

  const lines = error
    ? [...phaseLines, levelLine, ...verdictShown,
      sent ? 'Results sent to the Mac that serves this page.' : 'Could not send the results.', 'Reload the page to run again.']
    : [...phaseLines, levelLine, ...verdictShown,
      sent ? 'Done. Results sent to the Mac that serves this page.' : 'Done. Could not send the results.'];
  say(error ? 'error' : invalid ? 'invalid' : 'done', lines);
  if (!sent) offerCopy();
}

begin().catch((e) => {
  if (result) return;
  const reason = e && e.message ? e.message : String(e);
  return finish(reason);
}).catch((e) => {
  // Even cutting the phases failed: show the reason and offer what there is.
  const reason = e && e.message ? e.message : String(e);
  result = { kit: 1, error: reason, steps, tClick };
  resultJson = JSON.stringify(result);
  setState('error', [`Stopped: ${reason}.`, 'Reload the page to run again.']);
  offerCopy();
});
