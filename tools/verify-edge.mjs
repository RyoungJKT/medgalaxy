// tools/verify-edge.mjs
// Checks for the story "To the edge" (plan 6): a flight from the most studied
// disease at the centre of the map to the least studied at its rim, four stops
// each named with a plain description, then a look back at the whole map.
//
//   node tools/with-server.mjs --port 5345 -- tools/verify-edge.mjs [--mobile] [--size WxH] [--only name,name] [--inject FILE]
//
// Runs on the dev server, as a returning visitor (home at once). Nothing the
// story shows is typed in here: the expectations come from the page's own
// modules, imported through Vite, over the store's diseases. The stops are
// worked out a second time here by their written rule (rank by research
// papers; the centre; the inner and the outer half's most deadly disease with
// a worldwide death count, the opening film's hero skipped; the last rank);
// only the hero itself is taken from the story's module (edgeStory.js
// filmHero, the disease the film flies to),
// the script and its cues from src/utils/edgeStory.js (edgeTimeline,
// edgeCues), the names and descriptions from src/content/plainWords.js
// (plainName, glossOf), the numbers from the data through the site's own
// formatters (src/utils/captions.js). Each check prints PASS or FAIL with its
// numbers; the last line gives the count. Exit 1 when any fails, 2 on a usage
// error.
//
// Checks (names for --only):
//   stops    window.__minute.state().stops (the stops the engine plays) are the
//            ones the written rule gives, in flight order, with their ranks
//   play     one whole run, sampled every frame (story time from
//            window.__minute.state().t). Home has no "Fly to the edge" button
//            any more: every check here starts the story through
//            window.__minute (seek to 0 with kind 'edge', then resume), the
//            way tools/verify-edge2.mjs starts v2:
//              length    start to end (useMinute.active true to false) is the
//                        story's end (state().end, and edgeTimeline's T.end
//                        recomputed here) within 0.2 s; state().kind is
//                        'edge' all through
//              captions  the captions in order, each the strings edgeCues
//                        gives, each within 0.25 s of its cue, each one's
//                        last two lines (all the box draws) in the caption box
//              numbers   every number in a stop's caption (lines and small
//                        line) is one the data gives for that stop: its
//                        research papers, its rank, the number of diseases,
//                        its deaths, the year of its source; each stop's
//                        caption names it (plainName) and its research papers;
//                        the other captions hold no number
//              sizes     the spheres keep their research-paper sizes until the
//                        look back (fx.morphOverride at most 0.02), take their
//                        deaths sizes inside it (from T.morph0, whole before
//                        the flight home) and go back only on the flight home
//   names    held by __minute.seek at moments of every shot: at each stop (three
//            moments in its hold) the stop is the subject (state().labels),
//            its name (plainName) and its description (glossOf) are on screen
//            and visible (the opacity of the name, of the layer and of every
//            element above them, multiplied, 0.5 or more) beside its sphere (the name's box within max(40 px, a quarter of
//            the sphere's drawn radius) of the sphere's disc), inside the
//            frame, not meeting the caption block; at the look back (four
//            moments) the four stops' names are pinned and on screen, except,
//            in the deaths sizes, a stop that has no sphere there (no death
//            figure: lookState's hasSphere); at every moment sampled (the opening, every flight, the
//            flight home too) no name's box meets the caption block
//   exits    in the middle of every shot (the opening turn, each flight, each
//            hold, the flight out, the look back, the flight home), five ways
//            out, each ending at home at rest (useMinute inactive, its kind
//            null, sceneRefs.story.on false, every channel 0, every
//            sceneRefs.fx field as at first home, no story names, the camera
//            the ambient motion's at its home distance within 2 percent about
//            the home orbit centre):
//              Escape
//              Space    pressed until the story ends: each press lands on the
//                       next act (state().act and its time, T.acts), the
//                       press after the last act ends it
//              chip     a story chip (window.__story.start) takes over at
//                       once (the edge inactive, its kind null, story.on
//                       false, no story names) and plays; Escape ends it
//              tour     the Time Machine tour takes over at once the same
//                       way; stopped, it ends
//              minute   useMinute.start('minute') is refused (returns false,
//                       the edge plays on, the "Play one minute" button is
//                       not on screen); then Escape
//   reduced  prefers-reduced-motion (its own browser), in windows of real
//            playback: no motion inside any held frame (each hold played
//            whole, from just after its dip to just before the next, in
//            windows of at most 1 s: the camera, or the camera less the drift
//            of the sphere a stop's hold rides, moves less than 0.5 over all
//            of it); each place change (the
//            times of the plan's held frames: each stop's seat, the look
//            back, home) is one jump on the dip's darkest frame (within one
//            frame of its peak, the sheet at 0.8 or more); the distinct poses
//            seen are exactly the plan's (the press, each stop, the look back,
//            home); Escape, then rest
//   phone    only with --mobile (exit 2 without it): TIER is 'LOW', no
//            composer (no bloom), and the script has captions (play, run with
//            --mobile, checks the phone shows exactly them)
//   home     the home band has exactly one filled button
//            (.home-band-primary[data-mg-start]), minute ("Play one minute"),
//            on screen inside the frame and not clipped (its content fits its
//            box); home has no [data-mg-start="edge"] (nor "edge2"); the six
//            story chips ([data-mg-start="story:<id>"]: researched, killers,
//            forgotten, silent, richpoor, mismatch) are all there and on
//            screen, inside the frame, none meeting the filled button or
//            another chip; and neither the button nor a story chip meets the
//            hint chips ([data-hint-chips], each chip) or the legend
//            ([data-legend])
//
// The rest every exit is compared with is taken once, at first home, before
// any check runs.
//
// --inject FILE adds FILE's script to the page before it loads (used to break
// the page by hand and see a check fail; never needed for a normal run).
import puppeteer from 'puppeteer-core';
import { readFileSync } from 'node:fs';

const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const BASE = process.env.MG_URL;
const argv = process.argv.slice(2);
const usage = 'usage: node tools/verify-edge.mjs [--mobile] [--size WxH] [--only name,name] [--inject FILE]';
const ALL = ['stops', 'play', 'names', 'exits', 'reduced', 'phone', 'home'];
let ONLY = null, INJECT = null, SIZE = null;
for (let i = 0; i < argv.length; i++) {
  if (argv[i] === '--mobile') continue;
  if (argv[i] === '--size' && argv[i + 1]) {
    const m = /^(\d+)x(\d+)$/.exec(argv[++i]);
    if (!m) { console.error(`bad --size\n${usage}`); process.exit(2); }
    SIZE = { width: +m[1], height: +m[2] };
    continue;
  }
  if (argv[i] === '--only' && argv[i + 1]) {
    ONLY = new Set(argv[++i].split(',').map((s) => s.trim()).filter(Boolean));
    for (const n of ONLY) if (!ALL.includes(n)) { console.error(`unknown check: ${n}\n${usage}\nchecks: ${ALL.join(', ')}`); process.exit(2); }
    continue;
  }
  if (argv[i] === '--inject' && argv[i + 1]) { INJECT = readFileSync(argv[++i], 'utf8'); continue; }
  console.error(`unknown option: ${argv[i]}\n${usage}`); process.exit(2);
}
if (ONLY && !ONLY.size) { console.error(`--only names no check\n${usage}\nchecks: ${ALL.join(', ')}`); process.exit(2); }
if (ONLY && ONLY.has('phone') && !argv.includes('--mobile')) { console.error(`the phone check runs only with --mobile\n${usage}`); process.exit(2); }
if (!BASE) { console.error('verify-edge: run through tools/with-server.mjs (MG_URL is not set)'); process.exit(2); }
const MOBILE = argv.includes('--mobile');
const want = (k) => !ONLY || ONLY.has(k);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const VIEW = MOBILE
  ? { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true }
  : { width: SIZE ? SIZE.width : 1440, height: SIZE ? SIZE.height : 900, deviceScaleFactor: 1 };
const SEEN_KEY = (/FILM_SEEN_KEY\s*=\s*'([^']+)'/.exec(readFileSync(new URL('../src/utils/filmSeen.js', import.meta.url), 'utf8')) || [])[1];
if (!SEEN_KEY) { console.error('verify-edge: FILM_SEEN_KEY not found in src/utils/filmSeen.js'); process.exit(2); }

let pass = 0, fail = 0;
const check = (name, ok, detail) => {
  if (ok) pass++; else fail++;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? `  ${detail}` : ''}`);
};
const errors = [];
const browsers = [];

// A page at home, with the expectations computed in it (window.__ve).
async function openHome({ reduced = false } = {}) {
  const br = await puppeteer.launch({
    executablePath: CHROME, headless: 'new',
    // Above every in-page wait of this script (the play's own guard is the
    // story's length plus 30 s), so a check prints its own FAIL first.
    protocolTimeout: 600000,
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
    const es = await import('/src/utils/edgeStory.js');
    const ms = await import('/src/utils/minuteStory.js');
    const mst = await import('/src/minuteStore.js');
    const ls = await import('/src/utils/lookState.js');
    const tiers = await import('/src/utils/tiers.js');
    const pw = await import('/src/content/plainWords.js');
    const cf = await import('/src/utils/captions.js');
    const D = window._store.getState().diseases;
    const n = D.length;
    // The stops by their written rule, worked out here a second time.
    const order = D.map((d, i) => i).sort((a, b) => D[b].papers - D[a].papers || a - b);
    const rankOf = new Map(order.map((i, k) => [i, k + 1]));
    const isGlobal = (i) => ls.ringGroup(D[i]) === ls.GROUP.GLOBAL;
    // The film's hero is the one input taken from the story's module: the
    // disease the opening film flies to (filmHero: its fixed id, the
    // largest worldwide death count only when that id is missing). The
    // ranking, the halves and the skip rule are worked out here.
    const hero = es.filmHero(D, window._store.getState().idMap);
    const half = Math.floor(n / 2);
    const first = order[0], last = n > 1 ? order[n - 1] : -1;
    const most = (from, to, skip) => {
      let best = -1;
      for (let k = from; k < to; k++) {
        const i = order[k];
        if (skip.includes(i) || !isGlobal(i)) continue;
        if (best < 0 || D[i].mortality > D[best].mortality) best = i;
      }
      return best;
    };
    const inner = most(0, half, [first, hero, last]);
    const outer = most(half, n, [first, inner, last]);
    const ruleStops = [{ i: first, rank: 1, role: 'centre' }];
    if (inner >= 0) ruleStops.push({ i: inner, rank: rankOf.get(inner), role: 'inner' });
    if (outer >= 0) ruleStops.push({ i: outer, rank: rankOf.get(outer), role: 'outer' });
    if (last >= 0) ruleStops.push({ i: last, rank: n, role: 'edge' });
    // The script, from the story's own module over the rule's stops.
    const { captions, T } = es.edgeTimeline(D, ruleStops);
    const cues = es.edgeCues(captions, T.end).filter((c) => c.id === 'caption');
    // The numbers each stop's caption may hold, from the data.
    const nums = (s) => (String(s).match(/\d[\d,.]*/g) || []).map((x) => x.replace(/[.,]+$/, ''));
    const allowed = {};
    for (const s of ruleStops) {
      const d = D[s.i];
      allowed[s.role] = [...new Set([
        ...nums(cf.fmtFull(d.papers)), String(s.rank), String(n),
        ...(Number.isFinite(d.mortality) && d.mortality > 0 ? [...nums(cf.fmtWord(d.mortality)), ...nums(cf.fmtFull(d.mortality))] : []),
        ...nums(pw.plainSource(d)),
      ])];
    }
    window.__veMinute = mst.useMinute;
    window.__ve = {
      tier: tiers.TIER, low: tiers.TIER === 'LOW', n,
      ruleStops, captions, cues, T, allowed, hero,
      // Whether a stop keeps a sphere in the deaths sizes: the site's rule
      // (lookState hasSphere: a death figure, worldwide or not).
      deathsSphere: ruleStops.map((s) => ls.hasSphere(ls.ringGroup(D[s.i]))),
      stopPapers: Object.fromEntries(ruleStops.map((s) => [s.role, cf.fmtFull(D[s.i].papers)])),
      names: D.map((d) => pw.plainName(d)),
      glosses: D.map((d) => pw.glossOf(d)),
    };
    return { minute: window.__minute !== undefined };
  });
  if (!hook.minute) throw new Error('window.__minute is not installed on the page (the engine is not mounted yet)');
  page.__base = await page.evaluate(REST);
  return page;
}

async function settleHome(page) {
  await page.waitForFunction(`(() => {
    const s = window._store.getState();
    if (s.tmPhase !== 'idle' || s.storyActive || (window.__veMinute && window.__veMinute.getState().active)) return false;
    if (window.__scene.tm && (window.__scene.tm.active || window.__scene.tm.exit)) return false;
    const sc = window.__scene;
    const p = sc.camera.position, t = sc.controls ? sc.controls.target : { x: 0, y: 0, z: 0 };
    const r = Math.hypot(p.x - t.x, p.y - t.y, p.z - t.z);
    const prev = window.__veCamPrev;
    window.__veCamPrev = r;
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
  const m = window.__veMinute.getState();
  return {
    active: !!m.active, kind: m.kind, on: !!st.on, labels: sc.storyLabels == null ? null : 'set',
    flash: nz(st.flash), spark: nz(st.spark), lit: nz(st.lit), litGain: st.litGain,
    fx, owner: sc.cameraOwner, dist: Math.hypot(p.x - t.x, p.y - t.y, p.z - t.z), target: [t.x, t.y, t.z],
  };
})()`;
const sameFx = (a, b) => Object.keys(a).every((k) => (a[k] == null && b[k] == null)
  || (typeof a[k] === 'number' && typeof b[k] === 'number' && Math.abs(a[k] - b[k]) < 1e-3) || a[k] === b[k]);
function restProblems(now, base, { checkDist = true } = {}) {
  const bad = [];
  if (now.active) bad.push('useMinute active');
  if (now.kind != null) bad.push(`kind ${now.kind}`);
  if (now.on) bad.push('story.on');
  if (now.labels != null) bad.push('story names still set');
  if (now.flash || now.spark || now.lit) bad.push(`non-zero flash ${now.flash} spark ${now.spark} lit ${now.lit}`);
  if (now.litGain != null && now.litGain !== 1) bad.push(`litGain ${now.litGain}`);
  if (!sameFx(now.fx, base.fx)) bad.push(`fx ${JSON.stringify(now.fx)} (home ${JSON.stringify(base.fx)})`);
  if (now.owner !== 'ambient') bad.push(`camera owner ${now.owner}`);
  if (Math.hypot(...now.target.map((v, i) => v - base.target[i])) > 1) bad.push(`orbit centre ${now.target.map((v) => v.toFixed(1))}`);
  if (checkDist && Math.abs(now.dist / base.dist - 1) > 0.02) bad.push(`distance ${now.dist.toFixed(0)} (home ${base.dist.toFixed(0)})`);
  return bad;
}
async function waitRest(page, base, opts = {}, ms = 8000) {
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
// "Fly to the edge" has no home button any more: it starts through
// window.__minute (seek to 0 with kind 'edge', then play on), as
// tools/verify-edge2.mjs starts v2. False when the hook refused (another
// story kind is playing).
function pressEdge(page) {
  return page.evaluate(() => window.__minute.seek(0, 1, 'edge').then((ok) => { if (ok) window.__minute.resume(); return ok; }));
}
async function startEdge(page) {
  if (!(await pressEdge(page))) return false;
  await page.waitForFunction('window.__veMinute.getState().active && window.__veMinute.getState().kind === "edge"', { timeout: 5000, polling: 16 });
  return true;
}
// Playing from t: held at t - 0.6 s, then released, so the exit meets the
// story in playback.
async function playFrom(page, t) {
  await page.evaluate((x) => window.__minute.seek(x, 6, 'edge'), Math.max(0, t - 0.6));
  await page.evaluate(() => window.__minute.resume());
  await page.waitForFunction((x) => window.__minute.state().t >= x, { timeout: 5000, polling: 16 }, t);
}

// ── stops ──
async function stops(page) {
  const ve = await page.evaluate(() => window.__ve);
  await settleHome(page);
  if (!(await startEdge(page))) { check('stops: "Fly to the edge" started through window.__minute', false); return; }
  await page.waitForFunction('window.__minute.state().stops', { timeout: 5000, polling: 16 });
  const st = await page.evaluate(() => window.__minute.state().stops);
  const same = JSON.stringify(st.map((s) => [s.i, s.rank, s.role])) === JSON.stringify(ve.ruleStops.map((s) => [s.i, s.rank, s.role]));
  check('stops: the engine plays the stops the written rule gives, in flight order', same,
    `engine: ${st.map((s) => `${s.role} ${ve.names[s.i]} (rank ${s.rank})`).join(', ')}; rule: ${ve.ruleStops.map((s) => `${s.role} ${ve.names[s.i]} (rank ${s.rank})`).join(', ')}; the film's hero ${ve.names[ve.hero]} skipped`);
  await key(page, 'Escape');
  await settleHome(page);
}

// ── play ──
async function play(page) {
  const ve = await page.evaluate(() => window.__ve);
  await settleHome(page);
  if (!(await pressEdge(page))) { check('play: "Fly to the edge" started through window.__minute', false, 'window.__minute.seek returned false'); return; }
  const guardS = ve.T.end + 30;
  const r = await page.evaluate((guardS) => new Promise((res) => {
    const sc = window.__scene, M = window.__veMinute;
    const caps = [], dom = [], morph = [];
    let startAt = null, endAt = null, lastCap = 'unset', lastDom = null, lastMorph = 'unset', frames = 0, end = null;
    let kindBad = null, sawT = true;
    const t00 = performance.now();
    const tick = () => {
      const now = performance.now();
      const m = M.getState();
      if (m.active && startAt == null) startAt = now;
      if (startAt != null && !m.active && endAt == null) endAt = now;
      if (startAt != null && endAt == null) {
        frames++;
        let s = null;
        try { s = window.__minute.state(); } catch (e) { s = null; }
        let t = s && Number.isFinite(s.t) ? s.t : null;
        if (t == null) { sawT = false; t = (now - startAt) / 1000; }
        if (s && end == null && Number.isFinite(s.end)) end = s.end;
        if ((m.kind !== 'edge' || (s && s.kind !== 'edge')) && !kindBad) kindBad = `kind ${m.kind} / state ${s && s.kind} at ${t.toFixed(2)} s`;
        const cj = JSON.stringify(m.caption ? { lines: m.caption.lines, data: m.caption.data ?? null } : null);
        if (cj !== lastCap) { lastCap = cj; caps.push([t, cj]); }
        const box = document.querySelector('[data-mg-overture-caption]');
        const bt = box ? box.textContent.replace(/\s+/g, ' ') : '';
        if (bt !== lastDom) { lastDom = bt; dom.push([t, bt]); }
        const mo = sc.fx.morphOverride;
        const mv = mo == null ? null : Math.round(mo * 100) / 100;
        if (mv !== lastMorph) { lastMorph = mv; morph.push([t, mv]); }
      }
      // Never started within 10 s, or still running 30 s past its end: the
      // check's own FAIL (the browser's protocol timeout is set well above).
      const stuck = startAt == null ? now - t00 > 10000 : now - startAt > guardS * 1000;
      if (endAt != null || stuck) {
        res({ ms: endAt == null ? null : endAt - startAt, started: startAt != null, caps, dom, morph, frames, end, kindBad, sawT });
        return;
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }), guardS);
  if (!r.started) { check('play: the story started after the start', false, 'useMinute.active never went true within 10 s'); return; }
  const T = ve.T;
  check('play length: start to end is the story\'s end within 0.2 s, and the story is "edge" all through',
    r.ms != null && Math.abs(r.ms / 1000 - T.end) <= 0.2 && r.end != null && Math.abs(r.end - T.end) < 1e-6 && !r.kindBad && r.sawT,
    `${r.ms == null ? 'never ended' : `${(r.ms / 1000).toFixed(3)} s`} (T.end ${T.end.toFixed(3)} recomputed, state().end ${r.end == null ? '-' : r.end.toFixed(3)}); ${r.frames} frames; ${r.kindBad || 'kind edge throughout'}; story time ${r.sawT ? 'from __minute.state().t' : 'MISSING: __minute.state().t was not a number on some frame (the page clock stood in)'}`);

  // Captions: the expected cue sequence (consecutive equal captions merged).
  const exp = [];
  for (const c of ve.cues) {
    const cj = JSON.stringify(c.caption ? { lines: c.caption.lines, data: c.caption.data ?? null } : null);
    if (!exp.length || exp[exp.length - 1][1] !== cj) exp.push([c.t, cj]);
  }
  const got = r.caps.filter((c, k) => !(k === 0 && c[1] === 'null'));
  // Only the one clear at the story's end may follow the last expected
  // caption; any other state beyond it stays in and fails the count.
  const gotCut = got.length === exp.length + 1 && got[got.length - 1][1] === 'null' ? got.slice(0, -1) : got;
  let capBad = null;
  if (!exp.length || !gotCut.length) capBad = `${exp.length} captions expected, ${gotCut.length} seen`;
  else if (gotCut.length !== exp.length) capBad = `${gotCut.length} caption changes, expected ${exp.length}`;
  else for (let k = 0; k < exp.length; k++) {
    if (gotCut[k][1] !== exp[k][1]) { capBad = `#${k + 1} reads ${gotCut[k][1]}, expected ${exp[k][1]}`; break; }
    if (Math.abs(gotCut[k][0] - exp[k][0]) > 0.25) { capBad = `#${k + 1} at ${gotCut[k][0].toFixed(2)} s, cue ${exp[k][0]} s`; break; }
  }
  if (!capBad) {
    for (const [t, cj] of exp) {
      const c = JSON.parse(cj);
      if (!c) continue;
      let at = null;
      for (const d of r.dom) if (d[0] <= t + 0.5) at = d;
      const text = at ? at[1].replace(/ /g, ' ') : '';
      // The box draws the last two lines of a caption (OvertureCaption).
      const miss = c.lines.slice(-2).find((l) => !text.includes(l.replace(/ /g, ' ')));
      if (miss) { capBad = `caption box at ${(t + 0.5).toFixed(1)} s lacks "${miss}" (box: "${text.slice(0, 120)}")`; break; }
    }
  }
  const firstLine = exp.find((e) => e[1] !== 'null');
  check('play captions: in order, the strings of edgeCues, on their cues, in the box', !capBad,
    capBad || `${exp.length} caption states; first "${firstLine ? JSON.parse(firstLine[1]).lines[0] : ''}"`);

  // Numbers: every number in a stop's caption comes from that stop's data.
  const numsOf = (s) => (String(s).match(/\d[\d,.]*/g) || []).map((x) => x.replace(/[.,]+$/, ''));
  const numBad = [];
  const roleById = Object.fromEntries(ve.ruleStops.map((s) => [s.role, s]));
  for (const c of ve.captions) {
    const words = [...c.lines, c.data || '', c.swap ? c.swap.data || '' : ''].join(' ');
    const stop = roleById[c.id];
    const allowed = stop ? ve.allowed[c.id] : [];
    const stray = numsOf(words).filter((x) => !allowed.includes(x));
    if (stray.length) numBad.push(`${c.id}: ${stray.join(', ')} not from the data`);
    if (stop) {
      if (!words.includes(ve.names[stop.i])) numBad.push(`${c.id}: does not name ${ve.names[stop.i]}`);
      if (!words.includes(ve.stopPapers[c.id])) numBad.push(`${c.id}: does not give its ${ve.stopPapers[c.id]} research papers`);
    }
  }
  const stopCaps = ve.captions.filter((c) => roleById[c.id]).length;
  check('play numbers: every number on screen is the data\'s for its stop, and each stop\'s caption names it and its research papers',
    !numBad.length && stopCaps === ve.ruleStops.length,
    numBad.join('; ') || `${stopCaps} stop captions for ${ve.ruleStops.length} stops; ${ve.captions.length - stopCaps} other captions without a number`);

  // Sizes: papers sizes until the look back, deaths sizes inside it, back
  // only on the flight home.
  const mv = (t) => { let v = null; for (const [a, x] of r.morph) if (a <= t) v = x; return v; };
  const early = r.morph.filter(([t, x]) => t < T.morph0 - 0.05 && x != null && x > 0.02);
  const rise = r.morph.find(([t, x]) => x != null && x > 0.02);
  const full = r.morph.find(([t, x]) => x != null && x >= 0.98);
  const drop = full ? r.morph.find(([t, x]) => t > full[0] && (x == null || x < 0.98)) : null;
  // Back at the research-paper sizes by the end (the last value read while
  // the story ran: null, the visitor's own sizes, or 0.02 at most).
  const atEnd = r.morph.length ? r.morph[r.morph.length - 1][1] : null;
  const okSizes = !early.length && !!rise && rise[0] >= T.lookSeat && rise[0] >= T.morph0 - 0.05
    && !!full && full[0] <= T.pull0 + 0.05 && (!drop || drop[0] >= T.pull0 - 0.05) && (mv(T.pull0 - 0.2) ?? 0) >= 0.98
    && (atEnd == null || atEnd <= 0.02);
  check('play sizes: research-paper sizes until the look back, deaths sizes inside it, back only on the flight home and back by the end', okSizes,
    `look back ${T.lookSeat.toFixed(2)} to ${T.pull0.toFixed(2)} s (morph ${T.morph0.toFixed(2)} to ${T.morph1.toFixed(2)}); ${early.length ? `changed early at ${early[0][0].toFixed(2)} s (${early[0][1]})` : 'unchanged before'}; rise ${rise ? rise[0].toFixed(2) : '-'} s, whole ${full ? full[0].toFixed(2) : '-'} s, back from ${drop ? drop[0].toFixed(2) : '-'} s, ${atEnd == null ? 'the visitor\'s own sizes' : atEnd} at the end`);
}

// ── names ──
const NAMES = `(() => {
  const n = window.__ve.n;
  const layer = [...document.querySelectorAll('div')].find((d) => d.children.length === n && /pointer-events-none/.test(d.className) && /inset-0/.test(d.className));
  const box = (el) => { if (!el) return null; const r = el.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom }; };
  // How visible an element is: the product of the computed opacity of it and
  // every element above it (0 when any is hidden). The layer's chain is read
  // once; a name counts as on screen only when its own chain is 0.5 or more.
  const opOf = (el, stop) => {
    let a = 1;
    for (let e = el; e && e !== stop; e = e.parentElement) {
      const cs = getComputedStyle(e);
      if (cs.visibility === 'hidden' || cs.display === 'none') return 0;
      a *= Number(cs.opacity);
    }
    return a;
  };
  const layerOp = layer ? opOf(layer, null) : 0;
  const out = { layer: !!layer, layerOp, faded: layerOp < 0.5, shown: [] };
  if (layer) {
    for (let i = 0; i < layer.children.length; i++) {
      const el = layer.children[i];
      if (el.style.display === 'none' || Number(el.style.opacity || 1) <= 0) continue;
      const b = box(el);
      if (!(b.r > b.l) || b.r < 0 || b.l > innerWidth || b.b < 0 || b.t > innerHeight) continue;
      const nm = el.children[0] || el;
      const g = el.children[1];
      const op = layerOp * opOf(nm, layer);
      const gop = g ? layerOp * opOf(g, layer) : 0;
      const gloss = g && g.style.display !== 'none' ? g.textContent.trim() : null;
      // Every box drawn counts for the caption overlap; vis and glossVis say
      // whether a reader can see the name and its description.
      out.shown.push({ i, name: nm.textContent.trim(), gloss, box: b, op, vis: op >= 0.5, glossVis: gloss != null && gop >= 0.5 });
    }
  }
  out.caption = box(document.querySelector('[data-mg-overture-caption]'));
  // Each stop's sphere on screen: its centre and its drawn radius in px.
  const sc = window.__scene, s = window._store.getState(), cam = sc.camera;
  cam.updateMatrixWorld();
  const tanH = Math.tan(cam.fov * Math.PI / 360);
  const off = sc.nodeOffset;
  const v = cam.position.clone();
  out.spheres = window.__ve.ruleStops.map(({ i }) => {
    const p = s.curPos[i];
    v.set(p[0], p[1], p[2]);
    if (off && off.length >= n * 3) { v.x += off[i * 3]; v.y += off[i * 3 + 1]; v.z += off[i * 3 + 2]; }
    const dist = v.distanceTo(cam.position);
    v.project(cam);
    const r = sc.nodeRadius ? sc.nodeRadius(i) : 0;
    return { i, x: (v.x * 0.5 + 0.5) * innerWidth, y: (-v.y * 0.5 + 0.5) * innerHeight, front: v.z < 1, r, rpx: r * innerHeight / (2 * dist * tanH) };
  });
  const st = window.__minute.state();
  out.labels = st.labels;
  out.t = st.t;
  out.W = innerWidth; out.H = innerHeight;
  return out;
})()`;
const meets = (a, b) => !!a && !!b && a.l < b.r && b.l < a.r && a.t < b.b && b.t < a.b;
// The gap from a name's box to its sphere's disc (negative: the box reaches
// into the disc).
const gapTo = (b, s) => {
  const dx = Math.max(b.l - s.x, 0, s.x - b.r), dy = Math.max(b.t - s.y, 0, s.y - b.b);
  return Math.hypot(dx, dy) - s.rpx;
};
async function namesAt(page, t) {
  await page.evaluate((x) => window.__minute.seek(x, 6, 'edge'), t);
  // The layer measures the caption once its words have settled.
  await wait(900);
  return page.evaluate(NAMES);
}
async function names(page) {
  const ve = await page.evaluate(() => window.__ve);
  const T = ve.T, S = ve.ruleStops;
  await settleHome(page);
  if (!(await startEdge(page))) { check('names: "Fly to the edge" started through window.__minute', false); return; }
  const r2 = (x) => +x.toFixed(2);
  const capOf = (id) => ve.captions.find((c) => c.id === id);
  const overlapBad = [];
  let sampled = 0;
  const overlap = (name, s) => {
    sampled++;
    for (const x of s.shown) if (meets(x.box, s.caption)) overlapBad.push(`${name} ${s.t} s: "${x.name}"`);
  };
  // The opening and every flight: no name on the caption.
  overlap('the opening', await namesAt(page, r2(Math.min(1, T.open1 / 2))));
  for (let k = 0; k < S.length; k++) overlap(`the flight to stop ${k + 1}`, await namesAt(page, r2((T.legs[k] + T.seats[k]) / 2)));
  // Each stop, three moments in its hold.
  for (let k = 0; k < S.length; k++) {
    const st = S[k];
    const ts = [T.seats[k] + 0.6, (T.seats[k] + T.outs[k]) / 2, T.outs[k] - 0.4].map(r2);
    const bad = [];
    let detail = '';
    for (const t of ts) {
      const s = await namesAt(page, t);
      overlap(`stop ${k + 1}`, s);
      const x = s.shown.find((y) => y.i === st.i);
      const sp = s.spheres[k];
      const subj = s.labels && s.labels.subject === st.i;
      if (!subj) bad.push(`${t} s: subject ${s.labels ? s.labels.subject : 'none'}`);
      if (!x) { bad.push(`${t} s: "${ve.names[st.i]}" not on screen`); continue; }
      if (!x.vis || !x.glossVis) { bad.push(`${t} s: "${ve.names[st.i]}" drawn but not visible (opacity ${x.op.toFixed(2)}, the layer ${s.layerOp.toFixed(2)})`); continue; }
      if (x.name !== ve.names[st.i] || x.gloss !== ve.glosses[st.i]) bad.push(`${t} s: reads "${x.name}" / "${x.gloss}"`);
      const g = gapTo(x.box, sp);
      const room = Math.max(40, sp.rpx / 4);
      if (!(sp.front && g <= room)) bad.push(`${t} s: ${g.toFixed(0)} px from its sphere (room ${room.toFixed(0)})`);
      const inside = x.box.l >= 0 && x.box.t >= 0 && x.box.r <= s.W && x.box.b <= s.H;
      if (!inside) bad.push(`${t} s: box ${JSON.stringify(x.box)} outside the ${s.W}x${s.H} frame`);
      if (meets(x.box, s.caption)) bad.push(`${t} s: meets the caption`);
      if (t === ts[1]) detail = `"${x.name}" / "${x.gloss}" ${g.toFixed(0)} px from a ${sp.rpx.toFixed(0)} px sphere`;
    }
    check(`names stop ${k + 1} (${st.role}, ${ve.names[st.i]}, ${ts.join(', ')} s): the subject, its name and description beside its sphere, in frame, clear of the caption`,
      !bad.length, bad.join('; ') || detail);
  }
  // The look back: the four stops named; in the deaths sizes a stop with no
  // sphere there may go unnamed.
  const deaths = capOf('deaths');
  const lookTs = [T.lookSeat + 0.5, capOf('far') ? (capOf('far').t + capOf('far').end) / 2 : T.lookSeat + 1.5,
    deaths ? (Math.max(T.morph1, deaths.lineTimes[deaths.lineTimes.length - 1]) + deaths.end) / 2 : T.morph1 + 1, T.pull0 - 0.4].map(r2);
  for (const t of lookTs) {
    const s = await namesAt(page, t);
    overlap('the look back', s);
    const inDeaths = t >= T.morph0;
    const missing = [], excused = [];
    S.forEach((st, k) => {
      if (s.shown.some((x) => x.i === st.i && x.vis && x.name === ve.names[st.i])) return;
      if (inDeaths && !ve.deathsSphere[k]) excused.push(`${ve.names[st.i]} (drawn radius ${s.spheres[k].r.toFixed(2)})`);
      else missing.push(ve.names[st.i]);
    });
    const pinsOk = s.labels && S.every((st, k) => s.labels.pinned.includes(st.i) || (inDeaths && !ve.deathsSphere[k]));
    check(`names the look back (${t} s${inDeaths ? ', deaths sizes' : ''}): the stops pinned and named on screen`, !missing.length && pinsOk,
      `${missing.length ? `not visible on screen: ${missing.join(', ')} (the layer's opacity ${s.layerOp.toFixed(2)})` : 'all on screen'}${excused.length ? `; no sphere in the deaths sizes: ${excused.join(', ')}` : ''}; pinned ${s.labels ? JSON.stringify(s.labels.pinned) : 'none'}; ${s.shown.length} names`);
  }
  // The flight home: no names left on the caption either.
  overlap('the flight home', await namesAt(page, r2((T.pull0 + T.pull1) / 2)));
  check('names: no name\'s box meets the caption block at any moment sampled', !overlapBad.length,
    overlapBad.slice(0, 6).join('; ') || `${sampled} moments, none meet`);
  await key(page, 'Escape');
  await settleHome(page);
}

// ── exits ──
function shotsOf(T, n) {
  const out = [['the opening turn', 0, T.open1], ['the flight to stop 1', T.open1, T.seats[0]], ['stop 1', T.seats[0], T.outs[0]]];
  for (let k = 1; k < n; k++) out.push([`the flight to stop ${k + 1}`, T.legs[k], T.seats[k]], [`stop ${k + 1}`, T.seats[k], T.outs[k]]);
  out.push(['the flight out', T.look0, T.lookSeat], ['the look back', T.lookSeat, T.pull0], ['the flight home', T.pull0, T.end]);
  return out.map(([name, a, b]) => ({ name, t: +((a + b) / 2).toFixed(2) }));
}
async function exits(page) {
  const base = page.__base;
  const ve = await page.evaluate(() => window.__ve);
  const T = ve.T;
  const shots = shotsOf(T, ve.ruleStops.length);
  const tookOver = (why) => page.waitForFunction(`(() => {
    const m = window.__veMinute.getState(), s = window._store.getState();
    return !m.active && m.kind == null && !window.__scene.story.on && window.__scene.storyLabels == null && (${why});
  })()`, { timeout: 2000, polling: 16 }).then(() => true, () => false);
  let landMs = null;
  const ways = {
    async Escape() { await key(page, 'Escape'); return null; },
    async Space(t) {
      // The acts still ahead, then the release.
      const ahead = T.acts.filter((a) => a > t + 1e-6);
      const bad = [];
      for (let j = 0; j <= ahead.length; j++) {
        await key(page, ' ');
        if (j === ahead.length) break;
        // A jump past the plan built so far finishes it first (a frame of
        // seat work), so the landing is given up to 4 s.
        let landed = true;
        const w0 = Date.now();
        try {
          // The store's act is written in the same frame as the clock's jump;
          // both are read together.
          await page.waitForFunction((a, n) => { const s = window.__minute.state(); return s.t != null && s.t >= a - 0.05 && window.__veMinute.getState().act === n; }, { timeout: 4000, polling: 16 }, ahead[j], T.acts.indexOf(ahead[j]));
        } catch { landed = false; }
        const ms = Date.now() - w0;
        landMs.push(ms);
        const s = await page.evaluate(() => ({ t: window.__minute.state().t, act: window.__veMinute.getState().act, active: window.__veMinute.getState().active }));
        if (!landed || !s.active || s.t > ahead[j] + 1 || s.act !== T.acts.indexOf(ahead[j])) bad.push(`press ${j + 1}: ${landed ? `landed in ${ms} ms` : 'not landed in 4 s'}, story time ${s.t == null ? '-' : s.t.toFixed(2)}, act ${s.act} (next act ${T.acts.indexOf(ahead[j])} at ${ahead[j].toFixed(2)})`);
        await wait(250);
      }
      let ended = true;
      try { await page.waitForFunction('!window.__veMinute.getState().active', { timeout: 1500, polling: 16 }); } catch { ended = false; }
      if (!ended) bad.push(`still playing after ${ahead.length + 1} presses`);
      return bad.length ? `FAIL: ${bad.join('; ')}` : `${ahead.length} act${ahead.length === 1 ? '' : 's'} then the end`;
    },
    async chip() {
      await page.evaluate(() => window.__story.start('killers'));
      const ok = await tookOver('s.storyActive');
      await wait(600);
      await key(page, 'Escape');
      await settleHome(page);
      return ok ? 'the story took over at once' : 'FAIL: the story did not take over within 2 s';
    },
    async tour() {
      await page.evaluate(() => window._store.getState().startTimeMachine(true));
      const ok = await tookOver('s.tmPhase === "tour"');
      await wait(800);
      await page.evaluate(() => window._store.getState().stopTimeMachine());
      await page.waitForFunction('window._store.getState().tmPhase === "idle" && (!window.__scene.tm || (!window.__scene.tm.active && !window.__scene.tm.exit))', { timeout: 20000, polling: 100 });
      await settleHome(page);
      return ok ? 'the tour took over at once' : 'FAIL: the tour did not take over within 2 s';
    },
    async minute() {
      const before = await page.evaluate(() => window.__minute.state().t);
      const r = await page.evaluate(() => {
        const ok = window.__veMinute.getState().start('minute');
        const btn = [...document.querySelectorAll('button')].some((x) => x.textContent.includes('Play one minute') && x.offsetParent !== null);
        return { ok, btn, kind: window.__veMinute.getState().kind, active: window.__veMinute.getState().active };
      });
      await wait(500);
      const after = await page.evaluate(() => window.__minute.state().t);
      await key(page, 'Escape');
      const plays = r.active && r.kind === 'edge' && after > before + 0.3;
      return !r.ok && !r.btn && plays ? `refused, the edge played on (${before.toFixed(2)} to ${after.toFixed(2)} s), then Escape`
        : `FAIL: start('minute') ${r.ok}, button on screen ${r.btn}, kind ${r.kind}, story time ${before.toFixed(2)} to ${after == null ? '-' : after.toFixed(2)}`;
    },
  };
  const bad = {};
  landMs = [];
  for (const w of Object.keys(ways)) bad[w] = [];
  for (const sh of shots) {
    for (const [w, fn] of Object.entries(ways)) {
      await settleHome(page);
      if (!(await startEdge(page))) { bad[w].push(`${sh.name}: window.__minute did not start the story`); continue; }
      await playFrom(page, sh.t);
      const note = await fn(sh.t);
      const rest = await waitRest(page, base, {});
      const failed = (note && /^FAIL|press \d|still playing/.test(note)) || !rest.ok;
      if (failed) bad[w].push(`${sh.name} (${sh.t} s): ${note || ''}${rest.ok ? '' : ` not at rest: ${rest.bad.join(', ')}`}`);
    }
  }
  const what = {
    Escape: 'Escape', Space: 'Space pressed past the end (each press on the next act)',
    chip: 'a story chip takes over, then Escape', tour: 'the tour takes over, then stopped',
    minute: '"Play one minute" refused, the edge plays on, then Escape',
  };
  for (const w of Object.keys(ways)) {
    check(`exits ${what[w]}, in the middle of each of the ${shots.length} shots: home at rest`, !bad[w].length,
      (bad[w].slice(0, 4).join(' | ') || shots.map((s) => `${s.name} ${s.t}`).join(', '))
        + (w === 'Space' && landMs.length ? `; each press landed within ${Math.max(...landMs)} ms` : ''));
  }
}

// ── reduced ──
async function reducedCheck() {
  const page = await openHome({ reduced: true });
  const base = page.__base;
  const ve = await page.evaluate(() => window.__ve);
  const T = ve.T;
  if (!(await startEdge(page))) { check('reduced: "Fly to the edge" started through window.__minute', false); return; }
  const fromPose = await page.evaluate(() => { const p = window.__scene.camera.position; return [p.x, p.y, p.z]; });
  // The edge's plan is built in slices after the press; a seek finishes it.
  await page.evaluate(() => window.__minute.seek(0.1, 4, 'edge'));
  const plan = await page.evaluate(() => window.__minute.state().plan);
  if (!plan || !plan.look || !plan.rest || plan.stops.length !== ve.ruleStops.length) { check('reduced: the plan is whole', false, JSON.stringify(plan).slice(0, 200)); return; }
  const places = [...T.seats, T.lookSeat, T.pull1];
  const expected = [fromPose, ...plan.stops.map((s) => s.pos), plan.look.pos, plan.rest];
  const near = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) < 1;
  const distinct = (list) => { const o = []; for (const p of list) if (!o.some((q) => near(p, q))) o.push(p); return o; };
  const expDistinct = distinct(expected);
  // The held frame in force at a time, and the sphere it holds on (a stop's
  // hold rides its sphere's drift, so the frame stays still around it).
  const held = [{ t: -Infinity, fi: -1 }, ...ve.ruleStops.map((st, k) => ({ t: T.seats[k], fi: plan.stops[k].fallback ? -1 : st.i })),
    { t: T.lookSeat, fi: -1 }, { t: T.pull1, fi: -1 }];
  // Per frame: the camera (raw) and the camera less its held sphere's drift
  // (still: the pose the plan holds). A frame counts as still, a pose as the
  // plan's, by either measure.
  const windowRun = (t0, t1) => page.evaluate(async (t0, t1, held) => {
    await window.__minute.seek(t0, 4, 'edge');
    window.__minute.resume();
    return new Promise((res) => {
      const cam = window.__scene.camera, sc = window.__scene;
      const out = { frames: 0, moves: [], raw: [], still: [], dips: [] };
      let prev = null;
      const tick = () => {
        const s = window.__minute.state();
        const st = window._store.getState();
        const p = [cam.position.x, cam.position.y, cam.position.z];
        let k = 0;
        for (let j = 1; j < held.length; j++) if (s.t != null && s.t >= held[j].t) k = j;
        const fi = held[k].fi;
        const d = fi >= 0 && st.curPos && st.catPos ? [0, 1, 2].map((q) => st.curPos[fi][q] - st.catPos[fi][q]) : [0, 0, 0];
        const q = [p[0] - d[0], p[1] - d[1], p[2] - d[2]];
        const dip = sc.filmDip ? sc.filmDip.a : 0;
        if (prev && Math.hypot(p[0] - prev[0], p[1] - prev[1], p[2] - prev[2]) > 0.5) out.moves.push({ k: out.frames, t: s.t, dip });
        out.raw.push([...p, s.t]);
        out.still.push([...q, s.t]);
        out.dips.push(dip);
        prev = p; out.frames++;
        if (s.t == null || s.t >= t1 || !window.__veMinute.getState().active) { res(out); return; }
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
  }, t0, t1, held);
  const spread = (list) => list.reduce((m, p) => Math.max(m, Math.hypot(p[0] - list[0][0], p[1] - list[0][1], p[2] - list[0][2])), 0);
  const bounds = [0, ...places, T.end];
  const seen = [{ raw: [...fromPose, -1], still: [...fromPose, -1] }];
  const holdBad = [], jumpBad = [], jumps = [], holdNotes = [];
  // The whole of each hold, from just after its dip to just before the next,
  // played in windows of at most 1 s; the spread is taken over all the
  // frames of the hold, so a drift that starts late in it is seen.
  const BOUND = 0.5;
  let windows = 0;
  for (let k = 0; k < bounds.length - 1; k++) {
    const a = bounds[k] + 0.4, z = bounds[k + 1] - 0.4;
    if (z <= a) continue;
    const raw = [], still = [];
    for (let w0 = a; w0 < z - 1e-6; w0 += 1) {
      const r = await windowRun(w0, Math.min(z, w0 + 1));
      windows++;
      r.raw.forEach((p, j) => seen.push({ raw: p, still: r.still[j] }));
      raw.push(...r.raw); still.push(...r.still);
    }
    const sr = spread(raw), ss = spread(still);
    holdNotes.push(`${a.toFixed(1)} to ${z.toFixed(1)} s: ${Math.min(sr, ss).toFixed(2)}`);
    if (Math.min(sr, ss) > BOUND) holdBad.push(`${a.toFixed(1)} to ${z.toFixed(1)} s: the camera moved ${sr.toFixed(2)} (${ss.toFixed(2)} less its sphere's drift)`);
  }
  for (const c of places) {
    const r = await windowRun(c - 0.8, Math.min(T.end - 0.05, c + 0.8));
    r.raw.forEach((p, j) => seen.push({ raw: p, still: r.still[j] }));
    const peak = Math.max(0, ...r.dips);
    const peakK = r.dips.indexOf(peak);
    const m = r.moves[0];
    const okJ = r.moves.length === 1 && m.dip >= 0.8 && Math.abs(m.k - peakK) <= 1;
    jumps.push(`${c.toFixed(2)} s: dip ${m ? m.dip.toFixed(2) : '-'} at the jump, peak ${peak.toFixed(2)}`);
    if (!okJ) jumpBad.push(`${c.toFixed(2)} s: ${r.moves.length} moves${r.moves.length ? ` (dip ${r.moves.map((x) => x.dip.toFixed(2)).join(', ')}, peak ${peak.toFixed(2)} ${m ? Math.abs(m.k - peakK) : '-'} frames away)` : ''}`);
  }
  check('reduced: no motion inside any of the held frames, each sampled whole (a stop\'s hold may ride its sphere\'s drift)', !holdBad.length,
    `${holdBad.join('; ') || `${bounds.length - 1} holds in ${windows} windows; the largest move in each: ${holdNotes.join(', ')}`}; bound ${BOUND} (the home distance is ${base.dist.toFixed(0)})`);
  check('reduced: each place change is one jump on the dip\'s darkest frame (0.8 or more)', !jumpBad.length, jumpBad.join('; ') || jumps.join('; '));
  const known = (x) => expDistinct.some((q) => near(x.raw, q) || near(x.still, q));
  const unknown = seen.filter((x) => !known(x));
  const hit = expDistinct.filter((q) => seen.some((x) => near(x.raw, q) || near(x.still, q)));
  const near0 = (p) => expDistinct.map((q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2])).reduce((a, b) => Math.min(a, b), Infinity);
  check(`reduced: the poses seen are the plan's ${expDistinct.length} (the press, each stop, the look back, home)`, hit.length === expDistinct.length && !unknown.length,
    `${hit.length} of the plan's ${expDistinct.length} seen; ${unknown.length} frames at a pose not in the plan${unknown.length ? ` (first at ${unknown.slice(0, 4).map((x) => `${x.raw[3] == null ? '-' : x.raw[3].toFixed(2)} s, ${near0(x.still).toFixed(1)} from the nearest`).join('; ')})` : ''}`);
  if (await page.evaluate(() => window.__veMinute.getState().active)) await key(page, 'Escape');
  await settleHome(page);
  if (await startEdge(page)) {
    await page.evaluate((t) => window.__minute.seek(t, 6, 'edge'), (T.seats[0] + T.outs[0]) / 2);
    await key(page, 'Escape');
    const w = await waitRest(page, base, {});
    check('reduced: Escape, then everything at rest', w.ok, w.ok ? `${w.ms} ms` : w.bad.join('; '));
  } else check('reduced: Escape, then everything at rest', false, 'window.__minute did not start the story again from home');
}

// ── phone ──
async function phone(page) {
  const r = await page.evaluate(() => ({ tier: window.__ve.tier, composer: !!window.__scene.composer, captions: window.__ve.captions.length }));
  check('phone: the LOW tier, no composer (no bloom), and a script with captions (the play check compares what the phone shows with it)', r.tier === 'LOW' && !r.composer && r.captions > 0, JSON.stringify(r));
}

// ── home ──
const STORY_IDS = ['researched', 'killers', 'forgotten', 'silent', 'richpoor', 'mismatch'];
async function home(page) {
  await settleHome(page);
  await page.waitForFunction('document.querySelectorAll(".home-band-primary[data-mg-start]").length >= 1', { timeout: 10000, polling: 100 }).catch(() => {});
  // The band arrives with a short entrance; measure once it has settled.
  await wait(1200);
  const r = await page.evaluate((ids) => {
    const box = (el) => { const b = el.getBoundingClientRect(); return { l: b.left, t: b.top, r: b.right, b: b.bottom }; };
    const seen = (el) => { if (!el) return false; const b = el.getBoundingClientRect(); return b.width > 0 && b.height > 0 && getComputedStyle(el).visibility !== 'hidden' && Number(getComputedStyle(el).opacity) > 0.05; };
    const primaries = [...document.querySelectorAll('.home-band-primary[data-mg-start]')].map((el) => ({
      k: el.getAttribute('data-mg-start'), on: seen(el), box: box(el), text: el.textContent.trim(),
      sw: el.scrollWidth, cw: el.clientWidth, sh: el.scrollHeight, ch: el.clientHeight,
      kids: [...el.children].map((c) => ({ sw: c.scrollWidth, cw: c.clientWidth, box: box(c) })),
    }));
    const gone = ['edge', 'edge2'].filter((k) => document.querySelector(`[data-mg-start="${k}"]`));
    const stories = ids.map((id) => { const el = document.querySelector(`[data-mg-start="story:${id}"]`); return { k: id, on: seen(el), box: el ? box(el) : null, text: el ? el.textContent.trim() : null, found: !!el }; });
    const hints = document.querySelector('[data-hint-chips]');
    const chips = hints && seen(hints) ? [...hints.querySelectorAll('*')].filter((e) => e.children.length === 0 && seen(e) && e.textContent.trim()).map((e) => ({ text: e.textContent.trim(), box: box(e) })) : [];
    const lg = document.querySelector('[data-legend]');
    const legend = lg && seen(lg) ? box(lg) : null;
    return { primaries, gone, stories, chips, legend, W: innerWidth, H: innerHeight };
  }, STORY_IDS);
  const bad = [];
  const ks = r.primaries.map((b) => b.k);
  if (ks.join(',') !== 'minute') bad.push(`the band's filled buttons are [${ks.join(', ')}], not [minute]`);
  for (const k of r.gone) bad.push(`a [data-mg-start="${k}"] element is on home`);
  const inFrame = (b) => b.l >= 0 && b.t >= 0 && b.r <= r.W && b.b <= r.H;
  for (const b of r.primaries) {
    if (!b.on) { bad.push(`${b.k} not on screen`); continue; }
    if (!inFrame(b.box)) bad.push(`${b.k} outside the frame ${JSON.stringify(b.box)}`);
    if (b.sw > b.cw + 1 || b.sh > b.ch + 1) bad.push(`${b.k} clipped: content ${b.sw}x${b.sh} in ${b.cw}x${b.ch}`);
    for (const c of b.kids) {
      if (c.sw > c.cw + 1) bad.push(`${b.k}: a line overflows its box (${c.sw} in ${c.cw})`);
      if (c.box.l < b.box.l - 0.5 || c.box.r > b.box.r + 0.5 || c.box.t < b.box.t - 0.5 || c.box.b > b.box.b + 0.5) bad.push(`${b.k}: a line reaches outside the button`);
    }
  }
  for (const c of r.stories) {
    if (!c.found) { bad.push(`story chip ${c.k} missing`); continue; }
    if (!c.on) { bad.push(`story chip ${c.k} not on screen`); continue; }
    if (!inFrame(c.box)) bad.push(`story chip ${c.k} outside the frame ${JSON.stringify(c.box)}`);
    for (const b of r.primaries) if (b.on && meets(b.box, c.box)) bad.push(`story chip ${c.k} meets the ${b.k} button`);
  }
  const shown = r.stories.filter((c) => c.on);
  for (let x = 0; x < shown.length; x++) for (let y = x + 1; y < shown.length; y++) {
    if (meets(shown[x].box, shown[y].box)) bad.push(`story chips ${shown[x].k} and ${shown[y].k} overlap`);
  }
  for (const b of [...r.primaries.filter((p) => p.on), ...shown]) {
    for (const c of r.chips) if (meets(b.box, c.box)) bad.push(`${b.k} meets the hint "${c.text}"`);
    if (r.legend && meets(b.box, r.legend)) bad.push(`${b.k} meets the legend`);
  }
  // On the desktop the chips and the legend are on home, so a clearance test against neither
  // would prove nothing.
  if (!MOBILE && !r.chips.length) bad.push('no hint chip found on screen ([data-hint-chips])');
  if (!MOBILE && !r.legend) bad.push('no legend found on screen ([data-legend])');
  check('home: one filled button (minute, no edge), in frame and not clipped; the six story chips on screen, clear of it and of each other; all clear of the hint chips and the legend', !bad.length,
    bad.join('; ') || `${r.primaries.map((b) => `"${b.text}"`).join(', ')}; story chips ${shown.map((c) => c.k).join(', ')}; ${r.chips.length} hint chip texts; legend ${r.legend ? 'on screen' : 'not on screen'}`);
}

let code = 0;
try {
  if (['stops', 'play', 'names', 'exits', 'home'].some(want) || (MOBILE && want('phone'))) {
    const page = await openHome();
    if (MOBILE && want('phone')) await phone(page);
    if (want('home')) await home(page);
    if (want('stops')) await stops(page);
    if (want('play')) { await play(page); await settleHome(page); }
    if (want('names')) await names(page);
    if (want('exits')) await exits(page);
  }
  if (want('reduced')) await reducedCheck();
  if (errors.length) check('no page errors', false, errors.slice(0, 3).join(' | '));
} catch (e) {
  console.error(`verify-edge: ${e.message}`);
  code = 1;
} finally {
  for (const b of browsers) await b.close();
}
console.log(`${pass} of ${pass + fail} checks passed`);
// A selection that checked nothing (on the desktop, --only phone cannot reach
// here) is a usage error, never a pass.
if (!code && pass + fail === 0) { console.error(`verify-edge: no check ran\n${usage}`); process.exit(2); }
process.exit(code || (fail ? 1 : 0));
