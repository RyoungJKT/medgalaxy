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
// seen key). Since 2026-12-01 the site remembers nothing between loads: every
// visitor's load opens on the title page, and the seen key (its string is
// read from src/utils/filmSeen.js) is this harness's own switch for a load
// that lands straight on home, set before load. The site never writes it. Nothing the story shows is typed in here: the stops come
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
//      flight); for the early one, no cut is seen and the spheres only land
//      (jumpOf below: the camera's steps under the sheet and its placement
//      at home's seat in the dark; each sphere's path toward its landing
//      place against the forced landing's own ease; the landing's speed
//      reported as accepted); both open the story with the camera at the
//      same distance from the origin (home's resting seat: CAM_DIST)
//   b  captions: in the late click's play, the captions come in the order
//      what, centre, outer, edge, deaths, hero, distance, explore, each the
//      text edge2Timeline builds from the page's data, each line in the
//      caption box at least its reading time (less LINE_TOL); the engine's
//      times equal the recomputed timeline
//   c  the hero: during the hero caption cine.markI is the hero's index,
//      cine.mark reaches 1, the object cine-hero-mark is drawn, and the
//      hero's name (plainName) is on screen
//   d  the end: the story inactive, the home band's one filled button
//      (minute; home has no edge or edge2 button) on screen, the header
//      visible, the hints shown, the seen key as it was at load (not written), sceneRefs.cine at
//      rest, cineData null, the sheet 0, the drawn view and bank at rest, the
//      bars and the counter block gone. The play's length is reported
//   e  "skip intro" (the pill's own text) pressed 3 s into the story, and
//      Escape pressed 0.4 s in: each ends at home as d
//   f  the harness's home switch (the key set): no title, no story, home at once
//   g  the key set and a replay ("Replay the opening", which loads the page
//      with film=1): the title, a click, the story; the address has no
//      film=1 once it plays
//   h  reduced motion, first visit: no title, the story starts by itself;
//      sampled from its first frame (a sampler put in before the page's
//      scripts run): warp, roll, fovAdd and push 0, the streak object found
//      and not drawn, the camera read and no bank or wider view on every
//      frame; it ends as d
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
//   m  a second press in the dark: a click on the title at the frame's
//      centre (a tap on the phone), then, once the story is active (kind
//      'intro', cine.on) with sceneRefs.cine.dip above DIP_MIN, a second press
//      aimed at a large central sphere's place on screen (the drawn
//      instance's position and radius, projected through the camera). A
//      recorder in the page reads the state at the press's pointerdown and
//      pointerup: the check FAILS unless both landed while the story was
//      active with the dip above 0 and inside that sphere's drawn circle.
//      2 s after the press, the story is still playing, no disease is
//      selected and the seen key is not written
//   n  a press before the scene is ready (?hold=1, and a click sent as soon
//      as the title takes one under 4 times CPU throttling): from the press
//      to the story's first frame the sheet as painted (the sheet element's
//      own opacity) never goes under DARK_MIN
//   o  reduced motion, first visit: from the first animation frame with the
//      canvas on the page to the story's first frame, the sheet as painted
//      never goes under DARK_MIN
//   p  a drag on the map at story time 0.5 s (in the fade up: ignored, the
//      story still playing 0.3 s later), then again at 1.5 s: it ends at home
//      as d; and in a separate run "skip intro" pressed at story time 1 s:
//      it ends at home as d
//   q  in the late click's play no story clock ([data-mg-story-clock],
//      src/components/ui/StoryClock.jsx) is on screen at any sampled frame
//   r  the caption changes: in the late click's play, sampled every frame,
//      at each short change (a caption that starts less than the caption
//      block's exit fade, DUR.ui, after the one before it ends; the times
//      from edge2Timeline as above: four in the opening): from the first
//      frame a line of the new caption (its sentence or small line, in the
//      flow) is on screen at an effective opacity (its own times its
//      ancestors') over VIS_MIN, to the start of the caption after it, no
//      line of the previous caption (one the new caption does not also hold)
//      is drawn over VIS_MIN, and no [data-mg-overture-leaving] copy holds
//      one; and over the whole play the shade's opacity never steps between
//      two frames by more than a DUR.ui CSS `ease` transition allows over
//      that frame's length (its steepest rise over that span), times
//      SHADE_SLACK
import puppeteer from 'puppeteer-core';
import { readFileSync, writeFileSync } from 'node:fs';

const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const BASE = process.env.MG_URL;
const argv = process.argv.slice(2);
const usage = 'usage: node tools/verify-opening.mjs [--mobile] [--only a,b,...]';
const ALL = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j', 'k', 'l', 'm', 'n', 'o', 'p', 'q', 'r'];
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
// The home band's filled buttons: one, "Play one minute" (home has no
// button for edge or edge2). Home is back once it is on screen.
const BAND_PRIMARIES = 1;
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
const DIP_MIN = 0.5;         // m: the second press is sent once the dip is above this (it must still be above 0 at the press)
const AFTER_MS = 2000;       // m: judged this long after the second press
const VIS_MIN = 0.1;         // r: a line drawn at an effective opacity over this is visible
const SHADE_SLACK = 1.5;     // r: the shade's largest step, over a DUR.ui ease's for the frame's length
const DARK_MIN = 0.95;       // n, o: the sheet as painted never under this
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
  const mo = await import('/src/utils/motion.js');
  const asmMod = await import('/src/utils/assembly.js');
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
    // The forced landing's ease (AssemblyFlight: arrival((now - start) / ASM.skip)), sampled.
    ease: { skip: asmMod.ASM.skip, curve: Array.from({ length: 2001 }, (_, i) => mo.arrival(i / 2000)) },
    // r: the caption block's exit fade (OvertureCaption's EXIT_MS).
    exitMs: mo.DUR.ui,
  };

  // The camera as drawn, and the spheres' screen positions, captured as the
  // renderer draws the spheres (their mesh's onBeforeRender).
  const cap = window.__opCap = { n: 0, up: [0, 1, 0], fwd: [0, 0, -1], fov: null, jumps: [], jumpOn: false };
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
    let m = null;
    mesh.onBeforeRender = function (renderer, scene, camera, ...rest) {
      if (camera === window.__scene.camera) {
        const e = camera.matrixWorld.elements;
        const ul = Math.hypot(e[4], e[5], e[6]) || 1, fl = Math.hypot(e[8], e[9], e[10]) || 1;
        cap.up[0] = e[4] / ul; cap.up[1] = e[5] / ul; cap.up[2] = e[6] / ul;
        cap.fwd[0] = -e[8] / fl; cap.fwd[1] = -e[9] / fl; cap.fwd[2] = -e[10] / fl;
        cap.fov = camera.fov;
        cap.n++;
        if (cap.jumpOn) {
          // The frame as drawn: every sphere's world position (its instance
          // matrix under the mesh's), the camera's view-projection, its
          // place, and the sheet.
          if (!m) m = camera.matrixWorld.clone();
          const k = Math.min(this.count || n, n);
          const pos = new Array(k * 3);
          const me = this.matrixWorld.elements;
          for (let i = 0; i < k; i++) {
            this.getMatrixAt(i, m);
            const e2 = m.elements, x = e2[12], y = e2[13], z = e2[14];
            pos[i * 3] = me[0] * x + me[4] * y + me[8] * z + me[12];
            pos[i * 3 + 1] = me[1] * x + me[5] * y + me[9] * z + me[13];
            pos[i * 3 + 2] = me[2] * x + me[6] * y + me[10] * z + me[14];
          }
          const vp = m.copy(camera.projectionMatrix).multiply(camera.matrixWorldInverse).elements.slice();
          const asm = window.__scene.assembly;
          // `at`: the frame's own time (document.timeline.currentTime is the
          // rAF timestamp the whole frame shares, the clock the fly-in runs
          // on), not the moment this mesh happens to be drawn within it.
          const ft = document.timeline && document.timeline.currentTime;
          cap.jumps.push({
            at: Number.isFinite(ft) ? ft : performance.now(), sheet: window.__scene.filmDip.a, pos, vp, W: innerWidth, H: innerHeight,
            cam: [camera.position.x, camera.position.y, camera.position.z], asm: !!(asm && asm.active),
          });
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
    if (!el) return { on: false, vis: false, text: '', box: null };
    const b = boxOf(el);
    const op = opOf(el);
    // vis: opacity 0.5 or more and a box with an area, on screen or not (j).
    return { on: op >= 0.5 && inView(b), vis: op >= 0.5 && b.r - b.l > 0 && b.b - b.t > 0, text: norm(el.textContent), box: b };
  };
  window.__opHud = () => {
    const el = document.querySelector('[data-mg-cine-hud]');
    if (!el) return { on: false, vis: false, box: null };
    const b = boxOf(el);
    const op = opOf(el);
    return { on: op >= 0.5 && inView(b), vis: op >= 0.5 && b.r - b.l > 0 && b.b - b.t > 0, box: b };
  };
  // r: every caption text drawn, its effective opacity and whether it is a
  // copy on its way out; the shade's opacity (0 when it is not on the page).
  window.__opLines = () => {
    const out = [];
    for (const el of document.querySelectorAll('[data-mg-overture-caption] .mg-overture-line')) {
      if (el.closest('[data-mg-overture-leaving]')) continue;
      out.push({ x: norm(el.textContent), o: opOf(el), l: false });
    }
    for (const el of document.querySelectorAll('[data-mg-overture-leaving]')) {
      let inner = el;
      while (inner.firstElementChild) inner = inner.firstElementChild;
      out.push({ x: norm(el.textContent), o: opOf(inner), l: true });
    }
    return out;
  };
  window.__opShade = () => { const el = document.querySelector('[data-mg-overture-shade]'); return el ? opOf(el) : 0; };
  // m: a large sphere near the frame's centre, as drawn: its screen place
  // and radius in px (the instance's world position and scale under the
  // mesh, the geometry's bounding sphere, projected through the camera).
  window.__opSphere = (pick) => {
    const sc = window.__scene, mesh = sc.instancedMesh, cam = sc.camera;
    if (!mesh || !cam) return null;
    cam.updateMatrixWorld();
    mesh.updateMatrixWorld();
    if (!mesh.geometry.boundingSphere) mesh.geometry.computeBoundingSphere();
    const r0 = mesh.geometry.boundingSphere.radius;
    const m = cam.matrixWorld.clone();
    const v = cam.position.clone(), q = cam.position.clone();
    const k = Math.min(mesh.count || n, n);
    const fovY = cam.fov * Math.PI / 180;
    const at = (i) => {
      mesh.getMatrixAt(i, m);
      m.premultiply(mesh.matrixWorld);
      const e = m.elements;
      const scale = Math.hypot(e[0], e[1], e[2]);
      v.set(e[12], e[13], e[14]);
      const dist = q.copy(v).sub(cam.position).length();
      v.project(cam);
      const x = (v.x * 0.5 + 0.5) * innerWidth, y = (-v.y * 0.5 + 0.5) * innerHeight;
      const rPx = (r0 * scale) / (dist * Math.tan(fovY / 2)) * (innerHeight / 2);
      return { i, x, y, r: rPx, front: v.z > -1 && v.z < 1 };
    };
    if (pick != null) return at(pick);
    let best = null;
    for (let i = 0; i < k; i++) {
      const p = at(i);
      if (!p.front || Math.abs(p.x - innerWidth / 2) > innerWidth * 0.2 || Math.abs(p.y - innerHeight / 2) > innerHeight * 0.2) continue;
      if (!best || p.r > best.r) best = p;
    }
    return best;
  };
  // m: the state at each pointerdown and pointerup, read in the event itself.
  window.__opPresses = [];
  window.__opPressAim = null;
  const onPress = (e) => {
    const mm = window.__opMinute.getState(), c = window.__scene.cine;
    const aim = window.__opPressAim;
    const sp = aim ? window.__opSphere(aim.i) : null;
    window.__opPresses.push({
      type: e.type, x: e.clientX, y: e.clientY, target: e.target && e.target.tagName,
      active: !!mm.active, kind: mm.kind, on: !!c.on, dip: c.dip, t: c.on ? c.t : null,
      sphere: sp ? { i: sp.i, x: sp.x, y: sp.y, r: sp.r, d: Math.hypot(e.clientX - sp.x, e.clientY - sp.y) } : null,
    });
  };
  window.addEventListener('pointerdown', onPress, true);
  window.addEventListener('pointerup', onPress, true);
  // The story clock (StoryClock.jsx), on screen at opacity 0.5 or more.
  window.__opClock = () => { const el = document.querySelector('[data-mg-story-clock]'); return !!el && opOf(el) >= 0.5 && inView(boxOf(el)); };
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
      gone: ['edge', 'edge2'].filter((k) => document.querySelector(`[data-mg-start="${k}"]`)),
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
          cap: { on: cp.on, vis: cp.vis, text: cp.text, box: cp.vis ? cp.box : null }, hud: { on: hud.on, vis: hud.vis, box: hud.vis ? hud.box : null },
          chrome: ch, bank: d.bank, fov: d.fov,
          markDrawn: inHero ? window.__opMark() : null, heroLabel: inHero ? window.__opLabel(window.__op.hero) : null,
          streak: window.__opStreak(), title: !!document.querySelector('[data-title-root]'),
          clock: window.__opClock(),
          lines: window.__opLines(), shade: window.__opShade(),
        });
      }
      if (run.startAt != null && run.endAt == null && !active) run.endAt = now;
      if (run.endAt != null && run.homeAt == null && window.__opChrome().band >= 1) run.homeAt = now;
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
// Reduced motion's sampler (h), put in before the page's scripts run, so the
// story is sampled from its first frame: the channels, the camera as last
// drawn (its matrix and view, null when there is none) and the streak object
// (null when not found).
function earlySampler() {
  const W_UP = [0, 1, 0];
  const out = window.__opEarly = { samples: [], title: false, start: null, end: null };
  let streak = null;
  const tick = () => {
    if (document.querySelector('[data-title-root]')) out.title = true;
    const sc = window.__scene;
    const c = sc && sc.cine;
    if (c && c.on) {
      if (out.start == null) out.start = performance.now();
      const cam = sc.camera;
      let bank = null, fov = null;
      if (cam) {
        const e = cam.matrixWorld.elements;
        const ul = Math.hypot(e[4], e[5], e[6]), fl = Math.hypot(e[8], e[9], e[10]);
        const up = [e[4] / ul, e[5] / ul, e[6] / ul], fwd = [-e[8] / fl, -e[9] / fl, -e[10] / fl];
        const d = W_UP[1] * fwd[1];
        const u = [-d * fwd[0], 1 - d * fwd[1], -d * fwd[2]];
        const uu = Math.hypot(u[0], u[1], u[2]);
        bank = uu > 1e-6 ? Math.acos(Math.max(-1, Math.min(1, (up[0] * u[0] + up[1] * u[1] + up[2] * u[2]) / uu))) * 180 / Math.PI : null;
        fov = cam.fov;
      }
      if (!streak) {
        let root = sc.instancedMesh;
        while (root && root.parent) root = root.parent;
        streak = root ? root.getObjectByName('cine-warp-streaks') || null : null;
      }
      let drawn = null;
      if (streak) { drawn = true; for (let e = streak; e; e = e.parent) if (!e.visible) { drawn = false; break; } }
      out.samples.push({ t: c.t, warp: c.warp, roll: c.roll, fovAdd: c.fovAdd, push: c.push, bank, fov, streak: drawn, sheet: sc.filmDip.a });
    } else if (out.start != null && out.end == null) out.end = performance.now();
    if (out.end == null) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

// The sheet as painted (n, o), put in before the page's scripts run: on every
// animation frame from the first with a canvas on the page, the sheet
// element's own opacity (0 when hidden or not yet there), until the story's
// first frame (sceneRefs.cine.on) and a little after. Also the first press.
function darkSampler() {
  const out = window.__opDark = { s: [], pressAt: null, firstAt: null, onAt: null };
  window.addEventListener('pointerdown', () => { if (out.pressAt == null) out.pressAt = performance.now(); }, true);
  const tick = (now) => {
    if (document.querySelector('canvas')) {
      if (out.firstAt == null) out.firstAt = now;
      const el = document.querySelector('[data-mg-film-dip]');
      let a = 0;
      if (el) { const cs = getComputedStyle(el); a = cs.visibility === 'hidden' || cs.display === 'none' ? 0 : Number(cs.opacity); }
      const sc = window.__scene;
      const on = !!(sc && sc.cine && sc.cine.on);
      if (on && out.onAt == null) out.onAt = now;
      out.s.push({ at: now, a, on });
    }
    if (out.onAt == null || now - out.onAt < 200) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}
// The least sheet painted from `from` to the story's first frame.
function darkOver(D, from) {
  const win = D.s.filter((x) => x.at >= from && (D.onAt == null || x.at <= D.onAt));
  const least = win.reduce((m, x) => (x.a < m.a ? x : m), { a: Infinity, at: null });
  return { n: win.length, least: least.a === Infinity ? null : least.a, at: least.at == null ? null : (least.at - from) / 1000, toStory: D.onAt == null ? null : (D.onAt - from) / 1000 };
}

async function openPage({ seen = false, query = '', reduced = false, view = VIEW, throttle = 0, waitUntil = 'networkidle2', early = false, dark = false } = {}) {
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
  // What the key holds at load. The site never writes or clears it (every
  // visitor's load opens on the title page), so it must hold the same at the
  // end of every play.
  page.__seenKey = seen ? '1' : null;
  // The click's time on the page clock.
  await page.evaluateOnNewDocument(() => {
    window.__opClickAt = null;
    window.addEventListener('click', () => { if (window.__opClickAt == null) window.__opClickAt = performance.now(); }, true);
  });
  if (early) await page.evaluateOnNewDocument(earlySampler);
  if (dark) await page.evaluateOnNewDocument(darkSampler);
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
    await page.waitForFunction('!window.__opMinute.getState().active && window.__opChrome().band >= 1', { timeout: 20000, polling: 100 });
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
  if (s.chrome.band !== BAND_PRIMARIES) bad.push(`${s.chrome.band} home band filled buttons on screen, not ${BAND_PRIMARIES}`);
  if (s.chrome.starts.join(',') !== 'minute') bad.push(`home band filled buttons [${s.chrome.starts.join(', ')}], not [minute]`);
  for (const k of s.chrome.gone) bad.push(`a [data-mg-start="${k}"] element is on home`);
  if (!s.chrome.header) bad.push('the header not visible');
  if (!s.hintsShown) bad.push('hints not shown');
  if (!s.uiRevealed) bad.push('uiRevealed false');
  if (s.overtureActive) bad.push('overtureActive true');
  if (s.key !== (page.__seenKey ?? null)) bad.push(`the seen key is ${JSON.stringify(s.key)}, it was ${JSON.stringify(page.__seenKey ?? null)} at load (the site must not write it)`);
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
  await wait(650);
  const pre = await page.evaluate(() => ({ introPhase: window._store.getState().introPhase, renders: window.__opCap.jumps.length }));
  await page.evaluate(() => window.__opStart({ until: 2.5 }));
  await clickTitle(page);
  await runDone(page, 30000);
  const r = await getRun(page);
  r.clickAt = await page.evaluate(() => window.__opClickAt);
  const jumps = await page.evaluate(() => { window.__opCap.jumpOn = false; return window.__opCap.jumps; });
  await key(page, 'Escape');
  const ease = await page.evaluate(() => window.__op.ease);
  return { page, r, jumps, pre, ease };
}

// The early click, as the controller ruled: the rush of the spheres after
// the click is accepted behaviour. It is the fly-in's own forced landing
// (forceLand in src/utils/assembly.js, over ASM.skip = 0.5 s, eased by
// arrival() in src/utils/motion.js: the same move the film path plays in full
// view when the title is clicked early). What the dark must hide is the cut:
// the camera placed at home's seat, and the settle. So:
//   (i)  no cut is seen: on every frame with the sheet under 0.99 the
//        camera's step is at most its largest step in the 0.5 s before the
//        click plus CAM_STEP_TOL, and the camera's placement at home's seat
//        (the frame its distance from the origin becomes CAM_DIST) is on a
//        frame with the sheet at 0.99 or more;
//   (ii) the spheres only land, never teleport: from the click to the
//        placement, on every frame with the sheet under 0.99, each sphere's
//        screen distance to the place it ends at (its position on the
//        placement's own frame, the landing done) never grows by more
//        than MONO_PX, and each frame it covers no more of the world distance
//        it had left at the click (the first frame drawn after it, the forced
//        landing's own start) than the ease allows for that frame's length
//        (the steepest step of arrival() over that length), times EASE_SLACK;
//   (iii) reported, not judged ("accepted: the fly-in's forced landing"): the
//        peak ratio of the spheres' screen speed (90th percentile, px per ms)
//        after the click to their fastest before it, and the sheet then.
const SHEET_DARK = 0.99;
const CAM_STEP_TOL = 0.5;   // world units, on top of the fly-in's own largest step
const MONO_PX = 1;
const EASE_SLACK = 1.5;
function jumpOf(jumps, clickAt, ease) {
  const F = [...jumps].sort((a, b) => a.at - b.at);
  const bad = [];
  const dist3 = (a, i, b, j) => Math.hypot(a[i] - b[j], a[i + 1] - b[j + 1], a[i + 2] - b[j + 2]);
  const camStep = (k) => (k > 0 ? dist3(F[k].cam, 0, F[k - 1].cam, 0) : 0);
  const scr = (fr, p, o) => {
    const e = fr.vp, x = p[o], y = p[o + 1], z = p[o + 2];
    const w = e[3] * x + e[7] * y + e[11] * z + e[15];
    if (!(w > 1e-6)) return null;
    return [((e[0] * x + e[4] * y + e[8] * z + e[12]) / w * 0.5 + 0.5) * fr.W, (-(e[1] * x + e[5] * y + e[9] * z + e[13]) / w * 0.5 + 0.5) * fr.H];
  };
  const k0 = F.findIndex((f) => f.at >= clickAt);
  if (k0 < 1) return { bad: ['no frame drawn on both sides of the click'], note: '' };
  // (i) the camera.
  const preK = [];
  for (let k = 1; k < k0; k++) if (F[k].at >= clickAt - 500) preK.push(k);
  if (preK.length < 3) bad.push(`only ${preK.length} frames measured in the 0.5 s before the click`);
  const preCam = preK.reduce((m, k) => Math.max(m, camStep(k)), 0);
  const camD = (k) => Math.hypot(F[k].cam[0], F[k].cam[1], F[k].cam[2]);
  let kp = -1;
  for (let k = k0; k < F.length; k++) if (Math.abs(camD(k) - CAM_DIST) < CAM_TOL && Math.abs(camD(k - 1) - CAM_DIST) >= CAM_TOL) { kp = k; break; }
  if (kp < 0) bad.push(`no frame placed the camera at home's seat (${CAM_DIST}) after the click`);
  else if (!(F[kp].sheet >= SHEET_DARK)) bad.push(`the camera placed at home's seat on a frame with the sheet at ${f3(F[kp].sheet)}`);
  let camWorst = { step: 0, sheet: null, k: -1 };
  for (let k = k0; k < F.length; k++) {
    if (!(F[k].sheet < SHEET_DARK)) continue;
    const st = camStep(k);
    if (st > camWorst.step) camWorst = { step: st, sheet: F[k].sheet, k };
  }
  if (camWorst.step > preCam + CAM_STEP_TOL) bad.push(`the camera stepped ${f2(camWorst.step)} in one frame under a sheet of ${f3(camWorst.sheet)} (its largest step before the click ${f2(preCam)}, tolerance ${CAM_STEP_TOL})`);
  // (ii) the spheres, from the click to the placement.
  // The place each sphere ends at: where it is drawn on the placement's own
  // frame (the seam places the camera on the frame the landing finishes,
  // after the fly-in's frame has written the landed seats).
  const kEnd = kp > 0 ? kp : F.length - 1;
  const endF = F[kEnd], refF = F[k0];
  const n = Math.min(refF.pos.length, endF.pos.length) / 3;
  if (endF.asm) bad.push('the fly-in still in flight on the frame the camera was placed');
  // The steepest step the ease allows over dt ms.
  const C = ease.curve, N = C.length - 1;
  const at = (x) => { const c = Math.max(0, Math.min(1, x)) * N; const i = Math.floor(c); return i >= N ? C[N] : C[i] + (C[i + 1] - C[i]) * (c - i); };
  const maxStep = (dtMs) => { const dx = dtMs / (ease.skip * 1000); let m = 0; for (let i = 0; i <= 400; i++) { const x = i / 400; m = Math.max(m, at(x + dx) - at(x)); } return m; };
  let monoWorst = { grow: 0, i: -1, k: -1 }, fracWorst = { ratio: 0, i: -1, k: -1, cov: 0, allow: 0 }, judged = 0, moving = 0;
  const dRef = [];
  for (let i = 0; i < n; i++) dRef.push(dist3(refF.pos, i * 3, endF.pos, i * 3));
  for (let i = 0; i < n; i++) {
    const a0 = scr(refF, refF.pos, i * 3), b0 = scr(refF, endF.pos, i * 3);
    if (a0 && b0 && Math.hypot(a0[0] - b0[0], a0[1] - b0[1]) >= 2 && dRef[i] > 1e-3) moving++;
  }
  for (let k = k0 + 1; k <= kEnd; k++) {
    const f = F[k], g = F[k - 1];
    if (!(f.sheet < SHEET_DARK)) continue;
    judged++;
    const allow = EASE_SLACK * maxStep(f.at - g.at);
    for (let i = 0; i < n; i++) {
      const o = i * 3;
      const pa = scr(f, f.pos, o), pe = scr(f, endF.pos, o), qa = scr(g, g.pos, o), qe = scr(g, endF.pos, o);
      if (pa && pe && qa && qe) {
        const grow = Math.hypot(pa[0] - pe[0], pa[1] - pe[1]) - Math.hypot(qa[0] - qe[0], qa[1] - qe[1]);
        if (grow > monoWorst.grow) monoWorst = { grow, i, k };
      }
      if (dRef[i] > 1e-3) {
        const cov = (dist3(g.pos, o, endF.pos, o) - dist3(f.pos, o, endF.pos, o)) / dRef[i];
        const ratio = cov / Math.max(allow, 1e-9);
        if (ratio > fracWorst.ratio) fracWorst = { ratio, i, k, cov, allow };
      }
    }
  }
  if (!judged) bad.push('no frame under the sheet between the click and the placement');
  if (monoWorst.grow > MONO_PX) bad.push(`sphere ${monoWorst.i} moved ${f2(monoWorst.grow)} px away from where it lands, under a sheet of ${f3(F[monoWorst.k].sheet)}`);
  if (fracWorst.ratio > 1) bad.push(`sphere ${fracWorst.i} covered ${f3(fracWorst.cov)} of its distance in one ${f2(F[fracWorst.k].at - F[fracWorst.k - 1].at)} ms frame, the ease allows ${f3(fracWorst.allow / EASE_SLACK)} (times ${EASE_SLACK}: ${f3(fracWorst.allow)}), under a sheet of ${f3(F[fracWorst.k].sheet)}`);
  // (iii) the forced landing's speed, reported.
  const p90speed = (k) => {
    const f = F[k], g = F[k - 1], dt = Math.max(1, f.at - g.at), v = [];
    for (let i = 0; i < n; i++) { const a = scr(f, f.pos, i * 3), b = scr(g, g.pos, i * 3); if (a && b) v.push(Math.hypot(a[0] - b[0], a[1] - b[1]) / dt); }
    v.sort((x, y) => x - y);
    return v.length ? v[Math.floor(0.9 * (v.length - 1))] : 0;
  };
  const vPre = preK.reduce((m, k) => Math.max(m, p90speed(k)), 0);
  let peak = { v: 0, sheet: null };
  for (let k = k0 + 1; k <= kEnd; k++) { if (!(F[k].sheet < SHEET_DARK)) continue; const v = p90speed(k); if (v > peak.v) peak = { v, sheet: F[k].sheet }; }
  if (process.env.OPENING_DUMP) writeFileSync(process.env.OPENING_DUMP, JSON.stringify({ clickAt, kp, k0, frames: F.map((f) => ({ ms: f.at - clickAt, sheet: f.sheet, cam: f.cam, asm: f.asm })) }, null, 1));
  const numbers = {
    i: { preCam, camWorst: camWorst.step, camWorstSheet: camWorst.sheet, placeSheet: kp >= 0 ? F[kp].sheet : null, placeMs: kp >= 0 ? F[kp].at - clickAt : null },
    ii: { judged, moving, n, monoGrow: monoWorst.grow, fracRatio: fracWorst.ratio, fracCov: fracWorst.cov, fracAllow: fracWorst.allow },
    iii: { ratio: vPre > 0 ? peak.v / vPre : null, sheet: peak.sheet, vPre, vPeak: peak.v },
  };
  const note = `(i) camera: largest step before the click ${f2(preCam)}, under the sheet after it ${f2(camWorst.step)} (sheet ${f3(camWorst.sheet)}); placed at home's seat ${f2(numbers.i.placeMs)} ms after the click under a sheet of ${f3(numbers.i.placeSheet)}`
    + `; (ii) spheres over ${judged} frames under the sheet (${moving} of ${n} still landing at the click): grew at most ${f2(monoWorst.grow)} px away from their landing place; largest step ${f3(fracWorst.ratio)} of what the ease allows times ${EASE_SLACK}`
    + `; (iii) accepted: the fly-in's forced landing: speed up to ${f2(numbers.iii.ratio)} times its pace before the click (${f3(vPre)} to ${f3(peak.v)} px/ms), the sheet then ${f3(peak.sheet)}`;
  return { bad, note, numbers };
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
  // Judged whenever the block is at opacity 0.5 or more, so a block wholly
  // off screen is caught (its `on` needs part of it on screen).
  const capOut = S.filter((s) => s.cap.vis && out(s.cap.box));
  const hudOut = S.filter((s) => s.hud.vis && out(s.hud.box));
  return { capOut, hudOut, capOn: S.filter((s) => s.cap.vis).length, hudOn: S.filter((s) => s.hud.vis).length };
}

// ── r: the caption changes ──
// CSS `ease`, cubic-bezier(0.25, 0.1, 0.25, 1), as y over x on 0..1, sampled
// finely; easeStep(w): its steepest rise over any span w of x (0..1).
const EASE_CURVE = (() => {
  const N = 4000, xs = [], ys = [];
  for (let i = 0; i <= N; i++) {
    const u = i / N, a = 1 - u;
    xs.push(3 * a * a * u * 0.25 + 3 * a * u * u * 0.25 + u * u * u);
    ys.push(3 * a * a * u * 0.1 + 3 * a * u * u * 1 + u * u * u);
  }
  const M = 2000, out = new Float64Array(M + 1);
  let j = 0;
  for (let k = 0; k <= M; k++) {
    const x = k / M;
    while (j < N && xs[j + 1] < x) j++;
    const f = xs[j + 1] > xs[j] ? (x - xs[j]) / (xs[j + 1] - xs[j]) : 0;
    out[k] = ys[j] + (ys[j + 1] - ys[j]) * Math.max(0, Math.min(1, f));
  }
  return out;
})();
function easeStep(w) {
  if (w >= 1) return 1;
  const M = EASE_CURVE.length - 1, s = Math.max(1, Math.ceil(w * M));
  let best = 0;
  for (let k = 0; k + s <= M; k++) best = Math.max(best, EASE_CURVE[k + s] - EASE_CURVE[k]);
  return best;
}

function captionChanges(S, ve, clickAt) {
  const bad = [], notes = [];
  const exitS = ve.exitMs / 1000;
  const C = ve.captions;
  const textsOf = (c) => [...c.lines, c.data, c.swap && c.swap.data].filter(Boolean).map(window_norm);
  const P = S.filter((s) => s.at >= clickAt);
  let changes = 0;
  for (let k = 1; k < C.length; k++) {
    const prev = C[k - 1], next = C[k];
    if (!(next.t - prev.end < exitS)) continue;
    changes++;
    const newT = new Set(textsOf(next));
    const oldT = new Set(textsOf(prev).filter((x) => !newT.has(x)));
    const until = k + 1 < C.length ? C[k + 1].t : Infinity;
    const f0 = P.findIndex((s) => s.lines && s.lines.some((L) => !L.l && L.o > VIS_MIN && newT.has(L.x)));
    const label = `${prev.id} to ${next.id} (${f2(prev.end)} / ${f2(next.t)} s)`;
    if (f0 < 0) { bad.push(`${label}: the new caption never on screen`); continue; }
    let seenOld = 0, copies = 0, first = null, peak = 0;
    for (let i = f0; i < P.length; i++) {
      const s = P[i];
      if (s.t != null && s.t >= until) break;
      if (s.t == null && i > f0 && P[i - 1].t == null) break;   // the play is over
      for (const L of s.lines || []) {
        if (!oldT.has(L.x)) continue;
        if (L.l) copies++;
        if (L.o > VIS_MIN) { seenOld++; peak = Math.max(peak, L.o); if (!first) first = { t: s.t, x: L.x, o: L.o, l: L.l }; }
      }
    }
    if (seenOld || copies) bad.push(`${label}: an old line visible on ${seenOld} frame-lines (peak ${f2(peak)}), ${copies} leaving copies of old lines; first at story ${f2(first && first.t)} s "${first ? first.x.slice(0, 40) : ''}" opacity ${f2(first && first.o)}${first && first.l ? ' (a leaving copy)' : ''}`);
    notes.push(`${label}: new on screen from story ${f2(P[f0].t)} s, old lines after it ${seenOld}, copies ${copies}`);
  }
  if (!changes) bad.push(`no caption starts within ${ve.exitMs} ms of the one before it`);
  // The shade: every step against a DUR.ui ease over that frame's length.
  let worst = null;
  for (let i = 1; i < P.length; i++) {
    const dt = P[i].at - P[i - 1].at;
    const step = Math.abs(P[i].shade - P[i - 1].shade);
    const bound = SHADE_SLACK * easeStep(dt / ve.exitMs);
    const ratio = step / bound;
    if (!worst || ratio > worst.ratio) worst = { ratio, step, bound, dt, t: P[i].t, from: P[i - 1].shade, to: P[i].shade };
  }
  if (worst && worst.ratio > 1) bad.push(`the shade stepped ${f3(worst.from)} to ${f3(worst.to)} over ${f2(worst.dt)} ms at story ${f2(worst.t)} s (bound ${f3(worst.bound)})`);
  const b16 = SHADE_SLACK * easeStep(16.667 / ve.exitMs);
  notes.push(`shade bound ${SHADE_SLACK} x the steepest rise of a ${ve.exitMs} ms ease over the frame (${f3(b16)} for a 16.7 ms frame); largest step ${worst ? `${f3(worst.step)} over ${f2(worst.dt)} ms at story ${f2(worst.t)} s, ${f2(worst.ratio)} of its bound` : '-'}`);
  return { bad, notes, changes, frames: P.length };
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
  if (['a', 'b', 'c', 'd', 'j', 'q', 'r'].some(want)) {
    late = await firstVisitLate();
    const { r, ve, end } = late;
    const T = ve.T;
    console.log(`  the opening: T.end ${f2(T.end)} s, stops ${ve.stops.map((s) => `${ve.names[s.i]} (${s.role})`).join(', ')}, hero ${ve.names[ve.hero]}, touch words ${ve.touch}`);
    const S = r.samples;
    if (want('a')) {
      const early = await firstVisitEarly();
      const sl = seamOf(r, 'late');
      const se = seamOf(early.r, 'early');
      const jm = jumpOf(early.jumps, early.r.clickAt, early.ease);
      const bad = [...(late.titleUp ? [] : ['no title on the first visit']), ...sl.bad, ...se.bad, ...jm.bad];
      if (!(early.pre.introPhase < 5)) bad.push(`the early click came after the fly-in landed (introPhase ${early.pre.introPhase})`);
      if (sl.d != null && se.d != null && Math.abs(sl.d - se.d) > CAM_TOL) bad.push(`first-frame camera late ${f2(sl.d)}, early ${f2(se.d)}`);
      check('a', 'first visit: title up; after a click the sheet at 1, the story (kind intro) active and the sheet back to 0 in time, no home chrome; an early click shows no cut (camera) and no teleport (spheres) and opens on the same seat', !bad.length,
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
      check('d', 'the end: inactive, the one home button (minute), header, hints, the seen key, cine at rest, cineData null, the sheet 0, view and bank at rest', !bad.length,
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
    if (want('q')) {
      const inPlay = S.filter((s) => s.at >= r.clickAt);
      const shown = inPlay.filter((s) => s.clock);
      check('q', 'no story clock on screen at any sampled frame of the opening', inPlay.length > 0 && !shown.length,
        `${inPlay.length ? '' : 'no frame sampled; '}${shown.length ? `the clock on ${shown.length} frames, first ${f2((shown[0].at - r.clickAt) / 1000)} s after the click` : 'never on screen'} over ${inPlay.length} frames from the click to home`);
    }
    if (want('r')) {
      const cc = captionChanges(S, ve, r.clickAt);
      check('r', `the caption changes: at each short change (${cc.changes} in this play), once the new caption is on screen no line of the previous one is visible (over ${VIS_MIN}, its ancestors' opacity counted) or held by a leaving copy; the shade never steps more than ${SHADE_SLACK} times a ${ve.exitMs} ms ease allows for the frame`, !cc.bad.length,
        `${cc.bad.join('; ') || 'ok'}; ${cc.notes.join('; ')}; ${cc.frames} frames from the click`);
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
      if (window_has(s.band) && s.band >= 1 && homeAt == null) homeAt = (Date.now() - t0) / 1000;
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
    await page.waitForFunction('window.__opChrome().band >= 1', { timeout: 30000, polling: 100 });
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
    const page = await openPage({ reduced: true, waitUntil: 'domcontentloaded', early: true });
    await install(page);
    const T = page.__T;
    await page.waitForFunction('window.__opEarly && window.__opEarly.end != null', { timeout: (T.end + 60) * 1000, polling: 250 }).catch(() => {});
    const E = await page.evaluate(() => window.__opEarly);
    const S = E.samples;
    const bad = [];
    if (E.title) bad.push('the title came up');
    if (E.start == null) bad.push('the story never started by itself');
    if (E.end == null) bad.push('the story did not end');
    const firstT = S.length ? S[0].t : null;
    if (!(firstT != null && firstT <= 0.1)) bad.push(`the first sampled frame is at ${f2(firstT)} s, not the story's first`);
    const moved = S.filter((s) => ['warp', 'roll', 'fovAdd', 'push'].some((k) => !(Math.abs(s[k] || 0) < 1e-12)));
    if (moved.length) bad.push(`${moved.length} frames move, first at ${f2(moved[0].t)} s: warp ${moved[0].warp} roll ${moved[0].roll} fovAdd ${moved[0].fovAdd} push ${moved[0].push}`);
    const noStreak = S.filter((s) => s.streak == null).length;
    if (noStreak) bad.push(`the streak object (cine-warp-streaks) not found on ${noStreak} frames`);
    const streaks = S.filter((s) => s.streak === true).length;
    if (streaks) bad.push(`the streaks drawn on ${streaks} frames`);
    const noCam = S.filter((s) => !Number.isFinite(s.bank) || !Number.isFinite(s.fov)).length;
    if (noCam) bad.push(`the camera not read (bank or view missing) on ${noCam} frames`);
    const maxBank = S.reduce((m, s) => Math.max(m, Number.isFinite(s.bank) ? s.bank : 0), 0);
    const maxFov = S.reduce((m, s) => Math.max(m, Number.isFinite(s.fov) ? Math.abs(s.fov - FOV_REST) : 0), 0);
    if (!(maxBank < BANK_REST)) bad.push(`drawn bank up to ${f3(maxBank)} deg`);
    if (!(maxFov < FOV_EPS)) bad.push(`drawn view off rest by up to ${f3(maxFov)} deg`);
    const maxSheet = S.reduce((m, s) => Math.max(m, s.sheet), 0);
    const firstSheet = S.length ? S[0].sheet : null;
    const darkTo = (S.find((s) => s.sheet < 0.5) || { t: null }).t;
    const end = await endState(page);
    bad.push(...end.bad);
    check('h', 'reduced motion: no title, the story by itself, sampled from its first frame: no warp, roll, wider view, push, streaks or drawn bank, ends as d', !bad.length,
      `${bad.join('; ') || 'ok'}; ${S.length} frames sampled from ${f3(firstT)} s; length ${f2(E.start != null && E.end != null ? (E.end - E.start) / 1000 : null)} s; sheet at the first frame ${f2(firstSheet)} (under 0.5 from ${f2(darkTo)} s), at most ${f2(maxSheet)} (its own dissolves); drawn bank at most ${f3(maxBank)} deg, view off rest at most ${f3(maxFov)} deg; ${end.note}`);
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
      if (filmOn != null && !s.film && s.done && s.band >= 1) { doneAt = (Date.now() - t0) / 1000; break; }
      await wait(200);
    }
    if (filmOn == null || filmOn > 1.5) bad.push(`overtureActive ${filmOn == null ? 'never' : `${f2(filmOn)} s`} after the click`);
    if (storySeen) bad.push('the story played');
    if (doneAt == null) bad.push('the film did not end at home within 60 s');
    let key_ = null;
    try { await settleHome(page); key_ = await page.evaluate((k) => localStorage.getItem(k), SEEN_KEY); } catch { /* reported */ }
    if (key_ !== (page.__seenKey ?? null)) bad.push(`the seen key ${JSON.stringify(key_)} after the film (the site must not write it)`);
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
  if (want('m')) {
    const page = await openPage();
    await page.waitForSelector('[data-title-root]', { timeout: 60000 });
    await install(page);
    await landed(page, 800);
    const cx = Math.round(VIEW.width / 2), cy = Math.round(VIEW.height / 2);
    const bad = [];
    const press = async (x, y) => {
      if (MOBILE) await page.touchscreen.tap(x, y);
      else { await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.up(); }
    };
    // The first press: on the title. Then wait for the story's fade up and
    // aim the second at a large central sphere as drawn on that frame.
    await press(cx, cy);
    const aim = await page.waitForFunction((dmin) => {
      const mm = window.__opMinute.getState(), c = window.__scene.cine;
      if (!(mm.active && mm.kind === 'intro' && c.on && c.dip > dmin)) return null;
      const sp = window.__opSphere();
      if (!sp) return null;
      window.__opPressAim = sp;
      window.__opPresses.length = 0;
      return { ...sp, dip: c.dip, t: c.t };
    }, { timeout: 30000, polling: 'raf' }, DIP_MIN).then((h) => h.jsonValue()).catch(() => null);
    let how = 'no second press (the fade up never seen with a sphere near the centre)';
    let at2 = null;
    if (!aim) bad.push(how);
    else {
      const x = Math.round(aim.x), y = Math.round(aim.y);
      how = `${MOBILE ? 'a tap' : 'a click'} at ${x},${y} on sphere ${aim.i} (drawn radius ${f2(aim.r)} px; aimed at story t ${f3(aim.t)} s, dip ${f3(aim.dip)})`;
      await press(x, y);
      await framesDone(page, 2);
      const P = await page.evaluate(() => window.__opPresses.slice());
      const down = P.find((q) => q.type === 'pointerdown'), up = P.find((q) => q.type === 'pointerup');
      at2 = { down, up };
      for (const [nm, q] of [['pointerdown', down], ['pointerup', up]]) {
        if (!q) { bad.push(`no ${nm} recorded for the second press`); continue; }
        if (!(q.active && q.kind === 'intro' && q.on)) bad.push(`at its ${nm} the story was ${q.active ? `kind ${q.kind}, cine.on ${q.on}` : 'not active'}`);
        if (!(q.dip > 0)) bad.push(`at its ${nm} the dip was ${f3(q.dip)} (not above 0)`);
        if (!q.sphere || !(q.sphere.d <= q.sphere.r)) bad.push(`at its ${nm} the press was ${q.sphere ? `${f2(q.sphere.d)} px from the sphere's centre, radius ${f2(q.sphere.r)} px` : 'not measured against the sphere'}`);
      }
    }
    const pressNote = at2 && at2.down ? `at the pointerdown story t ${f3(at2.down.t)} s, dip ${f3(at2.down.dip)}, ${f2(at2.down.sphere && at2.down.sphere.d)} px from the centre of a ${f2(at2.down.sphere && at2.down.sphere.r)} px circle, on ${at2.down.target}; at the pointerup t ${f3(at2.up && at2.up.t)} s, dip ${f3(at2.up && at2.up.dip)}` : 'no press recorded';
    await wait(AFTER_MS);
    const s = await page.evaluate((k) => {
      let key = null;
      try { key = localStorage.getItem(k); } catch (e) { key = 'blocked'; }
      const mm = window.__opMinute.getState(), st = window._store.getState();
      return { active: !!mm.active, kind: mm.kind, mode: window.__minute.state().mode, t: window.__scene.cine.on ? window.__scene.cine.t : null, selected: st.selectedNode == null ? null : st.selectedNode.index ?? st.selectedNode, key };
    }, SEEN_KEY);
    if (!(s.active && s.kind === 'intro')) bad.push(`the story ${s.active ? `kind ${s.kind}` : 'not playing'}`);
    if (s.mode !== 'run') bad.push(`the engine in ${s.mode}`);
    if (s.selected != null) bad.push(`disease ${JSON.stringify(s.selected)} selected`);
    if (s.key != null) bad.push(`the seen key written (${JSON.stringify(s.key)})`);
    check('m', 'a second press in the dark (the story active, the dip above 0, on a sphere): the story still playing 2 s later, nothing selected, the seen key not written', !bad.length,
      `${bad.join('; ') || 'ok'}; ${how}; ${pressNote}; ${AFTER_MS / 1000} s later story t ${f2(s.t)} s, mode ${s.mode}, key ${JSON.stringify(s.key)}`);
    await key(page, 'Escape');
    await page.browser().close().catch(() => {});
  }

  if (want('n')) {
    const out = [];
    for (const how of ['hold', 'throttle']) {
      const page = await openPage(how === 'hold' ? { query: '?hold=1', dark: true } : { throttle: 4, waitUntil: 'domcontentloaded', dark: true });
      const bad = [];
      let note = '';
      try {
        await page.waitForSelector('[data-title-root]', { timeout: 90000 });
        if (how === 'hold') await wait(1500);
        const pre = await page.evaluate(() => { const s = window._store ? window._store.getState() : null; return s ? { ready: !!s.sceneReady, intro: !!s.introStarted } : { ready: false, intro: false }; });
        await clickTitle(page);
        await page.waitForFunction('window.__opDark && window.__opDark.onAt != null', { timeout: 60000, polling: 50 });
        const D = await page.evaluate(() => window.__opDark);
        const k = darkOver(D, D.pressAt);
        await install(page);
        const st = await page.evaluate(() => ({ active: window.__opMinute.getState().active, kind: window.__opMinute.getState().kind }));
        if (D.pressAt == null) bad.push('no press seen');
        if (k.least == null || k.least < DARK_MIN) bad.push(`the sheet ${f3(k.least)} at ${f3(k.at)} s after the press`);
        if (!(st.active && st.kind === 'intro')) bad.push('the story not playing after');
        if (how === 'throttle' && pre.ready) bad.push('the scene was already ready at the press (the press came too late to test)');
        note = `scene ready at the press ${pre.ready}, fly-in begun ${pre.intro}; ${k.n} frames to the story's first (${f3(k.toStory)} s); least sheet ${f3(k.least)}`;
      } catch (e) { bad.push(`threw ${e.message.split('\n')[0]}`); }
      out.push({ how, bad, note });
      await page.browser().close().catch(() => {});
    }
    check('n', `a press before the scene is ready (?hold=1; 4x CPU throttling, the click as soon as the title takes one): the sheet never under ${DARK_MIN} from the press to the story's first frame`, out.every((x) => !x.bad.length),
      out.map((x) => `${x.how}: ${x.bad.length ? `FAIL ${x.bad.join(', ')}` : 'ok'} (${x.note})`).join(' | '));
  }

  if (want('o')) {
    const page = await openPage({ reduced: true, waitUntil: 'domcontentloaded', dark: true });
    const bad = [];
    let note = '';
    try {
      await page.waitForFunction('window.__opDark && window.__opDark.onAt != null', { timeout: 90000, polling: 50 });
      const D = await page.evaluate(() => window.__opDark);
      const k = darkOver(D, D.firstAt);
      if (k.least == null || k.least < DARK_MIN) bad.push(`the sheet ${f3(k.least)} at ${f3(k.at)} s after the first frame`);
      note = `${k.n} frames from the first with a canvas to the story's first (${f3(k.toStory)} s); least sheet ${f3(k.least)}`;
    } catch (e) { bad.push(`threw ${e.message.split('\n')[0]}`); }
    check('o', `reduced motion, first visit: the sheet never under ${DARK_MIN} from the first frame to the story's first`, !bad.length, `${bad.join('; ') || 'ok'}; ${note}`);
    await page.browser().close().catch(() => {});
  }

  if (want('p')) {
    const out = [];
    // A drag of 160 px over 12 moves from the frame's centre: the mouse, or
    // on the phone one finger.
    const drag = async (page) => {
      const x0 = Math.round(VIEW.width / 2), y0 = Math.round(VIEW.height / 2);
      if (MOBILE) {
        const cdp = await page.createCDPSession();
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x0, y: y0 }] });
        for (let i = 1; i <= 12; i++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x0 + (160 * i) / 12, y: y0 }] }); await wait(16); }
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        await cdp.detach().catch(() => {});
      } else {
        await page.mouse.move(x0, y0);
        await page.mouse.down();
        for (let i = 1; i <= 12; i++) { await page.mouse.move(x0 + (160 * i) / 12, y0); await wait(16); }
        await page.mouse.up();
      }
    };
    for (const how of ['drag at 0.5 s, again at 1.5 s', 'skip intro at 1 s']) {
      const page = await openPage();
      await page.waitForSelector('[data-title-root]', { timeout: 60000 });
      await install(page);
      await landed(page, 800);
      await clickTitle(page);
      const bad = [];
      let note = '';
      try {
        await page.waitForFunction('window.__opMinute.getState().active && window.__opMinute.getState().kind === "intro"', { timeout: 5000, polling: 16 });
        if (how.startsWith('drag')) {
          await page.waitForFunction('window.__scene.cine.on && window.__scene.cine.t >= 0.5', { timeout: 10000, polling: 16 });
          const a1 = await page.evaluate(() => ({ t: window.__scene.cine.t, dip: window.__scene.cine.dip }));
          await drag(page);
          await wait(300);
          const mid = await page.evaluate(() => ({ active: window.__opMinute.getState().active, mode: window.__minute.state().mode, t: window.__scene.cine.on ? window.__scene.cine.t : null }));
          if (!(mid.active && mid.mode === 'run')) bad.push(`the drag in the fade up ended the story (active ${mid.active}, mode ${mid.mode})`);
          await page.waitForFunction('window.__scene.cine.on && window.__scene.cine.t >= 1.5', { timeout: 10000, polling: 16 });
          const a2 = await page.evaluate(() => ({ t: window.__scene.cine.t, dip: window.__scene.cine.dip }));
          await drag(page);
          note = `first drag at ${f2(a1.t)} s (dip ${f2(a1.dip)}), still playing 0.3 s later (mode ${mid.mode}, t ${f2(mid.t)} s); second at ${f2(a2.t)} s (dip ${f2(a2.dip)})`;
        } else {
          await page.waitForFunction('window.__scene.cine.on && window.__scene.cine.t >= 1', { timeout: 10000, polling: 16 });
          const t = await page.evaluate(() => window.__scene.cine.t);
          await page.click('[data-mg-skip]');
          note = `pressed at ${f2(t)} s`;
        }
        const end = await endState(page);
        bad.push(...end.bad);
        note += `; ${end.note}`;
      } catch (e) { bad.push(`threw ${e.message.split('\n')[0]}`); }
      out.push({ how, bad, note });
      await page.browser().close().catch(() => {});
    }
    check('p', 'a drag in the fade up is ignored and one after it ends at home as d; "skip intro" at 1 s ends at home as d', out.every((x) => !x.bad.length),
      out.map((x) => `${x.how}: ${x.bad.length ? `FAIL ${x.bad.join(', ')}` : 'ok'} (${x.note})`).join(' | '));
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
