// tools/shot.mjs
// One full-page still of a named moment, headless, nothing hidden.
//
//   node tools/with-server.mjs --port 5290 -- tools/shot.mjs --at <moment> --out <png>
//     [--mobile] [--url U] [--query "k=v&k=v"] [--size WxH] [--dpr N] [--reduced-motion]
//     [--returning]
//
// Moments:
//   title:SEC   the title screen SEC seconds (real time) after the fly-in
//               began behind it, nothing clicked
//   film:SEC    the film held at SEC on its own clock, which starts at the
//               title click, through window.__overture.seek(SEC) (the seek
//               starts the film itself and lands a fly-in still in flight)
//   home        the settled home view after the opening, +2 s (nothing starts
//               a tour any more, so there is none to wait for). A first visit
//               starts the film and skips it 800 ms later, as a visitor does;
//               every moment below that starts from home does the same.
//   deaths      home with the size toggle on mortality, +2 s
//   select:ID   home, then the disease with this id selected, +2.5 s
//   deaths-select:ID  home with the size toggle on mortality, +2 s, then the
//               disease with this id selected, +2.5 s
//   minute:SEC  home, then the "One minute" story held at SEC on its own clock
//               through window.__minute.seek(SEC) (the seek starts the story).
//               SEC counts from the story's start, its teaching prologue
//               (MINUTE.PRE) included: the story's clock reads 0:00 at PRE.
//   edge:SEC    home, then "To the edge" held at SEC on its own clock through
//               window.__minute.seek(SEC, 12, 'edge')
//   story:ID:STEP  home, then story ID (researched, killers, forgotten, silent,
//               richpoor, mismatch) shown at step STEP (0 based) through
//               window.__story, self-advance held (hold()), the still taken
//               1.2 s after the step's reveal has completed
//   tour:PAUSE  home, then the Time Machine tour held at pause index PAUSE
//               (a fraction is that far into the next leg) through
//               window.__tour.seek(PAUSE), +1.2 s
//
// Options:
//   --query     appended to the address (for example "level=1"); the
//               query string of --url or MG_URL is kept and these are added.
//   --size WxH  viewport in CSS px. Default 1440x900, or 390x844 with --mobile.
//   --dpr N     pixel ratio. Default 2, or 3 with --mobile.
//   --reduced-motion  emulates prefers-reduced-motion: reduce before the page
//               loads (the app reads the media query at start).
//   --returning local storage holds the film's seen mark before the page
//               loads, so the page opens as a returning visitor's (at home,
//               no title). The key is read from src/utils/filmSeen.js.
// Unknown options and a malformed --size exit 2 with the usage line.
//
// Prints window.__scene.load.level when there is one.
// Exits 3 when the page navigated again after its first load (the still would
// not show the state that was set up), and 1 (after saving the still) when a
// moment from home found the camera never at rest within 15 s. The first load is the real page: the
// blank start page's reload that puppeteer's setViewport does when --mobile
// turns on isMobile and hasTouch is not counted, because the listener is
// attached after setViewport.
import puppeteer from 'puppeteer-core';
import { mkdirSync, statSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const args = process.argv.slice(2);
const get = (f) => { const i = args.indexOf(f); return i >= 0 ? args[i + 1] : null; };
const at = get('--at');
const outArg = get('--out');
const mobile = args.includes('--mobile');
const reduced = args.includes('--reduced-motion');
const returning = args.includes('--returning');
const queryArg = get('--query');
const sizeArg = get('--size');
const dprArg = get('--dpr');
const base = get('--url') || process.env.MG_URL;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const usage = 'usage: node tools/shot.mjs --at <title:SEC|film:SEC|home|deaths|select:ID|deaths-select:ID|minute:SEC|edge:SEC|story:ID:STEP|tour:PAUSE> --out <png> [--mobile] [--url U] [--query "k=v&k=v"] [--size WxH] [--dpr N] [--reduced-motion] [--returning]';
{
  const VALUE = new Set(['--at', '--out', '--url', '--query', '--size', '--dpr']);
  const FLAG = new Set(['--mobile', '--reduced-motion', '--returning']);
  for (let i = 0; i < args.length; i++) {
    if (VALUE.has(args[i])) { if (args[i + 1] == null) { console.error(`${args[i]} expects a value\n${usage}`); process.exit(2); } i++; }
    else if (!FLAG.has(args[i])) { console.error(`unknown option: ${args[i]}\n${usage}`); process.exit(2); }
  }
}
if (!at || !outArg) { console.error(usage); process.exit(2); }
if (!base) { console.error('shot: no address. Pass --url U or run it through tools/with-server.mjs (sets MG_URL).'); process.exit(2); }
let filmSec = null, titleSec = null, selectId = null, deathsFirst = false;
let minuteSec = null, storyAt = null, tourPause = null, storyKind = 'minute';
if (at.startsWith('title:')) {
  titleSec = Number(at.slice(6));
  if (!at.slice(6) || !Number.isFinite(titleSec) || titleSec < 0) { console.error(`bad title time: ${at}`); process.exit(2); }
} else if (at.startsWith('film:')) {
  filmSec = Number(at.slice(5));
  if (!Number.isFinite(filmSec) || filmSec < 0) { console.error(`bad film time: ${at}`); process.exit(2); }
} else if (at.startsWith('select:')) {
  selectId = at.slice(7);
  if (!selectId) { console.error(usage); process.exit(2); }
} else if (at.startsWith('deaths-select:')) {
  selectId = at.slice(14);
  deathsFirst = true;
  if (!selectId) { console.error(usage); process.exit(2); }
} else if (at.startsWith('minute:')) {
  minuteSec = Number(at.slice(7));
  if (!at.slice(7) || !Number.isFinite(minuteSec) || minuteSec < 0) { console.error(`bad minute time: ${at}`); process.exit(2); }
} else if (at.startsWith('edge:')) {
  minuteSec = Number(at.slice(5));
  storyKind = 'edge';
  if (!at.slice(5) || !Number.isFinite(minuteSec) || minuteSec < 0) { console.error(`bad edge time: ${at}`); process.exit(2); }
} else if (at.startsWith('story:')) {
  const m = /^story:([a-z-]+):(\d+)$/.exec(at);
  if (!m) { console.error(`bad story moment (story:ID:STEP): ${at}`); process.exit(2); }
  storyAt = { id: m[1], step: Number(m[2]) };
} else if (at.startsWith('tour:')) {
  tourPause = Number(at.slice(5));
  if (!at.slice(5) || !Number.isFinite(tourPause) || tourPause < 0) { console.error(`bad tour pause: ${at}`); process.exit(2); }
} else if (at !== 'home' && at !== 'deaths') {
  console.error(`unknown moment: ${at}\n${usage}`); process.exit(2);
}
const out = resolve(process.cwd(), outArg);

const VIEW = mobile
  ? { width: 390, height: 844, deviceScaleFactor: 3, isMobile: true, hasTouch: true }
  : { width: 1440, height: 900, deviceScaleFactor: 2 };
if (sizeArg != null) {
  const m = /^(\d+)x(\d+)$/.exec(sizeArg);
  if (!m || Number(m[1]) < 1 || Number(m[2]) < 1) { console.error(`bad --size: ${sizeArg}\n${usage}`); process.exit(2); }
  VIEW.width = Number(m[1]); VIEW.height = Number(m[2]);
}
if (dprArg != null) {
  const d = Number(dprArg);
  if (!dprArg || !Number.isFinite(d) || d <= 0) { console.error(`bad --dpr: ${dprArg}\n${usage}`); process.exit(2); }
  VIEW.deviceScaleFactor = d;
}
let target;
try {
  const u = new URL(base);
  if (queryArg) for (const [k, v] of new URLSearchParams(queryArg)) u.searchParams.set(k, v);
  target = u.href;
} catch { console.error(`bad address: ${base}\n${usage}`); process.exit(2); }

const browser = await puppeteer.launch({
  executablePath: CHROME, headless: 'new',
  args: [`--window-size=${VIEW.width},${VIEW.height}`, '--use-gl=angle'],
});
let code = 0;
// Set when the camera never came to rest before a still from home.
let unrested = null;
let navigations = 0;
try {
  const [page] = await browser.pages();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  // Set the viewport first: with isMobile or hasTouch puppeteer reloads the
  // blank start page, and that is not a navigation of the page under test.
  await page.setViewport(VIEW);
  if (reduced) await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
  if (returning) {
    const m = /FILM_SEEN_KEY\s*=\s*'([^']+)'/.exec(readFileSync(new URL('../src/utils/filmSeen.js', import.meta.url), 'utf8'));
    if (!m) throw new Error('FILM_SEEN_KEY not found in src/utils/filmSeen.js');
    await page.evaluateOnNewDocument((k) => { try { localStorage.setItem(k, '1'); } catch (e) { /* storage blocked */ } }, m[1]);
  }
  // When the fly-in began, on the page's clock (for title:SEC).
  await page.evaluateOnNewDocument(() => {
    const tick = () => {
      const st = window._store;
      if (st && st.getState().introStarted) { window.__shotIntroAt = performance.now(); return; }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  page.on('framenavigated', (fr) => { if (fr === page.mainFrame()) navigations++; });
  await page.goto(target, { waitUntil: 'networkidle2', timeout: 60000 });
  await page.waitForFunction('window._store !== undefined', { timeout: 20000 });
  // Fonts first, before the film starts, so no capture waits on them. The page
  // asks for IBM Plex Mono 400 to 700 and the stylesheet is applied late
  // (media swap on load), so wait for that, then load each weight.
  await page.evaluate(async () => {
    const t0 = performance.now();
    while (performance.now() - t0 < 10000) {
      const l = document.querySelector('link[href*="IBM+Plex+Mono"]');
      if (!l || l.media !== 'print') break;
      await new Promise((r) => setTimeout(r, 50));
    }
    await Promise.all([400, 500, 600, 700].map((w) => document.fonts.load(`${w} 16px "IBM Plex Mono"`)));
    await document.fonts.ready;
  });
  if (titleSec != null) {
    // The title over the fly-in (and then its sway), nothing clicked.
    await page.waitForFunction('window.__shotIntroAt !== undefined', { timeout: 30000, polling: 16 });
    const has = await page.evaluate(() => !!document.querySelector('[data-title-root]'));
    if (!has) throw new Error('no title on this load (a returning visitor, or reduced motion)');
    await page.waitForFunction((ms) => performance.now() - window.__shotIntroAt >= ms, { timeout: titleSec * 1000 + 30000, polling: 16 }, titleSec * 1000);
    const fs = await page.evaluate(() => window._store.getState().filmStarted);
    if (fs) throw new Error('the film started without a click');
  } else if (filmSec != null) {
    await page.waitForFunction('window.__overture !== undefined', { timeout: 20000 });
    await page.evaluate((t) => window.__overture.seek(t), filmSec);
    await wait(1200);
    // The seek must have landed: the film's clock held at exactly this time.
    const st = await page.evaluate(() => { const s = window.__overture && window.__overture.state(); return s ? { t: s.t, beat: s.beat, kind: s.kind } : null; });
    if (!st || st.t == null || Math.abs(st.t - filmSec) > 1e-6) {
      throw new Error(`film not held at ${filmSec} s: __overture.state() reports ${JSON.stringify(st)}`);
    }
  } else {
    // Home: a returning visitor is there already; otherwise end the film the
    // way a visitor does: start it (the title click), then skip it 800 ms
    // later. The skip runs the compressed film, whose pull-back flies the
    // camera to the rest seat. (finishOverture() does not move the camera: it
    // left a first visit's still at the fly-in's seat, 1.5 to 2.9 camDist.)
    const firstVisit = await page.evaluate(() => !window._store.getState().overtureDone);
    if (firstVisit) {
      await page.evaluate(() => {
        const s = window._store.getState();
        if (!s.filmStarted) s.startFilm();
      });
      await page.waitForFunction('window._store.getState().overtureActive || window._store.getState().overtureDone', { timeout: 20000, polling: 50 });
      await wait(800);
      await page.evaluate(() => {
        const s = window._store.getState();
        if (!s.overtureDone) s.skipOverture();
      });
    }
    await page.waitForFunction('window._store.getState().overtureDone', { timeout: 45000, polling: 100 });
    // Nothing starts a tour after the film any more; a still with one running
    // would not be home.
    await page.waitForFunction(
      'window._store.getState().tmPhase === "idle" && (!window.__scene.tm || (!window.__scene.tm.active && !window.__scene.tm.exit))',
      { timeout: 20000, polling: 100 },
    );
    // The camera at rest: nothing but the ambient motion owns it and its
    // distance from the orbit centre changes by under 0.05 a frame for 30
    // frames in a row (or 15 s pass). The distance, not the position: at rest
    // the camera keeps turning about the centre (autoRotate), which moves it
    // without changing the distance, and the breathing changes the distance
    // by at most about 0.02 a frame.
    const rest = await page.evaluate(() => new Promise((res) => {
      const sc = window.__scene;
      let prev = null, run = 0, frames = 0;
      const t0 = performance.now();
      const tick = () => {
        const p = sc.camera.position, t = sc.controls ? sc.controls.target : { x: 0, y: 0, z: 0 };
        const r = Math.hypot(p.x - t.x, p.y - t.y, p.z - t.z);
        run = prev != null && sc.cameraOwner === 'ambient' && Math.abs(r - prev) < 0.05 ? run + 1 : 0;
        prev = r;
        frames++;
        if (run >= 30) res({ ok: true, frames });
        else if (performance.now() - t0 > 15000) res({ ok: false, frames });
        else requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    }));
    if (!rest.ok) {
      unrested = rest.frames;
      console.log(`camera not at rest after 15 s (${rest.frames} frames); the still is taken anyway, and the run exits 1`);
    }
    await wait(2000);
    if (at === 'deaths' || deathsFirst) {
      await page.evaluate(() => window._store.getState().setSizeMode('mortality'));
      await wait(2000);
      const mode = await page.evaluate(() => window._store.getState().sizeMode);
      if (mode !== 'mortality') throw new Error(`size toggle not on mortality: sizeMode is "${mode}"`);
    }
    if (selectId != null) {
      const idx = await page.evaluate((id) => window._store.getState().idMap[id], selectId);
      if (idx == null) throw new Error(`no disease with id "${selectId}" in idMap`);
      await page.evaluate((i) => window._store.getState().selectDisease(i), idx);
      await wait(2500);
    }
    if (minuteSec != null) {
      await page.waitForFunction('window.__minute !== undefined', { timeout: 20000 });
      await page.evaluate((t, kind) => window.__minute.seek(t, 12, kind), minuteSec, storyKind);
      await wait(1200);
      // The seek must have landed: the named story's clock held at exactly this time.
      const st = await page.evaluate(() => { const s = window.__minute && window.__minute.state(); return s ? { t: s.t, act: s.act, kind: s.kind } : null; });
      if (!st || st.t == null || Math.abs(st.t - minuteSec) > 1e-6 || st.kind !== storyKind) {
        throw new Error(`${storyKind} not held at ${minuteSec} s: __minute.state() reports ${JSON.stringify(st)}`);
      }
    }
    if (storyAt != null) {
      await page.waitForFunction('window.__story !== undefined', { timeout: 20000 });
      const st0 = await page.evaluate((id) => { window.__story.start(id); window.__story.hold(); return window.__story.state(); }, storyAt.id);
      if (st0.id !== storyAt.id || !st0.steps) throw new Error(`no story "${storyAt.id}": __story.state() reports ${JSON.stringify(st0)}`);
      if (storyAt.step >= st0.steps) throw new Error(`story "${storyAt.id}" has ${st0.steps} steps (0 to ${st0.steps - 1}); asked for ${storyAt.step}`);
      if (storyAt.step > 0) await page.evaluate((n) => { window.__story.step(n); window.__story.hold(); }, storyAt.step);
      await page.waitForFunction((n) => { const s = window.__story.state(); return s.step === n && s.phase === 'read'; },
        { timeout: 20000, polling: 50 }, storyAt.step);
      await wait(1200);
      const st = await page.evaluate(() => window.__story.state());
      if (st.step !== storyAt.step || st.phase !== 'read') throw new Error(`story not held at step ${storyAt.step}: ${JSON.stringify(st)}`);
    }
    if (tourPause != null) {
      await page.waitForFunction('window.__tour !== undefined', { timeout: 20000 });
      await page.evaluate((p) => window.__tour.seek(p), tourPause);
      await wait(1200);
      const ph = await page.evaluate(() => window._store.getState().tmPhase);
      if (ph !== 'tour') throw new Error(`tour not held: tmPhase is "${ph}"`);
    }
  }

  mkdirSync(dirname(out), { recursive: true });
  await page.screenshot({ path: out, type: 'png', fullPage: true });
  const size = statSync(out).size;
  if (!size) throw new Error('empty PNG');
  const level = await page.evaluate(() => (window.__scene && window.__scene.load ? window.__scene.load.level : null));
  if (level != null) console.log(`load level: ${level}`);
  // The camera's distance from the centre over camDist (App.jsx: rawMax times
  // 2.4 on a phone, else 1.4; isMob in src/utils/helpers.js).
  const cam = await page.evaluate(() => {
    const st = window._store && window._store.getState();
    if (!st || !st.rawMax || !window.__scene || !window.__scene.camera) return null;
    const mob = matchMedia('(pointer:coarse)').matches || window.innerWidth < 768;
    const camDist = st.rawMax * (mob ? 2.4 : 1.4);
    return { ratio: window.__scene.camera.position.length() / camDist, camDist };
  });
  if (cam) console.log(`camera: ${cam.ratio.toFixed(4)} camDist from the centre (camDist ${cam.camDist.toFixed(1)})`);
  console.log(`saved ${out} (${size} bytes)${errors.length ? `; page errors: ${errors.join(' | ')}` : ''}`);
  if (navigations > 1) {
    console.error(`RUN INVALID: the page navigated ${navigations - 1} time(s) after the first load`);
    code = 3;
  } else if (unrested != null) {
    console.error(`FAIL: the camera never came to rest (15 s, ${unrested} frames), so the still is not of home at rest; it is saved for reading`);
    code = 1;
  }
} catch (e) {
  console.error(`shot: ${e.message}`);
  code = 1;
} finally {
  await browser.close();
}
process.exit(code);
