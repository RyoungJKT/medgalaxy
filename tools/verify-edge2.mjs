// tools/verify-edge2.mjs
// Checks for "Fly to the edge v2" (story kind 'edge2'): the same four stops as
// version 1 in about half the time, with cinema bars, a counter block, a bank
// and a wider view in flight, star streaks, shockwaves, orbit rings, a route
// line and a deaths wave.
//
//   node tools/with-server.mjs --port 5335 -- tools/verify-edge2.mjs [--mobile] [--only a,b,...] [--inject FILE]
//
// Runs on the dev server as a returning visitor (home at once), at 1440x900,
// or with --mobile at 390x844 (scale 2, touch, as tools/verify-edge.mjs sets a
// phone). Nothing the story shows is typed in here: the stops come from
// src/utils/edgeStory.js (edgeStops), the timeline from src/utils/edgeStory2.js
// (edge2Timeline over those stops, compared with the engine's own times), the
// rest values from CINE_REST, reading times from src/utils/storyTiming.js
// (readMs), names from src/content/plainWords.js, numbers through
// src/utils/captions.js (fmtFull) and the sizes from src/utils/helpers.js (nR,
// nRM). Each check prints one line, ok or FAIL, with the numbers it measured;
// check m only reports. Exit 0 only when every check passed, 1 when any
// failed, 2 on a usage error.
//
// Checks (letters for --only):
//   a  home: the one primary button of the home band, minute (home has no
//      button for edge or edge2), on screen inside the frame and not clipped
//      (its content fits its box)
//   b  play: v2 started through window.__minute (seek to 0 with kind 'edge2',
//      then resume: home has no button for it) plays kind 'edge2'; one whole
//      play at real speed ends at home (the story inactive, the home band's
//      one primary button back) within T.end + 3 s of the start, kind
//      'edge2' all through, with no page error and no console error; the
//      engine's times equal edge2Timeline recomputed here
//   c  seats: held at three moments of each stop's hold, the subject is the
//      stop, its sphere is in front and its centre in the frame, its name
//      (plainName) is visible beside it, and neither the sphere's disc nor the
//      name's box meets the bars, the counter block or the caption
//   d  reading: in the play of b, every caption line is in the caption box,
//      with the box visible, for at least readMs(line) (less LINE_TOL)
//   e  counter: in the play of b, during each stop's hold the counter block
//      shows the stop's rank (ordinal) and its research papers (fmtFull) on
//      every frame it is visible, and the rank it shows never goes down
//      before the look back
//   f  bank and view: the bank measured on the camera as drawn (its up from
//      the matrix the renderer used, against the up a lookAt with world up
//      (0, 1, 0) gives along the same view axis) reaches 4 degrees in every
//      flight of the play of b, and the field of view rises above its rest
//      in every flight; held at each seat (the four stops and the look back)
//      the bank is under 0.3 degrees and the view at rest
//   g  streaks: the streak object is found by its name (/streak|warp/), else
//      as the one object drawn in mid flight and not at a seat; hiding it
//      (its layers) in a held frame of mid flight with warp above 0.5 changes
//      pixels that two pictures of the same frame, shown, agree on (at least
//      300 and 0.05 percent of the frame), and at a seat it is not drawn or
//      changes fewer. The line says how it decided.
//   h  radii: held after the wave (T.morph1 + 0.3), every sphere's drawn
//      radius (sceneRefs.nodeRadius, as tools/verify-edge.mjs reads it) is
//      its deaths radius (nRM); at home after the end, its papers radius (nR)
//   i  exits: Escape in mid leg, Space pressed through every act to past the
//      end, a drag on the canvas in mid flight, a click that selects a
//      sphere: after each, once home is at rest, sceneRefs.cine equals
//      CINE_REST, sceneRefs.cineData is null, the field of view is its rest,
//      the drawn bank is 0, the bars and the counter block are gone and the
//      home band's one primary button is back (after a click: once the card
//      is closed)
//   j  resize: held in mid story, the window resized (1440x900 to 1100x700;
//      a phone 390x844 to 360x640): the bars span the new width at its top
//      and bottom edges, the counter block lies inside the new window and
//      clear of the caption
//   k  reduced: with prefers-reduced-motion (its own browser), a whole play
//      has warp, roll, fovAdd and push 0 on every sampled frame, the drawn
//      bank under BANK_REST and the drawn view within FOV_EPS of its rest on
//      every frame, and ends at home within T.end + 3 s
//   l  version 1: started through window.__minute (seek to 0 with kind
//      'edge', then resume: home has no button for it any more), it plays
//      kind 'edge' to its end, and sceneRefs.cine.on stays false on every
//      frame
//   m  frames (a report): the mean frame time over the v2 play of b next to
//      version 1's over its play in l
//   n  the look back: held at the end of its hold (T.pull0 less 0.05 s, after
//      its turn and its push in), the centre of every stop's sphere and of
//      every sphere with a deaths size (lookState hasSphere) is in front of
//      the camera and inside the frame's sides, under the top bar and above
//      the caption block's top
//
// --inject FILE adds FILE's script to the page before it loads (to break the
// page by hand and see a check fail; never needed for a normal run).
import puppeteer from 'puppeteer-core';
import { readFileSync } from 'node:fs';

const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const BASE = process.env.MG_URL;
const argv = process.argv.slice(2);
const usage = 'usage: node tools/verify-edge2.mjs [--mobile] [--only a,b,...] [--inject FILE]';
const ALL = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j', 'k', 'l', 'm', 'n'];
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
if (ONLY && !ONLY.size) { console.error(`--only names no check\n${usage}`); process.exit(2); }
if (!BASE) { console.error('verify-edge2: run through tools/with-server.mjs (MG_URL is not set)'); process.exit(2); }
const MOBILE = argv.includes('--mobile');
const want = (k) => !ONLY || ONLY.has(k);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const VIEW = MOBILE
  ? { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true }
  : { width: 1440, height: 900, deviceScaleFactor: 1 };
const RESIZED = MOBILE ? { ...VIEW, width: 360, height: 640 } : { ...VIEW, width: 1100, height: 700 };
const SEEN_KEY = (/FILM_SEEN_KEY\s*=\s*'([^']+)'/.exec(readFileSync(new URL('../src/utils/filmSeen.js', import.meta.url), 'utf8')) || [])[1];
if (!SEEN_KEY) { console.error('verify-edge2: FILM_SEEN_KEY not found in src/utils/filmSeen.js'); process.exit(2); }

// Bounds of the checks.
const END_SLACK = 3;        // b, k: home within T.end + this, in seconds
const LINE_TOL = 0.15;      // d: a line may be short of its reading time by this (frames, the box's fade)
const BANK_FLIGHT = 4;      // f: degrees reached somewhere in every flight
const BANK_SEAT = 0.3;      // f: degrees at most at a seat
const FOV_FLIGHT = 0.5;     // f: degrees above rest somewhere in every flight
const FOV_EPS = 1e-3;       // f, i, k: the field of view at rest
const BANK_REST = 0.05;     // i, k: degrees of bank at most at home, and under reduced motion

const results = [];
let pass = 0, fail = 0;
const check = (id, name, ok, detail) => {
  if (ok) pass++; else fail++;
  results.push(id);
  console.log(`${ok ? 'ok  ' : 'FAIL'} (${id}) ${name}${detail ? `  ${detail}` : ''}`);
};
const report = (id, name, detail) => console.log(`info (${id}) ${name}  ${detail}`);
const errors = [];   // { at: Date.now(), kind: 'page' | 'console', text }
const browsers = [];
const f2 = (x) => (x == null || !Number.isFinite(x) ? '-' : x.toFixed(2));
const meets = (a, b) => !!a && !!b && a.l < b.r && b.l < a.r && a.t < b.b && b.t < a.b;

// ── In the page ──
// Installed once per page (serialized into it): the expectations
// (window.__v2), the drawn-camera capture and the finders.
async function installHelpers() {
  const es = await import('/src/utils/edgeStory.js');
  const es2 = await import('/src/utils/edgeStory2.js');
  const mst = await import('/src/minuteStore.js');
  const tm = await import('/src/utils/storyTiming.js');
  const pw = await import('/src/content/plainWords.js');
  const cf = await import('/src/utils/captions.js');
  const hp = await import('/src/utils/helpers.js');
  const tiers = await import('/src/utils/tiers.js');
  const ls = await import('/src/utils/lookState.js');
  const D = window._store.getState().diseases;
  const n = D.length;
  const stops = es.edgeStops(D);
  const { captions, T } = es2.edge2Timeline(D, stops);
  window.__v2Minute = mst.useMinute;
  window.__v2 = {
    n, tier: tiers.TIER, stops, captions, T,
    rest: { ...es2.CINE_REST },
    lines: captions.flatMap((c) => c.lines.map((l) => ({ id: c.id, line: l, read: tm.readMs(l) / 1000 }))),
    names: D.map((d) => pw.plainName(d)),
    ord: stops.map((s) => es.ordinal(s.rank)),
    papers: stops.map((s) => cf.fmtFull(D[s.i].papers)),
    nFull: cf.fmtFull(n),
    rPapers: D.map((d) => hp.nR(d.papers)),
    rDeaths: D.map((d) => hp.nRM(d.mortality)),
    // Whether a disease keeps a sphere in the deaths sizes (lookState hasSphere).
    deathSphere: D.map((d) => ls.hasSphere(ls.ringGroup(d))),
  };

  // The camera as drawn: captured as the renderer draws the spheres (their
  // mesh's onBeforeRender, which runs inside renderer.render after the camera's
  // matrix is updated), with the channels as they stood then.
  const cap = window.__v2cap = { n: 0, up: [0, 1, 0], fwd: [0, 0, -1], fov: null, cineT: null, roll: 0, fovAdd: 0, at: 0 };
  const W_UP = [0, 1, 0];
  window.__v2bankOf = (up, fwd) => {
    const d = W_UP[0] * fwd[0] + W_UP[1] * fwd[1] + W_UP[2] * fwd[2];
    const u = [W_UP[0] - d * fwd[0], W_UP[1] - d * fwd[1], W_UP[2] - d * fwd[2]];
    const ul = Math.hypot(u[0], u[1], u[2]);
    if (ul < 1e-6) return NaN;
    const c = (up[0] * u[0] + up[1] * u[1] + up[2] * u[2]) / ul;
    return Math.acos(Math.max(-1, Math.min(1, c))) * 180 / Math.PI;
  };
  window.__v2capEnsure = () => {
    const mesh = window.__scene.instancedMesh;
    if (!mesh || mesh.__v2cap) return !!mesh;
    const prev = mesh.onBeforeRender;
    mesh.onBeforeRender = function (renderer, scene, camera, ...rest) {
      if (camera === window.__scene.camera) {
        const e = camera.matrixWorld.elements;
        const ul = Math.hypot(e[4], e[5], e[6]) || 1, fl = Math.hypot(e[8], e[9], e[10]) || 1;
        cap.up[0] = e[4] / ul; cap.up[1] = e[5] / ul; cap.up[2] = e[6] / ul;
        cap.fwd[0] = -e[8] / fl; cap.fwd[1] = -e[9] / fl; cap.fwd[2] = -e[10] / fl;
        cap.fov = camera.fov;
        const c = window.__scene.cine;
        cap.cineT = c ? c.t : null; cap.roll = c ? c.roll : 0; cap.fovAdd = c ? c.fovAdd : 0; cap.on = c ? !!c.on : false;
        cap.n++; cap.at = performance.now();
      }
      if (prev) return prev.call(this, renderer, scene, camera, ...rest);
      return undefined;
    };
    mesh.__v2cap = true;
    return true;
  };
  window.__v2capEnsure();
  window.__v2drawn = () => {
    window.__v2capEnsure();
    return { n: cap.n, bank: window.__v2bankOf(cap.up, cap.fwd), fov: cap.fov, cineT: cap.cineT, roll: cap.roll, fovAdd: cap.fovAdd };
  };

  // How visible an element is: its computed opacity times every ancestor's.
  const opOf = window.__v2opOf = (el) => {
    let a = 1;
    for (let e = el; e && e.nodeType === 1; e = e.parentElement) {
      const cs = getComputedStyle(e);
      if (cs.visibility === 'hidden' || cs.display === 'none') return 0;
      a *= Number(cs.opacity);
    }
    return a;
  };
  const boxOf = window.__v2box = (el) => { const r = el.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom }; };
  const clipBox = (b) => ({ l: Math.max(0, b.l), t: Math.max(0, b.t), r: Math.min(innerWidth, b.r), b: Math.min(innerHeight, b.b) });
  const norm = window.__v2norm = (s) => String(s || '').replace(/ /g, ' ').replace(/\s+/g, ' ').trim();

  // The cinema bars: marked elements first; else every fixed or absolute,
  // pure black element at least 90 percent of the width and under 30 percent
  // of the height, reaching the top or the bottom edge, except any such
  // element already on home before a play (tagged data-v2-home).
  const BAR_SEL = '[data-mg-cine-bar],[data-cine-bar],[data-mg-cine-bars] > *,[data-cine-bars] > *';
  const isBarLike = (el) => {
    const cs = getComputedStyle(el);
    if (cs.position !== 'fixed' && cs.position !== 'absolute') return false;
    if (!/^rgba?\(0, 0, 0(, 1)?\)$/.test(cs.backgroundColor)) return false;
    const b = el.getBoundingClientRect();
    if (b.width < innerWidth * 0.9 || b.height <= 0 || b.height > innerHeight * 0.3) return false;
    return b.top <= 0.5 || b.bottom >= innerHeight - 0.5;
  };
  window.__v2tagHome = () => { for (const el of document.querySelectorAll('body *')) if (isBarLike(el)) el.setAttribute('data-v2-home', ''); };
  window.__v2bars = () => {
    let els = [...document.querySelectorAll(BAR_SEL)];
    const how = els.length ? 'marked' : 'black full-width edge bands';
    if (!els.length) els = [...document.querySelectorAll('body *')].filter((el) => !el.hasAttribute('data-v2-home') && isBarLike(el));
    const out = [];
    for (const el of els) {
      const b = boxOf(el);
      const c = clipBox(b);
      const op = opOf(el);
      if (c.r - c.l <= 0.5 || c.b - c.t <= 0.5 || op <= 0.05) continue;
      out.push({ box: b, vis: c, op, edge: b.top <= 0.5 || c.t <= 0.5 ? 'top' : 'bottom' });
    }
    return { how, bars: out };
  };
  // The counter block: marked first; else the outermost aria-hidden element
  // holding "most studied of".
  window.__v2hud = () => {
    let el = document.querySelector('[data-mg-cine-hud],[data-cine-hud],[data-mg-hud]');
    let how = 'marked';
    if (!el) {
      how = 'aria-hidden block with "most studied of"';
      const all = [...document.querySelectorAll('[aria-hidden="true"]')].filter((e) => /most studied of/.test(e.textContent));
      el = all.find((e) => !all.some((o) => o !== e && o.contains(e))) || null;
    }
    if (!el) return { how, on: false };
    const op = opOf(el);
    const b = boxOf(el);
    const leaves = [...el.querySelectorAll('*')].filter((e) => e.children.length === 0).map((e) => norm(e.textContent)).filter(Boolean);
    const all = norm(el.textContent);
    const big = leaves.find((x) => /^\d[\d,]*(st|nd|rd|th)$/.test(x)) || ((/(\d[\d,]*(st|nd|rd|th))/.exec(all) || [])[1] ?? null);
    const small = leaves.find((x) => /most studied of/.test(x)) || ((/(most studied of [\d,]+)/.exec(all) || [])[1] ?? null);
    const papers = leaves.find((x) => /research papers?$/.test(x)) || ((/([\d,]+ research papers?)/.exec(all) || [])[1] ?? null);
    const on = op > 0.05 && b.r - b.l > 0 && b.b - b.t > 0 && b.r > 0 && b.l < innerWidth && b.b > 0 && b.t < innerHeight;
    return { how, on, op, box: b, big, small, papers };
  };
  window.__v2caption = () => {
    const el = document.querySelector('[data-mg-overture-caption]');
    if (!el) return { on: false, text: '', box: null };
    const b = boxOf(el);
    const op = opOf(el);
    const inFrame = b.r > 0 && b.l < innerWidth && b.b > 0 && b.t < innerHeight && b.r - b.l > 0;
    return { on: op >= 0.5 && inFrame, op, text: norm(el.textContent), box: b };
  };
  window.__v2homeBand = () => {
    const starts = [...document.querySelectorAll('.home-band-primary[data-mg-start]')];
    const seen = (el) => { const b = el.getBoundingClientRect(); return b.width > 0 && b.height > 0 && opOf(el) > 0.5 && b.right > 0 && b.left < innerWidth && b.bottom > 0 && b.top < innerHeight; };
    return { starts: starts.map((e) => e.getAttribute('data-mg-start')), shown: starts.filter(seen).length };
  };
  // One frame's sample, for the play loops.
  window.__v2sample = () => {
    const m = window.__v2Minute.getState();
    let s = null;
    try { s = window.__minute.state(); } catch (e) { s = null; }
    const c = window.__scene.cine || {};
    const dr = window.__v2drawn();
    const capn = window.__v2caption();
    const hud = window.__v2hud();
    return {
      active: !!m.active, kind: m.kind, sk: s ? s.kind : null, t: s && Number.isFinite(s.t) ? s.t : null,
      times: s ? s.times : null,
      cine: { on: !!c.on, t: c.t, warp: c.warp, roll: c.roll, fovAdd: c.fovAdd, push: c.push, rank: c.rank, hud: c.hud },
      drawn: dr, cap: { on: capn.on, text: capn.text },
      hud: { on: hud.on && hud.op >= 0.5, big: hud.big, small: hud.small, papers: hud.papers },
    };
  };
  return { minute: window.__minute !== undefined, cap: !!window.__scene.instancedMesh };
}

async function openHome({ reduced = false } = {}) {
  const br = await puppeteer.launch({
    executablePath: CHROME, headless: 'new', protocolTimeout: 600000,
    args: [`--window-size=${VIEW.width},${VIEW.height}`, '--use-gl=angle'],
  });
  browsers.push(br);
  const [page] = await br.pages();
  page.on('pageerror', (e) => errors.push({ at: Date.now(), kind: 'page', text: e.message }));
  page.on('console', (m) => { if (m.type() === 'error') errors.push({ at: Date.now(), kind: 'console', text: m.text().slice(0, 300) }); });
  await page.setViewport(VIEW);
  if (reduced) await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
  await page.evaluateOnNewDocument((k) => { try { localStorage.setItem(k, '1'); } catch (e) { /* blocked */ } }, SEEN_KEY);
  if (INJECT) await page.evaluateOnNewDocument(INJECT);
  await page.goto(BASE, { waitUntil: 'networkidle2', timeout: 60000 });
  await page.waitForFunction('window._store !== undefined && window._store.getState().overtureDone', { timeout: 60000, polling: 50 });
  const hook = await page.evaluate(installHelpers);
  if (!hook.minute) throw new Error('window.__minute is not installed on the page (the engine is not mounted yet)');
  await settleHome(page);
  await page.evaluate(() => window.__v2tagHome());
  page.__fov0 = await page.evaluate(() => window.__scene.camera.fov);
  page.__ve = await page.evaluate(() => window.__v2);
  return page;
}

// Home at rest: no story, no tour, the camera ambient and its distance still.
async function settleHome(page, ms = 40000) {
  await page.waitForFunction(`(() => {
    const s = window._store.getState();
    if (s.tmPhase !== 'idle' || s.storyActive || (window.__v2Minute && window.__v2Minute.getState().active)) return false;
    if (window.__scene.tm && (window.__scene.tm.active || window.__scene.tm.exit)) return false;
    const sc = window.__scene;
    const p = sc.camera.position, t = sc.controls ? sc.controls.target : { x: 0, y: 0, z: 0 };
    const r = Math.hypot(p.x - t.x, p.y - t.y, p.z - t.z);
    const prev = window.__v2CamPrev;
    window.__v2CamPrev = r;
    return prev != null && sc.cameraOwner === 'ambient' && Math.abs(r - prev) < 0.5;
  })()`, { timeout: ms, polling: 250 });
  await wait(400);
}
async function key(page, k) {
  await page.evaluate(() => { if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); });
  await page.keyboard.press(k);
}
// The home band's filled buttons: one, "Play one minute".
const BAND_PRIMARIES = 1;
async function pressButton(page, start) {
  return page.evaluate((k) => { const b = document.querySelector(`[data-mg-start="${k}"]`); if (!b) return false; b.click(); return true; }, start);
}
// v2 has no home button: it starts through window.__minute, held at t = 0.
async function startV2(page) {
  if (!(await page.evaluate(() => window.__minute.seek(0, 2, 'edge2')))) return false;
  await page.waitForFunction('window.__v2Minute.getState().active && window.__v2Minute.getState().kind === "edge2"', { timeout: 5000, polling: 16 });
  return true;
}
const seek = (page, t, frames = 12) => page.evaluate((x, f) => window.__minute.seek(x, f, 'edge2'), t, frames);
// Playing from t: held at t - 0.6 s, then released, so an exit meets the story in playback.
async function playFrom(page, t) {
  await seek(page, Math.max(0, t - 0.6), 6);
  await page.evaluate(() => window.__minute.resume());
  await page.waitForFunction((x) => window.__minute.state().t >= x, { timeout: 5000, polling: 16 }, t);
}
const framesDone = (page, n = 3) => page.evaluate((k) => new Promise((res) => { let i = 0; const f = () => (++i >= k ? res() : requestAnimationFrame(f)); requestAnimationFrame(f); }), n);

// One whole play at real speed, sampled every frame; ends once the story is
// over and the home band is back (or at the guard).
async function playWhole(page, start, guardS) {
  const t0 = Date.now();
  // edge and edge2 have no home button: through window.__minute (seek to 0,
  // then play on). The minute by its button.
  if (start === 'edge2' || start === 'edge') {
    if (!(await page.evaluate((k) => window.__minute.seek(0, 1, k).then((ok) => { if (ok) window.__minute.resume(); return ok; }), start))) return { pressed: false };
  } else if (!(await pressButton(page, start))) return { pressed: false };
  const r = await page.evaluate((guardS, nBand) => new Promise((res) => {
    const out = { samples: [], dts: [], startAt: null, endAt: null, homeAt: null };
    const t00 = performance.now();
    let last = null;
    const tick = (now) => {
      const sm = window.__v2sample();
      if (sm.active && out.startAt == null) out.startAt = now;
      if (out.startAt != null && out.endAt == null) {
        if (!sm.active) out.endAt = now;
        else {
          if (last != null) out.dts.push(now - last);
          last = now;
          out.samples.push(sm);
        }
      }
      if (out.endAt != null && out.homeAt == null) {
        const hb = window.__v2homeBand();
        if (hb.shown === nBand) out.homeAt = now;
      }
      const stuck = out.startAt == null ? now - t00 > 10000 : now - out.startAt > guardS * 1000;
      if (out.homeAt != null || stuck) { out.pressToStart = out.startAt == null ? null : out.startAt - t00; res(out); return; }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }), guardS, BAND_PRIMARIES);
  r.pressed = true;
  r.wall0 = t0; r.wall1 = Date.now();
  return r;
}

// ── a: home ──
async function homeCheck(page) {
  await settleHome(page);
  await page.waitForFunction('document.querySelectorAll(".home-band-primary[data-mg-start]").length >= 1', { timeout: 10000, polling: 100 }).catch(() => {});
  await wait(1200);
  const r = await page.evaluate(() => {
    const els = [...document.querySelectorAll('.home-band-primary[data-mg-start]')];
    return {
      W: innerWidth, H: innerHeight,
      buttons: els.map((el) => {
        const b = window.__v2box(el);
        const kids = [...el.children].map((c) => ({ sw: c.scrollWidth, cw: c.clientWidth, sh: c.scrollHeight, ch: c.clientHeight, box: window.__v2box(c) }));
        return { k: el.getAttribute('data-mg-start'), box: b, op: window.__v2opOf(el), sw: el.scrollWidth, cw: el.clientWidth, sh: el.scrollHeight, ch: el.clientHeight, kids, text: window.__v2norm(el.textContent) };
      }),
    };
  });
  const bad = [];
  const ks = r.buttons.map((b) => b.k);
  if (ks.join(',') !== 'minute') bad.push(`buttons [${ks.join(', ')}], not [minute]`);
  for (const k of ['edge', 'edge2']) if (await page.evaluate((x) => !!document.querySelector(`[data-mg-start="${x}"]`), k)) bad.push(`a [data-mg-start="${k}"] button is on home`);
  for (const b of r.buttons) {
    if (b.op < 0.5 || b.box.r - b.box.l <= 0) { bad.push(`${b.k} not visible (opacity ${f2(b.op)})`); continue; }
    if (b.box.l < 0 || b.box.t < 0 || b.box.r > r.W || b.box.b > r.H) bad.push(`${b.k} outside the ${r.W}x${r.H} frame ${JSON.stringify(b.box)}`);
    if (b.sw > b.cw + 1 || b.sh > b.ch + 1) bad.push(`${b.k} clipped: content ${b.sw}x${b.sh} in ${b.cw}x${b.ch}`);
    for (const c of b.kids) {
      if (c.sw > c.cw + 1) bad.push(`${b.k}: a line overflows its box (${c.sw} in ${c.cw})`);
      if (c.box.l < b.box.l - 0.5 || c.box.r > b.box.r + 0.5 || c.box.t < b.box.t - 0.5 || c.box.b > b.box.b + 0.5) bad.push(`${b.k}: a line reaches outside the button`);
    }
  }
  for (let x = 0; x < r.buttons.length; x++) for (let y = x + 1; y < r.buttons.length; y++) {
    if (meets(r.buttons[x].box, r.buttons[y].box)) bad.push(`${r.buttons[x].k} overlaps ${r.buttons[y].k}`);
  }
  check('a', 'home: one primary button, minute (none for edge or edge2), in frame, not clipped', !bad.length,
    bad.join('; ') || r.buttons.map((b) => `${b.k} "${b.text}" ${Math.round(b.box.r - b.box.l)}x${Math.round(b.box.b - b.box.t)} at ${Math.round(b.box.l)},${Math.round(b.box.t)}`).join('; '));
}

// ── b, d, e, f (flights), m (v2 half): one play at real speed ──
let v2Frames = null;
async function v2Play(page) {
  const ve = page.__ve;
  const T = ve.T;
  await settleHome(page);
  const r = await playWhole(page, 'edge2', T.end + 30);
  if (!r.pressed) { check('b', 'play: v2 started through window.__minute', false, 'window.__minute.seek(0, 1, "edge2") returned false'); return null; }
  if (r.startAt == null) { check('b', 'play: the story started after the press', false, 'useMinute.active never went true within 10 s'); return null; }
  const S = r.samples;
  const kindBad = S.find((s) => s.kind !== 'edge2' || (s.sk != null && s.sk !== 'edge2'));
  const times = (S.find((s) => s.times) || {}).times || null;
  const tBad = [];
  if (!times) tBad.push('state().times missing');
  else {
    for (const k of ['open1', 'look0', 'lookSeat', 'morph0', 'morph1', 'pull0', 'pull1', 'unmorph0', 'unmorph1', 'end']) {
      if (!(Math.abs(times[k] - T[k]) < 1e-6)) tBad.push(`${k} ${f2(times[k])} (recomputed ${f2(T[k])})`);
    }
    for (const k of ['seats', 'outs', 'legs', 'acts']) {
      const a = times[k] || [], b = T[k];
      if (a.length !== b.length || a.some((x, j) => !(Math.abs(x - b[j]) < 1e-6))) tBad.push(`${k} [${a.map(f2)}] (recomputed [${b.map(f2)}])`);
    }
  }
  const pressToHome = r.homeAt == null ? null : (r.homeAt - r.startAt + r.pressToStart) / 1000;
  const errs = errors.filter((e) => e.at >= r.wall0 && e.at <= r.wall1);
  const okB = r.homeAt != null && pressToHome <= T.end + END_SLACK && !kindBad && !tBad.length && !errs.length;
  check('b', `play: started through window.__minute, kind edge2; a whole play ends at home within T.end + ${END_SLACK} s, no page or console error`, okB,
    `press to home ${f2(pressToHome)} s (T.end ${f2(T.end)}); story ${r.endAt == null ? 'never ended' : `${f2((r.endAt - r.startAt) / 1000)} s`}; ${S.length} frames; ${kindBad ? `kind ${kindBad.kind}/${kindBad.sk} at ${f2(kindBad.t)} s` : 'kind edge2 throughout'}; times ${tBad.length ? tBad.slice(0, 3).join(', ') : 'equal edge2Timeline'}; ${errs.length ? `${errs.length} errors: ${errs.slice(0, 2).map((e) => `${e.kind} ${e.text}`).join(' | ')}` : 'no errors'}`);

  // d: the reading rule on screen.
  if (want('d')) {
    const bad = [];
    const notes = [];
    for (const L of ve.lines) {
      const want_ = L.line.replace(/ /g, ' ').replace(/\s+/g, ' ').trim();
      let best = 0, run0 = null, prevT = null;
      for (const s of S) {
        if (s.t == null) continue;
        const on = s.cap.on && s.cap.text.includes(want_);
        if (on && run0 == null) run0 = s.t;
        if (!on && run0 != null) { best = Math.max(best, prevT - run0); run0 = null; }
        prevT = s.t;
      }
      if (run0 != null && prevT != null) best = Math.max(best, prevT - run0);
      notes.push(`${L.id} ${f2(best)}/${f2(L.read)}`);
      if (best < L.read - LINE_TOL) bad.push(`${L.id} "${want_.slice(0, 40)}" on screen ${f2(best)} s, reading time ${f2(L.read)} s`);
    }
    check('d', `reading: every caption line on screen at least its reading time (less ${LINE_TOL} s)`, !bad.length,
      bad.join('; ') || `${ve.lines.length} lines, seen/needed s: ${notes.join(', ')}`);
  }

  // e: the counter at each hold, and the rank never down before the look back.
  if (want('e')) {
    const bad = [];
    const notes = [];
    ve.stops.forEach((st, k) => {
      const a = T.seats[k], z = T.outs[k];
      const fr = S.filter((s) => s.t != null && s.t >= a && s.t <= z && s.hud.on);
      const wrong = fr.filter((s) => s.hud.big !== ve.ord[k] || !s.hud.small || !s.hud.small.includes(`of ${ve.nFull}`)
        || !s.hud.papers || !s.hud.papers.startsWith(`${ve.papers[k]} research paper`));
      if (!fr.length) bad.push(`stop ${k + 1}: the counter block never visible in its hold ${f2(a)} to ${f2(z)} s`);
      else if (wrong.length) bad.push(`stop ${k + 1}: ${wrong.length} of ${fr.length} frames read "${wrong[0].hud.big}" / "${wrong[0].hud.small}" / "${wrong[0].hud.papers}" (want ${ve.ord[k]}, of ${ve.nFull}, ${ve.papers[k]} research papers)`);
      notes.push(`stop ${k + 1} ${ve.ord[k]} ${ve.papers[k]} on ${fr.length} frames`);
    });
    let down = null, prev = -Infinity, prevC = -Infinity, downC = null;
    for (const s of S) {
      if (s.t == null || s.t >= T.look0) continue;
      if (s.cine.rank < prevC - 1e-9 && !downC) downC = `cine.rank ${f2(prevC)} to ${f2(s.cine.rank)} at ${f2(s.t)} s`;
      prevC = s.cine.rank;
      if (!s.hud.on || !s.hud.big) continue;
      const v = parseInt(s.hud.big.replace(/,/g, ''), 10);
      if (v < prev && !down) down = `shown ${prev} then ${v} at ${f2(s.t)} s`;
      prev = v;
    }
    if (down) bad.push(`the rank went down: ${down}`);
    if (downC) bad.push(`the rank went down: ${downC}`);
    check('e', 'counter: each stop\'s rank and research papers at its hold, the rank never down before the look back', !bad.length,
      bad.join('; ') || `${notes.join('; ')}; rank non-decreasing to ${f2(T.look0)} s`);
  }
  if (want('f')) page.__flights = flightsFrom(S, T, ve.stops.length, page.__fov0);
  v2Frames = r.dts;
  return r;
}

function flightList(T, m) {
  const out = [{ name: 'the launch', a: T.legs[0], b: T.seats[0] }];
  for (let k = 1; k < m; k++) out.push({ name: `leg ${k}`, a: T.legs[k], b: T.seats[k] });
  out.push({ name: 'the pull out', a: T.look0, b: T.lookSeat }, { name: 'the flight home', a: T.pull0, b: T.pull1 });
  return out;
}
function flightsFrom(S, T, m, fov0) {
  return flightList(T, m).map((fl) => {
    let bank = 0, fov = -Infinity, nfr = 0;
    for (const s of S) {
      const ct = s.drawn.cineT;
      if (ct == null || !(ct > fl.a && ct < fl.b)) continue;
      nfr++;
      if (Number.isFinite(s.drawn.bank)) bank = Math.max(bank, s.drawn.bank);
      if (Number.isFinite(s.drawn.fov)) fov = Math.max(fov, s.drawn.fov - fov0);
    }
    return { ...fl, bank, fov, nfr };
  });
}

// ── f: bank and view ──
async function bankCheck(page) {
  const ve = page.__ve, T = ve.T;
  const bad = [];
  const fl = page.__flights || [];
  if (!fl.length) bad.push('no flights sampled (the play of b did not run)');
  for (const x of fl) {
    if (!x.nfr) { bad.push(`${x.name}: no drawn frame sampled`); continue; }
    if (x.bank < BANK_FLIGHT) bad.push(`${x.name}: bank at most ${f2(x.bank)} deg`);
    if (!(x.fov > FOV_FLIGHT)) bad.push(`${x.name}: view at most ${f2(x.fov)} deg above rest`);
  }
  await settleHome(page);
  const seats = [...T.seats.map((t, k) => ({ name: `seat ${k + 1}`, t })), { name: 'the look back', t: T.lookSeat }];
  const held = [];
  for (const s of seats) {
    const n0 = await page.evaluate(() => window.__v2drawn().n);
    await seek(page, s.t, 14);
    await framesDone(page, 3);
    // Read only a frame drawn after the seek, never a stale capture.
    let d = await page.evaluate(() => window.__v2drawn());
    for (let tries = 0; d.n <= n0 + 2 && tries < 20; tries++) { await framesDone(page, 2); d = await page.evaluate(() => window.__v2drawn()); }
    if (!(d.n > n0 + 2)) { bad.push(`${s.name}: no frame drawn after the seek (capture ${n0} to ${d.n})`); continue; }
    held.push(`${s.name} bank ${f2(d.bank)} view ${f2(d.fov - page.__fov0)}`);
    if (!(d.bank < BANK_SEAT)) bad.push(`${s.name} (${f2(s.t)} s): bank ${f2(d.bank)} deg`);
    if (!(Math.abs(d.fov - page.__fov0) < FOV_EPS)) bad.push(`${s.name} (${f2(s.t)} s): view ${d.fov} (rest ${page.__fov0})`);
  }
  await key(page, 'Escape');
  check('f', `bank and view: bank ${BANK_FLIGHT}+ deg and view above rest in every flight; under ${BANK_SEAT} deg and the view at rest at every seat`, !bad.length,
    bad.join('; ') || `${fl.map((x) => `${x.name} bank ${f2(x.bank)} view +${f2(x.fov)} (${x.nfr} fr)`).join(', ')}; held: ${held.join(', ')}`);
}

// ── c: the subject at every seat ──
async function seatsCheck(page) {
  const ve = page.__ve, T = ve.T;
  await settleHome(page);
  if (!(await startV2(page))) { check('c', 'seats: v2 started through window.__minute', false); return; }
  const bad = [];
  const notes = [];
  for (let k = 0; k < ve.stops.length; k++) {
    const st = ve.stops[k];
    const ts = [T.seats[k] + 0.6, (T.seats[k] + T.outs[k]) / 2, T.outs[k] - 0.4].map((x) => +x.toFixed(2));
    for (const t of ts) {
      await seek(page, t, 6);
      await wait(900);
      const s = await page.evaluate((i) => {
        const n = window.__v2.n;
        const layer = [...document.querySelectorAll('div')].find((d) => d.children.length === n && /pointer-events-none/.test(d.className) && /inset-0/.test(d.className));
        let label = null;
        if (layer) {
          const el = layer.children[i];
          if (el && el.style.display !== 'none') {
            const nm = el.children[0] || el;
            label = { name: window.__v2norm(nm.textContent), op: window.__v2opOf(nm), box: window.__v2box(el) };
          }
        }
        const sc = window.__scene, cam = sc.camera, p = window._store.getState().curPos[i];
        cam.updateMatrixWorld();
        const v = cam.position.clone();
        v.set(p[0], p[1], p[2]);
        const off = sc.nodeOffset;
        if (off && off.length >= n * 3) { v.x += off[i * 3]; v.y += off[i * 3 + 1]; v.z += off[i * 3 + 2]; }
        const dist = v.distanceTo(cam.position);
        v.project(cam);
        const r = sc.nodeRadius ? sc.nodeRadius(i) : 0;
        const rpx = r * innerHeight / (2 * dist * Math.tan(cam.fov * Math.PI / 360));
        const x = (v.x * 0.5 + 0.5) * innerWidth, y = (-v.y * 0.5 + 0.5) * innerHeight;
        const st = window.__minute.state();
        return {
          subject: st.labels ? st.labels.subject : null, front: v.z < 1, x, y, rpx,
          disc: { l: x - rpx, t: y - rpx, r: x + rpx, b: y + rpx }, label,
          bars: window.__v2bars(), hud: window.__v2hud(), cap: window.__v2caption(), W: innerWidth, H: innerHeight,
        };
      }, st.i);
      const where = `stop ${k + 1} ${t} s`;
      if (s.subject !== st.i) bad.push(`${where}: subject ${s.subject}, not ${st.i}`);
      if (!s.front || s.x < 0 || s.x > s.W || s.y < 0 || s.y > s.H) bad.push(`${where}: sphere centre ${f2(s.x)},${f2(s.y)} off screen`);
      if (!s.label || s.label.op < 0.5 || s.label.name !== ve.names[st.i]) bad.push(`${where}: name ${s.label ? `"${s.label.name}" opacity ${f2(s.label.op)}` : 'not drawn'} (want "${ve.names[st.i]}")`);
      const others = [...s.bars.bars.map((b, j) => ({ what: `bar ${j + 1}`, box: b.vis })), ...(s.hud.on ? [{ what: 'the counter block', box: s.hud.box }] : []), ...(s.cap.on ? [{ what: 'the caption', box: s.cap.box }] : [])];
      for (const o of others) {
        if (meets(s.disc, o.box)) bad.push(`${where}: the sphere (${f2(s.rpx)} px) meets ${o.what}`);
        if (s.label && meets(s.label.box, o.box)) bad.push(`${where}: the name meets ${o.what}`);
      }
      if (t === ts[1]) notes.push(`stop ${k + 1} ${f2(s.rpx)} px at ${Math.round(s.x)},${Math.round(s.y)}`);
      if (k === 0 && t === ts[0]) notes.unshift(`bars by ${s.bars.how} (${s.bars.bars.length}), counter by ${s.hud.how}`);
    }
  }
  await key(page, 'Escape');
  check('c', 'seats: the subject sphere on screen, named, clear of the bars, the counter block and the caption', !bad.length,
    bad.slice(0, 6).join('; ') || notes.join('; '));
}

// ── g: streaks ──
async function shot(page) {
  return page.screenshot({ encoding: 'base64' });
}
// Pixels of three pictures: `noise` those where a and c (the same held frame
// shown twice) differ; `signal` those where b (the object hidden) differs from
// both a and c while a and c agree: what the object alone draws, with the
// frame's own flicker (breathing, twinkle) left out.
async function diffShots(page, a, b, c) {
  return page.evaluate(async (a, b, c) => {
    const load = (s) => new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = rej; im.src = `data:image/png;base64,${s}`; });
    const ims = await Promise.all([load(a), load(b), load(c)]);
    const w = ims[0].width, h = ims[0].height;
    const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
    const g = cv.getContext('2d', { willReadFrequently: true });
    const px = ims.map((im) => { g.clearRect(0, 0, w, h); g.drawImage(im, 0, 0); return g.getImageData(0, 0, w, h).data; });
    const dif = (x, y, i) => Math.abs(x[i] - y[i]) + Math.abs(x[i + 1] - y[i + 1]) + Math.abs(x[i + 2] - y[i + 2]) > 30;
    let signal = 0, noise = 0;
    for (let i = 0; i < px[0].length; i += 4) {
      const ac = dif(px[0], px[2], i);
      if (ac) noise++;
      else if (dif(px[0], px[1], i) && dif(px[2], px[1], i)) signal++;
    }
    return { signal, noise, total: w * h };
  }, a, b, c);
}
// The scene's renderable objects with whether each is drawn (it and every
// ancestor visible).
const SCENE_OBJECTS = `(() => {
  let root = window.__scene.instancedMesh;
  while (root && root.parent) root = root.parent;
  const out = [];
  if (!root) return out;
  root.traverse((o) => {
    if (!(o.isMesh || o.isPoints || o.isLine)) return;
    if (o === window.__scene.instancedMesh || o === window.__scene.edgeMesh) return;
    let drawn = true;
    for (let e = o; e; e = e.parent) if (!e.visible) { drawn = false; break; }
    out.push({ uuid: o.uuid, name: o.name || '', pname: o.parent ? o.parent.name || '' : '', type: o.type, drawn, n: o.geometry && o.geometry.attributes && o.geometry.attributes.position ? o.geometry.attributes.position.count : 0 });
  });
  return out;
})()`;
// Hide (or show again) an object and its children by their layers (the
// camera draws layer 0; the components do not touch layers).
const setHidden = (page, uuid, hide) => page.evaluate((uuid, hide) => {
  let root = window.__scene.instancedMesh;
  while (root && root.parent) root = root.parent;
  const o = root.getObjectByProperty('uuid', uuid);
  if (!o) return false;
  o.traverse((x) => {
    if (hide) { x.__v2mask = x.layers.mask; x.layers.set(31); } else if (x.__v2mask != null) { x.layers.mask = x.__v2mask; delete x.__v2mask; }
  });
  return true;
}, uuid, hide);
// The picture with the object against without it, and the noise of two
// pictures of the same held frame.
async function toggleSignal(page, uuid) {
  await framesDone(page, 4);
  const a = await shot(page);
  await setHidden(page, uuid, true);
  await framesDone(page, 4);
  const b = await shot(page);
  await setHidden(page, uuid, false);
  await framesDone(page, 4);
  const c = await shot(page);
  return diffShots(page, a, b, c);
}
// Drawn: at least 300 pixels and 0.05 percent of the frame that only the
// object accounts for.
const drawnBy = (x) => x.signal >= Math.max(300, 0.0005 * x.total);
async function streaksCheck(page) {
  const ve = page.__ve, T = ve.T;
  await settleHome(page);
  if (!(await startV2(page))) { check('g', 'streaks: v2 started through window.__minute', false); return; }
  const k = Math.min(1, ve.stops.length - 1);
  const flightT = +((T.legs[k] + T.seats[k]) / 2).toFixed(2);
  const seatT = +(T.seats[k] + 0.3).toFixed(2);
  await seek(page, seatT, 14);
  const atSeat = await page.evaluate(SCENE_OBJECTS);
  await seek(page, flightT, 14);
  const warp = await page.evaluate(() => window.__scene.cine.warp);
  const inFlight = await page.evaluate(SCENE_OBJECTS);
  const seatDrawn = new Map(atSeat.map((o) => [o.uuid, o.drawn]));
  let how, obj = null, sig = null;
  const named = inFlight.filter((o) => /streak|warp/i.test(o.name) || /streak|warp/i.test(o.pname));
  if (named.length) {
    how = `by its name "${named[0].name || named[0].pname}"`;
    obj = named[0];
    sig = await toggleSignal(page, obj.uuid);
  } else {
    let cands = inFlight.filter((o) => o.drawn && seatDrawn.get(o.uuid) === false);
    how = 'as the object drawn in flight and not at the seat, confirmed by pixels';
    if (!cands.length) {
      cands = inFlight.filter((o) => o.drawn && (o.type === 'Points' || o.type === 'LineSegments' || o.type === 'Line' || o.type === 'Mesh')).slice(0, 12);
      how = 'by pixels, as the drawn object whose hiding changes the flight picture most';
    }
    let best = null;
    for (const c of cands) {
      const s = await toggleSignal(page, c.uuid);
      if (!best || s.signal > best.sig.signal) best = { c, sig: s };
    }
    if (best && drawnBy(best.sig)) { obj = best.c; sig = best.sig; }
    how += ` (${cands.length} candidates)`;
  }
  const bad = [];
  if (!(warp > 0.5)) bad.push(`warp ${f2(warp)} at ${flightT} s, not above 0.5`);
  if (!obj) bad.push('no streak object found');
  else if (!drawnBy(sig)) bad.push(`in flight hiding it changes ${sig.signal} px (noise ${sig.noise} px)`);
  let seatNote = '';
  if (obj) {
    await seek(page, seatT, 14);
    const o = (await page.evaluate(SCENE_OBJECTS)).find((x) => x.uuid === obj.uuid);
    if (o && o.drawn) {
      const s2 = await toggleSignal(page, obj.uuid);
      seatNote = `at the seat drawn, hiding changes ${s2.signal} px (noise ${s2.noise})`;
      if (drawnBy(s2)) bad.push(`at the seat (${seatT} s) it still draws: ${s2.signal} px (noise ${s2.noise})`);
    } else seatNote = 'at the seat not drawn (hidden)';
  }
  await key(page, 'Escape');
  check('g', 'streaks: drawn in flight (warp above 0.5), not at a seat', !bad.length,
    `${bad.join('; ') || 'ok'}; decided ${how}; ${obj ? `${obj.type} "${obj.name}" (${obj.n} points), in flight ${f2(flightT)} s warp ${f2(warp)}: ${sig.signal} px changed (noise ${sig.noise}); ${seatNote}` : ''}`);
}

// ── h: radii ──
async function radiiCheck(page) {
  const ve = page.__ve, T = ve.T;
  await settleHome(page);
  if (!(await startV2(page))) { check('h', 'radii: v2 started through window.__minute', false); return; }
  const tWave = T.morph1 + 0.3;
  await seek(page, tWave, 14);
  const radii = () => page.evaluate(() => { const f = window.__scene.nodeRadius; return f ? window.__v2.rDeaths.map((x, i) => f(i)) : null; });
  const worst = (got, exp) => {
    let w = 0, at = -1;
    got.forEach((x, i) => { const e = Math.abs(x - exp[i]); if (!(e <= w)) { w = e; at = i; } });
    return { w, at };
  };
  const bad = [];
  const g1 = await radii();
  const cine = await page.evaluate(() => window.__scene.cine.wave);
  let n1 = '';
  if (!g1) bad.push('sceneRefs.nodeRadius missing');
  else {
    const r = worst(g1, ve.rDeaths);
    n1 = `after the wave (${f2(tWave)} s, wave ${f2(cine)}) worst ${r.w.toExponential(1)}`;
    if (r.w > 1e-6) bad.push(`after the wave: ${ve.names[r.at]} drawn ${f2(g1[r.at])}, deaths radius ${f2(ve.rDeaths[r.at])}`);
  }
  await seek(page, T.end - 0.4, 6);
  await page.evaluate(() => window.__minute.resume());
  await settleHome(page);
  await wait(1500);
  const g2 = await radii();
  let n2 = '';
  if (g2) {
    const r = worst(g2, ve.rPapers);
    n2 = `after the end worst ${r.w.toExponential(1)}`;
    if (r.w > 1e-6) bad.push(`after the end: ${ve.names[r.at]} drawn ${f2(g2[r.at])}, papers radius ${f2(ve.rPapers[r.at])}`);
  }
  check('h', 'radii: every sphere at its deaths radius after the wave, at its papers radius after the end', !bad.length,
    `${bad.join('; ') || 'ok'}; ${ve.n} spheres; ${n1}; ${n2}`);
}

// ── n: the look back ──
// Every sphere with a deaths size inside the frame's sides, under the top bar
// and above the caption block's top (the plan limits the push in so).
async function lookCheck(page) {
  const ve = page.__ve, T = ve.T;
  await settleHome(page);
  if (!(await startV2(page))) { check('n', 'the look back: v2 started through window.__minute', false); return; }
  const t = +(T.pull0 - 0.05).toFixed(3);
  await seek(page, t, 14);
  await wait(300);
  const s = await page.evaluate(() => {
    const sc = window.__scene, cam = sc.camera, cur = window._store.getState().curPos, n = window.__v2.n, off = sc.nodeOffset;
    cam.updateMatrixWorld();
    const v = cam.position.clone();
    const pts = [];
    for (let i = 0; i < n; i++) {
      const p = cur[i];
      v.set(p[0], p[1], p[2]);
      if (off && off.length >= n * 3) { v.x += off[i * 3]; v.y += off[i * 3 + 1]; v.z += off[i * 3 + 2]; }
      v.project(cam);
      pts.push({ x: (v.x * 0.5 + 0.5) * innerWidth, y: (-v.y * 0.5 + 0.5) * innerHeight, front: v.z < 1 && v.z > -1 });
    }
    const bars = window.__v2bars().bars;
    let top = 0, bot = innerHeight;
    for (const b of bars) { if (b.edge === 'top') top = Math.max(top, b.vis.b); else bot = Math.min(bot, b.vis.t); }
    // The caption block's top, when the caption is up.
    const cap = window.__v2caption();
    const capTop = cap.on && cap.box ? cap.box.t : null;
    if (capTop != null) bot = Math.min(bot, capTop);
    return { pts, top, bot, capTop, W: innerWidth, H: innerHeight, bars: bars.length, wave: sc.cine.wave };
  });
  const inside = (p) => p.front && p.x >= 0 && p.x <= s.W && p.y >= s.top && p.y <= s.bot;
  const bad = [];
  const outStops = ve.stops.filter((st) => !inside(s.pts[st.i]));
  for (const st of outStops) { const p = s.pts[st.i]; bad.push(`${ve.names[st.i]} at ${Math.round(p.x)},${Math.round(p.y)}${p.front ? '' : ' behind'}`); }
  const withSphere = ve.deathSphere.map((x, i) => (x ? i : -1)).filter((i) => i >= 0);
  const inCount = withSphere.filter((i) => inside(s.pts[i])).length;
  const share = withSphere.length ? inCount / withSphere.length : 1;
  const outside = withSphere.filter((i) => !inside(s.pts[i]));
  if (outside.length) bad.push(`${outside.length} of ${withSphere.length} spheres with a deaths size outside: ${outside.slice(0, 6).map((i) => `${ve.names[i]} at ${Math.round(s.pts[i].x)},${Math.round(s.pts[i].y)}`).join(', ')}`);
  if (s.capTop == null) bad.push('no caption on screen to measure against');
  if (s.bars < 2) bad.push(`${s.bars} bars on screen`);
  await key(page, 'Escape');
  check('n', 'the look back: at the end of its hold the four stops and every deaths sphere inside the frame\'s sides, under the top bar and above the caption block', !bad.length,
    `${bad.join('; ') || 'ok'}; at ${f2(t)} s (wave ${f2(s.wave)}): ${inCount} of ${withSphere.length} deaths spheres inside (${(share * 100).toFixed(1)} percent); stops ${ve.stops.length - outStops.length} of ${ve.stops.length}; band ${Math.round(s.top)} to ${Math.round(s.bot)} of ${s.H} (caption top ${s.capTop == null ? 'none' : Math.round(s.capTop)})`);
}

// ── i: exits ──
const AT_REST = `(() => {
  const c = window.__scene.cine || {}, rest = window.__v2.rest;
  const diff = Object.keys(rest).filter((k) => !(c[k] === rest[k] || (typeof c[k] === 'number' && typeof rest[k] === 'number' && Math.abs(c[k] - rest[k]) < 1e-9)));
  const extra = Object.keys(c).filter((k) => !(k in rest));
  const d = window.__v2drawn();
  return {
    active: !!window.__v2Minute.getState().active, cineDiff: diff.map((k) => k + ' ' + c[k]), extra, data: window.__scene.cineData == null,
    fov: window.__scene.camera.fov, drawnFov: d.fov, bank: d.bank, frames: d.n,
    bars: window.__v2bars().bars.length, hud: window.__v2hud().on, band: window.__v2homeBand().shown,
    selected: window._store.getState().selectedNode ? window._store.getState().selectedNode.index : null,
  };
})()`;
function restBad(s, fov0, { band = true } = {}) {
  const bad = [];
  if (s.active) bad.push('still playing');
  if (s.cineDiff.length) bad.push(`cine ${s.cineDiff.join(', ')}`);
  if (!s.data) bad.push('cineData not null');
  if (!(Math.abs(s.fov - fov0) < 1e-6) || !(Math.abs(s.drawnFov - fov0) < 1e-6)) bad.push(`view ${s.fov} drawn ${s.drawnFov} (rest ${fov0})`);
  if (!(s.bank < BANK_REST)) bad.push(`bank ${f2(s.bank)} deg`);
  if (s.bars) bad.push(`${s.bars} bars on screen`);
  if (s.hud) bad.push('the counter block on screen');
  if (band && s.band !== BAND_PRIMARIES) bad.push(`${s.band} home band primary buttons on screen, not ${BAND_PRIMARIES}`);
  return bad;
}
async function restAfter(page) {
  try { await settleHome(page, 20000); } catch { /* measured below */ }
  await framesDone(page, 4);
  return page.evaluate(AT_REST);
}
async function exitsCheck(page) {
  const ve = page.__ve, T = ve.T;
  const fov0 = page.__fov0;
  const k = Math.min(1, ve.stops.length - 1);
  const midLeg = +((T.legs[k] + T.seats[k]) / 2).toFixed(2);
  const midHold = +((T.seats[k] + T.outs[k]) / 2).toFixed(2);
  const out = [];
  const run = async (name, fn) => {
    await settleHome(page);
    if (!(await startV2(page))) { out.push({ name, bad: ['v2 did not start through window.__minute'] }); return; }
    let note = '', bad = [];
    try { ({ note = '', bad = [] } = (await fn()) || {}); } catch (e) { bad.push(`threw ${e.message}`); }
    out.push({ name, note, bad });
  };
  await run('Escape in mid leg', async () => {
    await playFrom(page, midLeg);
    await key(page, 'Escape');
    const s = await restAfter(page);
    return { bad: restBad(s, fov0), note: `bank ${s.bank.toFixed(3)}` };
  });
  await run('Space through every act', async () => {
    // startV2 holds the clock at 0: play on, as from a press.
    await page.evaluate(() => window.__minute.resume());
    await wait(300);
    const bad = [];
    const t = await page.evaluate(() => window.__minute.state().t || 0);
    const ahead = T.acts.filter((a) => a > t + 1e-6);
    for (let j = 0; j <= ahead.length; j++) {
      await key(page, ' ');
      if (j === ahead.length) break;
      try {
        await page.waitForFunction((a, n) => { const s = window.__minute.state(); return s.t != null && s.t >= a - 0.05 && window.__v2Minute.getState().act === n; }, { timeout: 4000, polling: 16 }, ahead[j], T.acts.indexOf(ahead[j]));
      } catch { bad.push(`press ${j + 1} did not land on act ${T.acts.indexOf(ahead[j])} at ${f2(ahead[j])} s`); }
      await wait(250);
    }
    const s = await restAfter(page);
    return { bad: [...bad, ...restBad(s, fov0)], note: `${ahead.length} acts then the end` };
  });
  await run('a drag in mid flight', async () => {
    await playFrom(page, midLeg);
    const x0 = VIEW.width / 2, y0 = VIEW.height / 2;
    if (MOBILE && page.touchscreen.touchStart) {
      await page.touchscreen.touchStart(x0, y0);
      for (let q = 1; q <= 10; q++) await page.touchscreen.touchMove(x0 + q * 15, y0 + q * 3);
      await page.touchscreen.touchEnd();
    } else {
      await page.mouse.move(x0, y0);
      await page.mouse.down();
      for (let q = 1; q <= 10; q++) await page.mouse.move(x0 + q * 20, y0 + q * 4);
      await page.mouse.up();
    }
    let ended = true;
    try { await page.waitForFunction('!window.__v2Minute.getState().active', { timeout: 3000, polling: 16 }); } catch { ended = false; }
    const s = await restAfter(page);
    return { bad: [...(ended ? [] : ['the story did not end within 3 s of the drag']), ...restBad(s, fov0)] };
  });
  await run('a click that selects a sphere', async () => {
    await playFrom(page, midHold);
    const p = await page.evaluate((i) => {
      const sc = window.__scene, cam = sc.camera, q = window._store.getState().curPos[i], n = window.__v2.n;
      cam.updateMatrixWorld();
      const v = cam.position.clone();
      v.set(q[0], q[1], q[2]);
      const off = sc.nodeOffset;
      if (off && off.length >= n * 3) { v.x += off[i * 3]; v.y += off[i * 3 + 1]; v.z += off[i * 3 + 2]; }
      v.project(cam);
      return { x: (v.x * 0.5 + 0.5) * innerWidth, y: (-v.y * 0.5 + 0.5) * innerHeight };
    }, ve.stops[k].i);
    if (MOBILE) await page.touchscreen.tap(p.x, p.y);
    else await page.mouse.click(p.x, p.y);
    let picked = null;
    try {
      await page.waitForFunction('window._store.getState().selectedNode != null && !window.__v2Minute.getState().active', { timeout: 3000, polling: 16 });
      picked = await page.evaluate(() => window._store.getState().selectedNode.index);
    } catch { /* reported */ }
    const bad = [];
    if (picked == null) bad.push(`the click at ${Math.round(p.x)},${Math.round(p.y)} selected nothing or the story played on`);
    await wait(2500);
    await framesDone(page, 4);
    const s1 = await page.evaluate(AT_REST);
    bad.push(...restBad(s1, fov0, { band: false }));
    await page.evaluate(() => window._store.getState().deselect());
    const s2 = await restAfter(page);
    if (s2.band !== BAND_PRIMARIES) bad.push(`after closing the card ${s2.band} home band primary buttons on screen, not ${BAND_PRIMARIES}`);
    return { bad, note: picked == null ? '' : `selected ${ve.names[picked]}` };
  });
  const badAll = out.filter((x) => x.bad.length);
  check('i', 'exits: Escape, Space, a drag, a click: cine at rest, view at rest, bank 0, bars and counter gone, home band back', !badAll.length,
    out.map((x) => `${x.name}: ${x.bad.length ? `FAIL ${x.bad.join(', ')}` : 'ok'}${x.note ? ` (${x.note})` : ''}`).join(' | '));
}

// ── j: resize ──
async function resizeCheck(page) {
  const ve = page.__ve, T = ve.T;
  await settleHome(page);
  if (!(await startV2(page))) { check('j', 'resize: v2 started through window.__minute', false); return; }
  const k = Math.min(1, ve.stops.length - 1);
  await seek(page, +((T.seats[k] + T.outs[k]) / 2).toFixed(2), 8);
  await page.setViewport(RESIZED);
  await wait(1200);
  await framesDone(page, 6);
  const s = await page.evaluate(() => ({ W: innerWidth, H: innerHeight, bars: window.__v2bars(), hud: window.__v2hud(), cap: window.__v2caption() }));
  const bad = [];
  if (s.W !== RESIZED.width || s.H !== RESIZED.height) bad.push(`the window is ${s.W}x${s.H}`);
  const top = s.bars.bars.filter((b) => b.edge === 'top'), bot = s.bars.bars.filter((b) => b.edge === 'bottom');
  if (!top.length || !bot.length) bad.push(`${top.length} top and ${bot.length} bottom bars on screen`);
  for (const b of s.bars.bars) {
    if (b.box.l > 0.5 || b.box.r < s.W - 0.5) bad.push(`a ${b.edge} bar spans ${f2(b.box.l)} to ${f2(b.box.r)} of ${s.W}`);
    if (b.edge === 'top' && b.vis.t > 0.5) bad.push(`the top bar starts at ${f2(b.vis.t)}`);
    if (b.edge === 'bottom' && b.vis.b < s.H - 0.5) bad.push(`the bottom bar ends at ${f2(b.vis.b)} of ${s.H}`);
  }
  if (!s.hud.on) bad.push('the counter block not on screen');
  else {
    const h = s.hud.box;
    if (h.l < 0 || h.t < 0 || h.r > s.W || h.b > s.H) bad.push(`the counter block ${JSON.stringify(h)} outside ${s.W}x${s.H}`);
    if (s.cap.on && meets(h, s.cap.box)) bad.push('the counter block meets the caption');
  }
  await page.setViewport(VIEW);
  await wait(600);
  await key(page, 'Escape');
  await settleHome(page);
  check('j', `resize: ${VIEW.width}x${VIEW.height} to ${RESIZED.width}x${RESIZED.height} in mid story, the bars and the counter block fit the new window`, !bad.length,
    bad.join('; ') || `bars ${s.bars.bars.map((b) => `${b.edge} ${Math.round(b.box.r - b.box.l)}x${Math.round(b.vis.b - b.vis.t)}`).join(', ')}; counter ${s.hud.box ? `${Math.round(s.hud.box.l)},${Math.round(s.hud.box.t)} to ${Math.round(s.hud.box.r)},${Math.round(s.hud.box.b)}` : '-'}`);
}

// ── k: reduced motion ──
async function reducedCheck() {
  const page = await openHome({ reduced: true });
  const T = page.__ve.T;
  const r = await playWhole(page, 'edge2', T.end + 30);
  if (!r.pressed || r.startAt == null) { check('k', 'reduced: the v2 play started', false, r.pressed ? 'never started' : 'window.__minute.seek returned false'); return; }
  const S = r.samples;
  const moved = S.filter((s) => ['warp', 'roll', 'fovAdd', 'push'].some((k) => !(Math.abs(s.cine[k] || 0) < 1e-12)));
  const maxBank = S.reduce((m, s) => Math.max(m, Number.isFinite(s.drawn.bank) ? s.drawn.bank : 0), 0);
  const maxFov = S.reduce((m, s) => Math.max(m, Number.isFinite(s.drawn.fov) ? Math.abs(s.drawn.fov - page.__fov0) : 0), 0);
  const pressToHome = r.homeAt == null ? null : (r.homeAt - r.startAt + r.pressToStart) / 1000;
  const ok = !moved.length && S.length > 0 && r.homeAt != null && pressToHome <= T.end + END_SLACK
    && maxBank < BANK_REST && maxFov < FOV_EPS;
  check('k', 'reduced: warp, roll, fovAdd and push 0 on every frame, no drawn bank or wider view, and home at the end', ok,
    `${S.length} frames; ${moved.length ? `${moved.length} frames move, first at ${f2(moved[0].t)} s: warp ${moved[0].cine.warp} roll ${moved[0].cine.roll} fovAdd ${moved[0].cine.fovAdd} push ${moved[0].cine.push}` : 'all 0'}; drawn bank at most ${maxBank.toFixed(3)} deg, view off rest at most ${maxFov.toFixed(3)} deg; press to home ${f2(pressToHome)} s (T.end ${f2(T.end)})`);
}

// ── l, m: version 1 ──
async function v1Check(page) {
  await settleHome(page);
  const r = await playWhole(page, 'edge', 200);
  if (!r.pressed || r.startAt == null) { check('l', 'version 1: the "Fly to the edge" play started through window.__minute', false, r.pressed ? 'never started' : 'window.__minute.seek returned false'); return null; }
  const S = r.samples;
  const kindBad = S.find((s) => s.kind !== 'edge');
  const onAt = S.find((s) => s.cine.on);
  check('l', 'version 1: "Fly to the edge" (through window.__minute) plays kind edge to its end, sceneRefs.cine.on false throughout', !kindBad && !onAt && r.endAt != null,
    `${S.length} frames over ${f2(r.endAt == null ? null : (r.endAt - r.startAt) / 1000)} s; ${kindBad ? `kind ${kindBad.kind} at ${f2(kindBad.t)} s` : 'kind edge throughout'}; ${onAt ? `cine.on true at ${f2(onAt.t)} s` : 'cine.on false throughout'}`);
  return r.dts;
}
const mean = (a) => (a && a.length ? a.reduce((s, x) => s + x, 0) / a.length : null);
const pct = (a, p) => { if (!a || !a.length) return null; const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(p * s.length))]; };

let code = 0;
try {
  const page = await openHome();
  console.log(`verify-edge2 ${MOBILE ? 'phone 390x844' : '1440x900'}; tier ${page.__ve.tier}; ${page.__ve.n} diseases; T.end ${f2(page.__ve.T.end)} s; rest view ${f2(page.__fov0)} deg`);
  if (want('a')) await homeCheck(page);
  if (['b', 'd', 'e', 'f', 'm'].some(want)) { await v2Play(page); await settleHome(page); }
  if (want('f')) await bankCheck(page);
  if (want('c')) await seatsCheck(page);
  if (want('g')) await streaksCheck(page);
  if (want('h')) await radiiCheck(page);
  if (want('n')) await lookCheck(page);
  if (want('i')) await exitsCheck(page);
  if (want('j')) await resizeCheck(page);
  let v1Frames = null;
  if (want('l') || want('m')) v1Frames = await v1Check(page);
  if (want('m')) {
    report('m', 'frames: the mean frame time over a whole play',
      `v2 ${f2(mean(v2Frames))} ms (95th percentile ${f2(pct(v2Frames, 0.95))}, ${v2Frames ? v2Frames.length : 0} frames); version 1 ${f2(mean(v1Frames))} ms (95th percentile ${f2(pct(v1Frames, 0.95))}, ${v1Frames ? v1Frames.length : 0} frames)`);
  }
  if (want('k')) await reducedCheck();
  const pageErrs = errors.filter((e) => e.kind === 'page');
  if (pageErrs.length) check('-', 'no page errors over the whole run', false, pageErrs.slice(0, 3).map((e) => e.text).join(' | '));
} catch (e) {
  console.error(`verify-edge2: ${e.stack || e.message}`);
  code = 1;
} finally {
  for (const b of browsers) await b.close().catch(() => {});
}
console.log(`${pass} of ${pass + fail} checks passed`);
if (!code && pass + fail === 0 && !(ONLY && ONLY.size === 1 && ONLY.has('m'))) { console.error(`verify-edge2: no check ran\n${usage}`); process.exit(2); }
process.exit(code || (fail ? 1 : 0));
