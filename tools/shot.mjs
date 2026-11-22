// tools/shot.mjs
// One full-page still of a named moment, headless, nothing hidden.
//
//   node tools/with-server.mjs --port 5290 -- tools/shot.mjs --at <moment> --out <png>
//     [--mobile] [--url U] [--query "k=v&k=v"] [--size WxH] [--dpr N] [--reduced-motion]
//
// Moments:
//   film:SEC    the film held at SEC on its own clock (which starts after the
//               5.2 s assembly), through window.__overture.seek(SEC)
//   home        the settled home view after the opening, tour stopped, +2 s
//   deaths      home with the size toggle on mortality, +2 s
//   select:ID   home, then the disease with this id selected, +2.5 s
//   deaths-select:ID  home with the size toggle on mortality, +2 s, then the
//               disease with this id selected, +2.5 s
//
// Options:
//   --query     appended to the address (for example "level=1"); the
//               query string of --url or MG_URL is kept and these are added.
//   --size WxH  viewport in CSS px. Default 1440x900, or 390x844 with --mobile.
//   --dpr N     pixel ratio. Default 2, or 3 with --mobile.
//   --reduced-motion  emulates prefers-reduced-motion: reduce before the page
//               loads (the app reads the media query at start).
// Unknown options and a malformed --size exit 2 with the usage line.
//
// Prints window.__scene.load.level when there is one.
// Exits 3 when the page navigated again after its first load (the still would
// not show the state that was set up). The first load is the real page: the
// blank start page's reload that puppeteer's setViewport does when --mobile
// turns on isMobile and hasTouch is not counted, because the listener is
// attached after setViewport.
import puppeteer from 'puppeteer-core';
import { mkdirSync, statSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const args = process.argv.slice(2);
const get = (f) => { const i = args.indexOf(f); return i >= 0 ? args[i + 1] : null; };
const at = get('--at');
const outArg = get('--out');
const mobile = args.includes('--mobile');
const reduced = args.includes('--reduced-motion');
const queryArg = get('--query');
const sizeArg = get('--size');
const dprArg = get('--dpr');
const base = get('--url') || process.env.MG_URL;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const usage = 'usage: node tools/shot.mjs --at <film:SEC|home|deaths|select:ID|deaths-select:ID> --out <png> [--mobile] [--url U] [--query "k=v&k=v"] [--size WxH] [--dpr N] [--reduced-motion]';
{
  const VALUE = new Set(['--at', '--out', '--url', '--query', '--size', '--dpr']);
  const FLAG = new Set(['--mobile', '--reduced-motion']);
  for (let i = 0; i < args.length; i++) {
    if (VALUE.has(args[i])) { if (args[i + 1] == null) { console.error(`${args[i]} expects a value\n${usage}`); process.exit(2); } i++; }
    else if (!FLAG.has(args[i])) { console.error(`unknown option: ${args[i]}\n${usage}`); process.exit(2); }
  }
}
if (!at || !outArg) { console.error(usage); process.exit(2); }
if (!base) { console.error('shot: no address. Pass --url U or run it through tools/with-server.mjs (sets MG_URL).'); process.exit(2); }
let filmSec = null, selectId = null, deathsFirst = false;
if (at.startsWith('film:')) {
  filmSec = Number(at.slice(5));
  if (!Number.isFinite(filmSec) || filmSec < 0) { console.error(`bad film time: ${at}`); process.exit(2); }
} else if (at.startsWith('select:')) {
  selectId = at.slice(7);
  if (!selectId) { console.error(usage); process.exit(2); }
} else if (at.startsWith('deaths-select:')) {
  selectId = at.slice(14);
  deathsFirst = true;
  if (!selectId) { console.error(usage); process.exit(2); }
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
let navigations = 0;
try {
  const [page] = await browser.pages();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  // Set the viewport first: with isMobile or hasTouch puppeteer reloads the
  // blank start page, and that is not a navigation of the page under test.
  await page.setViewport(VIEW);
  if (reduced) await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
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
  // Leave the title screen the way the other harness scripts do.
  await page.evaluate(() => {
    const el = document.querySelector('[style*="z-index: 200"], [style*="zIndex: 200"]');
    if (el) el.click(); else window._store.getState().setIntroStarted();
  });

  if (filmSec != null) {
    await page.waitForFunction('window.__overture !== undefined', { timeout: 20000 });
    await page.evaluate((t) => window.__overture.seek(t), filmSec);
    await wait(1200);
    // The seek must have landed: the film's clock held at exactly this time.
    const st = await page.evaluate(() => { const s = window.__overture && window.__overture.state(); return s ? { t: s.t, beat: s.beat, kind: s.kind } : null; });
    if (!st || st.t == null || Math.abs(st.t - filmSec) > 1e-6) {
      throw new Error(`film not held at ${filmSec} s: __overture.state() reports ${JSON.stringify(st)}`);
    }
  } else {
    // Home: skip and finish the film, then end the automatic tour.
    await page.waitForFunction('window._store.getState().overtureActive || window._store.getState().overtureDone', { timeout: 20000, polling: 50 });
    await page.evaluate(() => {
      const s = window._store.getState();
      if (!s.overtureDone) { s.skipOverture(); window._store.getState().finishOverture(); }
    });
    await page.waitForFunction('window._store.getState().overtureDone', { timeout: 20000 });
    // The tour arms 1.5 s after the film ends. Wait for it, then stop it; if
    // it never starts, there is nothing to stop.
    await page.waitForFunction('window._store.getState().tmPhase === "tour"', { timeout: 5000, polling: 50 }).catch(() => {});
    await page.evaluate(() => { const s = window._store.getState(); if (s.tmPhase !== 'idle') s.stopTimeMachine(); });
    await page.waitForFunction(
      'window._store.getState().tmPhase === "idle" && (!window.__scene.tm || (!window.__scene.tm.active && !window.__scene.tm.exit))',
      { timeout: 20000, polling: 100 },
    );
    // The film's release tween carries the camera to its rest seat; wait for
    // it to land so the still is the settled view.
    await page.waitForFunction(`(() => {
      const p = window.__scene.camera.position;
      const prev = window.__shotCamPrev || null;
      window.__shotCamPrev = [p.x, p.y, p.z];
      return !!prev && Math.hypot(p.x - prev[0], p.y - prev[1], p.z - prev[2]) < 0.05;
    })()`, { timeout: 30000, polling: 250 });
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
  }

  mkdirSync(dirname(out), { recursive: true });
  await page.screenshot({ path: out, type: 'png', fullPage: true });
  const size = statSync(out).size;
  if (!size) throw new Error('empty PNG');
  const level = await page.evaluate(() => (window.__scene && window.__scene.load ? window.__scene.load.level : null));
  if (level != null) console.log(`load level: ${level}`);
  console.log(`saved ${out} (${size} bytes)${errors.length ? `; page errors: ${errors.join(' | ')}` : ''}`);
  if (navigations > 1) {
    console.error(`RUN INVALID: the page navigated ${navigations - 1} time(s) after the first load`);
    code = 3;
  }
} catch (e) {
  console.error(`shot: ${e.message}`);
  code = 1;
} finally {
  await browser.close();
}
process.exit(code);
