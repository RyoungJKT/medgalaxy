// tools/verify.mjs
// Headless-Chrome harness (browser-pane rAF throttling makes the preview pane unusable for this).
//
// Each run is a fresh browser profile, so the page opens as a first visit: the
// fly-in starts by itself behind the title and the film waits for a click on
// `[data-title-root]`, which nothing here makes (pass one through --eval, e.g.
// --eval "document.querySelector('[data-title-root]').click()"). Nothing here
// waits for a tour either: the film starts none.
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';

const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const URL = process.env.MG_URL || 'http://localhost:5280';
const args = process.argv.slice(2);
const get = (f) => { const i = args.indexOf(f); return i >= 0 ? args[i + 1] : null; };

// --mobile: emulate a phone (375x812, isMobile+hasTouch — the width<768 half
// of tiers.js's detectTier()/helpers.js's isMob() alone is enough to land LOW
// tier and the mobile UI branch, regardless of how headless Chrome reports
// pointer:coarse).
// --reduced: emulate prefers-reduced-motion: reduce, set before goto (has to
// be live for the very first paint: with reduced motion there is no title and
// no fly-in, and LandingOverlay and CameraRig read matchMedia on mount).
// --headed: run on the real display instead of headless Chrome. The whole
// perf matrix carries a caveat that headless rAF is not driven by a real
// compositor and reads this machine's apparent ceiling regardless of scene
// cost; a headed window is the only way to get an on-display FPS number from
// this harness. Everything else (shots, evals) behaves identically, so
// `--headed --shot x` is also a way to confirm a frame is not a headless
// artifact.
const mobile = args.includes('--mobile');
const reduced = args.includes('--reduced');
const headed = args.includes('--headed');
// --dsf N: emulate a display with this devicePixelRatio (2 for a Retina
// MacBook). Task 1 of the 2026-09-10 plan: AdaptiveDpr rests at
// min(devicePixelRatio, tier cap), so at --dsf 1 the rest DPR is 1 and the
// Retina path is invisible; every DPR/DOF assertion runs at --dsf 2.
const dsf = Number(get('--dsf') || 1);
if (!Number.isFinite(dsf) || dsf <= 0) {
  console.error('--dsf expects a positive number');
  process.exit(1);
}

const browser = await puppeteer.launch({ executablePath: CHROME, headless: headed ? false : 'new',
  args: [`--window-size=${mobile ? '375,812' : '1440,900'}`, '--use-gl=angle'] });
const page = await browser.newPage();
if (reduced) {
  await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
}
await page.setViewport(
  mobile
    ? { width: 375, height: 812, isMobile: true, hasTouch: true, deviceScaleFactor: dsf }
    : { width: 1440, height: 900, deviceScaleFactor: dsf }
);
await page.goto(URL, { waitUntil: 'networkidle2' });
await page.waitForFunction('window._store !== undefined', { timeout: 15000 });

const evalArg = get('--eval');
if (evalArg) console.log(JSON.stringify(await page.evaluate(evalArg)));

const fpsSecs = get('--fps');
if (fpsSecs) {
  const fps = await page.evaluate(async (secs) => {
    let frames = 0; const t0 = performance.now();
    await new Promise((res) => { const tick = () => { frames++;
      performance.now() - t0 < secs * 1000 ? requestAnimationFrame(tick) : res(); };
      requestAnimationFrame(tick); });
    return Math.round(frames / secs);
  }, Number(fpsSecs));
  console.log(`FPS: ${fps}`);
}

const shot = get('--shot');
if (shot) {
  fs.mkdirSync('docs/verify', { recursive: true });
  await page.screenshot({ path: `docs/verify/${shot}.png` });
  console.log(`saved docs/verify/${shot}.png`);
}
await browser.close();
