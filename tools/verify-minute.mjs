// tools/verify-minute.mjs
// Checks for the "One minute" story (stage 4 of the recut).
//
//   node tools/with-server.mjs --port 5328 -- tools/verify-minute.mjs [--mobile] [--only name,name] [--inject FILE]
//
// Runs on the dev server, as a returning visitor (home at once). Expectations
// come from the page's own modules, imported through Vite: MINUTE,
// minuteSubjects, flashSchedule, sparkSchedule, minuteCounts, minuteCaptions
// and minuteCues (src/utils/minuteStory.js) over the store's diseases, the
// group rule (src/utils/lookState.js) and the tier (src/utils/tiers.js). No
// expected number is typed in here. Each check prints PASS or FAIL with its
// numbers; the last line gives the count. Exit 1 when any fails, 2 on a usage
// error.
//
// Checks (names for --only):
//   play     one whole run from the "Play one minute" button, sampled every
//            frame (story time from window.__minute.state().t); fails if the
//            story never starts:
//              length    start to end (useMinute.active true to false) is
//                        MINUTE.END within 0.2 s, on the page clock
//              captions  the captions in order, each the expected strings
//                        (minuteCues of minuteCaptions), each within 0.25 s of
//                        its cue, and each one's lines in the caption box
//              flashes   a flash starts (sceneRefs.story.flash[i] rises past
//                        0.05) only on a disease with a global death figure,
//                        each within 0.15 s of a scheduled death on that
//                        disease, and every scheduled death is shown
//              sparks    the same for sparks and the spark schedule
//              count     the last caption's deaths and new papers equal the
//                        flashes and sparks shown, and the store's tally on
//                        the story's last frame agrees
//              paper line  after each spark "+1 paper: <label>" (the label
//                        from the schedule and the data) within 0.15 s, on
//                        screen for PAPER_LINE within 0.25 s, gone before the
//                        next spark
//   bloom    desktop: bloom forced on, the story held by __minute.seek at
//            times before MINUTE.LIT0: the bloom peak stays under 0.1; held
//            at times from LIT0 to PULL0: the gate is awake (bloomGate ===
//            true) on every frame and the peak reaches 0.1 (the phone tier
//            has no bloom: skipped)
//   wide     held at WIDE_SEAT the layout sphere spans WIDE_FILL of the
//            shorter side (within 0.06) with every sphere in frame; held just
//            before PULL0 it spans about WIDE_FILL_END (at least 60 percent of
//            the way from WIDE_FILL, at most WIDE_FILL_END + 0.06) with every
//            lit sphere in frame; the constants are MinuteStory.jsx's own
//   release  Escape in each close hold and in the wide hold: the moment the
//            channels are at rest and the moment the camera is home, each
//            within releaseTime (computed from the engine's constants and the
//            distance to go) + 0.5 s and not before it
//   exits    Review Focus 2: Escape in the middle of each act (MINUTE_ACTS
//            and MINUTE.END); the skip pill in the second and fifth acts;
//            Escape while the paper line shows (the line gone within 0.5 s);
//            a resize to portrait in the wide hold then Escape; the tab hidden
//            (another tab in front) from 10 s before the end to 5 s after it,
//            asserted hidden every second, the story ended on return. After
//            each: useMinute inactive, sceneRefs.story.on false, flash, spark
//            and lit all 0, litGain 1, every sceneRefs.fx field as at first
//            home, the camera owned by the ambient motion at its home distance
//            (within 2 percent) about the home orbit centre
//   shape    a resize mid-story (portrait on a desktop, landscape with
//            --mobile): the story stays active, its clock advances 1.6 s or
//            more over 2 s, state().rebuilds rises by exactly one; held at
//            WIDE_SEAT the layout fills WIDE_FILL of the new shorter side with
//            every sphere in frame; then it runs to its end and rests
//   refused  useMinute.start() during a story reveal and during the tour
//            returns false and changes nothing; the button is not on screen
//   reduced  prefers-reduced-motion (its own browser), in windows of real
//            playback: no motion inside any held frame; each place change
//            (REDUCED_PLACES) is one jump on the dip's darkest frame (within
//            one frame of its peak, the sheet at 0.8 or more);
//            the distinct poses seen are exactly the plan's (home, A, B,
//            wide, home); Escape, then rest
//   phone    only with --mobile (exit 2 without it): TIER is 'LOW', no
//            composer (no bloom), and the open caption is the phone line
//
// The rest every check compares with is taken once, at first home, before
// any check runs.
//
// --inject FILE adds FILE's script to the page before it loads (used to break
// the page by hand and see a check fail; never needed for a normal run).
import puppeteer from 'puppeteer-core';
import { readFileSync } from 'node:fs';

const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const BASE = process.env.MG_URL;
const argv = process.argv.slice(2);
const usage = 'usage: node tools/verify-minute.mjs [--mobile] [--only name,name] [--inject FILE]';
const ALL = ['play', 'bloom', 'exits', 'release', 'shape', 'wide', 'refused', 'reduced', 'phone'];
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
if (ONLY && ONLY.has('phone') && !argv.includes('--mobile')) { console.error(`the phone check runs only with --mobile\n${usage}`); process.exit(2); }
if (!BASE) { console.error('verify-minute: run through tools/with-server.mjs (MG_URL is not set)'); process.exit(2); }
const MOBILE = argv.includes('--mobile');
const want = (k) => !ONLY || ONLY.has(k);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const VIEW = MOBILE
  ? { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true }
  : { width: 1440, height: 900, deviceScaleFactor: 1 };
const SEEN_KEY = (/FILM_SEEN_KEY\s*=\s*'([^']+)'/.exec(readFileSync(new URL('../src/utils/filmSeen.js', import.meta.url), 'utf8')) || [])[1];
if (!SEEN_KEY) { console.error('verify-minute: FILM_SEEN_KEY not found in src/utils/filmSeen.js'); process.exit(2); }

let pass = 0, fail = 0;
const check = (name, ok, detail) => {
  if (ok) pass++; else fail++;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? `  ${detail}` : ''}`);
};
const errors = [];
const browsers = [];

// A page at home, with the expectations computed in it (window.__vm).
async function openHome({ reduced = false } = {}) {
  const br = await puppeteer.launch({
    executablePath: CHROME, headless: 'new',
    args: [`--window-size=${VIEW.width},${VIEW.height}`, '--use-gl=angle'],
  });
  browsers.push(br);
  const [page] = await br.pages();
  page.on('pageerror', (e) => errors.push(e.message));
  await page.setViewport(VIEW);
  if (reduced) await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
  await page.evaluateOnNewDocument((k) => { try { localStorage.setItem(k, '1'); } catch (e) { /* blocked */ } }, SEEN_KEY);
  if (INJECT) await page.evaluateOnNewDocument(INJECT);
  await page.goto(BASE, { waitUntil: 'networkidle2', timeout: 60000 });
  await page.waitForFunction('window._store !== undefined && window._store.getState().overtureDone', { timeout: 60000, polling: 50 });
  await settleHome(page);
  const hook = await page.evaluate(async () => {
    const ms = await import('/src/utils/minuteStory.js');
    const mst = await import('/src/minuteStore.js');
    const ls = await import('/src/utils/lookState.js');
    const tiers = await import('/src/utils/tiers.js');
    const eng = await import('/src/components/MinuteStory.jsx');
    const ov = await import('/src/components/OvertureSequence.jsx');
    const D = window._store.getState().diseases;
    const low = tiers.TIER === 'LOW';
    const subjects = ms.minuteSubjects(D);
    const flashes = ms.flashSchedule(D);
    const sparks = ms.sparkSchedule(D);
    const counts = ms.minuteCounts(flashes, sparks);
    const caps = ms.minuteCaptions(D, subjects, counts, low);
    const cues = ms.minuteCues(caps).filter((c) => c.id === 'caption');
    window.__vmMinute = mst.useMinute;
    window.__vm = {
      MINUTE: ms.MINUTE, tier: tiers.TIER, low, n: D.length,
      global: D.map((d) => ls.ringGroup(d) === ls.GROUP.GLOBAL),
      flashes, sparks, counts, caps, cues,
      ACTS: ms.MINUTE_ACTS,
      // The engine's own numbers, copied once at first home (a later change
      // to the live object cannot move the expectation).
      CAM: JSON.parse(JSON.stringify(eng.MINUTE_CAM)),
      PLACES: [...eng.REDUCED_PLACES],
      restM: ov.SEAT.rest.m,
      paperLabels: sparks.map((e) => D[e.i].label),
    };
    window.__vmEng = eng;
    return { minute: window.__minute !== undefined };
  });
  if (!hook.minute) throw new Error('window.__minute is not installed on the page (the engine is not mounted yet)');
  // The rest every phase's end is compared with: taken once, at first home,
  // before anything has run.
  page.__base = await page.evaluate(REST);
  return page;
}

async function settleHome(page) {
  await page.waitForFunction(`(() => {
    const s = window._store.getState();
    if (s.tmPhase !== 'idle' || s.storyActive || (window.__vmMinute && window.__vmMinute.getState().active)) return false;
    const sc = window.__scene;
    const p = sc.camera.position, t = sc.controls ? sc.controls.target : { x: 0, y: 0, z: 0 };
    const r = Math.hypot(p.x - t.x, p.y - t.y, p.z - t.z);
    const prev = window.__vmCamPrev;
    window.__vmCamPrev = r;
    return prev != null && sc.cameraOwner === 'ambient' && Math.abs(r - prev) < 0.5;
  })()`, { timeout: 40000, polling: 250 });
  await wait(400);
}

// The rest state as one snapshot: what must be equal after any exit.
const REST = `(() => {
  const sc = window.__scene, st = sc.story || {};
  const p = sc.camera.position, t = sc.controls ? sc.controls.target : { x: 0, y: 0, z: 0 };
  const nz = (a) => { let n = 0; if (a) for (let i = 0; i < a.length; i++) if (a[i] !== 0) n++; return n; };
  const fx = {}; for (const k of Object.keys(sc.fx)) fx[k] = sc.fx[k];
  return {
    active: !!window.__vmMinute.getState().active, on: !!st.on,
    flash: nz(st.flash), spark: nz(st.spark), lit: nz(st.lit), litGain: st.litGain, litMax: st.litMax,
    fx, owner: sc.cameraOwner, dist: Math.hypot(p.x - t.x, p.y - t.y, p.z - t.z), target: [t.x, t.y, t.z],
  };
})()`;
const sameFx = (a, b) => Object.keys(a).every((k) => (a[k] == null && b[k] == null)
  || (typeof a[k] === 'number' && typeof b[k] === 'number' && Math.abs(a[k] - b[k]) < 1e-3) || a[k] === b[k]);
function restProblems(now, base, { checkDist = true } = {}) {
  const bad = [];
  if (now.active) bad.push('useMinute active');
  if (now.on) bad.push('story.on');
  if (now.flash || now.spark || now.lit) bad.push(`non-zero flash ${now.flash} spark ${now.spark} lit ${now.lit}`);
  if (now.litGain != null && now.litGain !== 1) bad.push(`litGain ${now.litGain}`);
  if (!sameFx(now.fx, base.fx)) bad.push(`fx ${JSON.stringify(now.fx)} (home ${JSON.stringify(base.fx)})`);
  if (now.owner !== 'ambient') bad.push(`camera owner ${now.owner}`);
  if (Math.hypot(...now.target.map((v, i) => v - base.target[i])) > 1) bad.push(`orbit centre ${now.target.map((v) => v.toFixed(1))}`);
  if (checkDist && Math.abs(now.dist / base.dist - 1) > 0.02) bad.push(`distance ${now.dist.toFixed(0)} (home ${base.dist.toFixed(0)})`);
  return bad;
}
async function waitRest(page, base, opts, ms = 6000) {
  const t0 = Date.now();
  let now;
  while (Date.now() - t0 < ms) {
    now = await page.evaluate(REST);
    if (!restProblems(now, base, opts).length) return { ok: true, ms: Date.now() - t0 };
    await wait(100);
  }
  return { ok: false, ms: null, bad: restProblems(now, base, opts) };
}
async function key(page, k) {
  await page.evaluate(() => { if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); });
  await page.keyboard.press(k);
}
async function clickButton(page, label) {
  return page.evaluate((label) => {
    const b = [...document.querySelectorAll('button')].find((x) => x.textContent.includes(label));
    if (!b) return false;
    b.click();
    return true;
  }, label);
}
// Playing from t: held at t - 0.6 s, then released, so the exit meets the
// story in playback.
async function playFrom(page, t) {
  await page.evaluate((x) => window.__minute.seek(x, 6), Math.max(0, t - 0.6));
  await page.evaluate(() => window.__minute.resume());
  await page.waitForFunction((x) => window.__minute.state().t >= x, { timeout: 5000, polling: 16 }, t);
}

// ── play ──
async function play(page) {
  const vm = await page.evaluate(() => window.__vm);
  const ok = await clickButton(page, 'Play one minute');
  if (!ok) { check('play: the "Play one minute" button is on home', false); return; }
  const r = await page.evaluate(() => new Promise((res) => {
    const vm = window.__vm, sc = window.__scene, M = window.__vmMinute;
    const n = vm.n;
    const prevF = new Float32Array(n), prevS = new Float32Array(n);
    const fOn = [], sOn = [], caps = [], dom = [], papers = [];
    let startAt = null, endAt = null, lastCap = 'unset', lastT = 0, frames = 0, lastDom = null, lastPaper = 'unset';
    const t00 = performance.now();
    let finalTally = null, sawStateT = true;
    const tick = () => {
      const now = performance.now();
      const m = M.getState();
      if (m.active && startAt == null) startAt = now;
      // The store returns to rest on the end, so the tally is the last one
      // read while the story ran.
      if (m.active) finalTally = { deaths: m.tally.deaths, papers: m.tally.papers };
      if (startAt != null && !m.active && endAt == null) endAt = now;
      if (startAt != null && endAt == null) {
        frames++;
        let t = null;
        try { const s = window.__minute.state(); t = s && Number.isFinite(s.t) ? s.t : null; } catch (e) { t = null; }
        if (t == null) { sawStateT = false; t = (now - startAt) / 1000; }
        lastT = t;
        const st = sc.story;
        if (st && st.flash && st.flash.length === n) {
          for (let i = 0; i < n; i++) {
            if (st.flash[i] > 0.05 && prevF[i] <= 0.05) fOn.push([t, i]);
            if (st.spark[i] > 0.05 && prevS[i] <= 0.05) sOn.push([t, i]);
            prevF[i] = st.flash[i]; prevS[i] = st.spark[i];
          }
        }
        const cj = JSON.stringify(m.caption ? { lines: m.caption.lines, data: m.caption.data ?? null } : null);
        if (cj !== lastCap) { lastCap = cj; caps.push([t, cj]); }
        // The caption box and the paper line, kept only when they change
        // (no buffer to outgrow at any refresh rate).
        const box = document.querySelector('[data-mg-overture-caption]');
        const bt = box ? box.textContent.replace(/\s+/g, ' ') : '';
        if (bt !== lastDom) { lastDom = bt; dom.push([t, bt]); }
        const pl = document.querySelector('[data-mg-paper-line]');
        const pt = pl ? pl.textContent.replace(/\s+/g, ' ').trim() : null;
        if (pt !== lastPaper) { lastPaper = pt; papers.push([t, pt]); }
      }
      // Never started within 10 s, or still running 90 s after the start.
      const stuck = startAt == null ? now - t00 > 10000 : now - startAt > 90000;
      if (endAt != null || stuck) {
        res({ ms: endAt == null ? null : endAt - startAt, started: startAt != null, fOn, sOn, caps, frames, finalTally, sawStateT, lastT, dom, papers });
        return;
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }));
  if (!r.started) { check('play: the story started after the press', false, 'useMinute.active never went true within 10 s'); return; }
  const END = vm.MINUTE.END;
  check('play length: start to end is MINUTE.END within 0.2 s', r.ms != null && Math.abs(r.ms / 1000 - END) <= 0.2,
    `${r.ms == null ? 'never ended' : `${(r.ms / 1000).toFixed(3)} s`} (MINUTE.END ${END}); ${r.frames} frames; story time ${r.sawStateT ? 'from __minute.state().t' : 'from the page clock (state().t missing)'}`);

  const lastOf = (list) => { for (let k = list.length - 1; k >= 0; k--) { const c = JSON.parse(list[k][1]); if (c) return c; } return null; };
  // Captions: the expected cue sequence (consecutive equal captions merged).
  const exp = [];
  for (const c of vm.cues) {
    const cj = JSON.stringify(c.caption ? { lines: c.caption.lines, data: c.caption.data ?? null } : null);
    if (!exp.length || exp[exp.length - 1][1] !== cj) exp.push([c.t, cj]);
  }
  const got = r.caps.filter((c, k) => !(k === 0 && c[1] === 'null'));
  // A trailing clear at the end of the story is the release, not a cue.
  const gotCut = got.length > exp.length && got[got.length - 1][1] === 'null' ? got.slice(0, exp.length) : got;
  let capBad = null;
  if (gotCut.length !== exp.length) capBad = `${gotCut.length} caption changes, expected ${exp.length}`;
  else for (let k = 0; k < exp.length; k++) {
    if (gotCut[k][1] !== exp[k][1]) { capBad = `#${k + 1} reads ${gotCut[k][1]}, expected ${exp[k][1]}`; break; }
    if (Math.abs(gotCut[k][0] - exp[k][0]) > 0.25) { capBad = `#${k + 1} at ${gotCut[k][0].toFixed(2)} s, cue ${exp[k][0]} s`; break; }
  }
  // Each caption's lines in the box half a second after it arrived.
  if (!capBad) {
    for (const [t, cj] of exp) {
      const c = JSON.parse(cj);
      if (!c) continue;
      let at = null;
      for (const d of r.dom) if (d[0] <= t + 0.5) at = d;
      const text = at ? at[1].replace(/ /g, ' ') : '';
      const miss = c.lines.find((l) => !text.includes(l.replace(/ /g, ' ')));
      if (miss) { capBad = `caption box at ${(t + 0.5).toFixed(1)} s lacks "${miss}" (box: "${text.slice(0, 120)}")`; break; }
    }
  }
  check('play captions: in order, the strings recomputed from the data, on their cues, in the box', !capBad,
    capBad || `${exp.length} caption states; first "${JSON.parse(exp[0][1]).lines[0]}", last "${(lastOf(exp) || { lines: [''] }).lines[0]}"`);

  // Flashes and sparks against their schedules.
  const match = (onsets, sched, name, onlyGlobal) => {
    const byI = new Map();
    for (const e of sched) { if (!byI.has(e.i)) byI.set(e.i, []); byI.get(e.i).push({ t: e.t, used: false }); }
    let off = [], wrong = [], worst = 0;
    for (const [t, i] of onsets) {
      if (onlyGlobal && !vm.global[i]) { wrong.push(i); continue; }
      const list = byI.get(i) || [];
      let best = null;
      for (const s of list) if (!s.used && (best == null || Math.abs(s.t - t) < Math.abs(best.t - t))) best = s;
      if (!best || Math.abs(best.t - t) > 0.15) { off.push(`${i}@${t.toFixed(2)}`); continue; }
      best.used = true; worst = Math.max(worst, Math.abs(best.t - t));
    }
    const missed = sched.filter((e) => e.t < (r.lastT - 1.5)).length - [...byI.values()].flat().filter((s) => s.used).length;
    const ok = !wrong.length && !off.length && missed <= 0 && onsets.length === sched.length;
    return { ok, detail: `${onsets.length} shown, ${sched.length} scheduled; worst offset ${worst.toFixed(3)} s; off schedule ${off.length}${off.length ? ` (${off.slice(0, 4).join(', ')})` : ''}${onlyGlobal ? `; on a disease without a global figure ${wrong.length}` : ''}; not shown ${Math.max(0, missed)}` };
  };
  const fm = match(r.fOn, vm.flashes, 'flash', true);
  check('play flashes: only global-figure diseases, each within 0.15 s of its scheduled death, all shown', fm.ok, fm.detail);
  const sm = match(r.sOn, vm.sparks, 'spark', false);
  check('play sparks: each within 0.15 s of its scheduled paper, all shown', sm.ok, sm.detail);

  // The last caption's numbers against what was shown.
  const last = lastOf(exp);
  const seenLast = lastOf(gotCut);
  const line = seenLast && seenLast.lines ? seenLast.lines[0] : '';
  const nums = (line.match(/\d[\d,]*/g) || []).map((x) => Number(x.replace(/,/g, '')));
  const deaths = nums[0], papers = nums[2];
  const okCount = last && nums.length >= 3 && deaths === r.fOn.length && papers === r.sOn.length
    && r.finalTally && r.finalTally.deaths === r.fOn.length && r.finalTally.papers === r.sOn.length;
  check('play count: the last caption equals the flashes and sparks shown, and the tally agrees', !!okCount,
    `"${line}"; shown: ${r.fOn.length} flashes, ${r.sOn.length} sparks; tally on the last frame of the story ${JSON.stringify(r.finalTally)}`);

  // The paper line: after each spark, "+1 paper: <label>" (the label from the
  // schedule and the data) for about PAPER_LINE, gone before the next spark.
  const HOLD = vm.CAM.PAPER_LINE;
  const shows = [];
  for (let k = 0; k < r.papers.length; k++) {
    const [t, text] = r.papers[k];
    if (text == null) continue;
    let off = null;
    for (let j = k + 1; j < r.papers.length; j++) if (r.papers[j][1] !== text) { off = r.papers[j][0]; break; }
    shows.push({ t, text, off });
  }
  let pBad = null;
  if (shows.length !== vm.sparks.length) pBad = `${shows.length} lines shown, ${vm.sparks.length} sparks`;
  else vm.sparks.forEach((e, k) => {
    if (pBad) return;
    const sh = shows[k], want = `+1 paper: ${vm.paperLabels[k]}`;
    const next = k + 1 < vm.sparks.length ? vm.sparks[k + 1].t : Infinity;
    if (sh.text !== want) pBad = `#${k + 1} reads "${sh.text}", expected "${want}"`;
    else if (Math.abs(sh.t - e.t) > 0.15) pBad = `#${k + 1} at ${sh.t.toFixed(2)} s, spark at ${e.t.toFixed(2)} s`;
    else if (sh.off == null || Math.abs(sh.off - sh.t - HOLD) > 0.25) pBad = `#${k + 1} on screen ${sh.off == null ? 'to the end' : `${(sh.off - sh.t).toFixed(2)} s`} (PAPER_LINE ${HOLD})`;
    else if (sh.off >= next) pBad = `#${k + 1} still up at the next spark`;
  });
  check('play paper line: "+1 paper: <label>" after each spark, for PAPER_LINE, gone before the next', !pBad,
    pBad || shows.map((sh, k) => `"${sh.text}" ${vm.sparks[k].t.toFixed(2)} s to ${(sh.off - sh.t).toFixed(2)} s`).join('; '));
}

// ── bloom ──
async function bloom(page) {
  if (MOBILE) { console.log('SKIP bloom: the phone tier has no bloom'); return; }
  const M = await page.evaluate(() => window.__vm.MINUTE);
  await page.evaluate(() => { window.__scene.postfx.forceBloom = true; });
  const read = (t) => page.evaluate(async (t) => {
    await window.__minute.seek(t, 6);
    const pf = window.__scene.postfx;
    let peak = 0, gate = true;
    for (let k = 0; k < 12; k++) {
      await new Promise((r) => requestAnimationFrame(r));
      peak = Math.max(peak, pf.bloomPeak());
      gate = gate && pf.bloomGate === true;
    }
    return { t, peak, gate };
  }, t);
  const before = [];
  for (const f of [0.06, 0.15, 0.25, 0.35, 0.5, 0.62, 0.75, 0.85, 0.97]) before.push(await read(+(M.LIT0 * f).toFixed(2)));
  const after = [];
  for (const f of [0.3, 0.55, 0.8, 0.97]) after.push(await read(+(M.LIT0 + (M.PULL0 - M.LIT0) * f).toFixed(2)));
  await page.evaluate(() => { window.__scene.postfx.forceBloom = false; });
  const maxB = Math.max(...before.map((x) => x.peak));
  check('bloom: before LIT0 the peak stays under 0.1', maxB < 0.1, before.map((x) => `${x.t}s ${x.peak.toFixed(3)}`).join(', '));
  const okA = after.every((x) => x.gate) && Math.max(...after.map((x) => x.peak)) >= 0.1;
  check('bloom: from LIT0 the gate is awake and the peak reaches 0.1', okA, after.map((x) => `${x.t}s ${x.peak.toFixed(3)}${x.gate ? '' : ' gate asleep'}`).join(', '));
  await key(page, 'Escape');
  await settleHome(page);
}

// ── exits ──
// Review Focus 2: every exit ends at rest, compared with the rest taken at
// first home (page.__base).
async function startMinute(page) {
  const ok = await clickButton(page, 'Play one minute');
  if (!ok) return false;
  await page.waitForFunction('window.__vmMinute.getState().active', { timeout: 5000, polling: 16 });
  return true;
}
async function exits(page, browser) {
  const base = page.__base;
  const vm = await page.evaluate(() => window.__vm);
  const M = vm.MINUTE;
  const run = async (name, t, leave, opts = {}) => {
    await settleHome(page);
    if (!(await startMinute(page))) { check(`exits ${name}: the "Play one minute" button is on home`, false); return; }
    await playFrom(page, t);
    const pre = await leave();
    if (pre === false) return;
    const w = await waitRest(page, base, opts, opts.ms || 6000);
    check(`exits ${name}: everything at rest, camera home`, w.ok, w.ok ? `at rest ${w.ms} ms after the exit` : w.bad.join('; '));
  };
  // One Escape inside each act (the middle of each, from MINUTE_ACTS and MINUTE.END).
  const bounds = [...vm.ACTS, M.END];
  const mids = vm.ACTS.map((a, k) => +((a + bounds[k + 1]) / 2).toFixed(2));
  for (const t of mids) await run(`Escape at ${t} s`, t, () => key(page, 'Escape'));
  const skip = async () => {
    await page.waitForFunction(() => { const b = document.querySelector('[data-mg-skip]'); return b && /skip story/.test(b.textContent) && getComputedStyle(b).pointerEvents !== 'none'; }, { timeout: 3000, polling: 50 });
    await page.evaluate(() => document.querySelector('[data-mg-skip]').click());
  };
  await run(`skip pill at ${mids[1]} s`, mids[1], skip);
  await run(`skip pill at ${mids[4]} s`, mids[4], skip);
  // Escape while the paper line shows: the line goes with the story.
  if (vm.sparks.length) {
    const tp = +(vm.sparks[0].t + vm.CAM.PAPER_LINE / 2).toFixed(2);
    await settleHome(page);
    if (await startMinute(page)) {
      await playFrom(page, tp);
      const up = await page.evaluate(() => { const e = document.querySelector('[data-mg-paper-line]'); return e ? e.textContent.trim() : null; });
      await key(page, 'Escape');
      let gone = true;
      try { await page.waitForFunction('!document.querySelector("[data-mg-paper-line]")', { timeout: 500, polling: 16 }); } catch { gone = false; }
      check(`exits paper line: Escape at ${tp} s while it shows, gone within 0.5 s`, up != null && gone,
        `before: ${up == null ? 'not shown' : `"${up}"`}; after: ${gone ? 'gone' : 'still on screen'}`);
      const w = await waitRest(page, base, {});
      check(`exits Escape at ${tp} s (paper line up): everything at rest`, w.ok, w.ok ? `${w.ms} ms` : w.bad.join('; '));
    }
  }
  // Portrait: the window turns tall mid-story; Escape. The home seat is the
  // portrait one, so the distance is not compared (orbit centre and owner are).
  const PORTRAIT = { ...VIEW, width: Math.min(VIEW.width, 600), height: MOBILE ? VIEW.height : 900 };
  await run(`portrait resize at ${mids[3]} s then Escape`, mids[3], async () => {
    await page.setViewport(PORTRAIT);
    await wait(1500);
    await key(page, 'Escape');
  }, { checkDist: false });
  await settleHome(page);
  await page.setViewport(VIEW);
  await wait(1000);
  await settleHome(page);
  // Hidden past the end: another tab in front from 10 s before the end to
  // 5 s after it. The tab must read hidden all the while; on return the story
  // has ended (not resumed) and everything is at rest.
  const tHide = M.END - 10;
  await run(`tab hidden at ${tHide} s until 5 s past the end`, tHide, async () => {
    const other = await browser.newPage();
    await other.bringToFront();
    const vis = [];
    const t0 = Date.now();
    const tStory0 = await page.evaluate(() => window.__minute.state().t);
    while (Date.now() - t0 < 15000) {
      vis.push(await page.evaluate(() => document.visibilityState));
      await wait(1000);
    }
    const tStory1 = await page.evaluate(() => { const s = window.__minute.state(); return s.t; });
    await page.bringToFront();
    await other.close();
    const allHidden = vis.length >= 10 && vis.every((v) => v === 'hidden');
    check(`exits tab hidden: the tab reads hidden for the whole wait, across MINUTE.END`, allHidden,
      `${vis.filter((v) => v === 'hidden').length} of ${vis.length} samples hidden; story time ${tStory0 == null ? '-' : tStory0.toFixed(2)} at the hide, ${tStory1 == null ? 'none (ended)' : tStory1.toFixed(2)} at the end of the wait`);
    let ended = true;
    try { await page.waitForFunction('!window.__vmMinute.getState().active', { timeout: 1500, polling: 16 }); } catch { ended = false; }
    check('exits tab hidden: on return the story has ended within 1.5 s', ended);
  });
}

// ── release ──
// The release glide from a near seat (each close hold) and from the wide seat:
// the moment the channels are at rest and the moment the camera is home,
// each against releaseTime (the engine's constants, copied at first home).
async function release(page) {
  const vm = await page.evaluate(() => window.__vm);
  const M = vm.MINUTE, C = vm.CAM;
  const seats = [
    ['close pass A', (M.A_SEAT + M.A_OUT) / 2],
    ['close pass B', (M.B_SEAT + M.B_OUT) / 2],
    ['wide seat', (M.WIDE_SEAT + M.WIDE_OUT) / 2],
  ];
  const SLACK = 0.5;
  for (const [name, t] of seats) {
    await settleHome(page);
    if (!(await startMinute(page))) { check(`release ${name}: the button is on home`, false); continue; }
    await playFrom(page, t);
    await page.evaluate((C, restM) => {
      const sc = window.__scene;
      window.__vmRel = null;
      const onKey = (e) => {
        if (e.key !== 'Escape') return;
        window.removeEventListener('keydown', onKey, true);
        const st = window.__minute.state();
        const rest = st.plan.rest;
        const camDist = Math.hypot(...rest) / restM;
        const p = sc.camera.position;
        const d = Math.hypot(p.x - rest[0], p.y - rest[1], p.z - rest[2]);
        const D = Math.min(C.RELEASE_MAX, Math.max(C.RELEASE, d / (C.RELEASE_RATE * camDist)));
        // Times from the key event's own stamp and the frames' own stamps (the
        // browser's clock, not performance.now, which a page can bend).
        const R = window.__vmRel = { t0: e.timeStamp, done: false, D, d, chan: null, home: null, restDist: Math.hypot(...rest), rest };
        const nz = (a) => { if (a) for (let i = 0; i < a.length; i++) if (a[i] !== 0) return true; return false; };
        const tick = (ts) => {
          const now = (ts - R.t0) / 1000;
          const s = sc.story;
          if (R.chan == null && !s.on && !nz(s.flash) && !nz(s.spark) && !nz(s.lit) && s.litGain === 1) R.chan = now;
          const q = sc.camera.position, tg = sc.controls ? sc.controls.target : { x: 0, y: 0, z: 0 };
          // Home: the camera within 0.6 percent of the rest seat (the glide
          // lands on it at D, then the resting turn carries it on), the orbit
          // centre at the origin.
          if (R.home == null && Math.hypot(tg.x, tg.y, tg.z) < 1 && Math.hypot(q.x - R.rest[0], q.y - R.rest[1], q.z - R.rest[2]) < 0.006 * R.restDist) R.home = now;
          if ((R.chan == null || R.home == null) && now < 8) requestAnimationFrame(tick);
          else R.done = true;
        };
        requestAnimationFrame(tick);
      };
      window.addEventListener('keydown', onKey, true);
    }, C, vm.restM);
    await key(page, 'Escape');
    await page.waitForFunction('window.__vmRel && window.__vmRel.done', { timeout: 15000, polling: 50 });
    const r = await page.evaluate(() => window.__vmRel);
    const okC = r.chan != null && r.chan >= r.D - 0.1 && r.chan <= r.D + SLACK;
    const okH = r.home != null && r.home >= r.D - 0.15 && r.home <= r.D + SLACK;
    check(`release ${name} (Escape at ${t} s): channels at rest and camera home within the glide + ${SLACK} s`, okC && okH,
      `glide ${r.D.toFixed(2)} s for ${r.d.toFixed(0)} units (RELEASE ${C.RELEASE}, RELEASE_MAX ${C.RELEASE_MAX}); channels at rest ${r.chan == null ? 'never' : `${r.chan.toFixed(2)} s`}, camera home ${r.home == null ? 'never' : `${r.home.toFixed(2)} s`}`);
    await settleHome(page);
  }
}

// ── the wide field, measured in the page ──
// fill: the layout sphere's angular size over the frame's shorter half-side
// (the engine's own definition, MINUTE_CAM.WIDE_FILL), with the sphere's
// radius from the engine's minuteField. out: spheres not wholly in frame;
// litOut: lit spheres outside the frame by more than LIT_MARGIN.
const WIDE_MEASURE = `(() => {
  const sc = window.__scene, s = window._store.getState(), eng = window.__vmEng, C = window.__vm.CAM;
  const field = eng.minuteField(s.diseases, s.curPos, C.DRIFT);
  const cam = sc.camera;
  cam.updateMatrixWorld();
  const aspect = cam.aspect;
  const tanH = Math.tan(cam.fov * Math.PI / 360);
  const halfShort = aspect >= 1 ? tanH : tanH * aspect;
  const d = cam.position.length();
  const fill = Math.tan(Math.asin(Math.min(1, field.R / d))) / halfShort;
  const v = cam.position.clone();
  const inFrame = (i, margin) => {
    const p = s.curPos[i]; v.set(p[0], p[1], p[2]);
    const dist = v.distanceTo(cam.position);
    v.project(cam);
    const r = sc.nodeRadius ? sc.nodeRadius(i) : 0;
    const ry = r / (dist * tanH), rx = ry / aspect;
    return Math.abs(v.x) + rx <= 1 - margin * 2 && Math.abs(v.y) + ry <= 1 - margin * 2 && v.z < 1;
  };
  let out = 0;
  for (let i = 0; i < s.diseases.length; i++) if (!inFrame(i, 0)) out++;
  const st = window.__minute.state();
  const lit = st.subjects ? st.subjects.lit : [];
  const litOut = lit.filter((i) => !inFrame(i, C.LIT_MARGIN)).length;
  return { fill, out, lit: lit.length, litOut, aspect, R: field.R, d };
})()`;

// ── shape ──
// A change of frame shape keeps the story playing: portrait on a desktop,
// landscape on a phone.
async function shape(page) {
  const vm = await page.evaluate(() => window.__vm);
  const M = vm.MINUTE, C = vm.CAM;
  const ALT = MOBILE ? { ...VIEW, width: VIEW.height, height: VIEW.width } : { ...VIEW, width: 600, height: 900 };
  await settleHome(page);
  if (!(await startMinute(page))) { check('shape: the button is on home', false); return; }
  const tAt = +((M.B_OUT + M.WIDE_SEAT) / 2).toFixed(2);
  await playFrom(page, tAt);
  const s0 = await page.evaluate(() => { const s = window.__minute.state(); return { t: s.t, rebuilds: s.rebuilds }; });
  await page.setViewport(ALT);
  await wait(2000);
  const s1 = await page.evaluate(() => { const s = window.__minute.state(); return { t: s.t, rebuilds: s.rebuilds, active: window.__vmMinute.getState().active, shape: s.shape }; });
  const ok = s1.active && s1.t - s0.t >= 1.6 && s1.rebuilds === s0.rebuilds + 1;
  check(`shape: ${ALT.width}x${ALT.height} at ${tAt} s, the story plays on and its plan is rebuilt once`, ok,
    `active ${s1.active}; story time ${s0.t.toFixed(2)} -> ${s1.t == null ? '-' : s1.t.toFixed(2)} over 2 s; rebuilds ${s0.rebuilds} -> ${s1.rebuilds}; shape ${JSON.stringify(s1.shape)}`);
  // The wide seat in the new frame: held at WIDE_SEAT, the layout fills
  // WIDE_FILL of the new shorter side and every sphere is in frame.
  if (s1.active) {
    await page.evaluate((t) => window.__minute.seek(t, 12), M.WIDE_SEAT);
    const w = await page.evaluate(WIDE_MEASURE);
    check(`shape: the wide field fits the new frame (fill ${C.WIDE_FILL} of the shorter side, every sphere in frame)`,
      Math.abs(w.fill - C.WIDE_FILL) <= 0.06 && w.out === 0, `fill ${w.fill.toFixed(3)}, aspect ${w.aspect.toFixed(2)}, spheres out of frame ${w.out}`);
    await page.evaluate(() => window.__minute.resume());
    let ended = true;
    try { await page.waitForFunction('!window.__vmMinute.getState().active', { timeout: (M.END - M.WIDE_SEAT + 5) * 1000, polling: 100 }); } catch { ended = false; }
    const r = await waitRest(page, page.__base, { checkDist: false });
    check('shape: then the story runs to its end and everything is at rest', ended && r.ok, ended ? (r.ok ? `${r.ms} ms after the end` : r.bad.join('; ')) : 'never ended');
  }
  await page.setViewport(VIEW);
  await wait(1000);
  await settleHome(page);
}

// ── wide ──
async function wide(page) {
  const vm = await page.evaluate(() => window.__vm);
  const M = vm.MINUTE, C = vm.CAM;
  await settleHome(page);
  if (!(await startMinute(page))) { check('wide: the button is on home', false); return; }
  await page.evaluate((t) => window.__minute.seek(t, 12), M.WIDE_SEAT);
  const a = await page.evaluate(WIDE_MEASURE);
  check(`wide: at WIDE_SEAT (${M.WIDE_SEAT} s) the layout spans WIDE_FILL (${C.WIDE_FILL}) of the shorter side, all in frame`,
    Math.abs(a.fill - C.WIDE_FILL) <= 0.06 && a.out === 0, `fill ${a.fill.toFixed(3)} (R ${a.R.toFixed(0)}, distance ${a.d.toFixed(0)}), spheres out of frame ${a.out}`);
  const tEnd = +(M.PULL0 - 0.05).toFixed(2);
  await page.evaluate((t) => window.__minute.seek(t, 12), tEnd);
  const b = await page.evaluate(WIDE_MEASURE);
  // About WIDE_FILL_END; the engine eases the push back only as far as it
  // must to keep the lit group in frame, so at least most of the way there.
  const lo = C.WIDE_FILL + 0.6 * (C.WIDE_FILL_END - C.WIDE_FILL);
  check(`wide: at ${tEnd} s the layout spans about WIDE_FILL_END (${C.WIDE_FILL_END}), the lit group all in frame`,
    b.fill >= lo && b.fill <= C.WIDE_FILL_END + 0.06 && b.litOut === 0 && b.lit > 0,
    `fill ${b.fill.toFixed(3)} (bound ${lo.toFixed(3)} to ${(C.WIDE_FILL_END + 0.06).toFixed(3)}); lit ${b.lit}, out of frame ${b.litOut}`);
  await key(page, 'Escape');
  await settleHome(page);
}

// ── refused ──
async function refused(page) {
  const tryStart = () => page.evaluate(() => {
    const before = JSON.stringify({ sel: window._store.getState().selectedNode && window._store.getState().selectedNode.index, story: window._store.getState().storyActive, tm: window._store.getState().tmPhase });
    const r = window.__vmMinute.getState().start();
    const after = JSON.stringify({ sel: window._store.getState().selectedNode && window._store.getState().selectedNode.index, story: window._store.getState().storyActive, tm: window._store.getState().tmPhase });
    const btn = [...document.querySelectorAll('button')].some((x) => x.textContent.includes('Play one minute') && x.offsetParent !== null);
    return { r, active: window.__vmMinute.getState().active, same: before === after, btn };
  });
  await settleHome(page);
  await page.evaluate(() => window.__story.start('killers'));
  await page.waitForFunction('window._store.getState().supernovaPhase === "charge"', { timeout: 20000, polling: 10 });
  const a = await tryStart();
  check('refused: start() during a story reveal', a.r === false && !a.active && a.same && !a.btn, JSON.stringify(a));
  await key(page, 'Escape');
  await settleHome(page);
  const ok = await clickButton(page, 'Play 1990 to 2024');
  if (!ok) { check('refused: the "Play 1990 to 2024" button is on home', false); return; }
  await page.waitForFunction('window._store.getState().tmPhase === "tour"', { timeout: 10000, polling: 20 });
  await wait(1500);
  const b = await tryStart();
  check('refused: start() during the tour', b.r === false && !b.active && b.same && !b.btn, JSON.stringify(b));
  await page.evaluate(() => window._store.getState().stopTimeMachine());
  await page.waitForFunction('window._store.getState().tmPhase === "idle" && (!window.__scene.tm || (!window.__scene.tm.active && !window.__scene.tm.exit))', { timeout: 20000, polling: 100 });
  await settleHome(page);
}

// ── reduced ──
// Five held frames (home, A, B, wide, home) joined by dips: over windows of
// real playback, the camera never moves inside a hold, each place change is a
// single jump made while the dip is 0.9 or more, and the poses seen are the
// plan's own (as many distinct ones as the plan has).
async function reducedCheck() {
  const page = await openHome({ reduced: true });
  const base = page.__base;
  const vm = await page.evaluate(() => window.__vm);
  const M = vm.MINUTE, P = vm.PLACES;
  const from = await page.evaluate(() => { const p = window.__scene.camera.position; return [p.x, p.y, p.z]; });
  if (!(await startMinute(page))) { check('reduced: the "Play one minute" button is on home', false); return; }
  const fromPose = await page.evaluate(() => { const p = window.__scene.camera.position; return [p.x, p.y, p.z]; });
  // The plan is built on the engine's first frame after the press.
  await page.waitForFunction('window.__minute.state().plan', { timeout: 5000, polling: 16 });
  const plan = await page.evaluate(() => window.__minute.state().plan);
  const expected = [fromPose, plan.a.pos, plan.b.pos, plan.wide.pos, plan.rest];
  const near = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) < 1;
  const distinct = (list) => { const o = []; for (const p of list) if (!o.some((q) => near(p, q))) o.push(p); return o; };
  const expDistinct = distinct(expected);
  const windowRun = (t0, t1) => page.evaluate(async (t0, t1) => {
    await window.__minute.seek(t0, 4);
    window.__minute.resume();
    return new Promise((res) => {
      const cam = window.__scene.camera, sc = window.__scene;
      const out = { frames: 0, moves: [], poses: [], dips: [] };
      let prev = null;
      const tick = () => {
        const s = window.__minute.state();
        const p = [cam.position.x, cam.position.y, cam.position.z];
        const dip = sc.filmDip ? sc.filmDip.a : 0;
        if (prev && Math.hypot(p[0] - prev[0], p[1] - prev[1], p[2] - prev[2]) > 0.5) out.moves.push({ k: out.frames, t: s.t, dip });
        out.poses.push(p);
        out.dips.push(dip);
        prev = p; out.frames++;
        if (s.t == null || s.t >= t1 || !window.__vmMinute.getState().active) { res(out); return; }
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
  }, t0, t1);
  const bounds = [0, ...P, M.END];
  const seen = [];
  const holdBad = [], jumpBad = [], jumps = [];
  // Inside each hold (a second of it, clear of the dips on either side), no motion.
  for (let k = 0; k < bounds.length - 1; k++) {
    const a = bounds[k] + 0.4, z = Math.min(bounds[k + 1] - 0.4, a + 1);
    const r = await windowRun(a, z);
    seen.push(...r.poses);
    if (r.moves.length) holdBad.push(`${a.toFixed(1)} to ${z.toFixed(1)} s: ${r.moves.length} moving frames`);
  }
  // Across each place change: exactly one jump, inside the dip.
  for (const c of P) {
    const r = await windowRun(c - 0.8, c + 0.8);
    seen.push(...r.poses);
    // The jump lands on the dip's darkest frame (within one frame of the
    // window's peak, which a 60 Hz frame puts at 0.88 or more) and the sheet
    // is at 0.8 or more there.
    const peak = Math.max(0, ...r.dips);
    const peakK = r.dips.indexOf(peak);
    const m = r.moves[0];
    const okJ = r.moves.length === 1 && m.dip >= 0.8 && Math.abs(m.k - peakK) <= 1;
    jumps.push(`${c} s: dip ${m ? m.dip.toFixed(2) : '-'} at the jump, peak ${peak.toFixed(2)}`);
    if (!okJ) jumpBad.push(`${c} s: ${r.moves.length} moves${r.moves.length ? ` (dip ${r.moves.map((x) => x.dip.toFixed(2)).join(', ')}, peak ${peak.toFixed(2)} ${m ? Math.abs(m.k - peakK) : '-'} frames away)` : ''}`);
  }
  check('reduced: no motion inside any of the held frames', !holdBad.length, holdBad.join('; ') || `${bounds.length - 1} holds, still`);
  check('reduced: each place change is one jump on the dip\'s darkest frame (0.8 or more)', !jumpBad.length, jumpBad.join('; ') || jumps.join('; '));
  const seenD = distinct(seen);
  const unknown = seenD.filter((p) => !expDistinct.some((q) => near(p, q)));
  check(`reduced: the poses seen are the plan's ${expDistinct.length} (home, A, B, wide, home)`, seenD.length === expDistinct.length && !unknown.length,
    `${seenD.length} distinct poses seen, ${unknown.length} not in the plan; the plan has ${expDistinct.length} distinct of 5 (home before the press ${near(from, fromPose) ? 'held' : 'moved'})`);
  if (await page.evaluate(() => window.__vmMinute.getState().active)) await key(page, 'Escape');
  await settleHome(page);
  if (await startMinute(page)) {
    await page.evaluate((t) => window.__minute.seek(t, 6), (P[1] + P[2]) / 2);
    await key(page, 'Escape');
    const w = await waitRest(page, base, {});
    check('reduced: Escape, then everything at rest', w.ok, w.ok ? `${w.ms} ms` : w.bad.join('; '));
  }
}

// ── phone ──
async function phone(page) {
  const r = await page.evaluate(() => ({ tier: window.__vm.tier, composer: !!window.__scene.composer, open: window.__vm.caps[0].data }));
  check('phone: the LOW tier, no composer, the phone open line', r.tier === 'LOW' && !r.composer && /flash is one death/.test(r.open) && !/spark/.test(r.open),
    JSON.stringify(r));
}

let code = 0;
try {
  if (['play', 'bloom', 'exits', 'release', 'shape', 'wide', 'refused'].some(want) || (MOBILE && want('phone'))) {
    const page = await openHome();
    const browser = browsers[browsers.length - 1];
    if (MOBILE && want('phone')) await phone(page);
    if (want('refused')) await refused(page);
    if (want('play')) { await play(page); await settleHome(page); }
    if (want('bloom')) await bloom(page);
    if (want('wide')) await wide(page);
    if (want('release')) await release(page);
    if (want('exits')) await exits(page, browser);
    if (want('shape')) await shape(page);
  }
  if (want('reduced')) await reducedCheck();
  if (errors.length) check('no page errors', false, errors.slice(0, 3).join(' | '));
} catch (e) {
  console.error(`verify-minute: ${e.message}`);
  code = 1;
} finally {
  for (const b of browsers) await b.close();
}
console.log(`${pass} of ${pass + fail} checks passed`);
process.exit(code || (fail ? 1 : 0));
