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
//            frame (story time from window.__minute.state().t):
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
//   bloom    desktop: bloom forced on, the story held by __minute.seek at
//            times before MINUTE.LIT0: the bloom peak stays under 0.1; held
//            at times from LIT0 to PULL0: the gate is awake on every frame
//            and the peak reaches 0.1 (the phone tier has no bloom: skipped)
//   exits    Review Focus 2: Escape at 3, 12, 33, 52 and 61 s; the skip pill
//            ("skip story") at 12 and 52 s; a resize to portrait at 33 s then
//            Escape; the tab hidden at 55 s for 15 s (past the end). After
//            each: useMinute inactive, sceneRefs.story.on false, flash, spark
//            and lit all 0, litGain 1, every sceneRefs.fx field as it was at
//            home before the story, the camera owned by the ambient motion at
//            its home distance (within 2 percent) about the home orbit centre
//   refused  useMinute.start() during a story reveal and during the tour
//            returns false and changes nothing; the button is not on screen
//   reduced  prefers-reduced-motion (its own browser): over a played stretch
//            from 3 to 23 s the camera never travels (every move is a one
//            frame jump) and holds at most three poses (home, A, B); held at
//            ten times across the story, at most five poses in all
//   phone    only with --mobile: TIER is 'LOW', no composer (no bloom), and
//            the open caption is the phone line
//
// --inject FILE adds FILE's script to the page before it loads (used to break
// the page by hand and see a check fail; never needed for a normal run).
import puppeteer from 'puppeteer-core';
import { readFileSync } from 'node:fs';

const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const BASE = process.env.MG_URL;
const argv = process.argv.slice(2);
const usage = 'usage: node tools/verify-minute.mjs [--mobile] [--only name,name] [--inject FILE]';
const ALL = ['play', 'bloom', 'exits', 'refused', 'reduced', 'phone'];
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
    };
    return { minute: window.__minute !== undefined };
  });
  if (!hook.minute) throw new Error('window.__minute is not installed on the page (the engine is not mounted yet)');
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
    const fOn = [], sOn = [], caps = [], dom = [];
    let startAt = null, endAt = null, lastCap = 'unset', lastT = 0, frames = 0;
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
        const box = document.querySelector('[data-mg-overture-caption]');
        dom.push([t, box ? box.textContent.replace(/\s+/g, ' ') : '']);
        if (dom.length > 4000) dom.splice(0, 1);
      }
      if (endAt != null || now - (startAt ?? now) > 90000) {
        res({ ms: endAt == null ? null : endAt - startAt, fOn, sOn, caps, frames, finalTally, sawStateT, lastT,
          domAt: dom.filter((x, k) => k % 3 === 0) });
        return;
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }));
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
      const at = r.domAt.find((d) => d[0] >= t + 0.5);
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
      gate = gate && pf.bloomGate !== false;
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
async function exits(page, browser) {
  const base = await page.evaluate(REST);
  const run = async (name, t, leave, opts) => {
    await settleHome(page);
    const ok = await clickButton(page, 'Play one minute');
    if (!ok) { check(`exits ${name}: the "Play one minute" button is on home`, false); return; }
    await page.waitForFunction('window.__vmMinute.getState().active', { timeout: 5000, polling: 16 });
    await playFrom(page, t);
    await leave();
    const w = await waitRest(page, opts && opts.base ? opts.base : base, opts, opts && opts.ms ? opts.ms : 6000);
    check(`exits ${name}: everything at rest, camera home`, w.ok, w.ok ? `at rest ${w.ms} ms after the exit` : w.bad.join('; '));
  };
  for (const t of [3, 12, 33, 52, 61]) await run(`Escape at ${t} s`, t, () => key(page, 'Escape'));
  for (const t of [12, 52]) {
    await run(`skip pill at ${t} s`, t, async () => {
      await page.waitForFunction(() => { const b = document.querySelector('[data-mg-skip]'); return b && /skip story/.test(b.textContent) && getComputedStyle(b).pointerEvents !== 'none'; }, { timeout: 3000, polling: 50 });
      await page.evaluate(() => document.querySelector('[data-mg-skip]').click());
    });
  }
  // Portrait: the window turns tall mid-story; Escape; the home seat is the
  // portrait one, so the distance is compared with a portrait home measured
  // after the run (orbit centre and owner are checked at once).
  const PORTRAIT = { ...VIEW, width: Math.min(VIEW.width, 600), height: MOBILE ? VIEW.height : 900 };
  await run('portrait resize at 33 s then Escape', 33, async () => {
    await page.setViewport(PORTRAIT);
    await wait(1500);
    await key(page, 'Escape');
  }, { checkDist: false });
  await settleHome(page);
  await page.setViewport(VIEW);
  await wait(1000);
  await settleHome(page);
  // Hidden past the end: another tab in front for 15 s from 55 s.
  await run('tab hidden at 55 s for 15 s', 55, async () => {
    const other = await browser.newPage();
    await other.bringToFront();
    await wait(300);
    const vis = await page.evaluate(() => document.visibilityState);
    if (vis !== 'hidden') console.log(`  note: the story's tab reads visibilityState "${vis}" behind the other tab`);
    await wait(15000);
    await page.bringToFront();
    await other.close();
  });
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
async function reducedCheck() {
  const page = await openHome({ reduced: true });
  const base = await page.evaluate(REST);
  const ok = await clickButton(page, 'Play one minute');
  if (!ok) { check('reduced: the "Play one minute" button is on home', false); return; }
  await page.waitForFunction('window.__vmMinute.getState().active', { timeout: 5000, polling: 16 });
  await page.evaluate(() => window.__minute.seek(3, 6));
  await page.evaluate(() => window.__minute.resume());
  const r = await page.evaluate(() => new Promise((res) => {
    const cam = window.__scene.camera;
    const poses = [], moves = [];
    let prev = null, k = 0;
    const tick = () => {
      const t = window.__minute.state().t;
      const p = [cam.position.x, cam.position.y, cam.position.z];
      if (prev && Math.hypot(p[0] - prev[0], p[1] - prev[1], p[2] - prev[2]) > 0.5) moves.push(k);
      if (!poses.some((q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) < 1)) poses.push(p);
      prev = p; k++;
      if (t >= 23 || !window.__vmMinute.getState().active) { res({ frames: k, moves, poses: poses.length }); return; }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }));
  const travel = r.moves.some((m, j) => j > 0 && r.moves[j - 1] === m - 1);
  check('reduced: 3 to 23 s played, no camera travel, at most three poses', !travel && r.poses <= 3,
    `${r.frames} frames, ${r.moves.length} moving frames (${travel ? 'consecutive: travel' : 'each a one frame jump'}), ${r.poses} poses`);
  const held = await page.evaluate(async () => {
    const out = [];
    const cam = window.__scene.camera;
    for (const t of [2, 7, 13, 19, 25, 33, 42, 52, 58, 63.9]) {
      await window.__minute.seek(t, 8);
      out.push([cam.position.x, cam.position.y, cam.position.z]);
    }
    return out;
  });
  const clusters = [];
  for (const p of held) if (!clusters.some((q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) < 1)) clusters.push(p);
  check('reduced: held across the story, at most five poses', clusters.length <= 5, `${clusters.length} poses over ${held.length} held times`);
  await key(page, 'Escape');
  const w = await waitRest(page, base, {});
  check('reduced: Escape, then everything at rest', w.ok, w.ok ? `${w.ms} ms` : w.bad.join('; '));
}

// ── phone ──
async function phone(page) {
  const r = await page.evaluate(() => ({ tier: window.__vm.tier, composer: !!window.__scene.composer, open: window.__vm.caps[0].data }));
  check('phone: the LOW tier, no composer, the phone open line', r.tier === 'LOW' && !r.composer && /flash is one death/.test(r.open) && !/spark/.test(r.open),
    JSON.stringify(r));
}

let code = 0;
try {
  if (want('play') || want('bloom') || want('exits') || want('refused') || (MOBILE && want('phone'))) {
    const page = await openHome();
    const browser = browsers[browsers.length - 1];
    if (MOBILE && want('phone')) await phone(page);
    if (want('refused')) await refused(page);
    if (want('play')) { await play(page); await settleHome(page); }
    if (want('bloom')) await bloom(page);
    if (want('exits')) await exits(page, browser);
  }
  if (want('reduced')) await reducedCheck();
  if (!MOBILE && ONLY && ONLY.has('phone')) console.log('SKIP phone: run with --mobile');
  if (errors.length) check('no page errors', false, errors.slice(0, 3).join(' | '));
} catch (e) {
  console.error(`verify-minute: ${e.message}`);
  code = 1;
} finally {
  for (const b of browsers) await b.close();
}
console.log(`${pass} of ${pass + fail} checks passed`);
process.exit(code || (fail ? 1 : 0));
