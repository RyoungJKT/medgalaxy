// tools/verify-stories.mjs
// Checks for the six self-playing stories (stage 4 of the recut).
//
//   node tools/with-server.mjs --port 5328 -- tools/verify-stories.mjs [--mobile] [--only name,name] [--inject FILE]
//
// Runs on the dev server, as a returning visitor (home at once). Expectations
// come from the page's own modules, imported through Vite: buildSequences and
// stepMs (src/utils/storyTiming.js) over the store's diseases and idMap, so no
// expected number is typed in here. Each check prints PASS or FAIL with its
// numbers; the last line gives the count. Exit 1 when any fails, 2 on a usage
// error.
//
// Checks (names for --only):
//   play     each story (researched, killers, forgotten, silent, richpoor,
//            mismatch) started through window.__story.start and left alone:
//            it visits every step in order, its leave begins no sooner than
//            the sum of its steps' stepMs, and it is back home (storyActive
//            null, the story row back, nothing selected) within that sum plus
//            the leave (CHIPS_BACK_MS, read from StoryEngine.jsx) plus 5 s;
//            the measured leave is printed; while a step is
//            read, its caption box shows one dot per step with the current
//            step's dot filled
//   keys     killers: Space in the read phase moves to the next step within
//            300 ms, the right arrow does the same, Escape leaves: home within
//            4 s with nothing selected
//   escape-reveal  killers: Escape while the first reveal charges; 3.4 s later
//            nothing is selected, no supernova target, the reveal is not live,
//            the caption is empty, and the story then lands home
//
// --inject FILE adds FILE's script to the page before it loads (used to break
// the page by hand and see a check fail; never needed for a normal run).
import puppeteer from 'puppeteer-core';
import { readFileSync } from 'node:fs';

const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const BASE = process.env.MG_URL;
const argv = process.argv.slice(2);
const usage = 'usage: node tools/verify-stories.mjs [--mobile] [--only name,name] [--inject FILE]';
const ALL = ['play', 'keys', 'escape-reveal'];
let ONLY = null, INJECT = null;
for (let i = 0; i < argv.length; i++) {
  if (argv[i] === '--mobile') continue;
  if (argv[i] === '--only' && argv[i + 1]) {
    ONLY = new Set(argv[++i].split(',').map((s) => s.trim()).filter(Boolean));
    for (const n of ONLY) if (!ALL.includes(n)) { console.error(`unknown check: ${n}\n${usage}\nchecks: ${ALL.join(', ')}`); process.exit(2); }
    continue;
  }
  if (argv[i] === '--inject' && argv[i + 1]) { INJECT = readFileSync(argv[++i], 'utf8'); continue; }
  console.error(`unknown option: ${argv[i]}\n${usage}`); process.exit(2);
}
if (ONLY && !ONLY.size) { console.error(`--only names no check\n${usage}\nchecks: ${ALL.join(', ')}`); process.exit(2); }
if (!BASE) { console.error('verify-stories: run through tools/with-server.mjs (MG_URL is not set)'); process.exit(2); }
const MOBILE = argv.includes('--mobile');
const want = (k) => !ONLY || ONLY.has(k);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const VIEW = MOBILE
  ? { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true }
  : { width: 1440, height: 900, deviceScaleFactor: 1 };
const SEEN_KEY = (/FILM_SEEN_KEY\s*=\s*'([^']+)'/.exec(readFileSync(new URL('../src/utils/filmSeen.js', import.meta.url), 'utf8')) || [])[1];
if (!SEEN_KEY) { console.error('verify-stories: FILM_SEEN_KEY not found in src/utils/filmSeen.js'); process.exit(2); }
// The leave after the last step: the fly home and the chips' return, read
// from the engine's source (CHIPS_BACK_MS, src/components/StoryEngine.jsx).
const CHIPS_BACK_MS = Number((/const CHIPS_BACK_MS\s*=\s*(\d+)/.exec(readFileSync(new URL('../src/components/StoryEngine.jsx', import.meta.url), 'utf8')) || [])[1]);
if (!(CHIPS_BACK_MS > 0)) { console.error('verify-stories: CHIPS_BACK_MS not found in src/components/StoryEngine.jsx'); process.exit(2); }

let pass = 0, fail = 0;
const check = (name, ok, detail) => {
  if (ok) pass++; else fail++;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? `  ${detail}` : ''}`);
};

const browser = await puppeteer.launch({
  executablePath: CHROME, headless: 'new',
  args: [`--window-size=${VIEW.width},${VIEW.height}`, '--use-gl=angle'],
});
const errors = [];
let page;

async function boot() {
  [page] = await browser.pages();
  page.on('pageerror', (e) => errors.push(e.message));
  await page.setViewport(VIEW);
  await page.evaluateOnNewDocument((k) => { try { localStorage.setItem(k, '1'); } catch (e) { /* blocked */ } }, SEEN_KEY);
  if (INJECT) await page.evaluateOnNewDocument(INJECT);
  await page.goto(BASE, { waitUntil: 'networkidle2', timeout: 60000 });
  await page.waitForFunction('window._store !== undefined && window._store.getState().overtureDone && window.__story !== undefined', { timeout: 60000, polling: 50 });
  await page.waitForFunction('window.__scene && window.__scene.cameraOwner === "ambient"', { timeout: 30000, polling: 100 });
  // The expected steps, from the page's own module and data.
  await page.evaluate(async () => {
    const m = await import('/src/utils/storyTiming.js');
    const s = window._store.getState();
    const seqs = m.buildSequences(s.idMap, s.diseases);
    window.__vsExpect = Object.fromEntries(Object.entries(seqs).map(([k, v]) => [k, {
      steps: v.length, ms: v.map((x) => m.stepMs(x)), total: v.reduce((a, x) => a + m.stepMs(x), 0),
    }]));
  });
}

const atHome = 'window._store.getState().storyActive == null && window._store.getState().storyVisible && window._store.getState().selectedNode == null && window.__story.state().phase === "idle"';
async function toHome() {
  await page.waitForFunction(atHome, { timeout: 30000, polling: 50 });
  await wait(400);
}

// Samples the story every 50 ms from the start to home: the step, the phase,
// the caption box's dots.
async function play(id) {
  const ex = await page.evaluate((id) => window.__vsExpect[id], id);
  const r = await page.evaluate((id) => new Promise((res) => {
    const samples = [];
    const t0 = performance.now();
    window.__story.start(id);
    let started = false;
    const iv = setInterval(() => {
      const st = window.__story.state();
      const s = window._store.getState();
      const box = document.querySelector('[data-story-caption]');
      const dots = box ? [...box.querySelectorAll('[data-story-dots] > span')] : [];
      samples.push({ t: performance.now() - t0, step: st.step, phase: st.phase, steps: st.steps,
        caption: !!box, nd: dots.length, on: dots.findIndex((d) => d.dataset.on === '1') });
      if (s.storyActive === id) started = true;
      const home = s.storyActive == null && s.storyVisible && s.selectedNode == null && st.phase === 'idle';
      if (started && home) { clearInterval(iv); res({ ms: performance.now() - t0, samples, selected: s.selectedNode ? s.selectedNode.index : null }); }
      if (performance.now() - t0 > 120000) { clearInterval(iv); res({ ms: null, samples }); }
    }, 50);
  }), id);
  const order = [];
  for (const s of r.samples) if (s.phase !== 'leaving' && s.phase !== 'idle' && order[order.length - 1] !== s.step) order.push(s.step);
  const inOrder = order.length === ex.steps && order.every((s, i) => s === i);
  // Two parts, each bounded on its own: the steps (start to the leave) take
  // the sum of their stepMs, and the leave (the fly home, the chips back)
  // takes CHIPS_BACK_MS; 5 s of slack on the whole, which a loaded machine
  // survives and a step held twice as long does not.
  const leaveAt = (r.samples.find((s) => s.phase === 'leaving') || {}).t;
  const lo = ex.total, hi = ex.total + CHIPS_BACK_MS + 5000;
  const tail = r.ms != null && leaveAt != null ? r.ms - leaveAt : null;
  check(`play ${id}: by itself, steps in order, home within the steps' time + the leave (${CHIPS_BACK_MS} ms) + 5 s`,
    r.ms != null && inOrder && leaveAt != null && leaveAt >= lo - 100 && r.ms <= hi,
    `leave began at ${leaveAt == null ? 'never' : `${Math.round(leaveAt)} ms`} (sum of stepMs ${lo}); home at ${r.ms == null ? 'never' : `${Math.round(r.ms)} ms`} (bound ${hi}); leave measured ${tail == null ? '-' : `${Math.round(tail)} ms`}; steps seen ${order.join(',')} of ${ex.steps}`);
  // Dots: read-phase samples with a caption box, more than 200 ms into the
  // step (a step change re-renders the box), must show the step.
  const firstAt = {};
  for (const s of r.samples) if (firstAt[s.step] == null && s.phase !== 'idle') firstAt[s.step] = s.t;
  const dotSamples = r.samples.filter((s) => s.phase === 'read' && s.caption && s.t - firstAt[s.step] > 200);
  const bad = dotSamples.filter((s) => s.nd !== ex.steps || s.on !== s.step);
  check(`play ${id}: the dots follow the step`, dotSamples.length > 0 && bad.length === 0,
    `${dotSamples.length} samples, ${bad.length} wrong${bad.length ? ` (first: step ${bad[0].step}, ${bad[0].nd} dots, filled ${bad[0].on})` : ''}`);
  await toHome();
}

async function key(k) {
  await page.evaluate(() => { if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); });
  await page.keyboard.press(k);
}

async function keys() {
  await page.evaluate(() => window.__story.start('killers'));
  await page.waitForFunction('window.__story.state().step === 0 && window.__story.state().phase === "read"', { timeout: 20000, polling: 20 });
  for (const [k, name, to] of [[' ', 'Space', 1], ['ArrowRight', 'right arrow', 2]]) {
    const t0 = Date.now();
    await key(k);
    let ok = true;
    try { await page.waitForFunction((n) => window.__story.state().step === n, { timeout: 300, polling: 10 }, to); } catch { ok = false; }
    check(`keys: ${name} in the read phase moves to step ${to} within 300 ms`, ok, ok ? `${Date.now() - t0} ms` : `step is ${await page.evaluate(() => window.__story.state().step)}`);
    await page.waitForFunction((n) => window.__story.state().step === n && window.__story.state().phase === 'read', { timeout: 20000, polling: 20 }, to);
  }
  const t0 = Date.now();
  await key('Escape');
  let ok = true;
  try { await page.waitForFunction(atHome, { timeout: 4000, polling: 20 }); } catch { ok = false; }
  const s = await page.evaluate(() => { const s = window._store.getState(); return { a: s.storyActive, sel: s.selectedNode ? s.selectedNode.index : null, ph: window.__story.state().phase }; });
  check('keys: Escape leaves, home within 4 s, nothing selected', ok, `${ok ? `${Date.now() - t0} ms` : 'not home'}; storyActive ${s.a}, selected ${s.sel}, phase ${s.ph}`);
  await toHome();
}

async function escapeReveal() {
  await page.evaluate(() => window.__story.start('killers'));
  await page.waitForFunction('window._store.getState().supernovaPhase === "charge"', { timeout: 20000, polling: 10 });
  await key('Escape');
  await wait(3400);
  const s = await page.evaluate(() => { const s = window._store.getState(); return { sel: s.selectedNode ? s.selectedNode.index : null, tgt: s.supernovaTargetIdx, ph: s.supernovaPhase, cap: s.storyCaption }; });
  const live = !(s.ph === 'idle' || s.ph === 'complete');
  check('escape-reveal: Escape mid-reveal leaves nothing selected', s.sel == null && s.tgt === -1 && !live && !s.cap,
    `selected ${s.sel}, supernovaTargetIdx ${s.tgt}, supernovaPhase ${s.ph}, caption ${JSON.stringify(s.cap)}`);
  let ok = true;
  try { await page.waitForFunction(atHome, { timeout: 4000, polling: 50 }); } catch { ok = false; }
  check('escape-reveal: then home', ok);
  if (ok) await toHome();
}

let code = 0;
try {
  await boot();
  if (want('play')) {
    for (const id of ['researched', 'killers', 'forgotten', 'silent', 'richpoor', 'mismatch']) await play(id);
  }
  if (want('keys')) await keys();
  if (want('escape-reveal')) await escapeReveal();
  if (errors.length) check('no page errors', false, errors.join(' | '));
} catch (e) {
  console.error(`verify-stories: ${e.message}`);
  code = 1;
} finally {
  await browser.close();
}
console.log(`${pass} of ${pass + fail} checks passed`);
// A selection that checked nothing is a usage error, never a pass.
if (!code && pass + fail === 0) { console.error(`verify-stories: no check ran\n${usage}`); process.exit(2); }
process.exit(code || (fail ? 1 : 0));
