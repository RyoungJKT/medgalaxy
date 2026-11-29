// tools/verify-look-particles.mjs
// The counted particles (stage 2, the look): one mote per 1,000 papers around
// every disease and one ember per 10,000 deaths a year off every disease with
// a global death estimate, all in one draw call.
//
//   node tools/with-server.mjs --port 5286 -- tools/verify-look-particles.mjs [--only a,b,...]
//
// Every pixel check is a pair: the frame loop is held (requestAnimationFrame
// is queued while held), the composer renders the frame once with the points
// shown and once with them hidden, and the two are compared. Nothing else
// changes between the two renders, so the lighting, the rings and the camera
// of the moment are the reference, never a fixed colour. Checks that isolate
// the embers zero the motes through the material's `uMotes` uniform for the
// pair (and `uEmbers` the other way); `uOnly` draws one disease's particles
// alone, so a neighbour's dust seen through the same patch of screen is not
// counted as this disease's; `uProbe` draws every point as a hard opaque white
// disc for the size measurement.
//
// Checks:
//   (a) particles.total equals the count recomputed from the store's diseases
//   (b) at home, exactly one more draw call with the points than without
//   (c) ?level=1 draws half, ?level=2 draws 0 and adds no draw call, the
//       phone tier leaves sceneRefs.particles null
//   (d) Papers view: pixels within 2.1 ring radii (the mote band reaches 2.0) of Breast Cancer's centre
//       and outside its sphere that the points brighten: above 100; with the
//       Time Machine open: under 5
//   (e) Mortality view: Sepsis has ember pixels above its sphere; Heart
//       Failure and Depression have none
//   (f) in the film's hold (FILM.IGNITE_END, the ignition at full, camera
//       seated): no ember pixel outside Sepsis's ignition
//   (g) Cancer category off: check (d) for Breast Cancer under 5
//   (h) bloom forced on: bloomPeak() over 5 s of each view, never higher with
//       the points shown than hidden (paired per frame)
//   (i) point size at --dpr 1 and --dpr 2 the same in CSS px within 0.5 px
//   (j) reduced motion: two frames 1 s apart (same camera pose) identical
//       where only particles are
//   (k) Breast Cancer selected (blur on): check (d) still above 100
//   (l) Mortality view, settled: Breast Cancer's motes alone brighten fewer
//       pixels than at home in the Papers view and more than 0; Heart
//       Disease's embers alone add more summed brightness than its motes alone
//
// All sessions but (c)'s pin ?level=0, so the load governor cannot hide the
// points in a slow headless run. The rule (moteCount, emberCount, nR) is
// imported in the page from the dev server's own modules, so run it on the
// dev server (no --preview). Exits 1 on any failure, 3 when a page
// navigated again after its first load.
import puppeteer from 'puppeteer-core';
import { FILM } from '../src/utils/filmTimeline.js';
import { withFilm } from './lib/opening-film.mjs';

const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const base = process.env.MG_URL;
if (!base) { console.error('verify-look-particles: run it through tools/with-server.mjs (sets MG_URL).'); process.exit(2); }
const argv = process.argv.slice(2);
const onlyI = argv.indexOf('--only');
const only = onlyI >= 0 ? new Set(argv[onlyI + 1].split(',')) : null;
const want = (k) => !only || only.has(k);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

let failures = 0;
let invalid = false;
const results = [];
const check = (name, ok, detail) => {
  if (!ok) failures++;
  results.push(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  ${detail}` : ''}`);
  console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  ${detail}` : ''}`);
};

// Draw-call counter and the frame hold, installed before the page's scripts.
const PRELUDE = `(() => {
  window.__draws = 0;
  const og = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (t, ...a) {
    const c = og.call(this, t, ...a);
    if (c && t === 'webgl2' && !c.__w) { c.__w = 1;
      for (const n of ['drawArrays','drawElements','drawArraysInstanced','drawElementsInstanced']) {
        const o = c[n]; c[n] = function () { window.__draws++; return o.apply(this, arguments); };
      } }
    return c; };
  const raf = window.requestAnimationFrame.bind(window);
  const H = window.__hold = { on: false, q: [] };
  window.requestAnimationFrame = (cb) => { if (H.on) { H.q.push(cb); return 0; } return raf(cb); };
  window.__rafRaw = raf;
  window.__holdOn = () => new Promise((res) => { H.on = true; raf(() => raf(() => res())); });
  window.__holdOff = () => { H.on = false; const q = H.q; H.q = []; for (const cb of q) raf(cb); };
})();`;

// Page-side measurement helpers, installed after load.
const INSTALL = `(() => {
  const sc = window.__scene;
  const T = window.__t6 = {};
  const renderer = () => sc.composer.getRenderer();
  T.scale = () => sc.canvasElement.width / sc.canvasElement.clientWidth;
  T.render = () => { sc.composer.render(0); };
  // Device-pixel rectangle (top-left origin), clipped to the canvas.
  T.read = (x, y, w, h) => {
    const r = renderer(); const ctx = r.getContext();
    r.setRenderTarget(null);
    const H = sc.canvasElement.height;
    const buf = new Uint8Array(w * h * 4);
    ctx.readPixels(x, H - y - h, w, h, ctx.RGBA, ctx.UNSIGNED_BYTE, buf);
    // flip to top-down rows
    const out = new Uint8Array(w * h * 4); const row = w * 4;
    for (let j = 0; j < h; j++) out.set(buf.subarray((h - 1 - j) * row, (h - j) * row), j * row);
    return out;
  };
  T.clip = (x, y, w, h) => {
    const W = sc.canvasElement.width, H = sc.canvasElement.height;
    const x0 = Math.max(0, Math.floor(x)), y0 = Math.max(0, Math.floor(y));
    const x1 = Math.min(W, Math.ceil(x + w)), y1 = Math.min(H, Math.ceil(y + h));
    return { x: x0, y: y0, w: Math.max(0, x1 - x0), h: Math.max(0, y1 - y0) };
  };
  // Shown then hidden render of one rectangle, under optional uniform overrides.
  T.pair = (rect, uni) => {
    const P = sc.particles && sc.particles.points;
    const U = P ? P.material.uniforms : null;
    const saved = {};
    if (U && uni) for (const k in uni) { saved[k] = U[k].value; U[k].value = uni[k]; }
    T.render();
    const shown = T.read(rect.x, rect.y, rect.w, rect.h);
    const vis = P ? P.visible : false;
    if (P) P.visible = false;
    T.render();
    const hidden = T.read(rect.x, rect.y, rect.w, rect.h);
    if (P) P.visible = vis;
    if (U && uni) for (const k in saved) U[k].value = saved[k];
    T.render();
    return { shown, hidden, rect };
  };
  // A disease on screen: centre and radii in device px.
  T.disc = (i, ringR) => {
    const cam = sc.camera; const nf = sc.nodeFrame;
    let x, y, z, r;
    if (nf) { const d = nf.data; x = d[i * 4]; y = d[i * 4 + 1]; z = d[i * 4 + 2]; r = d[i * 4 + 3]; }
    else { const p = window._store.getState().curPos[i]; x = p[0]; y = p[1]; z = p[2]; r = ringR; }
    const V = cam.position.constructor;
    const c = new V(x, y, z).project(cam);
    const right = new V().setFromMatrixColumn(cam.matrixWorld, 0);
    const e = new V(x, y, z).addScaledVector(right, 1).project(cam);
    const s = T.scale();
    const W = sc.canvasElement.clientWidth, H = sc.canvasElement.clientHeight;
    const cx = (c.x + 1) / 2 * W * s, cy = (1 - c.y) / 2 * H * s;
    const ex = (e.x + 1) / 2 * W * s, ey = (1 - e.y) / 2 * H * s;
    const unit = Math.hypot(ex - cx, ey - cy);
    return { cx, cy, rPx: r * unit, ringPx: ringR * unit, unit, onScreen: c.z < 1 };
  };
  const lum = (a, o) => 0.299 * a[o] + 0.587 * a[o + 1] + 0.114 * a[o + 2];
  // (d): pixels inside k ring radii, outside the sphere, brightened by the points.
  T.brighter = (i, ringR, k, uni, exclRing) => {
    const D = T.disc(i, ringR);
    // exclRing: leave out the papers-sized disc rather than the drawn sphere,
    // so a sphere that shrank in the Mortality view does not widen the region.
    const ex = exclRing ? Math.max(D.ringPx, D.rPx) : D.rPx;
    const R = D.ringPx * k;
    const rect = T.clip(D.cx - R, D.cy - R, 2 * R, 2 * R);
    if (!rect.w || !rect.h) return { n: 0, D };
    const p = T.pair(rect, Object.assign({ uOnly: i }, uni || {}));
    let n = 0, area = 0, sum = 0;
    for (let j = 0; j < rect.h; j++) for (let q = 0; q < rect.w; q++) {
      const px = rect.x + q + 0.5, py = rect.y + j + 0.5;
      const d = Math.hypot(px - D.cx, py - D.cy);
      if (d > R || d <= ex + 1) continue;
      area++;
      const o = (j * rect.w + q) * 4;
      const a = lum(p.shown, o) - lum(p.hidden, o);
      if (a >= 3) n++;
      if (a > 0) sum += a;
    }
    return { n, sum: Math.round(sum), area, ringPx: +D.ringPx.toFixed(1), rPx: +D.rPx.toFixed(1) };
  };
  // (l): summed brightness a disease's particles add within k radii, under
  // uniform overrides (one kind alone).
  T.added = (i, ringR, k, uni) => {
    const D = T.disc(i, ringR);
    const R = Math.max(D.ringPx, D.rPx) * k;
    const rect = T.clip(D.cx - R, D.cy - R, 2 * R, 2 * R);
    if (!rect.w || !rect.h) return { sum: 0, px: 0 };
    const p = T.pair(rect, Object.assign({ uOnly: i }, uni || {}));
    let sum = 0, px = 0;
    for (let j = 0; j < rect.h; j++) for (let q = 0; q < rect.w; q++) {
      if (Math.hypot(rect.x + q + 0.5 - D.cx, rect.y + j + 0.5 - D.cy) > R) continue;
      const o = (j * rect.w + q) * 4;
      const a = lum(p.shown, o) - lum(p.hidden, o);
      if (a > 0) { sum += a; if (a >= 3) px++; }
    }
    return { sum: Math.round(sum), px };
  };
  const isEmber = (s, h, o) => {
    const dr = s[o] - h[o], dg = s[o + 1] - h[o + 1], db = s[o + 2] - h[o + 2];
    return dr >= 6 && dg <= dr * 0.5 && db <= dr * 0.5;
  };
  // (e): ember pixels around a disease, embers alone. above: only above the
  // centre and outside the sphere.
  T.embers = (i, ringR, k, above) => {
    const D = T.disc(i, ringR);
    const R = Math.max(D.ringPx, D.rPx) * k;
    const rect = T.clip(D.cx - R, D.cy - R, 2 * R, 2 * R);
    if (!rect.w || !rect.h) return { n: 0 };
    const p = T.pair(rect, { uMotes: 0, uOnly: i });
    let n = 0, any = 0;
    for (let j = 0; j < rect.h; j++) for (let q = 0; q < rect.w; q++) {
      const px = rect.x + q + 0.5, py = rect.y + j + 0.5;
      const d = Math.hypot(px - D.cx, py - D.cy);
      if (d > R) continue;
      if (above && (py > D.cy || d <= D.rPx + 1)) continue;
      const o = (j * rect.w + q) * 4;
      if (isEmber(p.shown, p.hidden, o)) n++;
      if (p.shown[o] !== p.hidden[o] || p.shown[o + 1] !== p.hidden[o + 1] || p.shown[o + 2] !== p.hidden[o + 2]) any++;
    }
    return { n, any, rPx: +D.rPx.toFixed(1) };
  };
  // (f): ember pixels anywhere on the canvas except a disc around one disease.
  T.embersOutside = (i, ringR, k) => {
    const D = T.disc(i, ringR);
    const R = Math.max(D.ringPx, D.rPx) * k;
    const rect = T.clip(0, 0, sc.canvasElement.width, sc.canvasElement.height);
    const p = T.pair(rect, { uMotes: 0 });
    let n = 0, inside = 0;
    for (let j = 0; j < rect.h; j++) for (let q = 0; q < rect.w; q++) {
      const o = (j * rect.w + q) * 4;
      if (!isEmber(p.shown, p.hidden, o)) continue;
      if (Math.hypot(q + 0.5 - D.cx, j + 0.5 - D.cy) <= R) inside++; else n++;
    }
    return { n, inside };
  };
  // (i): every point as a hard white disc; isolated discs' equivalent
  // diameter in CSS px, median.
  T.pointSize = () => {
    const s = T.scale();
    const rect = T.clip(0, 0, sc.canvasElement.width, sc.canvasElement.height);
    const p = T.pair(rect, { uProbe: 1, uEmbers: 0 });
    const W = rect.w, H = rect.h;
    const mask = new Uint8Array(W * H);
    for (let k = 0, o = 0; k < W * H; k++, o += 4) {
      const d = Math.max(Math.abs(p.shown[o] - p.hidden[o]), Math.abs(p.shown[o + 1] - p.hidden[o + 1]), Math.abs(p.shown[o + 2] - p.hidden[o + 2]));
      if (d >= 40) mask[k] = 1;
    }
    const maxA = Math.PI / 4 * Math.pow(3.6 * s + 1, 2);
    const sizes = [];
    const stack = [];
    for (let k = 0; k < W * H; k++) {
      if (mask[k] !== 1) continue;
      let a = 0; stack.push(k); mask[k] = 2;
      while (stack.length) {
        const m = stack.pop(); a++;
        const x = m % W, y = (m / W) | 0;
        if (x > 0 && mask[m - 1] === 1) { mask[m - 1] = 2; stack.push(m - 1); }
        if (x < W - 1 && mask[m + 1] === 1) { mask[m + 1] = 2; stack.push(m + 1); }
        if (y > 0 && mask[m - W] === 1) { mask[m - W] = 2; stack.push(m - W); }
        if (y < H - 1 && mask[m + W] === 1) { mask[m + W] = 2; stack.push(m + W); }
      }
      if (a <= maxA) sizes.push(Math.sqrt(4 * a / Math.PI) / s);
    }
    sizes.sort((x, y) => x - y);
    return { n: sizes.length, median: sizes.length ? sizes[sizes.length >> 1] : null,
      p25: sizes.length ? sizes[sizes.length >> 2] : null, p75: sizes.length ? sizes[(sizes.length * 3) >> 2] : null, scale: s };
  };
  // Draw calls per frame, median over ms.
  T.draws = (ms) => new Promise((res) => {
    const per = []; let last = window.__draws; const t0 = performance.now();
    const f = () => { const d = window.__draws; per.push(d - last); last = d;
      if (performance.now() - t0 < ms) requestAnimationFrame(f); else { per.shift(); per.sort((a, b) => a - b); res(per[per.length >> 1]); } };
    requestAnimationFrame(f);
  });
})();`;

async function open({ query = 'level=0', dpr = 2, mobile = false, reduced = false } = {}) {
  const VIEW = mobile
    ? { width: 390, height: 844, deviceScaleFactor: 3, isMobile: true, hasTouch: true }
    : { width: 1440, height: 900, deviceScaleFactor: dpr };
  const browser = await puppeteer.launch({
    executablePath: CHROME, headless: 'new',
    args: [`--window-size=${VIEW.width},${VIEW.height}`, '--use-gl=angle', '--disable-background-timer-throttling', '--disable-renderer-backgrounding'],
  });
  const [page] = await browser.pages();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.setViewport(VIEW);
  if (reduced) await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
  await page.evaluateOnNewDocument(PRELUDE);
  let navs = 0;
  page.on('framenavigated', (fr) => { if (fr === page.mainFrame()) navs++; });
  const u = new URL(withFilm(base));
  for (const [k, v] of new URLSearchParams(query)) u.searchParams.set(k, v);
  await page.goto(u.href, { waitUntil: 'networkidle2', timeout: 60000 });
  await page.waitForFunction('window._store !== undefined && window.__scene !== undefined', { timeout: 20000 });
  return { browser, page, errors, navs: () => navs };
}

async function home(page) {
  await page.evaluate(() => {
    const el = document.querySelector('[style*="z-index: 200"], [style*="zIndex: 200"]');
    if (el) el.click(); else window._store.getState().setIntroStarted();
  });
  await page.waitForFunction('window._store.getState().overtureActive || window._store.getState().overtureDone', { timeout: 20000, polling: 50 });
  // Skip the way a visitor does: once the skip grace has passed (SKIP_GRACE_MS,
  // 600 ms after the click, in src/store.js), so the compressed film flies the
  // camera home. A bare finishOverture() now leaves the camera on the fly-in's
  // end seat. If the skip is not taken, the film plays out (FILM.END).
  await wait(800);
  await page.evaluate(() => window._store.getState().skipOverture());
  await page.waitForFunction('window._store.getState().overtureDone', { timeout: (FILM.END + 15) * 1000 });
  // The film no longer starts a tour, so there is none to wait for; the stop
  // below only guards against one left running.
  await page.evaluate(() => { const s = window._store.getState(); if (s.tmPhase !== 'idle') s.stopTimeMachine(); });
  await page.waitForFunction('window._store.getState().tmPhase === "idle" && (!window.__scene.tm || (!window.__scene.tm.active && !window.__scene.tm.exit))', { timeout: 20000, polling: 100 });
  await page.waitForFunction(`(() => {
    const p = window.__scene.camera.position; const prev = window.__t6CamPrev || null;
    window.__t6CamPrev = [p.x, p.y, p.z];
    return !!prev && Math.abs(Math.hypot(p.x, p.y, p.z) - Math.hypot(prev[0], prev[1], prev[2])) < 0.05;
  })()`, { timeout: 30000, polling: 250 });
  await wait(2000);
  await page.evaluate(INSTALL);
}

async function close(s) {
  if (s.navs() > 1) { invalid = true; console.error(`RUN INVALID: the page navigated ${s.navs() - 1} time(s) after the first load`); }
  if (s.errors.length) console.log(`  page errors: ${s.errors.slice(0, 3).join(' | ')}`);
  await s.browser.close();
}

const held = async (page, fn, arg) => {
  await page.evaluate(() => window.__holdOn());
  try { return await page.evaluate(fn, arg); }
  finally { await page.evaluate(() => window.__holdOff()); }
};

const hasPoints = (page) => page.evaluate(() => !!(window.__scene.particles && window.__scene.particles.points));

async function ids(page) {
  return page.evaluate(async () => {
    const { nR } = await import('/src/utils/helpers.js');
    const { moteCount, emberCount } = await import('/src/utils/lookState.js');
    const s = window._store.getState();
    const id = (k) => s.idMap[k];
    let total = 0, half = 0;
    for (const d of s.diseases) {
      total += moteCount(d) + emberCount(d);
      half += Math.ceil(moteCount(d) / 2) + Math.ceil(emberCount(d) / 2);
    }
    return {
      bc: id('breast-cancer'), sepsis: id('sepsis'), hf: id('heart-failure'), dep: id('depression'),
      ring: s.diseases.map((d) => nR(d.papers)), total, half,
    };
  });
}

let dpr2Size = null;

// ── Main session: a, b, d, g, k, h, e ────────────────────────────────────────
if (['a', 'b', 'd', 'e', 'g', 'h', 'i', 'k', 'l'].some(want)) {
  console.log('main session (1440x900, dpr 2, level 0)');
  const s = await open();
  const { page } = s;
  try {
    await home(page);
    const I = await ids(page);
    const ringOf = (i) => I.ring[i];
    const pts = await hasPoints(page);

    if (want('a')) {
      const n = I.total, half = I.half;
      const got = await page.evaluate(() => window.__scene.particles ? { total: window.__scene.particles.total, half: window.__scene.particles.half } : null);
      check('(a) particles.total equals the count from the store\'s diseases', !!got && got.total === n && got.half === half,
        `total ${got ? got.total : 'none'} half ${got ? got.half : 'none'}, recomputed ${n} / ${half}`);
    }

    if (want('b')) {
      const on = await page.evaluate(() => window.__t6.draws(1500));
      const off = await page.evaluate(async () => {
        const P = window.__scene.particles && window.__scene.particles.points;
        if (!P) return null;
        const parent = P.parent; parent.remove(P);
        const d = await window.__t6.draws(1500); parent.add(P); return d;
      });
      check('(b) home: one more draw call with the points than without', off != null && on - off === 1,
        `median draws ${on} shown, ${off == null ? 'no points' : off} hidden (stub baseline at dpr 1: 6)`);
    }

    if (want('d')) {
      const r = await held(page, ([i, R]) => window.__t6.brighter(i, R, 2.1), [I.bc, ringOf(I.bc)]);
      check('(d) Papers view: points brighten > 100 px within 2.1 ring radii of Breast Cancer', pts && r.n > 100, JSON.stringify(r));
    }
    let homeMotesBC = null;

    if (want('i')) {
      dpr2Size = await held(page, () => window.__t6.pointSize());
      console.log(`  info  point size at dpr 2: ${JSON.stringify(dpr2Size)}`);
    }

    if (want('h')) {
      await page.evaluate(() => { window.__scene.postfx.forceBloom = true; });
      await wait(500);
      const pairs = [];
      const t0 = Date.now();
      while (Date.now() - t0 < 5000) {
        const r = await held(page, () => {
          const sc = window.__scene; const P = sc.particles && sc.particles.points;
          window.__t6.render(); const a = sc.postfx.bloomPeak();
          if (P) P.visible = false;
          window.__t6.render(); const b = sc.postfx.bloomPeak();
          if (P) P.visible = true;
          return [a, b];
        });
        pairs.push(r);
        await wait(150);
      }
      const worse = pairs.filter(([a, b]) => a > b + 1e-4).length;
      const mx = (k) => Math.max(...pairs.map((p) => p[k]));
      // This pair reads 0.0000 against 0.0000 today, so it can only detect a
      // rise from zero: it fails only if the points push some pixel over the
      // bloom threshold. The real guarantee is the shader cap: particle.frag.glsl
      // writes min(col, 0.84) in every channel, under the 0.85 threshold.
      check('(h) Papers view, bloom forced: peak never higher with the points', pts && worse === 0,
        `${pairs.length} paired frames, ${worse} higher; max shown ${mx(0).toFixed(4)} hidden ${mx(1).toFixed(4)}`);
      await page.evaluate(() => { window.__scene.postfx.forceBloom = false; });
    }

    if (want('g')) {
      await page.evaluate(() => window._store.getState().toggleCat('cancer'));
      await wait(1500);
      const r = await held(page, ([i, R]) => window.__t6.brighter(i, R, 2.1), [I.bc, ringOf(I.bc)]);
      check('(g) Cancer category off: Breast Cancer under 5 px', pts && r.n < 5, JSON.stringify(r));
      await page.evaluate(() => window._store.getState().toggleCat('cancer'));
      await wait(1500);
    }

    if (want('k')) {
      await page.evaluate((i) => window._store.getState().selectDisease(i), I.bc);
      await wait(3000);
      const bokeh = await page.evaluate(() => ({ bokeh: window.__scene.postfx.bokeh, dof: window.__scene.postfx.dofOn }));
      const r = await held(page, ([i, R]) => window.__t6.brighter(i, R, 2.1), [I.bc, ringOf(I.bc)]);
      check('(k) Breast Cancer selected, blur on: still > 100 px', pts && bokeh.bokeh > 0 && r.n > 100, `${JSON.stringify(r)} bokeh ${bokeh.bokeh.toFixed(2)} dofOn ${bokeh.dof}`);
      await page.evaluate(() => window._store.getState().deselect());
      await wait(2000);
    }

    if (want('d')) {
      await page.evaluate(() => window._store.getState().startTimeMachine(false));
      await page.waitForFunction('window.__scene.tm && window.__scene.tm.active', { timeout: 10000 }).catch(() => {});
      await wait(2500);
      const r = await held(page, ([i, R]) => window.__t6.brighter(i, R, 2.1), [I.bc, ringOf(I.bc)]);
      check('(d) Time Machine open: Breast Cancer under 5 px', pts && r.n < 5, JSON.stringify(r));
      await page.evaluate(() => window._store.getState().stopTimeMachine());
      await page.waitForFunction('window._store.getState().tmPhase === "idle" && (!window.__scene.tm || (!window.__scene.tm.active && !window.__scene.tm.exit))', { timeout: 20000, polling: 100 });
      await wait(2000);
    }

    // (l)'s Papers-view reference, taken right before the switch so both
    // counts share one camera distance (the Time Machine's exit reseats it).
    if (want('l')) {
      homeMotesBC = await held(page, ([i, R]) => window.__t6.brighter(i, R, 2.1, { uEmbers: 0 }, true), [I.bc, ringOf(I.bc)]);
    }
    if (want('e') || want('h') || want('l')) {
      await page.evaluate(() => window._store.getState().setSizeMode('mortality'));
      await wait(3500);
    }

    if (want('e')) {
      const sep = await held(page, ([i, R]) => window.__t6.embers(i, R, 1.6, true), [I.sepsis, ringOf(I.sepsis)]);
      const hf = await held(page, ([i, R]) => window.__t6.embers(i, R, 1.6, false), [I.hf, ringOf(I.hf)]);
      const dep = await held(page, ([i, R]) => window.__t6.embers(i, R, 1.6, false), [I.dep, ringOf(I.dep)]);
      check('(e) Mortality view: Sepsis has ember pixels above its sphere', pts && sep.n >= 20, JSON.stringify(sep));
      check('(e) Mortality view: Heart Failure has none', pts && hf.n === 0, JSON.stringify(hf));
      check('(e) Mortality view: Depression has none', pts && dep.n === 0, JSON.stringify(dep));
    }

    if (want('l')) {
      const sig = await page.evaluate(() => {
        const nf = window.__scene.nodeFrame; const d = nf.data, c = nf.count;
        let lo = 1;
        for (let i = 0; i < c; i++) if (d[(c + i) * 4] < lo) lo = d[(c + i) * 4];
        return +lo.toFixed(4);
      });
      const bc = await held(page, ([i, R]) => window.__t6.brighter(i, R, 2.1, { uEmbers: 0 }, true), [I.bc, ringOf(I.bc)]);
      check('(l) Mortality view: Breast Cancer\'s motes quieter than at home (0 < n < home)', pts && bc.n > 0 && homeMotesBC && bc.n < homeMotesBC.n,
        `motes-alone px ${bc.n}, summed ${bc.sum} (Papers view at home: px ${homeMotesBC ? homeMotesBC.n : '-'}, summed ${homeMotesBC ? homeMotesBC.sum : '-'}); smallest per-disease deaths progress ${sig}`);
      const hd = await page.evaluate(() => window._store.getState().idMap['heart-disease']);
      const R = ringOf(hd);
      const emb = await held(page, ([i, r]) => window.__t6.added(i, r, 2.1, { uMotes: 0 }), [hd, R]);
      const mot = await held(page, ([i, r]) => window.__t6.added(i, r, 2.1, { uEmbers: 0 }), [hd, R]);
      check('(l) Mortality view: Heart Disease\'s embers add more brightness than its motes', pts && emb.sum > mot.sum,
        `embers ${JSON.stringify(emb)} motes ${JSON.stringify(mot)}`);
    }

    if (want('h')) {
      await page.evaluate(() => { window.__scene.postfx.forceBloom = true; });
      await wait(500);
      const pairs = [];
      const t0 = Date.now();
      while (Date.now() - t0 < 5000) {
        pairs.push(await held(page, () => {
          const sc = window.__scene; const P = sc.particles && sc.particles.points;
          window.__t6.render(); const a = sc.postfx.bloomPeak();
          if (P) P.visible = false;
          window.__t6.render(); const b = sc.postfx.bloomPeak();
          if (P) P.visible = true;
          return [a, b];
        }));
        await wait(150);
      }
      const worse = pairs.filter(([a, b]) => a > b + 1e-4).length;
      const mx = (k) => Math.max(...pairs.map((p) => p[k]));
      // This pair reads 0.0000 against 0.0000 today, so it can only detect a
      // rise from zero: it fails only if the points push some pixel over the
      // bloom threshold. The real guarantee is the shader cap: particle.frag.glsl
      // writes min(col, 0.84) in every channel, under the 0.85 threshold.
      check('(h) Mortality view, bloom forced: peak never higher with the points', pts && worse === 0,
        `${pairs.length} paired frames, ${worse} higher; max shown ${mx(0).toFixed(4)} hidden ${mx(1).toFixed(4)}`);
      await page.evaluate(() => { window.__scene.postfx.forceBloom = false; });
    }
  } finally { await close(s); }
}

// ── (i) the same at dpr 1 ────────────────────────────────────────────────────
if (want('i')) {
  console.log('dpr 1 session');
  const s = await open({ dpr: 1 });
  try {
    await home(s.page);
    const one = await held(s.page, () => window.__t6.pointSize());
    console.log(`  info  point size at dpr 1: ${JSON.stringify(one)}`);
    const ok = one.median != null && dpr2Size && dpr2Size.median != null && Math.abs(one.median - dpr2Size.median) <= 0.5 && one.n > 50 && dpr2Size.n > 50;
    check('(i) point size the same in CSS px at dpr 1 and dpr 2 (within 0.5 px)', ok,
      `median ${one.median == null ? '-' : one.median.toFixed(2)} vs ${dpr2Size && dpr2Size.median != null ? dpr2Size.median.toFixed(2) : '-'} CSS px (applied ratios ${one.scale} / ${dpr2Size ? dpr2Size.scale : '-'})`);
  } finally { await close(s); }
}

// ── (f) the film in its hold ─────────────────────────────────────────────────
if (want('f')) {
  // Inside the hold (FILM.TRAVEL1 to FILM.PULL0), once the ignition is at full.
  const FILM_T = FILM.IGNITE_END;
  console.log(`film session (film time ${FILM_T})`);
  const s = await open();
  const { page } = s;
  try {
    await page.evaluate(() => {
      const el = document.querySelector('[style*="z-index: 200"], [style*="zIndex: 200"]');
      if (el) el.click(); else window._store.getState().setIntroStarted();
    });
    await page.waitForFunction('window.__overture !== undefined', { timeout: 20000 });
    await page.evaluate((t) => window.__overture.seek(t), FILM_T);
    await wait(1500);
    await page.evaluate(INSTALL);
    const I = await ids(page);
    const st = await page.evaluate(() => ({ active: window._store.getState().overtureActive, t: window.__overture.state().t }));
    const pts = await hasPoints(page);
    const r = await held(page, ([i, R]) => window.__t6.embersOutside(i, R, 1.6), [I.sepsis, I.ring[I.sepsis]]);
    check(`(f) film ${FILM_T}: no ember pixel outside Sepsis's ignition`, pts && st.active && st.t === FILM_T && r.n === 0, `${JSON.stringify(r)} film ${JSON.stringify(st)}`);
  } finally { await close(s); }
}

// ── (c) load levels and the phone tier ───────────────────────────────────────
if (want('c')) {
  console.log('level 1 session');
  let s = await open({ query: 'level=1' });
  try {
    await home(s.page);
    const r = await s.page.evaluate(() => {
      const p = window.__scene.particles;
      return p ? { drawn: p.drawn, half: p.half, range: p.points.geometry.drawRange.count, visible: p.points.visible, level: window.__scene.load.level } : null;
    });
    check('(c) ?level=1 draws half', !!r && r.level === 1 && r.drawn === r.half && r.range === r.half && r.visible, JSON.stringify(r));
  } finally { await close(s); }

  console.log('level 2 session');
  s = await open({ query: 'level=2' });
  try {
    await home(s.page);
    const r = await s.page.evaluate(async () => {
      const p = window.__scene.particles;
      if (!p) return null;
      const withObj = await window.__t6.draws(1500);
      const parent = p.points.parent; parent.remove(p.points);
      const without = await window.__t6.draws(1500);
      parent.add(p.points);
      return { drawn: p.drawn, visible: p.points.visible, withObj, without, level: window.__scene.load.level };
    });
    check('(c) ?level=2 draws 0 and adds no draw call', !!r && r.level === 2 && r.drawn === 0 && r.withObj === r.without, JSON.stringify(r));
  } finally { await close(s); }

  console.log('phone session');
  s = await open({ mobile: true });
  try {
    await s.page.evaluate(() => window._store.getState().setIntroStarted());
    await wait(6000);
    const r = await s.page.evaluate(() => ({ particles: window.__scene.particles, hasFrame: !!window.__scene.nodeFrame }));
    check('(c) phone tier: sceneRefs.particles stays null', r.particles === null && r.hasFrame, JSON.stringify(r));
  } finally { await close(s); }
}

// ── (j) reduced motion ───────────────────────────────────────────────────────
if (want('j')) {
  for (const reduced of [true, false]) {
    console.log(`${reduced ? 'reduced-motion' : 'control (motion on)'} session`);
    const s = await open({ reduced });
    const { page } = s;
    try {
      await home(page);
      const I = await ids(page);
      const R = I.ring[I.bc];
      const A = await held(page, ([i, r]) => {
        const T = window.__t6; const cam = window.__scene.camera;
        const D = T.disc(i, r); const k = D.ringPx * 1.5;
        const rect = T.clip(D.cx - k, D.cy - k, 2 * k, 2 * k);
        const p = T.pair(rect, { uOnly: i });
        p.disc = D;
        const nf = window.__scene.nodeFrame;
        window.__t6A = { p, pos: cam.position.toArray(), quat: cam.quaternion.toArray(), nodes: Float32Array.from(nf.data), i };
        return { w: rect.w, h: rect.h };
      }, [I.bc, R]);
      await wait(1000);
      const r = await held(page, () => {
        const T = window.__t6; const cam = window.__scene.camera; const A = window.__t6A;
        const pos = cam.position.toArray(), quat = cam.quaternion.toArray();
        // Frame A's camera pose and node frame: the spheres drift (IdleDrift
        // does not stop for reduced motion) and the particles ride them, so
        // A's node state is put back for B and only the particles' own clock
        // is left to differ.
        const nf = window.__scene.nodeFrame; const nowNodes = Float32Array.from(nf.data);
        nf.data.set(A.nodes); nf.texture.needsUpdate = true;
        cam.position.fromArray(A.pos); cam.quaternion.fromArray(A.quat); cam.updateMatrixWorld();
        const B = T.pair(A.p.rect, { uOnly: A.i });
        cam.position.fromArray(pos); cam.quaternion.fromArray(quat); cam.updateMatrixWorld();
        nf.data.set(nowNodes); nf.texture.needsUpdate = true;
        T.render();
        const a = A.p, n = a.rect.w * a.rect.h;
        let particle = 0, compared = 0, differ = 0; const where = [];
        const d = (x, y, o) => Math.max(Math.abs(x[o] - y[o]), Math.abs(x[o + 1] - y[o + 1]), Math.abs(x[o + 2] - y[o + 2]));
        for (let k = 0, o = 0; k < n; k++, o += 4) {
          // Outside the sphere: where only particles are.
          if (Math.hypot(a.rect.x + k % a.rect.w + 0.5 - a.disc.cx, a.rect.y + ((k / a.rect.w) | 0) + 0.5 - a.disc.cy) <= a.disc.rPx + 2) continue;
          const pa = d(a.shown, a.hidden, o) > 2, pb = d(B.shown, B.hidden, o) > 2;
          if (!pa && !pb) continue;
          particle++;
          if (d(a.hidden, B.hidden, o) > 1) continue; // something other than particles moved here
          compared++;
          if (d(a.shown, B.shown, o) > 2) {
            differ++;
            if (where.length < 4) where.push({ x: k % a.rect.w, y: (k / a.rect.w) | 0,
              A: Array.from(a.shown.slice(o, o + 3)), B: Array.from(B.shown.slice(o, o + 3)), H: Array.from(a.hidden.slice(o, o + 3)) });
          }
        }
        return { particle, compared, differ, where };
      });
      if (reduced) check('(j) reduced motion: frames 1 s apart identical where only particles are', r.compared > 100 && r.differ === 0, `${JSON.stringify(r)} (rect ${A.w}x${A.h})`);
      else console.log(`  info  motion on, same comparison (should differ): ${JSON.stringify(r)}`);
    } finally { await close(s); }
  }
}

console.log(`\n${failures ? `${failures} FAILED` : 'all passed'}`);
process.exit(invalid ? 3 : failures ? 1 : 0);
