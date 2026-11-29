// tools/verify-opening.mjs
// Checks for the opening story (story kind 'intro'): what a first-time visitor
// sees after the title page, in place of the 25 second film (which stays
// behind ?opening=film).
//
//   node tools/with-server.mjs --port 5344 -- tools/verify-opening.mjs [--mobile] [--only a,b,...]
//
// Runs on the dev server at 1440x900, or with --mobile at 390x844 (scale 2,
// touch, as tools/verify-edge2.mjs sets a phone). Every check that plays a
// first visit opens its own browser, so nothing is stored between them (no
// seen key); a returning visitor has localStorage['medgalaxy.opening.seen']
// set before load. Nothing the story shows is typed in here: the stops come
// from src/utils/edgeStory2.js (introStops), the timeline from edge2Timeline
// over them with the opening's options (the hero from edgeStory.js filmHero,
// the touch words when helpers.isMob() says a phone, as the engine decides),
// compared with the engine's own times; the rest values from CINE_REST,
// reading times from src/utils/storyTiming.js (readMs), names from
// src/content/plainWords.js. Each check prints one line, ok or FAIL, with the
// numbers it measured; k and l only report. Exit 0 only when every check
// passed, 1 when any failed, 2 on a usage error.
//
// Checks (letters for --only):
//   a  first visit: the title is up with no seen key; after a click the sheet
//      (sceneRefs.filmDip.a) is at 1 within 0.5 s, the story is active with
//      kind 'intro' within 1.2 s of the click, the sheet is 0 by 1.5 s after
//      the story's start, and no home chrome (header, home band, hint chips)
//      is visible from the click to the story's end. Done twice: a late click
//      (the fly-in landed) and an early one (as soon as the fly-in is in
//      flight); for the early one, no frame between the click and the dark
//      (the sheet under 0.5) shows the spheres or the camera jump (the
//      spheres' drawn screen positions, frame to frame: a frame whose move
//      stands out from the frames on both sides; the speed of the fly-in's
//      force-land under the rising sheet is printed); both open the story with the camera at the
//      same distance from the origin (home's resting seat: CAM_DIST)
//   b  captions: in the late click's play, the captions come in the order
//      what, centre, outer, edge, deaths, hero, distance, explore, each the
//      text edge2Timeline builds from the page's data, each line in the
//      caption box at least its reading time (less LINE_TOL); the engine's
//      times equal the recomputed timeline
//   c  the hero: during the hero caption cine.markI is the hero's index,
//      cine.mark reaches 1, the object cine-hero-mark is drawn, and the
//      hero's name (plainName) is on screen
//   d  the end: the story inactive, the two home buttons on screen, the
//      header visible, the hints shown, the seen key '1', sceneRefs.cine at
//      rest, cineData null, the sheet 0, the drawn view and bank at rest, the
//      bars and the counter block gone. The play's length is reported
//   e  "skip intro" (the pill's own text) pressed 3 s into the story, and
//      Escape pressed 0.4 s in: each ends at home as d
//   f  a returning visitor (the key set): no title, no story, home at once
//   g  the key set and a replay ("Replay the opening", which loads the page
//      with film=1): the title, a click, the story; the address has no
//      film=1 once it plays
//   h  reduced motion, first visit: no title, the story starts by itself;
//      warp, roll, fovAdd and push 0, the streaks not drawn, no drawn bank or
//      wider view on every sampled frame; it ends as d
//   i  ?opening=film, first visit: after the click the film plays
//      (overtureActive true, the story not active) and ends at home
//   j  in the late click's play, the caption block and the counter block lie
//      inside the frame on every sampled frame they are up; held at the look
//      back's end (T.pull0 less 0.05 s), the three stops' spheres are in
//      front and inside the frame
//   k  (a report) frames on a cold load: from the click to the story's end
//      the longest frame and the mean, the longest in the 3 s around the
//      launch (T.legs[0]), and the plan's state there (state() sliceMs,
//      slices, planDoneT); without and with 4 times CPU throttling
//   l  (a report, desktop run only) a phone held sideways, 844x390: the
//      play's length, whether the caption and counter blocks stay inside the
//      frame, and the share of the frame's width the map fills at the look
//      back
import puppeteer from 'puppeteer-core';
import { readFileSync, writeFileSync } from 'node:fs';

const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const BASE = process.env.MG_URL;
const argv = process.argv.slice(2);
const usage = 'usage: node tools/verify-opening.mjs [--mobile] [--only a,b,...]';
const ALL = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j', 'k', 'l'];
let ONLY = null;
for (let i = 0; i < argv.length; i++) {
  if (argv[i] === '--mobile') continue;
  if (argv[i] === '--only' && argv[i + 1]) {
    ONLY = new Set(argv[++i].split(',').map((s) => s.trim()).filter(Boolean));
    for (const n of ONLY) if (!ALL.includes(n)) { console.error(`unknown check: ${n}\n${usage}\nchecks: ${ALL.join(', ')}`); process.exit(2); }
    continue;
  }
  console.error(`unknown option: ${argv[i]}\n${usage}`); process.exit(2);
}
if (ONLY && !ONLY.size) { console.error(`--only names no check\n${usage}`); process.exit(2); }
if (!BASE) { console.error('verify-opening: run through tools/with-server.mjs (MG_URL is not set)'); process.exit(2); }
const MOBILE = argv.includes('--mobile');
const want = (k) => !ONLY || ONLY.has(k);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const VIEW = MOBILE
  ? { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true }
  : { width: 1440, height: 900, deviceScaleFactor: 1 };
const SIDEWAYS = { width: 844, height: 390, deviceScaleFactor: 2, isMobile: true, hasTouch: true };
const src = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const SEEN_KEY = (/FILM_SEEN_KEY\s*=\s*'([^']+)'/.exec(src('src/utils/filmSeen.js')) || [])[1];
const FOV_REST = Number((/fov:\s*(\d+(?:\.\d+)?)/.exec(src('src/App.jsx')) || [])[1]);
if (!SEEN_KEY || !Number.isFinite(FOV_REST)) { console.error('verify-opening: FILM_SEEN_KEY (src/utils/filmSeen.js) or the camera fov (src/App.jsx) not found'); process.exit(2); }

// Bounds of the checks.
const SHEET_UP_S = 0.5;      // a: the sheet at 1 within this of the click
const START_S = 1.2;         // a: the story active within this of the click
const SHEET_DOWN_S = 1.5;    // a: the sheet 0 by this after the story's start
const CAM_DIST = MOBILE ? 1920 : 1120; // a: home's resting seat, the story's first frame
const CAM_TOL = 1;
const LINE_TOL = 0.15;       // b: a line may be short of its reading time by this
const BANK_REST = 0.05;      // d, h: degrees of drawn bank at most
const FOV_EPS = 1e-3;        // d, h: the drawn view at rest
const END_SLACK = 3;         // d: the story ends within T.end + this
const ORDER = ['what', 'centre', 'outer', 'edge', 'deaths', 'hero', 'distance', 'explore'];

let pass = 0, fail = 0;
const check = (id, name, ok, detail) => {
  if (ok) pass++; else fail++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} (${id}) ${name}${detail ? `  ${detail}` : ''}`);
};
const report = (id, name, detail) => console.log(`info (${id}) ${name}  ${detail}`);
const f2 = (x) => (x == null || !Number.isFinite(x) ? '-' : x.toFixed(2));
const f3 = (x) => (x == null || !Number.isFinite(x) ? '-' : x.toFixed(3));
const browsers = [];
const pageErrors = [];

// ── In the page ──
// Installed once per page: the expectations (window.__op), the drawn-camera
// capture (bank, view, the spheres' screen positions as the renderer draws
// them) and the per-frame sampler.
async function installHelpers() {
  const es = await import('/src/utils/edgeStory.js');
  const es2 = await import('/src/utils/edgeStory2.js');
  const mst = await import('/src/minuteStore.js');
  const tm = await import('/src/utils/storyTiming.js');
  const pw = await import('/src/content/plainWords.js');
  const hp = await import('/src/utils/helpers.js');
  const ls = await import('/src/utils/lookState.js');
  const D = window._store.getState().diseases;
  const n = D.length;
  const stops = es2.introStops(D);
  const hero = es.filmHero(D);
  const touch = !!hp.isMob();
  const { captions, T } = es2.edge2Timeline(D, stops, { intro: { hero, touch } });
  window.__opMinute = mst.useMinute;
  const norm = window.__opNorm = (s) => String(s || '').replace(/ /g, ' ').replace(/\s+/g, ' ').trim();
  window.__op = {
    n, stops, hero, touch, captions, T,
    rest: { ...es2.CINE_REST },
    lines: captions.flatMap((c) => c.lines.map((l) => ({ id: c.id, line: norm(l), read: tm.readMs(l) / 1000 }))),
    names: D.map((d) => pw.plainName(d)),
    deathSphere: D.map((d) => ls.hasSphere(ls.ringGroup(d))),
  };

  // The camera as drawn, and the spheres' screen positions, captured as the
  // renderer draws the spheres (their mesh's onBeforeRender).
  const cap = window.__opCap = { n: 0, up: [0, 1, 0], fwd: [0, 0, -1], fov: null, jumps: [], jumpOn: false, prev: null, cam: null };
  const W_UP = [0, 1, 0];
  const bankOf = (up, fwd) => {
    const d = W_UP[0] * fwd[0] + W_UP[1] * fwd[1] + W_UP[2] * fwd[2];
    const u = [W_UP[0] - d * fwd[0], W_UP[1] - d * fwd[1], W_UP[2] - d * fwd[2]];
    const ul = Math.hypot(u[0], u[1], u[2]);
    if (ul < 1e-6) return NaN;
    const c = (up[0] * u[0] + up[1] * u[1] + up[2] * u[2]) / ul;
    return Math.acos(Math.max(-1, Math.min(1, c))) * 180 / Math.PI;
  };
  const ensure = window.__opCapEnsure = () => {
    const mesh = window.__scene.instancedMesh;
    if (!mesh || mesh.__opcap) return !!mesh;
    const prev = mesh.onBeforeRender;
    let v = null, m = null;
    mesh.onBeforeRender = function (renderer, scene, camera, ...rest) {
      if (camera === window.__scene.camera) {
        const e = camera.matrixWorld.elements;
        const ul = Math.hypot(e[4], e[5], e[6]) || 1, fl = Math.hypot(e[8], e[9], e[10]) || 1;
        cap.up[0] = e[4] / ul; cap.up[1] = e[5] / ul; cap.up[2] = e[6] / ul;
        cap.fwd[0] = -e[8] / fl; cap.fwd[1] = -e[9] / fl; cap.fwd[2] = -e[10] / fl;
        cap.fov = camera.fov;
        cap.n++;
        if (cap.jumpOn) {
          if (!v) { v = camera.position.clone(); m = camera.matrixWorld.clone(); }
          const k = Math.min(this.count || n, n);
          const pts = new Float32Array(k * 2);
          for (let i = 0; i < k; i++) {
            this.getMatrixAt(i, m);
            v.setFromMatrixPosition(m).applyMatrix4(this.matrixWorld).project(camera);
            pts[i * 2] = (v.x * 0.5 + 0.5) * innerWidth;
            pts[i * 2 + 1] = (-v.y * 0.5 + 0.5) * innerHeight;
          }
          const cp = [camera.position.x, camera.position.y, camera.position.z];
          if (cap.prev && cap.prev.length === pts.length) {
            const dd = [];
            for (let i = 0; i < k; i++) dd.push(Math.hypot(pts[i * 2] - cap.prev[i * 2], pts[i * 2 + 1] - cap.prev[i * 2 + 1]));
            dd.sort((a, b) => a - b);
            cap.jumps.push({
              at: performance.now(), sheet: window.__scene.filmDip.a,
              p90: dd[Math.floor(0.9 * (dd.length - 1))], max: dd[dd.length - 1],
              cam: Math.hypot(cp[0] - cap.cam[0], cp[1] - cap.cam[1], cp[2] - cap.cam[2]),
            });
          }
          cap.prev = pts; cap.cam = cp;
        }
      }
      if (prev) return prev.call(this, renderer, scene, camera, ...rest);
      return undefined;
    };
    mesh.__opcap = true;
    return true;
  };
  ensure();
  window.__opDrawn = () => { ensure(); return { n: cap.n, bank: bankOf(cap.up, cap.fwd), fov: cap.fov }; };

  const opOf = window.__opOpOf = (el) => {
    let a = 1;
    for (let e = el; e && e.nodeType === 1; e = e.parentElement) {
      const cs = getComputedStyle(e);
      if (cs.visibility === 'hidden' || cs.display === 'none') return 0;
      a *= Number(cs.opacity);
    }
    return a;
  };
  const boxOf = (el) => { const r = el.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom }; };
  const inView = (b) => b.r - b.l > 0 && b.b - b.t > 0 && b.r > 0 && b.l < innerWidth && b.b > 0 && b.t < innerHeight;
  window.__opCaption = () => {
    const el = document.querySelector('[data-mg-overture-caption]');
    if (!el) return { on: false, text: '', box: null };
    const b = boxOf(el);
    return { on: opOf(el) >= 0.5 && inView(b), text: norm(el.textContent), box: b };
  };
  window.__opHud = () => {
    const el = document.querySelector('[data-mg-cine-hud]');
    if (!el) return { on: false, box: null };
    const b = boxOf(el);
    return { on: opOf(el) >= 0.5 && inView(b), box: b };
  };
  window.__opBars = () => [...document.querySelectorAll('[data-mg-cine-bar]')].filter((el) => opOf(el) > 0.05 && inView(boxOf(el))).length;
  const seen = (el) => { const b = boxOf(el); return opOf(el) > 0.5 && inView(b); };
  let header = null;
  window.__opChrome = () => {
    if (!header || !header.isConnected) header = [...document.querySelectorAll('div')].find((d) => d.style.zIndex === '40' && /MedGalaxy/.test(d.textContent)) || null;
    const hb = header ? boxOf(header) : null;
    const band = [...document.querySelectorAll('.home-band-primary[data-mg-start]')];
    const chips = document.querySelector('[data-hint-chips]');
    return {
      header: !!hb && hb.b > 2 && opOf(header) > 0.5,
      band: band.filter(seen).length,
      starts: band.map((e) => e.getAttribute('data-mg-start')),
      chips: !!chips && seen(chips),
    };
  };
  let layer = null;
  window.__opLabel = (i) => {
    if (!layer || !layer.isConnected) layer = [...document.querySelectorAll('div')].find((d) => d.children.length === n && /pointer-events-none/.test(d.className) && /inset-0/.test(d.className)) || null;
    if (!layer) return null;
    const el = layer.children[i];
    if (!el || el.style.display === 'none') return { name: '', op: 0 };
    const nm = el.children[0] || el;
    return { name: norm(nm.textContent), op: opOf(nm), inFrame: inView(boxOf(el)) };
  };
  let markMesh = null, streak = null;
  const findObj = (name) => {
    let root = window.__scene.instancedMesh;
    while (root && root.parent) root = root.parent;
    return root ? root.getObjectByName(name) || null : null;
  };
  const drawn = (o) => { for (let e = o; e; e = e.parent) if (!e.visible) return false; return true; };
  window.__opMark = () => { if (!markMesh) markMesh = findObj('cine-hero-mark'); return markMesh ? drawn(markMesh) : null; };
  window.__opStreak = () => { if (!streak) streak = findObj('cine-warp-streaks'); return streak ? drawn(streak) : null; };

  // The per-frame sampler. opts.until: 'home' (the story ended and the home
  // band is back) or a story time to stop at. opts.light: frame times, the
  // story clock and the plan's state at the launch only.
  window.__opStart = (opts = {}) => {
    const run = window.__opRun = { samples: [], dts: [], startAt: null, endAt: null, homeAt: null, first: null, times: null, done: false, t0: performance.now(), launch: [] };
    const light = !!opts.light;
    const legs0 = T.legs[0];
    let last = null;
    const tick = (now) => {
      const mm = window.__opMinute.getState();
      const active = !!mm.active && mm.kind === 'intro';
      const c = window.__scene.cine;
      if (last != null) run.dts.push({ at: now, dt: now - last, t: c.on ? c.t : null });
      last = now;
      if (active && run.startAt == null) run.startAt = now;
      if (active && !run.first) {
        const s = window.__minute.state();
        if (s && s.mode === 'run' && s.kind === 'intro') {
          const p = window.__scene.camera.position;
          run.first = { at: now, d: Math.hypot(p.x, p.y, p.z), t: s.t };
          run.times = s.times;
        }
      }
      if (light) {
        if (active && c.on && run.launch.length < 2 && c.t >= (run.launch.length ? legs0 + 0.1 : legs0 - 0.05)) {
          const s = window.__minute.state();
          run.launch.push({ t: c.t, sliceMs: s.sliceMs, slices: s.slices, planDoneT: s.planDoneT, mode: s.mode });
        }
      } else {
        const cp = window.__opCaption(), hud = window.__opHud(), ch = window.__opChrome();
        const d = window.__opDrawn();
        const inHero = c.on && T.hero1 > T.hero0 && c.t >= T.hero0 && c.t <= T.hero1;
        run.samples.push({
          at: now, sheet: window.__scene.filmDip.a, active, kind: mm.kind, on: !!c.on, t: c.on ? c.t : null,
          warp: c.warp, roll: c.roll, fovAdd: c.fovAdd, push: c.push, mark: c.mark, markI: c.markI, dip: c.dip,
          cap: { on: cp.on, text: cp.text, box: cp.on ? cp.box : null }, hud: { on: hud.on, box: hud.on ? hud.box : null },
          chrome: ch, bank: d.bank, fov: d.fov,
          markDrawn: inHero ? window.__opMark() : null, heroLabel: inHero ? window.__opLabel(window.__op.hero) : null,
          streak: window.__opStreak(), title: !!document.querySelector('[data-title-root]'),
        });
      }
      if (run.startAt != null && run.endAt == null && !active) run.endAt = now;
      if (run.endAt != null && run.homeAt == null && window.__opChrome().band >= 2) run.homeAt = now;
      const stopT = typeof opts.until === 'number' && c.on && c.t >= opts.until;
      const guard = run.startAt == null ? now - run.t0 > (opts.startGuardMs || 20000) : now - run.startAt > (T.end + 40) * 1000;
      if ((run.homeAt != null && now - run.homeAt > 300) || stopT || guard) { run.done = true; return; }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    return true;
  };
  return { minute: window.__minute !== undefined, cap: !!window.__scene.instancedMesh, T, touch };
}

// A browser of its own. `seen`: the key set before load. `query`: added to
// the address. `throttle`: CPU throttling rate.
async function openPage({ seen = false, query = '', reduced = false, view = VIEW, throttle = 0, waitUntil = 'networkidle2' } = {}) {
  const br = await puppeteer.launch({
    executablePath: CHROME, headless: 'new', protocolTimeout: 600000,
    args: [`--window-size=${view.width},${view.height}`, '--use-gl=angle'],
  });
  browsers.push(br);
  const [page] = await br.pages();
  page.__errors = [];
  page.on('pageerror', (e) => { page.__errors.push(e.message); pageErrors.push(e.message); });
  page.on('console', (m) => { if (m.type() === 'error') page.__errors.push(m.text().slice(0, 300)); });
  await page.setViewport(view);
  if (reduced) await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
  if (seen) await page.evaluateOnNewDocument((k) => { try { localStorage.setItem(k, '1'); } catch (e) { /* blocked */ } }, SEEN_KEY);
  // The click's time on the page clock.
  await page.evaluateOnNewDocument(() => {
    window.__opClickAt = null;
    window.addEventListener('click', () => { if (window.__opClickAt == null) window.__opClickAt = performance.now(); }, true);
  });
  if (throttle > 1) {
    const cdp = await page.createCDPSession();
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: throttle });
  }
  await page.goto(BASE + query, { waitUntil, timeout: 90000 });
  return page;
}
const install = async (page) => {
  await page.waitForFunction('window._store !== undefined && window.__scene && window.__scene.instancedMesh && window.__minute !== undefined', { timeout: 90000, polling: 50 });
  const h = await page.evaluate(installHelpers);
  page.__T = h.T;
  return h;
};
// The fly-in landed (introPhase 5) and `ms` more.
async function landed(page, ms = 1500) {
  await page.waitForFunction('window._store && window._store.getState().sceneReady && window._store.getState().introPhase >= 5', { timeout: 90000, polling: 50 });
  if (ms) await wait(ms);
}
async function clickTitle(page) {
  await page.waitForSelector('[data-title-root]', { timeout: 30000 });
  await page.click('[data-title-root]');
}
async function key(page, k) {
  await page.evaluate(() => { if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); });
  await page.keyboard.press(k);
}
const runDone = (page, ms) => page.waitForFunction('window.__opRun && window.__opRun.done', { timeout: ms, polling: 200 });
const getRun = (page) => page.evaluate(() => window.__opRun);
// Home at rest: no story, the camera ambient and its distance still.
async function settleHome(page, ms = 30000) {
  await page.waitForFunction(`(() => {
    const s = window._store.getState();
    if (s.tmPhase !== 'idle' || s.storyActive || s.overtureActive || (window.__opMinute && window.__opMinute.getState().active)) return false;
    const sc = window.__scene;
    const p = sc.camera.position, t = sc.controls ? sc.controls.target : { x: 0, y: 0, z: 0 };
    const r = Math.hypot(p.x - t.x, p.y - t.y, p.z - t.z);
    const prev = window.__opCamPrev;
    window.__opCamPrev = r;
    return prev != null && sc.cameraOwner === 'ambient' && Math.abs(r - prev) < 0.5;
  })()`, { timeout: ms, polling: 250 });
  await wait(400);
}
const framesDone = (page, n = 3) => page.evaluate((k) => new Promise((res) => { let i = 0; const f = () => (++i >= k ? res() : requestAnimationFrame(f)); requestAnimationFrame(f); }), n);

// ── d: home at rest after the story ──
async function endState(page) {
  let homeOk = true;
  try {
    await page.waitForFunction('!window.__opMinute.getState().active && window.__opChrome().band >= 2', { timeout: 20000, polling: 100 });
    await settleHome(page);
  } catch { homeOk = false; }
  await framesDone(page, 4);
  const s = await page.evaluate((k) => {
    const c = window.__scene.cine || {}, rest = window.__op.rest;
    const diff = Object.keys(rest).filter((x) => !(c[x] === rest[x] || (typeof c[x] === 'number' && typeof rest[x] === 'number' && Math.abs(c[x] - rest[x]) < 1e-9)));
    const st = window._store.getState();
    let key = null;
    try { key = localStorage.getItem(k); } catch (e) { key = 'blocked'; }
    const d = window.__opDrawn();
    return {
      active: !!window.__opMinute.getState().active, cineDiff: diff.map((x) => `${x} ${c[x]}`), data: window.__scene.cineData == null,
      sheet: window.__scene.filmDip.a, fov: window.__scene.camera.fov, drawnFov: d.fov, bank: d.bank,
      chrome: window.__opChrome(), hintsShown: !!st.hintsShown, uiRevealed: !!st.uiRevealed, overtureActive: !!st.overtureActive,
      key, bars: window.__opBars(), hud: window.__opHud().on,
    };
  }, SEEN_KEY);
  const bad = [];
  if (!homeOk) bad.push('home did not settle within 20 s');
  if (s.active) bad.push('the story still active');
  if (s.chrome.band !== 2) bad.push(`${s.chrome.band} home buttons on screen`);
  if (s.chrome.starts.join(',') !== 'minute,edge') bad.push(`home buttons [${s.chrome.starts.join(', ')}]`);
  if (!s.chrome.header) bad.push('the header not visible');
  if (!s.hintsShown) bad.push('hints not shown');
  if (!s.uiRevealed) bad.push('uiRevealed false');
  if (s.overtureActive) bad.push('overtureActive true');
  if (s.key !== '1') bad.push(`the seen key is ${JSON.stringify(s.key)}`);
  if (s.cineDiff.length) bad.push(`cine ${s.cineDiff.join(', ')}`);
  if (!s.data) bad.push('cineData not null');
  if (!(s.sheet === 0)) bad.push(`the sheet ${s.sheet}`);
  if (!(Math.abs(s.fov - FOV_REST) < 1e-6) || !(Math.abs(s.drawnFov - FOV_REST) < FOV_EPS)) bad.push(`view ${s.fov} drawn ${s.drawnFov} (rest ${FOV_REST})`);
  if (!(s.bank < BANK_REST)) bad.push(`bank ${f2(s.bank)} deg`);
  if (s.bars) bad.push(`${s.bars} bars on screen`);
  if (s.hud) bad.push('the counter block on screen');
  return { bad, s, note: `buttons ${s.chrome.starts.join('+')}, header ${s.chrome.header ? 'on' : 'off'}, hint chips ${s.chrome.chips ? 'on screen' : 'not on screen'}, key ${s.key}, bank ${f3(s.bank)}` };
}

// Screen positions of spheres held at story time t (seeked, kind 'intro').
async function projectAt(page, t) {
  await page.evaluate((x) => window.__minute.seek(x, 14, 'intro'), t);
  await wait(300);
  return page.evaluate(() => {
    const sc = window.__scene, cam = sc.camera, cur = window._store.getState().curPos, n = window.__op.n, off = sc.nodeOffset;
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
    return { pts, W: innerWidth, H: innerHeight, wave: sc.cine.wave, times: window.__minute.state().times };
  });
}

// One first visit with a late click (the fly-in landed): a, b, c, d, j.
async function firstVisitLate() {
  const page = await openPage();
  const titleUp = await page.waitForSelector('[data-title-root]', { timeout: 60000 }).then(() => true, () => false);
  await install(page);
  const T = page.__T;
  await landed(page, 1500);
  const pre = await page.evaluate(() => { const s = window._store.getState(); return { introPhase: s.introPhase, overtureDone: s.overtureDone, chrome: window.__opChrome() }; });
  await page.evaluate(() => window.__opStart({ until: 'home' }));
  await clickTitle(page);
  await runDone(page, (T.end + 60) * 1000);
  const r = await getRun(page);
  r.clickAt = await page.evaluate(() => window.__opClickAt);
  const end = await endState(page);
  // j's look back, held after the play.
  const ve = await page.evaluate(() => window.__op);
  const lookT = +(T.pull0 - 0.05).toFixed(3);
  const look = await projectAt(page, lookT);
  await key(page, 'Escape');
  return { page, r, end, ve, titleUp, pre, look, lookT };
}

// The checks of a over one run: timing and chrome.
function seamOf(r, label) {
  const S = r.samples;
  const bad = [];
  const rel = (x) => (x == null || r.clickAt == null ? null : (x - r.clickAt) / 1000);
  const up = S.find((s) => s.at >= r.clickAt && s.sheet >= 0.999);
  const tUp = rel(up ? up.at : null);
  const tStart = rel(r.startAt);
  const down = S.find((s) => r.startAt != null && s.at >= r.startAt && s.sheet <= 0.001 && s.on && s.t > 0.05);
  const tDown = down && r.startAt != null ? (down.at - r.startAt) / 1000 : null;
  if (tUp == null || tUp > SHEET_UP_S) bad.push(`${label}: the sheet at 1 ${f2(tUp)} s after the click (max ${SHEET_UP_S})`);
  if (tStart == null || tStart > START_S) bad.push(`${label}: the story active ${f2(tStart)} s after the click (max ${START_S})`);
  if (tDown == null || tDown > SHEET_DOWN_S) bad.push(`${label}: the sheet 0 ${f2(tDown)} s after the story's start (max ${SHEET_DOWN_S})`);
  const until = r.endAt != null ? r.endAt : Infinity;
  const chromeAt = S.find((s) => s.at >= r.clickAt + 50 && s.at < until && (s.chrome.header || s.chrome.band || s.chrome.chips));
  if (chromeAt) bad.push(`${label}: home chrome on screen ${f2(rel(chromeAt.at))} s after the click (header ${chromeAt.chrome.header}, band ${chromeAt.chrome.band}, chips ${chromeAt.chrome.chips})`);
  const d = r.first ? r.first.d : null;
  if (d == null || Math.abs(d - CAM_DIST) > CAM_TOL) bad.push(`${label}: the camera ${f2(d)} from the origin at the story's first frame (want ${CAM_DIST})`);
  return { bad, note: `${label}: sheet up ${f2(tUp)} s, story ${f2(tStart)} s, sheet 0 ${f2(tDown)} s after the start, first-frame camera ${f2(d)}` , d };
}

async function firstVisitEarly() {
  const page = await openPage({ waitUntil: 'domcontentloaded' });
  await page.waitForSelector('[data-title-root]', { timeout: 60000 });
  await install(page);
  // As soon as the fly-in is in flight, with a few frames of its motion to compare against.
  await page.waitForFunction('window._store.getState().introStarted && window._store.getState().introPhase >= 1', { timeout: 60000, polling: 16 });
  await page.evaluate(() => { window.__opCap.jumpOn = true; });
  await wait(400);
  const pre = await page.evaluate(() => ({ introPhase: window._store.getState().introPhase, renders: window.__opCap.jumps.length }));
  await page.evaluate(() => window.__opStart({ until: 2.5 }));
  await clickTitle(page);
  await runDone(page, 30000);
  const r = await getRun(page);
  r.clickAt = await page.evaluate(() => window.__opClickAt);
  const jumps = await page.evaluate(() => { window.__opCap.jumpOn = false; return window.__opCap.jumps; });
  await key(page, 'Escape');
  return { page, r, jumps, pre };
}

// The frames between the click and the dark: from the click to the first
// frame the sheet stands at 0.5 or more (the fade up after the story's start
// is reported apart, as `fade`).
function jumpOf(jumps, clickAt) {
  const before = jumps.filter((j) => j.at < clickAt).slice(-20);
  const darkAt = (jumps.find((j) => j.at >= clickAt && j.sheet >= 0.5) || { at: Infinity }).at;
  const after = jumps.filter((j) => j.at >= clickAt && j.at < darkAt && j.sheet < 0.5);
  const fade = jumps.filter((j) => j.at > darkAt && j.sheet < 0.5);
  const fadeWorst = fade.reduce((m, j) => (j.p90 > m.p90 ? j : m), { p90: 0, sheet: null, at: 0 });
  const base = before.reduce((m, j) => Math.max(m, j.p90), 0);
  const baseCam = before.reduce((m, j) => Math.max(m, j.cam), 0);
  // A jump is a frame whose move stands out from the frames on both sides of
  // it (a cut in position), not a steady speed-up: the click force-lands a
  // fly-in in flight over 0.5 s on its own arrival curve (src/utils/assembly.js
  // ASM.skip), a continuous move, measured and printed (`speed`).
  const seqJ = jumps.filter((j) => j.at >= (before.length ? before[before.length - 1].at : clickAt) && j.at <= darkAt + 40);
  // Compared as speeds (px per ms), so a long frame (a hitch) that carries a
  // steady move further reads as the hitch it is, not as a jump.
  const v = (k) => seqJ[k].p90 / Math.max(1, seqJ[k].at - (k > 0 ? seqJ[k - 1].at : seqJ[k].at - 16.7));
  let spike = null;
  for (let k = 1; k + 1 < seqJ.length; k++) {
    const j = seqJ[k];
    if (j.at < clickAt || j.at >= darkAt) continue;
    const side = Math.max(v(k - 1), v(k + 1));
    if (v(k) > 2 * side + 1.2 && (!spike || v(k) > spike.v)) spike = { ...j, v: v(k), dt: j.at - seqJ[k - 1].at };
  }
  let hitch = 0;
  for (let k = 1; k < seqJ.length; k++) if (seqJ[k].at >= clickAt && seqJ[k].at < darkAt) hitch = Math.max(hitch, seqJ[k].at - seqJ[k - 1].at);
  const limitCam = 2 * baseCam + 5;
  const worst = after.reduce((m, j) => (j.p90 > m.p90 ? j : m), { p90: 0, cam: 0, max: 0 });
  const worstCam = after.reduce((m, j) => Math.max(m, j.cam), 0);
  const bad = [];
  if (before.length < 3) bad.push(`only ${before.length} frames of the fly-in measured before the click`);
  if (!after.length) bad.push('no frame drawn between the click and the dark');
  if (spike) bad.push(`the spheres jumped ${f2(spike.p90)} px in one ${f2(spike.dt)} ms frame (90th percentile, ${f2(spike.v)} px/ms) under a sheet of ${f2(spike.sheet)}, against the frames on either side`);
  if (worstCam > limitCam) bad.push(`the camera moved ${f2(worstCam)} in one frame against ${f2(baseCam)} before the click`);
  if (process.env.OPENING_DUMP) writeFileSync(process.env.OPENING_DUMP, JSON.stringify({ clickAt, darkAt, jumps: jumps.map((j) => ({ ...j, ms: j.at - clickAt })) }, null, 1));
  const speed = after.map((j) => { const k = seqJ.indexOf(j); return `${f2(j.sheet)}:${Math.round(j.p90)}px/${k > 0 ? Math.round(j.at - seqJ[k - 1].at) : '-'}ms`; }).join(' ');
  return { bad, note: `${after.length} frames between the click and the dark, ${spike ? "a jump" : "no jump"} (sheet:move/frame time ${speed}; longest frame ${f2(hitch)} ms); spheres at most ${f2(worst.p90)} px a frame (90th pct; before the click ${f2(base)}), camera at most ${f2(worstCam)} a frame (before ${f2(baseCam)}); in the fade up (${fade.length} frames under a sheet of 0.5) at most ${f2(fadeWorst.p90)} px a frame${fade.length ? ` (sheet ${f2(fadeWorst.sheet)}, ${f2((fadeWorst.at - clickAt) / 1000)} s after the click)` : ''}` };
}

function capOrder(S, ve) {
  // The caption on screen each frame, by which caption's lines its text holds.
  const seq = [];
  const lineOf = new Map();
  for (const c of ve.captions) for (const l of c.lines) lineOf.set(window_norm(l), c.id);
  for (const s of S) {
    if (!s.cap.on) continue;
    let id = null;
    for (const [l, cid] of lineOf) if (s.cap.text.includes(l)) { id = cid; break; }
    if (id && seq[seq.length - 1] !== id) seq.push(id);
  }
  return seq;
}
const window_norm = (s) => String(s || '').replace(/ /g, ' ').replace(/\s+/g, ' ').trim();

function readingOf(S, ve) {
  const bad = [], notes = [];
  for (const L of ve.lines) {
    let best = 0, run0 = null, prevT = null;
    for (const s of S) {
      if (s.t == null) continue;
      const on = s.cap.on && s.cap.text.includes(L.line);
      if (on && run0 == null) run0 = s.t;
      if (!on && run0 != null) { best = Math.max(best, prevT - run0); run0 = null; }
      prevT = s.t;
    }
    if (run0 != null && prevT != null) best = Math.max(best, prevT - run0);
    notes.push(`${L.id} ${f2(best)}/${f2(L.read)}`);
    if (best < L.read - LINE_TOL) bad.push(`${L.id} "${L.line.slice(0, 40)}" on screen ${f2(best)} s, reading time ${f2(L.read)} s`);
  }
  return { bad, notes };
}

function insideFrame(S, W, H) {
  const out = (b) => b && (b.l < -0.5 || b.t < -0.5 || b.r > W + 0.5 || b.b > H + 0.5);
  const capOut = S.filter((s) => s.cap.on && out(s.cap.box));
  const hudOut = S.filter((s) => s.hud.on && out(s.hud.box));
  return { capOut, hudOut, capOn: S.filter((s) => s.cap.on).length, hudOn: S.filter((s) => s.hud.on).length };
}

// ── k: frames on a cold load ──
async function coldFrames(throttle) {
  const page = await openPage({ throttle });
  await page.waitForSelector('[data-title-root]', { timeout: 90000 });
  await install(page);
  const T = page.__T;
  await landed(page, 300);
  await page.evaluate(() => window.__opStart({ until: 'home', light: true }));
  await clickTitle(page);
  await runDone(page, (T.end * (throttle > 1 ? 3 : 1) + 90) * 1000);
  const r = await getRun(page);
  const clickAt = await page.evaluate(() => window.__opClickAt);
  const all = r.dts.filter((x) => x.at >= clickAt && (r.endAt == null || x.at <= r.endAt));
  const nearLaunch = all.filter((x) => x.t != null && Math.abs(x.t - T.legs[0]) <= 1.5);
  const longest = (a) => a.reduce((m, x) => (x.dt > m.dt ? x : m), { dt: 0, t: null, at: 0 });
  const mean = all.length ? all.reduce((s, x) => s + x.dt, 0) / all.length : null;
  const L = longest(all), N = longest(nearLaunch);
  return {
    mean, longest: L, launchLongest: N, nLaunch: nearLaunch.length, frames: all.length, launch: r.launch,
    lengthS: r.startAt != null && r.endAt != null ? (r.endAt - r.startAt) / 1000 : null, legs0: T.legs[0],
    longestAt: L.at ? (L.at - clickAt) / 1000 : null,
  };
}

let code = 0;
const results = {};
try {
  console.log(`verify-opening ${MOBILE ? 'phone 390x844' : '1440x900'}; rest view ${FOV_REST} deg; home seat ${CAM_DIST}`);
  let late = null;
  if (['a', 'b', 'c', 'd', 'j'].some(want)) {
    late = await firstVisitLate();
    const { r, ve, end } = late;
    const T = ve.T;
    console.log(`  the opening: T.end ${f2(T.end)} s, stops ${ve.stops.map((s) => `${ve.names[s.i]} (${s.role})`).join(', ')}, hero ${ve.names[ve.hero]}, touch words ${ve.touch}`);
    const S = r.samples;
    if (want('a')) {
      const early = await firstVisitEarly();
      const sl = seamOf(r, 'late');
      const se = seamOf(early.r, 'early');
      const jm = jumpOf(early.jumps, early.r.clickAt);
      const bad = [...(late.titleUp ? [] : ['no title on the first visit']), ...sl.bad, ...se.bad, ...jm.bad];
      if (!(early.pre.introPhase < 5)) bad.push(`the early click came after the fly-in landed (introPhase ${early.pre.introPhase})`);
      if (sl.d != null && se.d != null && Math.abs(sl.d - se.d) > CAM_TOL) bad.push(`first-frame camera late ${f2(sl.d)}, early ${f2(se.d)}`);
      check('a', 'first visit: title up; after a click the sheet at 1, the story (kind intro) active and the sheet back to 0 in time, no home chrome; an early click shows no jump and opens on the same seat', !bad.length,
        `${bad.join('; ') || 'ok'}; ${sl.note}; ${se.note} (introPhase ${early.pre.introPhase} at the click); ${jm.note}`);
      await early.page.browser().close().catch(() => {});
    }
    if (want('b')) {
      const seq = capOrder(S, ve);
      const ids = ve.captions.map((c) => c.id);
      const rd = readingOf(S, ve);
      const tBad = [];
      const times = r.times;
      if (!times) tBad.push('state().times missing');
      else {
        for (const k of ['open1', 'look0', 'lookSeat', 'morph0', 'morph1', 'pull0', 'pull1', 'end', 'dip1', 'hero0', 'hero1', 'heroI']) {
          if (!(Math.abs(times[k] - T[k]) < 1e-6)) tBad.push(`${k} ${f2(times[k])} (recomputed ${f2(T[k])})`);
        }
        for (const k of ['seats', 'outs', 'legs', 'acts']) {
          const a = times[k] || [], b = T[k];
          if (a.length !== b.length || a.some((x, j) => !(Math.abs(x - b[j]) < 1e-6))) tBad.push(`${k} differ`);
        }
      }
      const bad = [];
      if (ids.join(',') !== ORDER.join(',')) bad.push(`the timeline's captions [${ids.join(', ')}]`);
      if (seq.join(',') !== ORDER.join(',')) bad.push(`on screen [${seq.join(', ')}]`);
      bad.push(...rd.bad, ...tBad);
      check('b', `captions: in the order ${ORDER.join(', ')}, the texts edge2Timeline builds, each line up at least its reading time (less ${LINE_TOL} s); the engine's times equal it`, !bad.length,
        `${bad.slice(0, 6).join('; ') || 'ok'}; seen/needed s: ${rd.notes.join(', ')}`);
    }
    if (want('c')) {
      const H = S.filter((s) => s.t != null && s.t >= T.hero0 && s.t <= T.hero1);
      const bad = [];
      if (!H.length) bad.push(`no frame sampled in the hero caption ${f2(T.hero0)} to ${f2(T.hero1)} s`);
      const wrongI = H.filter((s) => s.markI !== ve.hero);
      if (wrongI.length) bad.push(`markI ${wrongI[0].markI} at ${f2(wrongI[0].t)} s (want ${ve.hero})`);
      const maxMark = H.reduce((m, s) => Math.max(m, s.mark || 0), 0);
      if (!(maxMark >= 0.999)) bad.push(`mark reaches ${f3(maxMark)}`);
      const full = H.filter((s) => s.mark >= 0.999);
      const drawnN = full.filter((s) => s.markDrawn === true).length;
      if (H.some((s) => s.markDrawn == null)) bad.push('no object named cine-hero-mark in the scene');
      else if (!full.length || drawnN < full.length) bad.push(`cine-hero-mark drawn on ${drawnN} of ${full.length} frames at mark 1`);
      const named = H.filter((s) => s.heroLabel && s.heroLabel.op >= 0.5 && s.heroLabel.name === ve.names[ve.hero] && s.heroLabel.inFrame);
      const mid = H.filter((s) => s.t >= T.hero0 + 0.6 && s.t <= T.hero1 - 0.6);
      const midNamed = mid.filter((s) => named.includes(s)).length;
      if (!mid.length || midNamed < mid.length) bad.push(`the name "${ve.names[ve.hero]}" on screen on ${midNamed} of ${mid.length} frames inside the caption (0.6 s in from each end)`);
      check('c', 'the hero: markI its index, mark reaches 1, cine-hero-mark drawn, its name on screen', !bad.length,
        `${bad.join('; ') || 'ok'}; ${ve.names[ve.hero]} (index ${ve.hero}), caption ${f2(T.hero0)} to ${f2(T.hero1)} s, ${H.length} frames, mark max ${f3(maxMark)}, ring drawn on ${drawnN} of ${full.length} frames at 1, named on ${named.length} frames`);
    }
    const lengthS = r.startAt != null && r.endAt != null ? (r.endAt - r.startAt) / 1000 : null;
    results.lengthS = lengthS;
    if (want('d')) {
      const bad = [...end.bad];
      if (lengthS == null) bad.unshift('the story never ended');
      else if (lengthS > T.end + END_SLACK) bad.push(`the play ran ${f2(lengthS)} s (T.end ${f2(T.end)})`);
      if (late.page.__errors.length) bad.push(`${late.page.__errors.length} errors: ${late.page.__errors.slice(0, 2).join(' | ')}`);
      check('d', 'the end: inactive, two home buttons, header, hints, the seen key, cine at rest, cineData null, the sheet 0, view and bank at rest', !bad.length,
        `${bad.join('; ') || 'ok'}; the play ${f3(lengthS)} s (start to end, page clock; T.end ${f2(T.end)}); ${end.note}`);
    }
    if (want('j')) {
      const W = VIEW.width, Hh = VIEW.height;
      const fr = insideFrame(S, W, Hh);
      const bad = [];
      if (!fr.capOn) bad.push('the caption block never up');
      if (!fr.hudOn) bad.push('the counter block never up');
      if (fr.capOut.length) bad.push(`the caption block outside the frame on ${fr.capOut.length} frames, first at ${f2(fr.capOut[0].t)} s ${JSON.stringify(fr.capOut[0].cap.box)}`);
      if (fr.hudOut.length) bad.push(`the counter block outside the frame on ${fr.hudOut.length} frames, first at ${f2(fr.hudOut[0].t)} s ${JSON.stringify(fr.hudOut[0].hud.box)}`);
      const L = late.look;
      const outStops = ve.stops.filter((st) => { const p = L.pts[st.i]; return !(p.front && p.x >= 0 && p.x <= L.W && p.y >= 0 && p.y <= L.H); });
      for (const st of outStops) { const p = L.pts[st.i]; bad.push(`at the look back's end ${ve.names[st.i]} at ${Math.round(p.x)},${Math.round(p.y)}${p.front ? '' : ' behind'}`); }
      check('j', 'caption and counter blocks inside the frame on every frame they are up; the three stops in frame at the look back\'s end', !bad.length,
        `${bad.join('; ') || 'ok'}; caption up on ${fr.capOn} frames, counter on ${fr.hudOn}; at ${f2(late.lookT)} s stops at ${ve.stops.map((st) => `${Math.round(L.pts[st.i].x)},${Math.round(L.pts[st.i].y)}`).join(' / ')} in ${L.W}x${L.H}`);
    }
    await late.page.browser().close().catch(() => {});
  }

  if (want('e')) {
    const out = [];
    for (const how of ['skip intro at 3 s', 'Escape at 0.4 s']) {
      const page = await openPage();
      await page.waitForSelector('[data-title-root]', { timeout: 60000 });
      await install(page);
      await landed(page, 800);
      await clickTitle(page);
      const bad = [];
      let note = '';
      try {
        await page.waitForFunction('window.__opMinute.getState().active && window.__opMinute.getState().kind === "intro"', { timeout: 5000, polling: 16 });
        if (how.startsWith('skip')) {
          await page.waitForFunction('window.__scene.cine.on && window.__scene.cine.t >= 3', { timeout: 10000, polling: 16 });
          const pill = await page.evaluate(() => { const el = document.querySelector('[data-mg-skip]'); return el ? window.__opNorm(el.textContent) : null; });
          if (pill !== 'skip intro') bad.push(`the pill reads ${JSON.stringify(pill)}`);
          await page.click('[data-mg-skip]');
          note = `pill "${pill}"`;
        } else {
          await page.waitForFunction('window.__scene.cine.on && window.__scene.cine.t >= 0.4', { timeout: 10000, polling: 16 });
          const at = await page.evaluate(() => ({ t: window.__scene.cine.t, sheet: window.__scene.filmDip.a }));
          await key(page, 'Escape');
          note = `pressed at ${f2(at.t)} s, sheet ${f2(at.sheet)}`;
        }
        const end = await endState(page);
        bad.push(...end.bad);
        note += `; ${end.note}`;
      } catch (e) { bad.push(`threw ${e.message.split('\n')[0]}`); }
      out.push({ how, bad, note });
      await page.browser().close().catch(() => {});
    }
    check('e', '"skip intro" at 3 s and Escape at 0.4 s each end at home as d', out.every((x) => !x.bad.length),
      out.map((x) => `${x.how}: ${x.bad.length ? `FAIL ${x.bad.join(', ')}` : 'ok'} (${x.note})`).join(' | '));
  }

  if (want('f')) {
    const page = await openPage({ seen: true, waitUntil: 'domcontentloaded' });
    const bad = [];
    let title = false, story = false, firstDone = null, homeAt = null;
    const t0 = Date.now();
    while (Date.now() - t0 < 8000) {
      const s = await page.evaluate(() => ({
        title: !!document.querySelector('[data-title-root]'),
        story: !!(window.__opMinute && window.__opMinute.getState().active) || !!(window.__minute && window.__minute.state().kind),
        done: window._store ? window._store.getState().overtureDone : null,
        film: window._store ? window._store.getState().overtureActive : null,
        band: window.__opChrome ? window.__opChrome().band : null,
      })).catch(() => ({}));
      if (s.title) title = true;
      if (s.story || s.film) story = true;
      if (firstDone == null && s.done != null) firstDone = s.done;
      if (window_has(s.band) && s.band >= 2 && homeAt == null) homeAt = (Date.now() - t0) / 1000;
      if (s.done != null && !page.__op) { await install(page).catch(() => {}); page.__op = true; }
      await wait(100);
    }
    if (title) bad.push('the title came up');
    if (story) bad.push('a story or the film played');
    if (firstDone !== true) bad.push(`overtureDone ${firstDone} on the first look`);
    if (homeAt == null) bad.push('the home buttons never came');
    check('f', 'a returning visitor: no title, no story, home at once', !bad.length,
      `${bad.join('; ') || 'ok'}; home buttons ${f2(homeAt)} s after the page's first content`);
    await page.browser().close().catch(() => {});
  }

  if (want('g')) {
    const page = await openPage({ seen: true });
    await install(page);
    await page.waitForFunction('window.__opChrome().band >= 2', { timeout: 30000, polling: 100 });
    const bad = [];
    const how = await page.evaluate(() => !!document.querySelector('.legend-replay'));
    const nav = page.waitForNavigation({ waitUntil: 'networkidle2', timeout: 90000 });
    if (how) await page.click('.legend-replay');
    else await page.evaluate(async () => { const m = await import('/src/utils/replay.js'); m.replayOpening(); });
    await nav;
    const url0 = page.url();
    if (!/[?&]film=1\b/.test(url0)) bad.push(`the replay's address ${url0} has no film=1`);
    const title = await page.waitForSelector('[data-title-root]', { timeout: 30000 }).then(() => true, () => false);
    if (!title) bad.push('no title on the replay');
    await install(page);
    await landed(page, 800);
    await clickTitle(page);
    let url1 = null;
    try {
      await page.waitForFunction('window.__opMinute.getState().active && window.__opMinute.getState().kind === "intro"', { timeout: 5000, polling: 16 });
      await page.waitForFunction('window.__scene.cine.on && window.__scene.cine.t >= 1', { timeout: 10000, polling: 16 });
      url1 = page.url();
      if (/[?&]film=1\b/.test(url1)) bad.push(`the address still has film=1 while it plays: ${url1}`);
    } catch { bad.push('the story did not start after the click'); }
    await key(page, 'Escape');
    const end = await endState(page);
    bad.push(...end.bad);
    check('g', 'a replay (the key set, film=1): the title, a click, the story; film=1 gone from the address once it plays', !bad.length,
      `${bad.join('; ') || 'ok'}; by ${how ? 'the "Replay the opening" link' : 'replayOpening() (no link on screen)'}; ${url0.replace(BASE, '/')} then ${url1 ? url1.replace(BASE, '/') : '-'}`);
    await page.browser().close().catch(() => {});
  }

  if (want('h')) {
    const page = await openPage({ reduced: true, waitUntil: 'domcontentloaded' });
    let title = false;
    const t0 = Date.now();
    while (Date.now() - t0 < 1500) { if (await page.evaluate(() => !!document.querySelector('[data-title-root]'))) title = true; await wait(50); }
    await install(page);
    if (await page.evaluate(() => !!document.querySelector('[data-title-root]'))) title = true;
    const T = page.__T;
    await page.evaluate(() => window.__opStart({ until: 'home', startGuardMs: 20000 }));
    await runDone(page, (T.end + 60) * 1000);
    const r = await getRun(page);
    const S = r.samples.filter((s) => s.active);
    const bad = [];
    if (title) bad.push('the title came up');
    if (r.startAt == null) bad.push('the story never started by itself');
    const moved = S.filter((s) => ['warp', 'roll', 'fovAdd', 'push'].some((k) => !(Math.abs(s[k] || 0) < 1e-12)));
    if (moved.length) bad.push(`${moved.length} frames move, first at ${f2(moved[0].t)} s: warp ${moved[0].warp} roll ${moved[0].roll} fovAdd ${moved[0].fovAdd} push ${moved[0].push}`);
    const streaks = S.filter((s) => s.streak === true).length;
    if (streaks) bad.push(`the streaks drawn on ${streaks} frames`);
    const maxBank = S.reduce((m, s) => Math.max(m, Number.isFinite(s.bank) ? s.bank : 0), 0);
    const maxFov = S.reduce((m, s) => Math.max(m, Number.isFinite(s.fov) ? Math.abs(s.fov - FOV_REST) : 0), 0);
    if (!(maxBank < BANK_REST)) bad.push(`drawn bank up to ${f3(maxBank)} deg`);
    if (!(maxFov < FOV_EPS)) bad.push(`drawn view off rest by up to ${f3(maxFov)} deg`);
    const maxSheet = S.reduce((m, s) => Math.max(m, s.sheet), 0);
    const firstSheet = S.length ? S[0].sheet : null;
    const end = await endState(page);
    bad.push(...end.bad);
    check('h', 'reduced motion: no title, the story by itself, no warp, roll, wider view, push, streaks or drawn bank, ends as d', !bad.length,
      `${bad.join('; ') || 'ok'}; ${S.length} frames sampled from ${f2(S.length ? S[0].t : null)} s; length ${f2(r.startAt != null && r.endAt != null ? (r.endAt - r.startAt) / 1000 : null)} s (sampled); sheet at the first sample ${f2(firstSheet)}, at most ${f2(maxSheet)} (its own dissolves); ${end.note}`);
    await page.browser().close().catch(() => {});
  }

  if (want('i')) {
    const page = await openPage({ query: '?opening=film' });
    await page.waitForSelector('[data-title-root]', { timeout: 60000 });
    await install(page);
    await landed(page, 800);
    await clickTitle(page);
    const bad = [];
    const t0 = Date.now();
    let filmOn = null, storySeen = false, doneAt = null;
    while (Date.now() - t0 < 60000) {
      const s = await page.evaluate(() => { const st = window._store.getState(); return { film: !!st.overtureActive, done: !!st.overtureDone, story: !!window.__opMinute.getState().active, band: window.__opChrome().band }; });
      if (s.film && filmOn == null) filmOn = (Date.now() - t0) / 1000;
      if (s.story) storySeen = true;
      if (filmOn != null && !s.film && s.done && s.band >= 2) { doneAt = (Date.now() - t0) / 1000; break; }
      await wait(200);
    }
    if (filmOn == null || filmOn > 1.5) bad.push(`overtureActive ${filmOn == null ? 'never' : `${f2(filmOn)} s`} after the click`);
    if (storySeen) bad.push('the story played');
    if (doneAt == null) bad.push('the film did not end at home within 60 s');
    let key_ = null;
    try { await settleHome(page); key_ = await page.evaluate((k) => localStorage.getItem(k), SEEN_KEY); } catch { /* reported */ }
    if (key_ !== '1') bad.push(`the seen key ${JSON.stringify(key_)} after the film`);
    check('i', '?opening=film: the film plays after the click (not the story) and ends at home', !bad.length,
      `${bad.join('; ') || 'ok'}; film on ${f2(filmOn)} s after the click, home ${f2(doneAt)} s after it`);
    await page.browser().close().catch(() => {});
  }

  if (want('k')) {
    for (const thr of [1, 4]) {
      const k = await coldFrames(thr);
      const ln = k.launch.map((x) => `t ${f2(x.t)}: slices ${x.slices}, longest slice ${f2(x.sliceMs)} ms, plan done at ${x.planDoneT == null ? 'not yet' : `${f2(x.planDoneT)} s`}`).join('; ');
      report('k', `frames on a cold load${thr > 1 ? `, CPU throttled ${thr} times` : ''}`,
        `click to end ${k.frames} frames, mean ${f2(k.mean)} ms, longest ${f2(k.longest.dt)} ms (${f2(k.longestAt)} s after the click, story ${f2(k.longest.t)} s); around the launch (${f2(k.legs0)} s, plus or minus 1.5 s) longest ${f2(k.launchLongest.dt)} ms at story ${f2(k.launchLongest.t)} s over ${k.nLaunch} frames; the plan at the launch: ${ln || 'not sampled'}; play ${f2(k.lengthS)} s`);
    }
  }

  if (want('l') && (!MOBILE || (ONLY && ONLY.has('l')))) {
    const page = await openPage({ seen: true, view: SIDEWAYS });
    await install(page);
    await settleHome(page);
    const T = page.__T;
    await page.evaluate(() => window.__opStart({ until: 'home' }));
    const ok = await page.evaluate(() => window.__opMinute.getState().start('intro'));
    await runDone(page, (T.end + 60) * 1000);
    const r = await getRun(page);
    const S = r.samples;
    const fr = insideFrame(S, SIDEWAYS.width, SIDEWAYS.height);
    const look = await projectAt(page, +(T.pull0 - 0.05).toFixed(3));
    const ve = await page.evaluate(() => window.__op);
    const xs = ve.deathSphere.map((x, i) => (x && look.pts[i].front ? Math.min(look.W, Math.max(0, look.pts[i].x)) : null)).filter((x) => x != null);
    const share = xs.length ? (Math.max(...xs) - Math.min(...xs)) / look.W : null;
    const stopsIn = ve.stops.filter((st) => { const p = look.pts[st.i]; return p.front && p.x >= 0 && p.x <= look.W && p.y >= 0 && p.y <= look.H; }).length;
    await page.keyboard.press('Escape');
    report('l', 'a phone held sideways, 844x390',
      `start ${ok}; touch words ${ve.touch}; play ${f2(r.startAt != null && r.endAt != null ? (r.endAt - r.startAt) / 1000 : null)} s (T.end ${f2(T.end)}); caption block ${fr.capOut.length ? `outside on ${fr.capOut.length} of ${fr.capOn} frames, first at ${f2(fr.capOut[0].t)} s ${JSON.stringify(fr.capOut[0].cap.box)}` : `inside on all ${fr.capOn} frames`}; counter block ${fr.hudOut.length ? `outside on ${fr.hudOut.length} of ${fr.hudOn} frames, first at ${f2(fr.hudOut[0].t)} s ${JSON.stringify(fr.hudOut[0].hud.box)}` : `inside on all ${fr.hudOn} frames`}; at the look back's end the map fills ${share == null ? '-' : `${(share * 100).toFixed(1)} percent`} of the width (${xs.length} deaths spheres), stops in frame ${stopsIn} of ${ve.stops.length}`);
    await page.browser().close().catch(() => {});
  }
  if (pageErrors.length) check('-', 'no page errors over the whole run', false, pageErrors.slice(0, 3).join(' | '));
} catch (e) {
  console.error(`verify-opening: ${e.stack || e.message}`);
  code = 1;
} finally {
  for (const b of browsers) await b.close().catch(() => {});
}
function window_has(x) { return x != null; }
console.log(`${pass} of ${pass + fail} checks passed`);
if (!code && pass + fail === 0 && !(ONLY && [...ONLY].every((x) => x === 'k' || x === 'l'))) { console.error(`verify-opening: no check ran\n${usage}`); process.exit(2); }
process.exit(code || (fail ? 1 : 0));
