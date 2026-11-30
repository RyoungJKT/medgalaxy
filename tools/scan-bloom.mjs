// tools/scan-bloom.mjs
// Where bloom has anything to show, and whether the PostFX gate rests it only
// where it has nothing to show. A hands-off run of the title screen, the film,
// the tour and 10 s of home rest that reads window.__scene.postfx.bloomPeak()
// (the largest value in the finest bloom blur level, read back from the GPU)
// on every rendered frame, alongside what the gate decided for that frame
// (`postfx.bloomGate`: bloomWanted plus the 0.5 s hold) and whether bloom
// actually rendered (`postfx.bloomOn`). Phases are cut from the app's state.
//
//   node tools/with-server.mjs --port 5292 -- tools/scan-bloom.mjs [--always | --states] [--url U] [--rest 10]
//
// The hands-off run: load, the fly-in lands behind the title by itself, 3 s on
//   the title, the click, the film, then 3 s after the film this script starts
//   the tour itself (startTimeMachine(true); nothing starts a tour by itself
//   any more), the tour and its exit, then rest. Phases: title (scene loading,
//   and the wait on the title after the fly-in), assembly (the fly-in), beat1,
//   beat2, hold (beat 2 while a caption carrying heroLine is up), beat3,
//   pre-tour (the 3 s between the film and the tour), tour, tour-exit, rest.
// Default: the gate is live. Frames where bloom rested hold a stale buffer and
//   are counted apart; peaks are taken over frames bloom rendered. Prints the
//   peak at the tour's 2020 moment.
// --always: sets postfx.forceBloom, so bloom renders on every frame (today's
//   picture) while the gate's decision is still recorded. The run FAILS (exit 4)
//   when any frame the gate would rest has a peak of 0.1 or more. Peaks from
//   0.001 to under 0.1 on such frames (single-pixel sphere sparkle) are counted
//   per phase and do not fail the run.
// --states: skips the film and the tour, then drives the states the hands-off
//   run never reaches, with bloom forced on (as --always) and the gate recorded
//   on every frame: pointer hover over the two largest diseases, a search, one
//   category filter, each header mode (Attention Map, Mortality, Pulse,
//   Research Gap, Connections, Trends, Spotlight), each story chip, a selection
//   with its compare card, the Mortality view at rest for 4 s, a selection made
//   in the Mortality view, a cancelled supernova left at 'complete', and the
//   Time Machine opened by hand and scrubbed across 2019 to 2021 both ways
//   (by the rail's own target year, then by the arrow keys), and the "One
//   minute" story held at 10, 25, 40 and 55 s of its own clock (story time
//   PRE plus those, PRE being its teaching prologue, read from the page:
//   window.__minute.state().pre) by window.__minute.seek, then released with
//   Escape. Store actions are
//   used where a pointer path is awkward; each state's line says how it was
//   driven. Fails (exit 4) on any frame the gate rests with a peak of 0.1 or
//   more; prints per state the largest peak while resting and while awake.
//
// Each sample reads the buffer and the gate flags at the same moment, between
// two rendered frames, so both describe the same frame.
// The run sends exactly one input, the click on the title screen at 14 percent
// across and 87 percent down (the title covers the frame), because any later
// input skips the film.
// Exits 1 when the fly-in, the title wait, any beat of the film, the hold, the
// tour or rest has no sample, 3 when the page navigated
// again after its first load.
import puppeteer from 'puppeteer-core';
import { withFilm } from './lib/opening-film.mjs';

const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const args = process.argv.slice(2);
const get = (f) => { const i = args.indexOf(f); return i >= 0 ? args[i + 1] : null; };
// The film: behind ?opening=film since the opening story became the default.
const base0 = get('--url') || process.env.MG_URL;
const base = base0 ? withFilm(base0) : base0;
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
    if (s.tmPhase === 'tour') { S.tourSeen = true; return 'tour'; }
    if (s.introStarted && s.introPhase < 5) return 'assembly';
    if (!s.filmStarted && !s.overtureDone) return 'title';
    if (s.overtureActive) {
      if (s.overtureBeat === 2 && s.overtureCaption && s.overtureCaption.heroLine != null) return 'hold';
      return 'beat' + s.overtureBeat;
    }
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

if (args.includes('--states')) await runStates();

async function runStates() {
  const STATE_SAMPLER = `(() => {
    const S = window.__stateScan = { samples: [], label: 'setup', error: null };
    const tick = () => {
      try {
        const sc = window.__scene, st = window._store;
        if (sc && st && sc.postfx && typeof sc.postfx.bloomPeak === 'function') {
          const pf = sc.postfx;
          S.samples.push([S.label, pf.bloomPeak(), pf.bloomGate !== false, pf.bloomOn !== false, st.getState().supernovaPhase,
            sc.tm && sc.tm.data && Number.isFinite(sc.tm.yearFloat) ? +(sc.tm.data.yearStart + sc.tm.yearFloat).toFixed(2) : null]);
        }
      } catch (e) { S.error = String(e && e.message || e); }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  })();`;
  const br = await puppeteer.launch({
    executablePath: CHROME, headless: 'new',
    args: [`--window-size=${VIEW.width},${VIEW.height}`, '--use-gl=angle', '--disable-background-timer-throttling', '--disable-renderer-backgrounding'],
  });
  let rc = 0;
  const errs = [];
  const how = new Map();
  let navs = 0;
  let res = null;
  try {
    const [page] = await br.pages();
    page.on('pageerror', (e) => errs.push(e.message));
    page.on('framenavigated', (fr) => { if (fr === page.mainFrame()) navs++; });
    await page.setViewport(VIEW);
    await page.goto(base, { waitUntil: 'networkidle2', timeout: 60000 });
    await page.waitForFunction('window._store !== undefined && window.__scene && window.__scene.postfx && typeof window.__scene.postfx.bloomPeak === "function"', { timeout: 30000 });
    // Home: startFilm() (the title click; it lands the fly-in), then
    // finishOverture(). Nothing starts a tour by itself, so there is none to
    // stop; the guard stays for safety.
    await page.waitForFunction('window._store.getState().sceneReady', { timeout: 30000, polling: 50 });
    await page.evaluate(() => { const s = window._store.getState(); if (!s.overtureDone) { s.startFilm(); window._store.getState().finishOverture(); } });
    await page.waitForFunction('window._store.getState().overtureDone && window._store.getState().introPhase >= 5', { timeout: 10000, polling: 50 });
    await page.evaluate(() => { const s = window._store.getState(); if (s.tmPhase !== 'idle') s.stopTimeMachine(); });
    await page.waitForFunction('window._store.getState().tmPhase === "idle" && (!window.__scene.tm || (!window.__scene.tm.active && !window.__scene.tm.exit))', { timeout: 20000, polling: 100 });
    await wait(2500);
    await page.evaluate(() => { window.__scene.postfx.forceBloom = true; });
    await page.evaluate(STATE_SAMPLER);
    const label = (l, h) => { if (h) how.set(l, h); return page.evaluate((x) => { window.__stateScan.label = x; }, l); };
    const act = (fn, arg) => page.evaluate(fn, arg);
    const settle = async (ms = 1500) => { await label('between'); await wait(ms); };

    await label('home rest', 'nothing touched'); await wait(3000);

    // Hover: a real pointer over the two largest spheres (projected from curPos).
    const big = await act(() => {
      const s = window._store.getState();
      return s.diseases.map((d, i) => [d.papers, i]).sort((a, b) => b[0] - a[0]).slice(0, 2).map((x) => x[1]);
    });
    for (const [k, idx] of big.entries()) {
      const pt = await act((i) => {
        const sc = window.__scene; const p = window._store.getState().curPos[i];
        const v = sc.camera.position.clone().set(p[0], p[1], p[2]).project(sc.camera);
        return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight];
      }, idx);
      await label(`hover ${k + 1}`, 'pointer moved onto the sphere');
      await page.mouse.move(pt[0], pt[1], { steps: 8 });
      await wait(400);
      const hovered = await act(() => { const h = window._store.getState().hoveredNode; return h ? h.index : null; });
      if (hovered !== idx) { how.set(`hover ${k + 1}`, `pointer missed (hovered ${hovered}); store setHovered(${idx})`); await act((i) => window._store.getState().setHovered(i), idx); }
      await wait(1800);
    }
    await page.mouse.move(VIEW.width * 0.14, VIEW.height * 0.87, { steps: 4 });
    await act(() => window._store.getState().setHovered(null));
    await settle();

    await label('search', "store setSearchQuery('malaria')");
    await act(() => window._store.getState().setSearchQuery('malaria')); await wait(2500);
    await act(() => window._store.getState().setSearchQuery('')); await settle();

    const allCats = await act(() => [...window._store.getState().activeCats]);
    await label('filter', "store setActiveCats({cancer})");
    await act(() => window._store.getState().setActiveCats(new Set(['cancer']))); await wait(2500);
    await act((c) => window._store.getState().setActiveCats(new Set(c)), allCats); await settle();

    const modes = [
      ['Attention Map', 'store setNeglectMode(true)', () => window._store.getState().setNeglectMode(true), () => window._store.getState().setNeglectMode(false)],
      ['Mortality', "store setSizeMode('mortality')", () => window._store.getState().setSizeMode('mortality'), () => window._store.getState().setSizeMode('papers')],
      ['Pulse', "store setShaderMode('pulse')", () => window._store.getState().setShaderMode('pulse'), () => window._store.getState().setShaderMode('plasma')],
      ['Research Gap', "store setActiveMode('explode')", () => window._store.getState().setActiveMode('explode'), () => window._store.getState().setActiveMode(null)],
      ['Connections', "store setConnFocusIdx(-1), setActiveMode('connections')", () => { const s = window._store.getState(); s.setConnFocusIdx(-1); s.setActiveMode('connections'); }, () => window._store.getState().setActiveMode(null)],
      ['Trends', "store setActiveMode('velocity')", () => window._store.getState().setActiveMode('velocity'), () => window._store.getState().setActiveMode(null)],
      ['Spotlight', 'store setSpotlightActive(true)', () => window._store.getState().setSpotlightActive(true), () => { const s = window._store.getState(); s.setSpotlightActive(false); s.setSpotlightCaption(''); }],
    ];
    for (const [name, h, on, off] of modes) {
      await label(name, h); await act(on); await wait(2200);
      await act(off); await settle(1800);
    }

    for (const id of ['researched', 'killers', 'forgotten', 'silent', 'richpoor', 'mismatch']) {
      await label(`story ${id}`, `store setStoryActive('${id}'), stopped as App.jsx stops it`);
      await act((x) => window._store.getState().setStoryActive(x), id); await wait(5000);
      await act(() => { const s = window._store.getState(); if (s.storyActive) { s.setStoryActive(null); s.setStoryCaption(''); s.setStoryStep(0); s.setStoryVisible(true); } if (s.supernovaPhase !== 'idle' && s.supernovaPhase !== 'complete') s.cancelSupernova(); s.deselect(); });
      await settle(2500);
    }

    const sepsis = await act(() => window._store.getState().idMap['sepsis']);
    await label('selection + compare card', "store selectDisease(sepsis)");
    await act((i) => window._store.getState().selectDisease(i), sepsis); await wait(3000);
    await act(() => window._store.getState().deselect()); await settle(2000);

    await label('mortality rest', "store setSizeMode('mortality'), nothing touched for 4 s");
    await act(() => window._store.getState().setSizeMode('mortality')); await wait(4000);
    await label('mortality + selection', "store selectDisease(sepsis) with the size mode still on mortality");
    await act((i) => window._store.getState().selectDisease(i), sepsis); await wait(3000);
    await act(() => { const s = window._store.getState(); s.deselect(); s.setSizeMode('papers'); }); await settle(2000);

    await label('supernova live', 'store triggerSupernova(sepsis)');
    await act((i) => window._store.getState().triggerSupernova(i), sepsis); await wait(700);
    await label('supernova cancelled', 'store cancelSupernova() (selects the disease)');
    await act(() => window._store.getState().cancelSupernova()); await wait(1500);
    await label("left at 'complete'", 'store deselect(), supernovaPhase stays complete');
    await act(() => window._store.getState().deselect()); await wait(3000);
    await settle(500);

    await label('time machine open', 'store startTimeMachine(false) (manual entry)');
    await act(() => window._store.getState().startTimeMachine(false)); await wait(2500);
    const tmInfo = await act(() => ({ phase: window._store.getState().tmPhase, y0: window.__scene.tm && window.__scene.tm.data.yearStart }));
    how.set('time machine open', `store startTimeMachine(false); tmPhase ${tmInfo.phase}`);
    await label('tm drag 2019-2021', 'sceneRefs.tm.targetYear swept 2018 to 2022 and back, 3 s each way (what the rail drag writes)');
    await act(async () => {
      const t = window.__scene.tm; const y0 = t.data.yearStart;
      const s = window._store.getState(); if (s.tmPhase === 'tour') s.setTmPhase('scrub');
      const sweep = (a, b, ms) => new Promise((res) => {
        const t0 = performance.now();
        const step = () => { const k = Math.min(1, (performance.now() - t0) / ms); t.targetYear = (a + (b - a) * k) - y0; if (k < 1) requestAnimationFrame(step); else res(); };
        requestAnimationFrame(step);
      });
      await sweep(2018, 2022, 3000); await new Promise((r) => setTimeout(r, 800));
      await sweep(2022, 2018, 3000); await new Promise((r) => setTimeout(r, 800));
      t.targetYear = Math.round(t.targetYear);
    });
    await label('tm arrow keys 2019-2021', 'ArrowRight x4 then ArrowLeft x4 from 2018, 600 ms apart (real key presses)');
    for (let i = 0; i < 4; i++) { await page.keyboard.press('ArrowRight'); await wait(600); }
    for (let i = 0; i < 4; i++) { await page.keyboard.press('ArrowLeft'); await wait(600); }
    await label('time machine closed', 'store stopTimeMachine()');
    await act(() => window._store.getState().stopTimeMachine()); await wait(3500);

    // The "One minute" story, held at four times of its clock through
    // window.__minute.seek (the seek starts it; its times count from the
    // story's start, so each is PRE, the prologue's length, plus the clock's
    // seconds), then released with Escape as a visitor does.
    await page.waitForFunction('window.__minute !== undefined', { timeout: 10000 });
    // PRE is read once the minute is the story the engine holds (the seek to
    // 0 starts it): state().pre is the playing story's.
    await label('minute 0 s', 'window.__minute.seek(0), to read PRE');
    const pre = await act(async () => { await window.__minute.seek(0, 2); const s = window.__minute.state(); return s.kind === 'minute' ? s.pre : null; });
    if (!Number.isFinite(pre)) throw new Error(`the minute's PRE could not be read (window.__minute.state().pre is ${pre})`);
    for (const c of [10, 25, 40, 55]) {
      const t = +(pre + c).toFixed(2);
      await label(`minute ${c} s`, `window.__minute.seek(${t}) (PRE ${pre} + ${c}), held 2.5 s`);
      await act((x) => window.__minute.seek(x), t); await wait(2500);
    }
    await label('minute released', 'Escape, then until sceneRefs.story.on is false');
    await page.keyboard.press('Escape');
    await page.waitForFunction('!window.__scene.story || !window.__scene.story.on', { timeout: 10000, polling: 50 });
    await wait(2500);

    res = await act(() => window.__stateScan);
  } catch (e) {
    console.error(`scan-bloom --states: ${e.message}`);
    rc = 1;
  } finally {
    await br.close();
  }
  if (res) {
    if (res.error) console.log(`sampler error: ${res.error}`);
    const rows = new Map();
    for (const [lab, peak, gate, on, nova, year] of res.samples) {
      const r = rows.get(lab) || { n: 0, rest: 0, peakRest: 0, peakAwake: 0, hidden: 0, sparkle: 0, years: [Infinity, -Infinity], nova: new Set() };
      r.n++; r.nova.add(nova);
      if (year != null) { r.years[0] = Math.min(r.years[0], year); r.years[1] = Math.max(r.years[1], year); }
      if (!gate) {
        r.rest++;
        if (on) { r.peakRest = Math.max(r.peakRest, peak); if (peak >= HIDDEN) r.hidden++; else if (peak >= NOTHING) r.sparkle++; }
      } else if (on) r.peakAwake = Math.max(r.peakAwake, peak);
      rows.set(lab, r);
    }
    console.log(`\nmode: --states (bloom forced on, gate recorded); ${res.samples.length} frames sampled`);
    console.log('state                        frames  rest  peak resting  peak awake  sparkle  >=0.1  how');
    for (const [lab, r] of rows) {
      const yr = r.years[0] <= r.years[1] ? ` [years ${r.years[0]}-${r.years[1]}]` : '';
      console.log(lab.padEnd(28), String(r.n).padStart(6), String(r.rest).padStart(5), ' ', e3s(r.peakRest).padEnd(12), e3s(r.peakAwake).padEnd(11), String(r.sparkle).padStart(7), String(r.hidden).padStart(6), ' ', (how.get(lab) || '') + yr + (r.nova.has('complete') ? ' [supernova complete seen]' : ''));
    }
    const bad = [...rows].filter(([, r]) => r.hidden > 0);
    if (bad.length) {
      console.log(`\nGATE HIDES BLOOM in: ${bad.map(([l, r]) => `${l} (peak ${e3s(r.peakRest)})`).join(', ')}`);
      rc = rc || 4;
    } else console.log(`\nstates gate check passed: no frame the gate rests has a peak of ${HIDDEN} or more`);
  }
  if (errs.length) console.log(`page errors: ${errs.length}\n  ${errs.slice(0, 5).join('\n  ')}`);
  if (navs > 1) { console.error(`RUN INVALID: the page navigated ${navs - 1} time(s) after the first load`); rc = 3; }
  process.exit(rc);
}
function e3s(n) { return n.toExponential(3); }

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
  // The fly-in plays behind the title by itself; let it land, then 3 s on the title.
  await page.waitForFunction('window._store.getState().sceneReady && window._store.getState().introPhase >= 5', { timeout: 60000, polling: 100 });
  await wait(3000);
  if (!(await page.evaluate(() => !!document.querySelector('[data-title-root]')))) {
    throw new Error('no title ([data-title-root]) on screen after the fly-in landed');
  }
  await page.mouse.click(Math.round(VIEW.width * 0.14), Math.round(VIEW.height * 0.87));
  // Film; 3 s after it ends this script starts the tour (no input is sent),
  // then the tour, its exit and rest.
  await page.evaluate(() => {
    const st = window._store;
    let fired = false;
    const go = () => {
      if (fired) return; fired = true;
      setTimeout(() => { const s = st.getState(); if (s.tmPhase === 'idle') s.startTimeMachine(true); }, 3000);
    };
    if (st.getState().overtureDone) go();
    else st.subscribe((s) => { if (s.overtureDone) go(); });
  });
  await page.waitForFunction('window._store.getState().overtureDone', { timeout: 120000, polling: 250 });
  await page.waitForFunction('window.__bloomScan.tourSeen', { timeout: 15000, polling: 100 })
    .catch(() => { throw new Error('the tour did not start within 15 s of the film ending (this script starts it 3 s after)'); });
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
  const ORDER = ['title', 'assembly', 'beat0', 'beat1', 'beat2', 'hold', 'beat3', 'pre-tour', 'tour', 'tour-exit', 'rest', 'other'];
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
  const must = ['title', 'assembly', 'beat1', 'beat2', 'hold', 'beat3', 'tour', 'rest'];
  const missing = must.filter((ph) => !rows.has(ph));
  if (missing.length) { console.error(`no samples in: ${missing.join(', ')}`); code = code || 1; }
}
if (errors.length) console.log(`page errors: ${errors.length}\n  ${errors.slice(0, 5).join('\n  ')}`);
if (navigations > 1) {
  console.error(`RUN INVALID: the page navigated ${navigations - 1} time(s) after the first load`);
  code = 3;
}
process.exit(code);
