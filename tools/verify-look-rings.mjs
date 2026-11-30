// tools/verify-look-rings.mjs
// The papers ring of each disease (plan 2, Task 5): one thin outline per
// disease at the size its sphere has in the Papers view, shown once the
// sphere has left that size.
//
//   node tools/with-server.mjs --port 5285 -- tools/verify-look-rings.mjs [--only a,b,...]
//
// Checks (each prints PASS or FAIL; the exit code is 1 when any fails):
//   a  Papers view at home: the ring mesh is not drawn, and the page draws as
//      many calls as it does with the ring mesh taken out of the scene
//   b  3 s after choosing Mortality: exactly one more draw call
//   c  Breast Cancer (sphere smaller than its ring): line at the ring's radius
//      at 8 angles
//   d  Sepsis (sphere larger than its ring): line on the sphere's face at the
//      ring's radius at 8 angles
//   (d, e, f and g first turn the camera, at the same distance, to look at
//   the subject from its own side, so the haze does not decide the result)
//   e  Heart Failure (dashed): 25 to 80 percent of 96 angles hold line
//   f  Depression: a ring and no visible sphere; a pointer at its centre
//      hovers Depression
//   g  Cancer category off: Breast Cancer's line under 8 percent of its full
//      contrast
//   h  Time Machine open: no line for Breast Cancer; after the exit it is back
//   i  Mortality then Papers 100 ms apart: no line for the named diseases 3 s
//      later, and the ring mesh is not drawn
//   j  Sepsis selected in Mortality (blur on): the ring stays as sharp as its
//      sphere. The selection's depth of field (src/components/PostFX.jsx) has
//      a focus range of 0.04 world units, so the selected sphere itself is
//      soft (its outline goes from about 0.6 to 2.3 px; reported to the owner
//      separately). The check is therefore relative: the ring's widening
//      (selected over unselected width at half peak) is at most 1.2 times
//      the sphere outline's widening (the width at half peak of the brightness gradient across
//      it) in the same two frames, that reference floored at 1.0 (the
//      outline's width is quantised in steps of about 0.13 px, and a blur
//      cannot sharpen it). Breast Cancer, whose ring lies
//      over the stage rather than its own sphere, is measured the same way.
//   k  --dpr 1 and --dpr 2: the same line width in CSS px within 0.5 px
//   l  --mobile: (b) and (c) hold on the phone tier
//   m  settled Mortality view: every disease whose death figure is not a
//      global estimate (the group rule from src/utils/lookState.js, counted
//      on the page) has a ring value of at least 0.99 in the node frame
//   n  Depression's category switched off: a pointer at its centre does not
//      hover it (the ring is not drawn, so it is not picked)
//   o  Time Machine opened from the settled Mortality view: Breast Cancer's
//      `deaths` in the node frame, sampled every frame for 0.6 s, falls from
//      at least 0.99 to 0 with no step over 0.35 between frames, and it is 0
//      with the rail up
//
// How a line is measured: two clipped screenshots of the same moment are
// compared along rays from the disease's projected centre: only this
// disease's ring is drawn in the first and none in the second. The particles (if any) are hidden
// for both, as are the page's labels and panels, and the camera's auto
// rotation is stopped, so the difference is the ring alone; the sphere's own colour and the background do
// not enter the test. The page clock is held still for the two screenshots,
// so nothing that animates differs between them. A ray holds line when the
// difference peaks within OFF_T CSS px of the ring's projected radius, above
// LINE_T and above half the strongest ray of the same measurement.
import puppeteer from 'puppeteer-core';
import { FILM } from '../src/utils/filmTimeline.js';
import { mkdirSync } from 'node:fs';
import { withFilm } from './lib/opening-film.mjs';

const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const BASE = process.env.MG_URL;
if (!BASE) { console.error('verify-look-rings: run through tools/with-server.mjs (MG_URL is not set)'); process.exit(2); }
const argv = process.argv.slice(2);
const onlyI = argv.indexOf('--only');
const ONLY = onlyI >= 0 ? new Set(argv[onlyI + 1].split(',')) : null;
const want = (k) => !ONLY || ONLY.has(k);
const OUT = '.superpowers/sdd/2026-11-22-recut-relight-plan-2-look/scratch';
mkdirSync(OUT, { recursive: true });

const LINE_T = 14;  // peak difference, 0..255 in the largest channel
const OFF_T = 2.5;  // CSS px between the peak and the ring's projected radius
const WIN = 8;      // CSS px searched either side of the ring's radius
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let failures = 0;
const check = (name, ok, detail) => {
  if (!ok) failures++;
  console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  ${detail}` : ''}`);
  return ok;
};

// Draw calls per frame: every WebGL draw is counted, and a rAF loop that was
// registered before the app's own keeps the count of each finished frame.
const COUNTER = () => {
  const P = WebGL2RenderingContext.prototype;
  const dc = { n: 0, hist: [] };
  window.__dc = dc;
  for (const k of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced', 'drawRangeElements']) {
    const f = P[k];
    P[k] = function (...a) { dc.n++; return f.apply(this, a); };
  }
  // A frozen clock for the two screenshots of one measurement: while frozen,
  // performance.now() and every rAF timestamp hold still, so the film, the
  // breathing and every animated surface hold the same frame.
  const realNow = performance.now.bind(performance);
  let frozenAt = null, offset = 0;
  performance.now = () => (frozenAt != null ? frozenAt : realNow() - offset);
  // gsap's ticker reads Date.now, so the wall clock holds too.
  const realDate = Date.now.bind(Date);
  const epoch = realDate() - realNow();
  Date.now = () => (frozenAt != null ? Math.round(epoch + frozenAt) : realDate() - offset);
  window.__rvFreeze = () => { if (frozenAt == null) frozenAt = performance.now(); };
  window.__rvThaw = () => { if (frozenAt != null) { offset = realNow() - frozenAt; frozenAt = null; } };
  const raf = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (cb) => raf(() => cb(performance.now()));
  const tick = () => { dc.hist.push(dc.n); if (dc.hist.length > 240) dc.hist.shift(); dc.n = 0; requestAnimationFrame(tick); };
  requestAnimationFrame(tick);
};

async function openSession({ mobile = false, dpr = 2 } = {}) {
  const VIEW = mobile
    ? { width: 390, height: 844, deviceScaleFactor: 3, isMobile: true, hasTouch: true }
    : { width: 1440, height: 900, deviceScaleFactor: dpr };
  const browser = await puppeteer.launch({
    executablePath: CHROME, headless: 'new',
    args: [`--window-size=${VIEW.width},${VIEW.height}`, '--use-gl=angle'],
  });
  const [page] = await browser.pages();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.setViewport(VIEW);
  await page.evaluateOnNewDocument(COUNTER);
  const u = new URL(withFilm(BASE));
  u.searchParams.set('level', '0');
  await page.goto(u.href, { waitUntil: 'networkidle2', timeout: 60000 });
  await page.waitForFunction('window._store !== undefined', { timeout: 20000 });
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
  await page.waitForFunction(
    'window._store.getState().tmPhase === "idle" && (!window.__scene.tm || (!window.__scene.tm.active && !window.__scene.tm.exit))',
    { timeout: 20000, polling: 100 },
  );
  await settle(page);
  await wait(2000);
  // Page-side helpers: the ring radius rule from the app's own module, the
  // projection, the screenshot decoder and the ray profile.
  await page.evaluate(async () => {
    const { nR } = await import('/src/utils/helpers.js');
    const H = {};
    window.__rv = H;
    H.nR = nR;
    H.still = () => { const c = window.__scene.controls; if (c) c.autoRotateSpeed = 0; };
    H.idx = (id) => window._store.getState().idMap[id];
    // Centre, ring radius and drawn sphere radius of disease i in CSS px.
    H.proj = (i) => {
      const cam = window.__scene.camera;
      cam.updateMatrixWorld();
      const fr = window.__scene.nodeFrame;
      const d = fr.data;
      const c = [d[i * 4], d[i * 4 + 1], d[i * 4 + 2]];
      const r = d[i * 4 + 3];
      const ringR = nR(window._store.getState().diseases[i].papers);
      const rect = window.__scene.canvasElement.getBoundingClientRect();
      const V = cam.matrixWorldInverse.elements, P = cam.projectionMatrix.elements;
      const mul = (M, v) => [0, 1, 2, 3].map((k) => M[k] * v[0] + M[4 + k] * v[1] + M[8 + k] * v[2] + M[12 + k] * v[3]);
      const toScreen = (w) => {
        const cl = mul(P, mul(V, [w[0], w[1], w[2], 1]));
        return [rect.left + (cl[0] / cl[3] * 0.5 + 0.5) * rect.width, rect.top + (0.5 - cl[1] / cl[3] * 0.5) * rect.height, cl[3]];
      };
      const W = cam.matrixWorld.elements; // column 0 is the camera's right
      const right = [W[0], W[1], W[2]];
      const s0 = toScreen(c);
      const s1 = toScreen([c[0] + right[0] * ringR, c[1] + right[1] * ringR, c[2] + right[2] * ringR]);
      const s2 = toScreen([c[0] + right[0] * r, c[1] + right[1] * r, c[2] + right[2] * r]);
      // The silhouette of a sphere seen from distance D is the tangent cone,
      // wider than r at the centre's depth by D / sqrt(D^2 - r^2).
      const D = Math.hypot(c[0] - cam.position.x, c[1] - cam.position.y, c[2] - cam.position.z);
      const sil = D > r ? D / Math.sqrt(D * D - r * r) : 1;
      return {
        x: s0[0], y: s0[1], behind: s0[2] <= 0, silPx: Math.hypot(s2[0] - s0[0], s2[1] - s0[1]) * sil,
        ringPx: Math.hypot(s1[0] - s0[0], s1[1] - s0[1]),
        spherePx: Math.hypot(s2[0] - s0[0], s2[1] - s0[1]),
        ringR, r, vw: rect.width, vh: rect.height,
        row1: [d[(fr.count + i) * 4], d[(fr.count + i) * 4 + 1], d[(fr.count + i) * 4 + 2], d[(fr.count + i) * 4 + 3]],
      };
    };
    H.imgs = {};
    H.load = async (name, b64) => {
      const blob = await (await fetch(`data:image/png;base64,${b64}`)).blob();
      const bmp = await createImageBitmap(blob, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
      const cv = new OffscreenCanvas(bmp.width, bmp.height);
      const cx = cv.getContext('2d');
      cx.drawImage(bmp, 0, 0);
      H.imgs[name] = cx.getImageData(0, 0, bmp.width, bmp.height);
      return [bmp.width, bmp.height];
    };
    const sample = (img, x, y) => {
      const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0;
      const out = [0, 0, 0];
      for (const [dx, dy, w] of [[0, 0, (1 - fx) * (1 - fy)], [1, 0, fx * (1 - fy)], [0, 1, (1 - fx) * fy], [1, 1, fx * fy]]) {
        const xx = Math.min(img.width - 1, Math.max(0, x0 + dx)), yy = Math.min(img.height - 1, Math.max(0, y0 + dy));
        const o = (yy * img.width + xx) * 4;
        out[0] += img.data[o] * w; out[1] += img.data[o + 1] * w; out[2] += img.data[o + 2] * w;
      }
      return out;
    };
    // Rays from (cx, cy) in image px; the ring radius R in image px; `scale`
    // image px per CSS px. Returns per ray the peak difference, its offset from
    // R in CSS px and the full width at half the peak in CSS px.
    // The sharpness of a silhouette at radius R: along each ray, the width at
    // half its peak of the brightness gradient across the edge, CSS px
    // (median over the rays with a clear edge). Limb shading is a broad, low
    // gradient and does not set the width; the silhouette step does.
    H.edgeFwhm = (name, cx, cy, R, scale, angles, win, step = 0.25) => {
      const B = H.imgs[name];
      const res = [];
      for (const th of angles) {
        const ux = Math.cos(th), uy = Math.sin(th);
        const v = [];
        for (let t = -win * scale; t <= win * scale + 1e-6; t += step) {
          const q = sample(B, cx + ux * (R + t), cy + uy * (R + t));
          v.push(Math.max(q[0], q[1], q[2]));
        }
        const g = v.map((x, i) => (i === 0 || i === v.length - 1 ? 0 : Math.abs(v[i + 1] - v[i - 1]) / 2));
        let k = 0; for (let i = 1; i < g.length; i++) if (g[i] > g[k]) k = i;
        if (g[k] * (scale / step) < 8) continue; // under 8 levels per CSS px: no edge
        const half = g[k] / 2;
        let l = k, r = k;
        while (l > 0 && g[l] > half) l--;
        while (r < g.length - 1 && g[r] > half) r++;
        if (l === 0 || r === g.length - 1) continue;
        res.push(((r - l) * step) / scale);
      }
      res.sort((a, b) => a - b);
      return { n: res.length, med: res.length ? res[res.length >> 1] : null };
    };
    // lin: compare in linear light (0..255) instead of the stored sRGB values.
    const toLin = (v) => { const c = v / 255; return 255 * (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)); };
    H.profile = (a, b, cx, cy, R, scale, angles, win, lin = false, step = 0.25) => {
      const A = H.imgs[a], B = H.imgs[b];
      return angles.map((th) => {
        const ux = Math.cos(th), uy = Math.sin(th);
        const vals = [];
        for (let t = -win * scale; t <= win * scale + 1e-6; t += step) {
          const x = cx + ux * (R + t), y = cy + uy * (R + t);
          let pa = sample(A, x, y), pb = sample(B, x, y);
          if (lin) { pa = pa.map(toLin); pb = pb.map(toLin); }
          vals.push(Math.max(Math.abs(pa[0] - pb[0]), Math.abs(pa[1] - pb[1]), Math.abs(pa[2] - pb[2])));
        }
        let k = 0;
        for (let j = 1; j < vals.length; j++) if (vals[j] > vals[k]) k = j;
        const peak = vals[k];
        const half = peak / 2;
        let l = k, r = k;
        while (l > 0 && vals[l] > half) l--;
        while (r < vals.length - 1 && vals[r] > half) r++;
        const lx = l === k ? l : l + (half - vals[l]) / (vals[l + 1] - vals[l]);
        const rx = r === k ? r : r - (half - vals[r]) / (vals[r - 1] - vals[r]);
        const width = ((rx - lx) * step) / scale;
        const off = (k * step - win * scale) / scale;
        return { peak, off, width };
      });
    };
  });
  return { browser, page, errors, dpr: VIEW.deviceScaleFactor, mobile };
}

async function settle(page) {
  await page.waitForFunction(`(() => {
    const p = window.__scene.camera.position;
    const prev = window.__rvCamPrev || null;
    window.__rvCamPrev = [p.x, p.y, p.z];
    return !!prev && Math.abs(Math.hypot(p.x, p.y, p.z) - Math.hypot(prev[0], prev[1], prev[2])) < 0.05;
  })()`, { timeout: 30000, polling: 250 }).catch(() => console.log('  (camera still moving after 30 s)'));
}

const frames = (page, n = 3) => page.evaluate((k) => new Promise((res) => {
  let i = 0; const f = () => (++i >= k ? res() : requestAnimationFrame(f)); requestAnimationFrame(f);
}), n);

// Draw calls per frame over the next `n` frames: the most common count.
async function drawCalls(page, n = 40) {
  await page.evaluate(() => { window.__dc.hist.length = 0; });
  await frames(page, n + 2);
  return page.evaluate(() => {
    const h = window.__dc.hist.slice(1);
    const m = new Map(); for (const v of h) m.set(v, (m.get(v) || 0) + 1);
    let best = null, bc = -1; for (const [v, c] of m) if (c > bc) { best = v; bc = c; }
    return { mode: best, min: Math.min(...h), max: Math.max(...h) };
  });
}

// Times the ring mesh was drawn over the next `n` frames (-1: no ring mesh).
async function ringDraws(page, n = 30) {
  const has = await page.evaluate(() => {
    const r = window.__scene.rings;
    if (!r || !r.mesh) return false;
    window.__rvDraws = 0;
    r.mesh.onBeforeRender = () => { window.__rvDraws++; };
    return true;
  });
  if (!has) return -1;
  await frames(page, n);
  return page.evaluate(() => window.__rvDraws);
}

// The width of disease `id`'s line with the depth of field's blend held at
// 0 for one measurement (diagnostic only: says whether a wider line is the
// blur's doing).
async function widthWithoutBlur(S, id) {
  await S.page.evaluate(() => {
    for (const p of window.__scene.composer.passes) for (const e of (p.effects || [])) {
      if (e.name === 'DepthOfFieldEffect') Object.defineProperty(e.blendMode.opacity, 'value', { get: () => 0, set: () => {}, configurable: true });
    }
  });
  await frames(S.page, 3);
  const m = await measure(S, id, ANG8, 'noblur');
  await S.page.evaluate(() => {
    for (const p of window.__scene.composer.passes) for (const e of (p.effects || [])) {
      if (e.name === 'DepthOfFieldEffect') { delete e.blendMode.opacity.value; e.blendMode.opacity.value = 1; }
    }
  });
  return m.width;
}

// Turn the camera about the controls' target, keeping its distance, until it
// looks at disease `id` from that disease's own side of the field: the
// subject is then near the camera and out of the depth haze, which follows
// the camera and would otherwise fade a far ring together with its sphere.
async function face(S, id) {
  await S.page.evaluate((x) => {
    const sc = window.__scene, cam = sc.camera, ctl = sc.controls;
    const i = window.__rv.idx(x), d = sc.nodeFrame.data;
    const t = ctl.target;
    const v = [d[i * 4] - t.x, d[i * 4 + 1] - t.y, d[i * 4 + 2] - t.z];
    const L = Math.hypot(...v) || 1;
    const dist = cam.position.distanceTo(t);
    cam.position.set(t.x + (v[0] / L) * dist, t.y + (v[1] / L) * dist, t.z + (v[2] / L) * dist);
    ctl.update();
  }, id);
  await wait(1500);
}

// One measurement of disease `id`'s line: ring shown and ring hidden, same
// moment, clipped around the disease, then the ray profile.
let shotN = 0;
async function measure(S, id, angles, tag, withEdge = false) {
  const { page } = S;
  await page.evaluate(() => {
    window.__rv.still();
    const p = window.__scene.particles;
    const o = p && (p.points || p.mesh); if (o && o.material) o.material.visible = false;
  });
  await frames(page, 2);
  await page.evaluate(() => {
    window.__rvFreeze();
    // The page's own overlays (labels, panels) are hidden for the two
    // screenshots so a label over the line cannot read as a missing line.
    const st = document.createElement('style');
    st.id = 'rv-hide';
    st.textContent = 'body * { visibility: hidden !important; } canvas { visibility: visible !important; }';
    document.head.appendChild(st);
  });
  await frames(page, 2);
  const idx = await page.evaluate((x) => window.__rv.idx(x), id);
  const pr = await page.evaluate((i) => window.__rv.proj(i), idx);
  const pad = WIN + 6;
  const half = (withEdge ? Math.max(pr.ringPx, pr.silPx + 12) : pr.ringPx) + pad;
  const x0 = Math.max(0, Math.floor(pr.x - half)), y0 = Math.max(0, Math.floor(pr.y - half));
  const x1 = Math.min(pr.vw, Math.ceil(pr.x + half)), y1 = Math.min(pr.vh, Math.ceil(pr.y + half));
  const onScreen = !pr.behind && pr.x - pr.ringPx >= 0 && pr.y - pr.ringPx >= 0 && pr.x + pr.ringPx <= pr.vw && pr.y + pr.ringPx <= pr.vh;
  const clip = { x: x0, y: y0, width: Math.max(1, x1 - x0), height: Math.max(1, y1 - y0) };
  // Only this disease's ring is drawn for the two screenshots (the other
  // rings, which overlap and cross it in the clusters, get a ring radius far
  // below zero, which discards every fragment of their quads), and it is
  // taken away the same way for the second one.
  const setRing = (v) => page.evaluate((vis, i) => {
    const r = window.__scene.rings;
    if (!r || !r.mesh) return;
    const at = r.mesh.geometry.getAttribute('aRingR');
    if (!at) return;
    if (!window.__rvKeep) window.__rvKeep = Float32Array.from(at.array);
    at.array.fill(-1e4);
    if (vis) at.array[i] = window.__rvKeep[i];
    at.needsUpdate = true;
  }, v, idx);
  const restoreRings = () => page.evaluate(() => {
    const r = window.__scene.rings;
    if (!r || !r.mesh || !window.__rvKeep) return;
    const at = r.mesh.geometry.getAttribute('aRingR');
    at.array.set(window.__rvKeep); window.__rvKeep = null;
    at.needsUpdate = true;
  });
  await setRing(true); await frames(page, 2);
  const a = await page.screenshot({ clip, encoding: 'base64', type: 'png' });
  await setRing(false); await frames(page, 2);
  const b = await page.screenshot({ clip, encoding: 'base64', type: 'png' });
  await restoreRings();
  await page.evaluate(() => {
    window.__rvThaw();
    const st = document.getElementById('rv-hide'); if (st) st.remove();
    const p = window.__scene.particles;
    const o = p && (p.points || p.mesh); if (o && o.material) o.material.visible = true;
  });
  const n = ++shotN;
  const [wA] = await page.evaluate((x, y) => window.__rv.load(`a${x}`, y), n, a);
  await page.evaluate((x, y) => window.__rv.load(`b${x}`, y), n, b);
  const scale = wA / clip.width;
  const rays = await page.evaluate((nn, cx, cy, R, sc, ang, win) => window.__rv.profile(`a${nn}`, `b${nn}`, cx, cy, R, sc, ang, win),
    n, (pr.x - clip.x) * scale, (pr.y - clip.y) * scale, pr.ringPx * scale, scale, angles, WIN);
  const raysLin = await page.evaluate((nn, cx, cy, R, sc, ang, win) => window.__rv.profile(`a${nn}`, `b${nn}`, cx, cy, R, sc, ang, win, true),
    n, (pr.x - clip.x) * scale, (pr.y - clip.y) * scale, pr.ringPx * scale, scale, angles, WIN);
  // A ray holds line at half the strongest ray's contrast or more (and never
  // below LINE_T): the antialiased ends of a dash do not count as dash.
  const top = Math.max(...rays.map((r) => r.peak));
  const hits = rays.map((r) => r.peak >= LINE_T && r.peak >= 0.5 * top && Math.abs(r.off) <= OFF_T);
  const widths = rays.filter((r, k) => hits[k]).map((r) => r.width).sort((p, q) => p - q);
  const peaks = rays.map((r) => r.peak);
  // The sphere's own outline in the second screenshot (this ring taken
  // away), over the rays whose span lies inside the window.
  let edge = null;
  if (withEdge) {
    const EW = Math.min(12, 0.8 * pr.silPx);
    const ok = await page.evaluate((cx, cy, R, w) => {
      const out = [];
      for (let k = 0; k < 48; k++) {
        const th = (k * Math.PI) / 24;
        const on = (d) => { const x = cx + Math.cos(th) * d, y = cy + Math.sin(th) * d; return x >= 0 && y >= 0 && x < innerWidth && y < innerHeight; };
        if (on(R - w) && on(R + w)) out.push(th);
      }
      return out;
    }, pr.x, pr.y, pr.silPx, EW);
    edge = await page.evaluate((nn, cx, cy, R, sc, ang, w) => window.__rv.edgeFwhm(`b${nn}`, cx, cy, R, sc, ang, w),
      n, (pr.x - clip.x) * scale, (pr.y - clip.y) * scale, pr.silPx * scale, scale, ok, EW);
  }
  return {
    id, tag, pr, onScreen, rays, hits, nHit: hits.filter(Boolean).length, edge,
    width: widths.length ? widths[widths.length >> 1] : null,
    peakMean: peaks.reduce((s, v) => s + v, 0) / peaks.length,
    peakMax: Math.max(...peaks),
    peakMeanLin: raysLin.reduce((q, r) => q + r.peak, 0) / raysLin.length,
  };
}

const ANG8 = [...Array(8)].map((_, k) => (k * Math.PI) / 4 + Math.PI / 8);
const ANG96 = [...Array(96)].map((_, k) => (k * 2 * Math.PI) / 96);
const rayList = (m) => m.rays.map((r) => `${r.peak | 0}@${r.off.toFixed(1)}`).join(' ');
const fmt = (m) => `hit ${m.nHit}/${m.hits.length}, ring ${m.pr.ringPx.toFixed(1)} px, sphere ${m.pr.spherePx.toFixed(1)} px, peak mean ${m.peakMean.toFixed(1)}, width ${m.width == null ? '-' : m.width.toFixed(2)} px${m.onScreen ? '' : ', OFF SCREEN'}${m.nHit < m.hits.length && m.hits.length <= 8 ? `; rays ${rayList(m)}` : ''}`;

// (j): the ring's widening under the selection blur against its sphere
// outline's widening in the same two frames.
function jCheck(name, un, se) {
  const f = (v) => (v == null ? '-' : v.toFixed(2));
  const rU = un.width, rS = se.width, eU = un.edge && un.edge.med, eS = se.edge && se.edge.med;
  // The outline's width is quantised in steps of about 0.13 px and a blur
  // cannot make an outline sharper, so its ratio is floored at 1.0 (both raw
  // widths are still printed).
  const ok = se.nHit >= 6 && rU && rS && eU && eS && rS / rU <= 1.2 * Math.max(1, eS / eU);
  check(`j  ${name} selected: ring widening at most 1.2x its sphere outline's widening`, !!ok,
    `ring ${f(rU)} -> ${f(rS)} px (x${rU && rS ? (rS / rU).toFixed(2) : '-'}), sphere outline ${f(eU)} -> ${f(eS)} px (x${eU && eS ? (eS / eU).toFixed(2) : '-'}, reference x${eU && eS ? Math.max(1, eS / eU).toFixed(2) : '-'}; rays ${un.edge ? un.edge.n : 0}, ${se.edge ? se.edge.n : 0}); ${fmt(se)}`);
}

async function shot(S, name) {
  await S.page.screenshot({ path: `${OUT}/t5-${name}.png`, type: 'png' });
}

// ── Session 1: desktop, dpr 2 ───────────────────────────────────────────────
let widthDpr2 = null;
if (['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j', 'k', 'm', 'n', 'o'].some(want)) {
  console.log('desktop 1440x900 @2');
  const S = await openSession({ dpr: 2 });
  const { page } = S;
  try {
    await page.evaluate(() => window.__rv.still());
    // (a)
    const papers = await drawCalls(page);
    const drawsPapers = await ringDraws(page);
    const stubEq = await page.evaluate(() => {
      const r = window.__scene.rings;
      if (!r || !r.mesh || !r.mesh.parent) return null;
      window.__rvParent = r.mesh.parent;
      r.mesh.parent.remove(r.mesh);
      return true;
    });
    const without = await drawCalls(page);
    if (stubEq) await page.evaluate(() => { window.__rvParent.add(window.__scene.rings.mesh); });
    if (want('a')) {
      check('a  Papers at home: ring mesh not drawn', drawsPapers === 0, `ring draws over 30 frames: ${drawsPapers}`);
      check('a  Papers at home: draw calls as with the stub', stubEq === true && papers.mode === without.mode,
        `with ring mesh ${papers.mode} (min ${papers.min}, max ${papers.max}), without ${without.mode}`);
    }
    // (b)
    await page.evaluate(() => window._store.getState().setSizeMode('mortality'));
    await wait(3000);
    const mort = await drawCalls(page);
    const drawsMort = await ringDraws(page);
    if (want('b')) check('b  Mortality +3 s: exactly one more draw call', mort.mode === papers.mode + 1 && drawsMort > 0,
      `papers ${papers.mode}, mortality ${mort.mode} (min ${mort.min}, max ${mort.max}), ring draws ${drawsMort}/30`);
    await shot(S, 'v-deaths');
    // (m)
    if (want('m')) {
      const r = await page.evaluate(async () => {
        const { GROUP, ringGroup } = await import('/src/utils/lookState.js');
        const fr = window.__scene.nodeFrame;
        const ds = window._store.getState().diseases;
        const low = [];
        let n = 0, min = 1;
        ds.forEach((d, i) => {
          if (ringGroup(d) !== GROUP.NOT_GLOBAL) return;
          n++;
          const ring = fr.data[(fr.count + i) * 4 + 1];
          if (ring < min) min = ring;
          if (ring < 0.99) low.push(`${d.id} ${ring.toFixed(3)}`);
        });
        const tbi = ds.findIndex((d) => d.id === 'traumatic-brain-injury');
        return { n, min, low, tbi: tbi >= 0 ? fr.data[(fr.count + tbi) * 4 + 1] : null };
      });
      check('m  Mortality: every not-global disease keeps its dashed ring (ring >= 0.99)', r.n > 0 && r.low.length === 0,
        `${r.n} diseases by the rule, lowest ${r.min.toFixed(3)}, Traumatic Brain Injury ${r.tbi == null ? '-' : r.tbi.toFixed(3)}${r.low.length ? `; under: ${r.low.join(', ')}` : ''}`);
    }
    // (c)
    let bc = null;
    if (want('c') || want('g') || want('j') || want('k')) {
      bc = await measure(S, 'breast-cancer', ANG8, 'c', true);
      widthDpr2 = bc.width;
      if (want('c')) check('c  Breast Cancer: line at the ring radius at 8 angles',
        bc.nHit === 8 && bc.pr.spherePx < bc.pr.ringPx, fmt(bc));
    }
    // (d)
    let sep = null;
    if (want('d') || want('j')) {
      await face(S, 'sepsis');
      sep = await measure(S, 'sepsis', ANG8, 'd', true);
      if (want('d')) check('d  Sepsis: line on the sphere face at the ring radius at 8 angles',
        sep.nHit === 8 && sep.pr.spherePx > sep.pr.ringPx, fmt(sep));
    }
    // (e)
    if (want('e')) {
      await face(S, 'heart-failure');
      const hf = await measure(S, 'heart-failure', ANG96, 'e');
      const frac = hf.nHit / 96;
      // The dashes alias against the 96 sample angles, so the share read moves
      // with the camera's pose at the moment of the measurement: 34 to 73
      // percent over 14 runs on unchanged code. A solid ring reads 100 and no
      // ring reads 0, so 25 to 80 still tells the three apart.
      check('e  Heart Failure (dashed): 25 to 80 percent of 96 angles hold line', frac >= 0.25 && frac <= 0.8,
        `${(frac * 100).toFixed(0)} percent; ${fmt(hf)}`);
    }
    // (f)
    if (want('f')) {
      await face(S, 'depression');
      const dep = await measure(S, 'depression', ANG8, 'f');
      const ok1 = check('f  Depression: a ring and no visible sphere', dep.nHit === 8 && dep.pr.spherePx < 0.5,
        `${fmt(dep)} (sphere ${dep.pr.spherePx.toFixed(2)} px)`);
      await page.mouse.move(dep.pr.x + 1, dep.pr.y + 1);
      await page.mouse.move(dep.pr.x, dep.pr.y);
      await wait(600);
      const hov = await page.evaluate(() => { const h = window._store.getState().hoveredNode; return h ? h.disease.id : null; });
      check('f  Depression: pointer at its centre hovers it', hov === 'depression', `hovered: ${hov}${ok1 ? '' : ''}`);
      await page.mouse.move(5, 450);
      await wait(800);
    }
    // (n)
    if (want('n')) {
      await face(S, 'depression');
      const pr = await page.evaluate(() => window.__rv.proj(window.__rv.idx('depression')));
      const all = await page.evaluate(() => [...window._store.getState().activeCats]);
      const cat = await page.evaluate(() => window._store.getState().diseases[window.__rv.idx('depression')].category);
      await page.evaluate((c, k) => window._store.getState().setActiveCats(new Set(c.filter((x) => x !== k))), all, cat);
      await wait(1500);
      await page.mouse.move(pr.x + 1, pr.y + 1);
      await page.mouse.move(pr.x, pr.y);
      await wait(600);
      const st = await page.evaluate(() => {
        const h = window._store.getState().hoveredNode;
        const fr = window.__scene.nodeFrame, i = window.__rv.idx('depression');
        const o = (fr.count + i) * 4;
        return { hov: h ? h.disease.id : null, ring: fr.data[o + 1], show: fr.data[o + 2], dim: fr.data[o + 3] };
      });
      await page.mouse.move(5, 450);
      await page.evaluate((c) => window._store.getState().setActiveCats(new Set(c)), all);
      await wait(1500);
      check('n  Depression category off: its centre does not hover it', st.hov !== 'depression',
        `hovered: ${st.hov}; ring ${st.ring.toFixed(3)}, show ${st.show.toFixed(3)}, dim ${st.dim.toFixed(3)}`);
    }
    // (g)
    if (want('g')) {
      await face(S, 'breast-cancer');
      const bcNear = await measure(S, 'breast-cancer', ANG8, 'g0');
      const all = await page.evaluate(() => [...window._store.getState().activeCats]);
      await page.evaluate((c) => window._store.getState().setActiveCats(new Set(c.filter((x) => x !== 'cancer'))), all);
      await wait(2000);
      const off = await measure(S, 'breast-cancer', ANG8, 'g');
      console.log(`     row1 full ${bcNear.pr.row1.map((v) => v.toFixed(3))}, off ${off.pr.row1.map((v) => v.toFixed(3))}`);
      await page.evaluate((c) => window._store.getState().setActiveCats(new Set(c)), all);
      await wait(2000);
      // Contrast in linear light: the ring's opacity follows the sphere's
      // highlight factor (0.05 for a switched-off category) linearly, and the
      // stored sRGB values would stretch the dark end.
      const ratio = off.peakMeanLin / bcNear.peakMeanLin;
      check('g  Cancer off: Breast Cancer line under 8 percent of its full contrast (linear light)', ratio < 0.08,
        `${(ratio * 100).toFixed(1)} percent (linear peak mean ${off.peakMeanLin.toFixed(2)} vs ${bcNear.peakMeanLin.toFixed(2)}; sRGB ${(100 * off.peakMean / bcNear.peakMean).toFixed(1)} percent)`);
    }
    // (h)
    if (want('h') || want('o')) {
      // (o): Breast Cancer's deaths progress, every frame from the call that
      // opens the Time Machine for 0.6 s.
      const ser = await page.evaluate(() => new Promise((res) => {
        const fr = window.__scene.nodeFrame, i = window.__rv.idx('breast-cancer');
        const o = (fr.count + i) * 4;
        const out = [fr.data[o]];
        const t0 = performance.now();
        window._store.getState().startTimeMachine(false);
        const f = () => {
          out.push(fr.data[o]);
          if (performance.now() - t0 < 600) requestAnimationFrame(f); else res(out);
        };
        requestAnimationFrame(f);
      }));
      await wait(1900);
      const upDeaths = await page.evaluate(() => {
        const fr = window.__scene.nodeFrame, i = window.__rv.idx('breast-cancer');
        return fr.data[(fr.count + i) * 4];
      });
      let maxStep = 0;
      for (let k = 1; k < ser.length; k++) maxStep = Math.max(maxStep, Math.abs(ser[k] - ser[k - 1]));
      if (want('o')) check('o  Time Machine opened from Mortality: deaths fades, no step over 0.35',
        ser[0] >= 0.99 && ser[ser.length - 1] === 0 && maxStep <= 0.35 && upDeaths === 0,
        `start ${ser[0].toFixed(3)}, end ${ser[ser.length - 1].toFixed(3)} after ${ser.length - 1} frames, largest step ${maxStep.toFixed(3)}, rail up ${upDeaths.toFixed(3)}`);
    }
    if (want('o') && !want('h')) {
      await page.evaluate(() => window._store.getState().stopTimeMachine());
      await page.waitForFunction('!window.__scene.tm || (!window.__scene.tm.active && !window.__scene.tm.exit)', { timeout: 20000, polling: 100 });
      await settle(page);
      await wait(2000);
    }
    if (want('h')) {
      const tm = await measure(S, 'breast-cancer', ANG8, 'h1');
      const drawsTm = await ringDraws(page);
      await shot(S, 'v-tm');
      check('h  Time Machine open: no line for Breast Cancer', tm.nHit === 0, `${fmt(tm)}, ring draws ${drawsTm}/30`);
      await page.evaluate(() => window._store.getState().stopTimeMachine());
      await page.waitForFunction('!window.__scene.tm || (!window.__scene.tm.active && !window.__scene.tm.exit)', { timeout: 20000, polling: 100 });
      await settle(page);
      await wait(2000);
      const back = await measure(S, 'breast-cancer', ANG8, 'h2');
      check('h  after the exit: Breast Cancer line is back', back.nHit === 8, fmt(back));
    }
    // (j)
    if (want('j')) {
      const sepIdx = await page.evaluate(() => window.__rv.idx('sepsis'));
      await page.evaluate((i) => window._store.getState().selectDisease(i), sepIdx);
      await wait(1500); await settle(page); await wait(1500);
      const bokeh = await page.evaluate(() => window.__scene.postfx.bokeh);
      const sel = await measure(S, 'sepsis', ANG8, 'j', true);
      await shot(S, 'v-deaths-select-sepsis');
      const nb = await widthWithoutBlur(S, 'sepsis');
      console.log(`     (diagnostic) Sepsis selected, depth of field held off: width ${nb == null ? '-' : nb.toFixed(2)} px`);
      jCheck('Sepsis', sep, sel);
      await page.evaluate(() => window._store.getState().deselect());
      await wait(1500); await settle(page); await wait(1500);
      const bcIdx = await page.evaluate(() => window.__rv.idx('breast-cancer'));
      await page.evaluate((i) => window._store.getState().selectDisease(i), bcIdx);
      await wait(1500); await settle(page); await wait(1500);
      const selB = await measure(S, 'breast-cancer', ANG8, 'j2', true);
      await shot(S, 'v-deaths-select-breast-cancer');
      const nbB = await widthWithoutBlur(S, 'breast-cancer');
      console.log(`     (diagnostic) Breast Cancer selected, depth of field held off: width ${nbB == null ? '-' : nbB.toFixed(2)} px`);
      jCheck('Breast Cancer', bc, selB);
      await page.evaluate(() => window._store.getState().deselect());
      await wait(1500); await settle(page); await wait(1500);
    }
    // (i)
    if (want('i')) {
      await page.evaluate(() => window._store.getState().setSizeMode('papers'));
      await wait(3500);
      await page.evaluate(() => window._store.getState().setSizeMode('mortality'));
      await wait(100);
      await page.evaluate(() => window._store.getState().setSizeMode('papers'));
      await wait(3000);
      let none = true; const notes = [];
      for (const id of ['breast-cancer', 'sepsis', 'heart-failure', 'depression']) {
        const m = await measure(S, id, ANG8, `i-${id}`);
        if (m.nHit) none = false;
        notes.push(`${id} ${m.nHit}/8`);
      }
      const d = await ringDraws(page);
      check('i  Mortality then Papers 100 ms apart: no line 3 s later', none && d === 0, `${notes.join(', ')}; ring draws ${d}/30`);
    }
    if (S.errors.length) console.log(`  page errors: ${S.errors.join(' | ')}`);
  } finally {
    await S.browser.close();
  }
}

// ── Session 2: desktop, dpr 1 (k) ───────────────────────────────────────────
if (want('k')) {
  console.log('desktop 1440x900 @1');
  const S = await openSession({ dpr: 1 });
  try {
    await S.page.evaluate(() => window._store.getState().setSizeMode('mortality'));
    await wait(3000);
    const m = await measure(S, 'breast-cancer', ANG8, 'k');
    check('k  dpr 1 vs dpr 2: same line width in CSS px within 0.5 px',
      m.nHit === 8 && widthDpr2 != null && m.width != null && Math.abs(m.width - widthDpr2) <= 0.5,
      `dpr 1 ${m.width == null ? '-' : m.width.toFixed(2)} px, dpr 2 ${widthDpr2 == null ? '-' : widthDpr2.toFixed(2)} px; ${fmt(m)}`);
    if (S.errors.length) console.log(`  page errors: ${S.errors.join(' | ')}`);
  } finally {
    await S.browser.close();
  }
}

// ── Session 3: phone tier (l) ───────────────────────────────────────────────
if (want('l')) {
  console.log('mobile 390x844 @3');
  const S = await openSession({ mobile: true });
  const { page } = S;
  try {
    const tier = await page.evaluate(() => (window.__scene.haze ? window.__scene.haze.on : null));
    const papers = await drawCalls(page);
    const dp = await ringDraws(page);
    await page.evaluate(() => window._store.getState().setSizeMode('mortality'));
    await wait(3000);
    const mort = await drawCalls(page);
    const dm = await ringDraws(page);
    check('l  phone: (b) exactly one more draw call in Mortality', dp === 0 && dm > 0 && mort.mode === papers.mode + 1,
      `papers ${papers.mode}, mortality ${mort.mode}, ring draws ${dp} then ${dm}; haze on: ${tier}`);
    const bc = await measure(S, 'breast-cancer', ANG8, 'l');
    await shot(S, 'v-mobile-deaths');
    // At 14 px on the phone a neighbouring sphere can sit on one of the eight
    // rays, depending on where the turn stopped (7 of 8 in 2 of 6 runs on
    // unchanged code), so one dim ray is allowed; the desktop check (c) stays 8 of 8.
    check('l  phone: (c) Breast Cancer line at 7 or more of 8 angles', bc.nHit >= 7 && bc.pr.spherePx < bc.pr.ringPx, fmt(bc));
    if (S.errors.length) console.log(`  page errors: ${S.errors.join(' | ')}`);
  } finally {
    await S.browser.close();
  }
}

console.log(failures ? `${failures} check(s) failed` : 'all checks passed');
process.exit(failures ? 1 : 0);
