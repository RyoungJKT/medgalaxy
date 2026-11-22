// tools/scan-bloom.mjs
// Where bloom has anything to show, and whether the PostFX gate rests it only
// where it has nothing to show. A hands-off run of the title screen, the film,
// the tour and 10 s of home rest that reads window.__scene.postfx.bloomPeak()
// (the largest value in the finest bloom blur level, read back from the GPU)
// on every rendered frame, alongside what the gate decided for that frame
// (`postfx.bloomGate`: bloomWanted plus the 0.5 s hold) and whether bloom
// actually rendered (`postfx.bloomOn`). Phases are cut from the app's state.
//
//   node tools/with-server.mjs --port 5292 -- tools/scan-bloom.mjs [--always] [--url U] [--rest 10]
//
// Default: the gate is live. Frames where bloom rested hold a stale buffer and
//   are counted apart; peaks are taken over frames bloom rendered. Prints the
//   peak at the tour's 2020 moment.
// --always: sets postfx.forceBloom, so bloom renders on every frame (today's
//   picture) while the gate's decision is still recorded. The run FAILS (exit 4)
//   when any frame the gate would rest has a peak of 0.1 or more. Peaks from
//   0.001 to under 0.1 on such frames (single-pixel sphere sparkle) are counted
//   per phase and do not fail the run.
//
// Each sample reads the buffer and the gate flags at the same moment, between
// two rendered frames, so both describe the same frame.
// The run sends exactly one input, the click on the title screen at 14 percent
// across and 87 percent down, because any later input skips the film.
// Exits 1 when the film or the tour never played, 3 when the page navigated
// again after its first load.
import puppeteer from 'puppeteer-core';

const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const args = process.argv.slice(2);
const get = (f) => { const i = args.indexOf(f); return i >= 0 ? args[i + 1] : null; };
const base = get('--url') || process.env.MG_URL;
const restSec = Number(get('--rest') || 10);
const always = args.includes('--always');
if (!base) { console.error('scan-bloom: no address. Pass --url U or run it through tools/with-server.mjs (sets MG_URL).'); process.exit(2); }
const VIEW = { width: 1440, height: 900, deviceScaleFactor: 2 };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const NOTHING = 0.001;
const HIDDEN = 0.1;

const SAMPLER = `(() => {
  const S = window.__bloomScan = { samples: [], tourSeen: false, tourEndAt: null, error: null };
  const phase = (s, sc) => {
    if (!s.introStarted) return 'title';
    if (s.tmPhase === 'tour') { S.tourSeen = true; return 'tour'; }
    if (s.introPhase < 5) return 'assembly';
    if (s.overtureActive) return 'beat' + s.overtureBeat;
    if (s.overtureDone && s.tmPhase === 'idle') {
      if (sc.tmExitLive || (sc.tm && (sc.tm.active || sc.tm.exit))) return 'tour-exit';
      if (!S.tourSeen) return 'pre-tour';
      if (S.tourEndAt == null) S.tourEndAt = performance.now();
      return 'rest';
    }
    return 'other';
  };
  const tick = () => {
    try {
      const st = window._store, sc = window.__scene;
      if (st && sc && sc.postfx && typeof sc.postfx.bloomPeak === 'function') {
        const s = st.getState();
        const p = phase(s, sc);
        const pf = sc.postfx;
        S.samples.push({
          t: performance.now(), phase: p, peak: pf.bloomPeak(),
          on: pf.bloomOn !== false, gate: pf.bloomGate !== false, flash: !!pf.flash,
          ignite: sc.fx.ignite, story: !!s.storyActive, sel: !!s.selectedNode,
          nova: s.supernovaPhase, spot: !!s.spotlightActive,
          year: sc.tm && sc.tm.data && Number.isFinite(sc.tm.yearFloat) ? +(sc.tm.data.yearStart + sc.tm.yearFloat).toFixed(2) : null,
        });
      }
    } catch (e) { S.error = String(e && e.message || e); }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
})();`;

const browser = await puppeteer.launch({
  executablePath: CHROME, headless: 'new',
  args: [
    `--window-size=${VIEW.width},${VIEW.height}`, '--use-gl=angle',
    '--disable-background-timer-throttling', '--disable-renderer-backgrounding',
  ],
});
let code = 0;
let navigations = 0;
let scan;
const errors = [];
try {
  const [page] = await browser.pages();
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('framenavigated', (fr) => { if (fr === page.mainFrame()) navigations++; });
  await page.setViewport(VIEW);
  await page.goto(base, { waitUntil: 'load', timeout: 60000 });
  await page.waitForFunction('window._store !== undefined && window.__scene && window.__scene.postfx && typeof window.__scene.postfx.bloomPeak === "function"', { timeout: 30000 });
  if (always) await page.evaluate(() => { window.__scene.postfx.forceBloom = true; });
  await page.evaluate(SAMPLER);
  await wait(3000);
  await page.mouse.click(Math.round(VIEW.width * 0.14), Math.round(VIEW.height * 0.87));
  // Film, then the tour (it arms itself 1.5 s after the film), then rest.
  await page.waitForFunction('window._store.getState().overtureDone', { timeout: 120000, polling: 250 });
  await page.waitForFunction('window.__bloomScan.tourSeen', { timeout: 15000, polling: 100 })
    .catch(() => { throw new Error('the tour never started by itself within 15 s of the film ending'); });
  await page.waitForFunction('window.__bloomScan.tourEndAt != null', { timeout: 240000, polling: 250 });
  await wait(restSec * 1000 + 500);
  scan = await page.evaluate(() => window.__bloomScan);
} catch (e) {
  console.error(`scan-bloom: ${e.message}`);
  code = 1;
} finally {
  await browser.close();
}

const e3 = (n) => n.toExponential(3);
if (scan) {
  if (scan.error) console.log(`sampler error: ${scan.error}`);
  const ORDER = ['title', 'assembly', 'beat0', 'beat1', 'beat2', 'beat3', 'pre-tour', 'tour', 'tour-exit', 'rest', 'other'];
  const restEnd = scan.tourEndAt != null ? scan.tourEndAt + restSec * 1000 : Infinity;
  const samples = scan.samples.filter((s) => !(s.phase === 'rest' && s.t > restEnd));
  const rows = new Map();
  for (const s of samples) {
    const r = rows.get(s.phase) || { n: 0, gateRest: 0, renderedRest: 0, peakOn: 0, peakRest: 0, sparkle: 0, hidden: 0, at: null };
    r.n++;
    if (!s.gate) {
      r.gateRest++;
      if (s.on) {
        // Bloom rendered (forced) on a frame the gate would rest.
        r.renderedRest++;
        if (s.peak > r.peakRest) r.peakRest = s.peak;
        if (s.peak >= HIDDEN) r.hidden++;
        else if (s.peak >= NOTHING) r.sparkle++;
      }
    } else if (s.on && s.peak > r.peakOn) { r.peakOn = s.peak; r.at = s; }
    rows.set(s.phase, r);
  }
  console.log(`\nmode: ${always ? '--always (bloom forced on, gate recorded)' : 'gate live'}; ${samples.length} frames sampled`);
  console.log('phase      frames  gate-rest  peak (gate on)  peak (gate rest)  sparkle  >=0.1');
  for (const ph of ORDER) {
    const r = rows.get(ph);
    if (!r) continue;
    const pr = r.renderedRest ? e3(r.peakRest) : (r.gateRest ? 'stale' : '-');
    console.log(ph.padEnd(10), String(r.n).padStart(6), String(r.gateRest).padStart(10), ' ', e3(r.peakOn).padEnd(14), ' ', pr.padEnd(16), String(r.sparkle).padStart(8), String(r.hidden).padStart(6));
  }

  // The tour's 2020 moment, whatever the gate did.
  const y2020 = samples.filter((s) => s.phase === 'tour' && s.year != null && s.year >= 2019.5 && s.year <= 2020.5);
  const lit2020 = y2020.filter((s) => s.on);
  const peak2020 = lit2020.reduce((m, s) => Math.max(m, s.peak), 0);
  const flashFrames = y2020.filter((s) => s.flash).length;
  const big2020 = y2020.filter((s) => s.on && s.peak >= HIDDEN);
  console.log(`\ntour 2020: ${y2020.length} frames, ${flashFrames} with the flash flag, ${lit2020.length} with bloom rendering; peak ${e3(peak2020)}`);
  console.log(`  frames at 2020 with peak >= ${HIDDEN}: ${big2020.length} (flash flag on ${big2020.filter((s) => s.flash).length}, gate on ${big2020.filter((s) => s.gate).length})`);
  // Frames from 2019 to 2021, each with its flags, for the flash's exact span.
  const span = samples.filter((s) => s.phase === 'tour' && s.year != null && s.year >= 2019 && s.year <= 2021);
  const firstBig = span.findIndex((s) => s.on && s.peak >= HIDDEN);
  if (firstBig >= 0) {
    console.log('  frames around the first frame at 2019-2021 with peak >= 0.1 (year, flash, gate, on, peak):');
    for (const s of span.slice(Math.max(0, firstBig - 3), firstBig + 18)) {
      console.log(`    ${String(s.year).padEnd(8)} flash ${s.flash ? 1 : 0}  gate ${s.gate ? 1 : 0}  on ${s.on ? 1 : 0}  ${e3(s.peak)}`);
    }
  }

  if (always) {
    const hiddenAll = samples.filter((s) => !s.gate && s.on && s.peak >= HIDDEN);
    if (hiddenAll.length) {
      console.log(`\nGATE HIDES BLOOM: ${hiddenAll.length} frame(s) with peak >= ${HIDDEN} where the gate rests:`);
      for (const s of hiddenAll.slice(0, 20)) console.log(`  ${s.phase} year ${s.year} peak ${e3(s.peak)} flash ${s.flash} ignite ${s.ignite.toFixed(3)}`);
      code = code || 4;
    } else {
      console.log(`\ngate check passed: no frame the gate rests has a peak of ${HIDDEN} or more`);
    }
  }
  const must = ['assembly', 'beat1', 'tour', 'rest'];
  const missing = must.filter((ph) => !rows.has(ph));
  if (missing.length) { console.error(`no samples in: ${missing.join(', ')}`); code = code || 1; }
}
if (errors.length) console.log(`page errors: ${errors.length}\n  ${errors.slice(0, 5).join('\n  ')}`);
if (navigations > 1) {
  console.error(`RUN INVALID: the page navigated ${navigations - 1} time(s) after the first load`);
  code = 3;
}
process.exit(code);
