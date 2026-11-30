// tools/verify-look-light.mjs
// The light from the galaxy's centre, the dimmed 21 and the overflow guard,
// read from the scene buffer before bloom (the half-float target the scene is
// drawn into, resolved from its multisamples), never from a screenshot.
//
//   node tools/with-server.mjs --port 5294 -- tools/verify-look-light.mjs [--skip a|b|c|d|e|f ...]
//
// The spheres keep the fixed key light by default (the owner's pick); the
// light from the centre is an option, ?light=1, and this script loads the page
// with it so that every check below still measures that option. Check (f)
// loads the page without it and confirms the option is off by default.
// The page runs with ?level=0 so the load governor cannot change the picture
// while the slow full-buffer reads run. Brightness is the 0-255 luma of the
// scene buffer's values clipped to 1 and encoded to sRGB.
//
// (a) the largest value in the scene buffer stays under 64 (and finite):
//     at the brightest frame of the film's hold (the first Sepsis pulse at
//     its peak, FILM.EVERY + PULSE.rise, with the ignition at full) over 40
//     camera positions each moved a fraction of a pixel, every frame for 6 s at home rest, and every frame of a Time
//     Machine year sweep 2018 to 2022 and back over 6 s.
// (b) at home, Heart Disease's disc with uCentreLight 0 and 1, rendered in the
//     same frame, differs by a mean of under 1 in 255.
// (c) the three nearest unoccluded spheres at least 12 CSS px in radius: the
//     5 by 5 CSS px patch at each one's screen centre keeps 40 percent or more
//     of its light-off brightness (same-frame renders).
// (d) Mortality view: Heart Failure's disc is 35 to 60 percent of its Papers
//     view brightness, Breast Cancer's is within 10 percent of its own. Read
//     from a same-frame render of the spheres alone, so halos, rings and
//     particles drawn over a disc do not count. The number of dimmed spheres
//     equals the number of diseases in the NOT_GLOBAL group, by the rule in
//     src/utils/lookState.js applied to the store's diseases.
// (e) at home with the light on, from eight camera poses: the settled home
//     distance and elevation, turned about the vertical axis through the
//     origin in 45 degree steps from the settled home pose, looking at the
//     origin, all rendered inside one frame (so idle rotation, breathing and
//     damping get no frame in between, and the camera is put back before the
//     frame's own render; every pose keeps the camera's distance to the
//     origin, which is all the haze range is computed from, so the haze is the
//     one this frame already applies). Why eight poses: the key light comes
//     from the centre, so near-to-far contrast depends on the view direction,
//     and one pose gave 0.78 to 0.87 from run to run. At each pose, over the
//     spheres at least 4 CSS px in radius whose disc no nearer sphere
//     overlaps, the ratio is the farthest third's mean brightness by view
//     depth over the nearest third's. Pass: the mean of the eight ratios is
//     0.80 or less (three runs measured 0.744 to 0.752), and no single pose is
//     above 1.0 (far brighter than near).
//     Each sphere is measured by the mean over its whole disc (within 0.9 of
//     its on-screen radius), from a render of the spheres alone as in (d). Not
//     a centre patch: under a light from the centre a near-side sphere is
//     backlit, so its centre is its darkest point, and a far-side sphere's
//     centre is its brightest, so a centre patch is biased against the very
//     light the design asks for. (c) keeps its centre patch on purpose: it is
//     about the darkest point.
//
// (f) on a page loaded without light=1 the sphere material's uCentreLight is
//     0, and with light=1 it is 1.
//
// Exit 0 when every check run passes, 4 when any fails, 1 on an error.
import puppeteer from 'puppeteer-core';
import { FILM, PULSE } from '../src/utils/filmTimeline.js';
import { withFilm } from './lib/opening-film.mjs';

const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const VIEW = { width: 1440, height: 900, deviceScaleFactor: 2 };
const args = process.argv.slice(2);
const skip = new Set();
for (let i = 0; i < args.length; i++) if (args[i] === '--skip') skip.add(args[++i]);
const base = process.env.MG_URL;
if (!base) { console.error('verify-look-light: run it through tools/with-server.mjs (sets MG_URL)'); process.exit(2); }
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
// Film time for (a): inside the hold (FILM.TRAVEL1 to FILM.PULL0), on the peak
// of the first pulse, when the ignited sphere is at its brightest.
const FILM_T = FILM.EVERY + PULSE.rise;
const target = (() => { const u = new URL(withFilm(base)); u.searchParams.set('level', '0'); u.searchParams.set('light', '1'); return u.href; })();
// The same page without light=1, for the check that the centre light is off by default.
const targetDefault = (() => { const u = new URL(withFilm(base)); u.searchParams.set('level', '0'); return u.href; })();

// Installed in the page once the composer exists. Wraps the composer's
// RenderPass so each job runs inside the frame, right after (or around) the
// scene's own render into the input buffer.
const HOOK = `(() => {
  if (window.__t4) return true;
  const sc = window.__scene;
  const comp = sc && sc.composer;
  if (!comp || !comp.passes) return false;
  const LUT = new Float32Array(65536);
  for (let h = 0; h < 65536; h++) {
    const s = (h & 0x8000) ? -1 : 1, e = (h >> 10) & 0x1f, f = h & 0x3ff;
    LUT[h] = e === 0 ? s * f * Math.pow(2, -24) : e === 31 ? (f ? NaN : s * Infinity) : s * (1 + f / 1024) * Math.pow(2, e - 15);
  }
  const T = { jobs: [], frames: 0, renderer: null, rt: null, full: null, hooked: 0 };
  const isHalf = (rt) => rt.texture.type === 1016;
  const readRaw = (renderer, rt, x, y, w, h) => {
    const half = isHalf(rt);
    const buf = half ? new Uint16Array(w * h * 4) : new Float32Array(w * h * 4);
    renderer.readRenderTargetPixels(rt, x, y, w, h, buf);
    return { buf, half };
  };
  const readRect = (renderer, rt, x, y, w, h) => {
    x = Math.max(0, Math.floor(x)); y = Math.max(0, Math.floor(y));
    w = Math.max(1, Math.min(rt.width - x, Math.ceil(w))); h = Math.max(1, Math.min(rt.height - y, Math.ceil(h)));
    const { buf, half } = readRaw(renderer, rt, x, y, w, h);
    const out = half ? new Float32Array(buf.length) : buf;
    if (half) for (let i = 0; i < buf.length; i++) out[i] = LUT[buf[i]];
    return { x, y, w, h, px: out };
  };
  // Largest absolute channel value over the whole buffer, NaN and Inf counted.
  const fullMax = (renderer, rt) => {
    const w = rt.width, h = rt.height;
    const half = isHalf(rt);
    if (!T.full || T.full.length !== w * h * 4 || (T.full instanceof Uint16Array) !== half) T.full = half ? new Uint16Array(w * h * 4) : new Float32Array(w * h * 4);
    const b = T.full;
    renderer.readRenderTargetPixels(rt, 0, 0, w, h, b);
    let bad = 0, at = -1;
    if (half) {
      let m = 0;
      for (let i = 0; i < b.length; i++) {
        if ((i & 3) === 3) continue;
        const a = b[i] & 0x7fff;
        if (a >= 0x7c00) { bad++; continue; }
        if (a > m) { m = a; at = i; }
      }
      return { max: LUT[m], bad, at: at >= 0 ? [((at >> 2) % w), Math.floor((at >> 2) / w)] : null, w, h };
    }
    let m = 0;
    for (let i = 0; i < b.length; i++) {
      if ((i & 3) === 3) continue;
      const v = b[i];
      if (!Number.isFinite(v)) { bad++; continue; }
      const a = v < 0 ? -v : v;
      if (a > m) { m = a; at = i; }
    }
    return { max: m, bad, at: at >= 0 ? [((at >> 2) % w), Math.floor((at >> 2) / w)] : null, w, h };
  };
  const enc = (v) => { const c = v < 0 ? 0 : v > 1 ? 1 : v; return 255 * (c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055); };
  const luma = (px, i) => 0.2126 * enc(px[i]) + 0.7152 * enc(px[i + 1]) + 0.0722 * enc(px[i + 2]);
  // Mean brightness of a disc (cx, cy, r in buffer px) or a square patch.
  const discMean = (renderer, rt, cx, cy, r) => {
    const R = readRect(renderer, rt, cx - r, cy - r, 2 * r + 1, 2 * r + 1);
    let s = 0, n = 0;
    for (let j = 0; j < R.h; j++) for (let i = 0; i < R.w; i++) {
      const dx = R.x + i + 0.5 - cx, dy = R.y + j + 0.5 - cy;
      if (dx * dx + dy * dy > r * r) continue;
      s += luma(R.px, (j * R.w + i) * 4); n++;
    }
    return n ? s / n : NaN;
  };
  const patchMean = (renderer, rt, cx, cy, half) => {
    const R = readRect(renderer, rt, cx - half, cy - half, 2 * half, 2 * half);
    let s = 0;
    for (let k = 0; k < R.w * R.h; k++) s += luma(R.px, k * 4);
    return s / (R.w * R.h);
  };
  // Every sphere as the camera sees it this frame: buffer px centre and radius,
  // CSS px radius, view depth, presence; from the node frame and the camera.
  const project = (rt) => {
    const cam = sc.camera, fr = sc.nodeFrame;
    const n = fr.count, d = fr.data;
    const V = cam.matrixWorldInverse.elements, P = cam.projectionMatrix.elements;
    const css = rt.width / sc.canvasElement.clientWidth;
    const out = [];
    for (let i = 0; i < n; i++) {
      const x = d[i * 4], y = d[i * 4 + 1], z = d[i * 4 + 2], r = d[i * 4 + 3];
      const vx = V[0] * x + V[4] * y + V[8] * z + V[12];
      const vy = V[1] * x + V[5] * y + V[9] * z + V[13];
      const vz = V[2] * x + V[6] * y + V[10] * z + V[14];
      const cx = P[0] * vx + P[8] * vz, cy = P[5] * vy + P[9] * vz, cw = -vz;
      if (cw <= 1) continue;
      const nx = cx / cw, ny = cy / cw;
      const bx = (nx * 0.5 + 0.5) * rt.width, by = (ny * 0.5 + 0.5) * rt.height;
      const br = r * P[5] / cw * rt.height / 2;
      out.push({ i, bx, by, br, rCss: br / css, depth: cw, show: d[(n + i) * 4 + 2], css });
    }
    out.sort((a, b) => a.depth - b.depth);
    // Occluded: the centre falls inside the disc of a nearer sphere.
    for (let k = 0; k < out.length; k++) {
      const s = out[k];
      s.onScreen = s.bx - s.br > 0 && s.by - s.br > 0 && s.bx + s.br < rt.width && s.by + s.br < rt.height;
      s.occluded = false;
      for (let j = 0; j < k; j++) {
        const o = out[j];
        if (o.show < 0.5 || o.br < 0.5) continue;
        const dx = s.bx - o.bx, dy = s.by - o.by;
        if (dx * dx + dy * dy < (o.br + 2) * (o.br + 2)) { s.occluded = true; break; }
      }
    }
    return out;
  };
  const lightUniform = () => {
    const m = sc.instancedMesh && sc.instancedMesh.material;
    return m && m.uniforms && m.uniforms.uCentreLight ? m.uniforms.uCentreLight : null;
  };
  const install = () => {
    const rp = comp.passes.find((p) => p.name === 'RenderPass' || (p.constructor && p.constructor.name === 'RenderPass'));
    if (!rp || rp.__t4) return !!rp;
    const orig = rp.render.bind(rp);
    rp.__t4 = true; T.hooked++;
    rp.render = function (renderer, inputBuffer, outputBuffer, dt, st) {
      T.renderer = renderer; T.rt = inputBuffer;
      const job = T.jobs[0];
      if (job && job.around) { job.around(orig, renderer, inputBuffer, outputBuffer, dt, st); }
      else orig(renderer, inputBuffer, outputBuffer, dt, st);
      if (job && job.after) job.after(renderer, inputBuffer);
      if (job && job.done) T.jobs.shift();
      T.frames++;
    };
    return true;
  };
  T.install = install; T.fullMax = fullMax; T.discMean = discMean; T.patchMean = patchMean; T.project = project; T.lightUniform = lightUniform;
  // Run one job; resolves with its result.
  T.run = (job) => new Promise((res, rej) => {
    if (!install()) { rej(new Error('no RenderPass in the composer')); return; }
    job.resolve = res;
    T.jobs.push(job);
  });
  window.__t4 = T;
  return true;
})()`;

async function openPage(browser) {
  const [page] = await browser.pages();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.setViewport(VIEW);
  await page.goto(target, { waitUntil: 'networkidle2', timeout: 60000 });
  await page.waitForFunction('window._store !== undefined', { timeout: 20000 });
  await page.evaluate(() => {
    const el = document.querySelector('[style*="z-index: 200"], [style*="zIndex: 200"]');
    if (el) el.click(); else window._store.getState().setIntroStarted();
  });
  return { page, errors };
}

async function goHome(page) {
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
    const p = window.__scene.camera.position;
    const prev = window.__t4CamPrev || null;
    window.__t4CamPrev = [p.x, p.y, p.z];
    return !!prev && Math.abs(Math.hypot(p.x, p.y, p.z) - Math.hypot(prev[0], prev[1], prev[2])) < 0.05;
  })()`, { timeout: 30000, polling: 250 });
  await wait(2000);
}

async function hook(page) {
  await page.waitForFunction('window.__scene && window.__scene.composer && window.__scene.nodeFrame', { timeout: 30000 });
  const ok = await page.evaluate(HOOK);
  if (!ok) throw new Error('could not install the scene-buffer hook');
}

// Every frame for `ms`, the full scene buffer's largest value; while `drive`
// runs in the page (if given).
async function scanFrames(page, ms, drive) {
  return page.evaluate(async (ms, driveSrc) => {
    const T = window.__t4;
    const rows = [];
    let stop = false;
    const p = T.run({ after(renderer, rt) { const r = T.fullMax(renderer, rt); rows.push(r); if (stop) { this.done = true; this.resolve(rows); } } });
    const t0 = performance.now();
    if (driveSrc) await (0, eval)(driveSrc)();
    const left = ms - (performance.now() - t0);
    if (left > 0) await new Promise((r) => setTimeout(r, left));
    stop = true;
    await p;
    let worst = { max: 0, bad: 0, at: null };
    let bad = 0;
    for (const r of rows) { bad += r.bad; if (r.max > worst.max) worst = r; }
    return { frames: rows.length, max: worst.max, at: worst.at, size: [rows[0] && rows[0].w, rows[0] && rows[0].h], nonFinite: bad };
  }, ms, drive || null);
}

const results = {};
const fail = [];
const check = (key, ok, detail) => { results[key] = { ok, ...detail }; if (!ok) fail.push(key); console.log(`${ok ? 'PASS' : 'FAIL'} (${key}) ${JSON.stringify(detail)}`); };

const launch = () => puppeteer.launch({
  executablePath: CHROME, headless: 'new',
  args: [`--window-size=${VIEW.width},${VIEW.height}`, '--use-gl=angle', '--disable-background-timer-throttling', '--disable-renderer-backgrounding'],
});

let code = 0;
try {
  // ── (a) part 1: the film held at FILM_T, 40 sub-pixel camera positions ──
  if (!skip.has('a')) {
    const browser = await launch();
    try {
      const { page, errors } = await openPage(browser);
      await page.waitForFunction('window.__overture !== undefined', { timeout: 20000 });
      await page.evaluate((t) => window.__overture.seek(t), FILM_T);
      await wait(1500);
      await hook(page);
      const film = await page.evaluate(async () => {
        const T = window.__t4, sc = window.__scene;
        const idx = window._store.getState().idMap['sepsis'];
        const rows = [];
        let k = 0, saved = null;
        const N = 40;
        await T.run({
          around(orig, renderer, rt, ob, dt, st) {
            const cam = sc.camera;
            const e = cam.matrixWorld.elements;
            const fr = sc.nodeFrame.data;
            const dx0 = fr[idx * 4] - cam.position.x, dy0 = fr[idx * 4 + 1] - cam.position.y, dz0 = fr[idx * 4 + 2] - cam.position.z;
            const dist = Math.hypot(dx0, dy0, dz0);
            const pxWorld = 2 * dist * Math.tan((cam.fov * Math.PI / 180) / 2) / rt.height;
            const ox = ((k % 8) + 0.5) / 8 - 0.5, oy = (Math.floor(k / 8) + 0.5) / 5 - 0.5;
            saved = cam.position.clone();
            cam.position.x += (e[0] * ox + e[4] * oy) * pxWorld;
            cam.position.y += (e[1] * ox + e[5] * oy) * pxWorld;
            cam.position.z += (e[2] * ox + e[6] * oy) * pxWorld;
            orig(renderer, rt, ob, dt, st);
            cam.position.copy(saved);
          },
          after(renderer, rt) {
            rows.push(T.fullMax(renderer, rt));
            k++;
            if (k >= N) { this.done = true; this.resolve(); }
          },
        });
        let worst = { max: 0 }, bad = 0;
        for (const r of rows) { bad += r.bad; if (r.max > worst.max) worst = r; }
        const st = window.__overture.state();
        return { positions: rows.length, max: worst.max, at: worst.at, nonFinite: bad, filmT: st && st.t, perPos: rows.map((r) => +r.max.toFixed(3)) };
      });
      check('a-film', film.max < 64 && film.nonFinite === 0 && film.filmT != null && Math.abs(film.filmT - FILM_T) < 1e-6, film);
      if (errors.length) console.log(`page errors: ${errors.join(' | ')}`);
    } finally { await browser.close(); }
  }

  // ── Home: (a) parts 2 and 3, (b), (c), (e), (d) ──
  if (['a', 'b', 'c', 'd', 'e'].some((k) => !skip.has(k))) {
    const browser = await launch();
    try {
      const { page, errors } = await openPage(browser);
      await goHome(page);
      await hook(page);

      if (!skip.has('b') || !skip.has('c')) {
        const dual = await page.evaluate(async () => {
          const T = window.__t4, sc = window.__scene;
          const hd = window._store.getState().idMap['heart-disease'];
          const u = T.lightUniform();
          if (!u) return { error: 'no uCentreLight uniform on the sphere material' };
          return T.run({
            around(orig, renderer, rt, ob, dt, st) {
              const was = u.value;
              const sph = T.project(rt);
              const heart = sph.find((s) => s.i === hd);
              const near = sph.filter((s) => s.show > 0.5 && !s.occluded && s.onScreen && s.rCss >= 12).slice(0, 3);
              const res = { heart: { rCss: heart && +heart.rCss.toFixed(1) }, near: near.map((s) => ({ i: s.i, rCss: +s.rCss.toFixed(1), depth: +s.depth.toFixed(0) })) };
              const read = (v) => {
                u.value = v;
                orig(renderer, rt, ob, dt, st);
                return {
                  heart: heart ? T.discMean(renderer, rt, heart.bx, heart.by, heart.br * 0.9) : NaN,
                  near: near.map((s) => T.patchMean(renderer, rt, s.bx, s.by, 2.5 * s.css)),
                };
              };
              const off = read(0);
              const on = read(1);
              // Heart Disease's disc, per pixel.
              if (heart) {
                const r = heart.br * 0.9;
                res.heart.off = +off.heart.toFixed(3); res.heart.on = +on.heart.toFixed(3);
              }
              res.nearOff = off.near.map((v) => +v.toFixed(2));
              res.nearOn = on.near.map((v) => +v.toFixed(2));
              res.nearRatio = on.near.map((v, k) => +(v / off.near[k]).toFixed(3));
              u.value = was;
              orig(renderer, rt, ob, dt, st);
              this.result = res;
            },
            after() { this.done = true; this.resolve(this.result); },
          });
        });
        if (dual.error) throw new Error(dual.error);
        // (b) needs the per-pixel mean difference, not the difference of means:
        // computed again below from two same-frame disc reads.
        const diff = await page.evaluate(async () => {
          const T = window.__t4, sc = window.__scene;
          const hd = window._store.getState().idMap['heart-disease'];
          const u = T.lightUniform();
          return T.run({
            around(orig, renderer, rt, ob, dt, st) {
              const was = u.value;
              const heart = T.project(rt).find((s) => s.i === hd);
              const r = heart.br * 0.9;
              const grab = (v) => {
                u.value = v; orig(renderer, rt, ob, dt, st);
                const x = Math.max(0, Math.floor(heart.bx - r)), y = Math.max(0, Math.floor(heart.by - r));
                const w = Math.ceil(2 * r + 1), h = Math.ceil(2 * r + 1);
                const buf = rt.texture.type === 1016 ? new Uint16Array(w * h * 4) : new Float32Array(w * h * 4);
                renderer.readRenderTargetPixels(rt, x, y, w, h, buf);
                return { buf, x, y, w, h };
              };
              const a = grab(0), b = grab(1);
              u.value = was; orig(renderer, rt, ob, dt, st);
              // Decode through the same luma as the hook (half floats via a tiny decoder).
              const dec = (hv) => { const s = (hv & 0x8000) ? -1 : 1, e = (hv >> 10) & 0x1f, f = hv & 0x3ff; return e === 0 ? s * f * Math.pow(2, -24) : e === 31 ? (f ? NaN : s * Infinity) : s * (1 + f / 1024) * Math.pow(2, e - 15); };
              const half = a.buf instanceof Uint16Array;
              const enc = (v) => { const c = v < 0 ? 0 : v > 1 ? 1 : v; return 255 * (c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055); };
              let s = 0, n = 0, worst = 0;
              for (let j = 0; j < a.h; j++) for (let i = 0; i < a.w; i++) {
                const dx = a.x + i + 0.5 - heart.bx, dy = a.y + j + 0.5 - heart.by;
                if (dx * dx + dy * dy > r * r) continue;
                const o = (j * a.w + i) * 4;
                let d = 0;
                for (let c = 0; c < 3; c++) {
                  const va = half ? dec(a.buf[o + c]) : a.buf[o + c], vb = half ? dec(b.buf[o + c]) : b.buf[o + c];
                  d += Math.abs(enc(va) - enc(vb));
                }
                d /= 3; s += d; n++; if (d > worst) worst = d;
              }
              this.result = { pixels: n, meanDiff: n ? s / n : NaN, worstPixel: worst };
            },
            after() { this.done = true; this.resolve(this.result); },
          });
        });
        // (b) can only detect a rise from zero: Heart Disease sits at the
        // origin, where the shader's own gate already gives the centre light no
        // weight (plasma.vert.glsl: k = smoothstep(r, 2r, distance to the
        // centre) is 0 for a sphere that contains it), so both renders are the
        // same pixels unless that gate breaks. The real guarantee for the rest
        // of the field with ?light=0 is that uCentreLight 0 makes k 0 and the
        // key light KEY_DIR, the old code path.
        if (!skip.has('b')) check('b', diff.pixels > 0 && diff.meanDiff < 1, { heartDisc: dual.heart, ...diff, meanDiff: +diff.meanDiff.toFixed(4), worstPixel: +diff.worstPixel.toFixed(2) });
        if (!skip.has('c')) check('c', dual.near.length === 3 && dual.nearRatio.every((x) => x >= 0.4), { near: dual.near, off: dual.nearOff, on: dual.nearOn, ratio: dual.nearRatio });
      }

      if (!skip.has('e')) {
        const e = await page.evaluate(async () => {
          const T = window.__t4;
          return T.run({
            // Eight poses inside one frame: the camera is turned about the
            // vertical axis through the origin in 45 degree steps from the
            // settled home pose, looking at the origin, with the spheres alone
            // drawn (as in (d)). Camera and layers are put back before the
            // frame's own render, so nothing that moves the camera on its own
            // gets a frame in between.
            around(orig, renderer, rt, ob, dt, st) {
              const sc = window.__scene;
              const cam = sc.camera;
              const mesh = sc.instancedMesh;
              const mu = mesh.material.uniforms;
              let root = mesh; while (root.parent) root = root.parent;
              const hidden = [];
              root.traverse((o) => { if (o !== mesh && o.visible && (o.isMesh || o.isPoints || o.isLine || o.isSprite)) { hidden.push(o); o.visible = false; } });
              const savedPos = cam.position.clone(), savedQuat = cam.quaternion.clone();
              const u = T.lightUniform();
              const hz = sc.haze;
              const fog = (z) => { const t = Math.min(1, Math.max(0, (z - hz.near) / (hz.far - hz.near))); return t * t * (3 - 2 * t); };
              const r0 = Math.hypot(savedPos.x, savedPos.z), a0 = Math.atan2(savedPos.z, savedPos.x), y0 = savedPos.y;
              const poses = [];
              for (let k = 0; k < 8; k++) {
                const a = a0 + k * Math.PI / 4;
                cam.position.set(r0 * Math.cos(a), y0, r0 * Math.sin(a));
                cam.lookAt(0, 0, 0);
                cam.updateMatrixWorld();
                orig(renderer, rt, ob, dt, st);
                const all = T.project(rt);
                // A disc counts only when no nearer drawn sphere overlaps it.
                const clear = (s, k2) => {
                  for (let j = 0; j < k2; j++) {
                    const o = all[j];
                    if (o.show < 0.5 || o.br < 0.5) continue;
                    if (Math.hypot(s.bx - o.bx, s.by - o.by) < o.br + 0.9 * s.br) return false;
                  }
                  return true;
                };
                const sph = all.filter((s, k2) => s.show > 0.5 && s.onScreen && s.rCss >= 4 && clear(s, k2));
                const vals = sph.map((s) => ({ fog: fog(s.depth), b: T.discMean(renderer, rt, s.bx, s.by, 0.9 * s.br) }));
                const third = Math.floor(vals.length / 3);
                const mean = (arr, key = 'b') => arr.reduce((x, y) => x + y[key], 0) / arr.length;
                const nearS = vals.slice(0, third), farS = vals.slice(vals.length - third);
                const nearM = mean(nearS), farM = mean(farS);
                poses.push({ deg: k * 45, spheres: vals.length, third, near: +nearM.toFixed(2), far: +farM.toFixed(2), ratio: +(farM / nearM).toFixed(3),
                  nearFog: +mean(nearS, 'fog').toFixed(3), farFog: +mean(farS, 'fog').toFixed(3), camDist: +cam.position.length().toFixed(2) });
              }
              cam.position.copy(savedPos); cam.quaternion.copy(savedQuat); cam.updateMatrixWorld();
              for (const o of hidden) o.visible = true;
              orig(renderer, rt, ob, dt, st);
              const ratios = poses.map((p) => p.ratio);
              this.result = {
                light: u ? u.value : null,
                ratios,
                mean: +(ratios.reduce((x, y) => x + y, 0) / ratios.length).toFixed(3),
                min: Math.min(...ratios), max: Math.max(...ratios),
                minThird: Math.min(...poses.map((p) => p.third)),
                // The haze this frame was set from the camera's distance to the
                // origin, which every pose keeps; shown so a reader can see it.
                haze: [+mu.fogNear.value.toFixed(1), +mu.fogFar.value.toFixed(1)], homeDist: +savedPos.length().toFixed(2),
                restored: cam.position.distanceTo(savedPos) === 0 && cam.quaternion.equals(savedQuat),
                poses, hiddenForRead: hidden.length,
              };
            },
            after() { this.done = true; this.resolve(this.result); },
          });
        });
        const over = e.poses.filter((p) => p.ratio > 1.0).map((p) => `${p.deg} deg`);
        console.log(`(e) per pose: ${e.poses.map((p) => `${p.deg}:${p.ratio} (${p.near}/${p.far}, n ${p.spheres})`).join('  ')}`);
        const { poses, ...summary } = e;
        check('e', e.light === 1 && e.restored && e.minThird >= 5 && e.mean <= 0.80 && over.length === 0, { ...summary, abovePoint0: over.length ? `FAIL at ${over.join(', ')}` : 'none' });
      }

      if (!skip.has('a')) {
        const rest = await scanFrames(page, 6000);
        check('a-rest', rest.max < 64 && rest.nonFinite === 0 && rest.frames > 10, rest);
      }

      if (!skip.has('d')) {
        const discs = () => page.evaluate(async () => {
          const T = window.__t4;
          const ids = window._store.getState().idMap;
          // The spheres alone: every other drawable (halos, links, rings,
          // particles, stars) is hidden for one extra render in the same
          // frame, so the reading is the sphere shader's own disc.
          return T.run({
            around(orig, renderer, rt, ob, dt, st) {
              const mesh = window.__scene.instancedMesh;
              let root = mesh; while (root.parent) root = root.parent;
              const hidden = [];
              root.traverse((o) => { if (o !== mesh && o.visible && (o.isMesh || o.isPoints || o.isLine || o.isSprite)) { hidden.push(o); o.visible = false; } });
              orig(renderer, rt, ob, dt, st);
              const sph = T.project(rt);
              const get = (id) => {
                const s = sph.find((x) => x.i === ids[id]);
                if (!s) return null;
                return { rCss: +s.rCss.toFixed(1), occluded: s.occluded, mean: +T.discMean(renderer, rt, s.bx, s.by, s.br * 0.9).toFixed(2) };
              };
              this.result = { hf: get('heart-failure'), bc: get('breast-cancer'), dim: Array.from(mesh.geometry.getAttribute('aDim').array).filter((v) => v > 0.5).length, hiddenForRead: hidden.length };
              for (const o of hidden) o.visible = true;
              orig(renderer, rt, ob, dt, st);
            },
            after() { this.done = true; this.resolve(this.result); },
          });
        });
        const expectDim = await page.evaluate(async () => {
          const { ringGroup, GROUP } = await import('/src/utils/lookState.js');
          return window._store.getState().diseases.filter((d) => ringGroup(d) === GROUP.NOT_GLOBAL).length;
        });
        const pap = await discs();
        await page.evaluate(() => window._store.getState().setSizeMode('mortality'));
        await wait(3500);
        const mort = await discs();
        await page.evaluate(() => window._store.getState().setSizeMode('papers'));
        await wait(3000);
        const hfR = mort.hf && pap.hf ? mort.hf.mean / pap.hf.mean : NaN;
        const bcR = mort.bc && pap.bc ? mort.bc.mean / pap.bc.mean : NaN;
        check('d', hfR >= 0.35 && hfR <= 0.60 && Math.abs(bcR - 1) <= 0.10 && pap.dim === 0 && mort.dim === expectDim && expectDim > 0,
          { papers: pap, mortality: mort, heartFailureRatio: +hfR.toFixed(3), breastCancerRatio: +bcR.toFixed(3), dimmed: mort.dim, notGlobal: expectDim });
      }

      if (!skip.has('a')) {
        await page.evaluate(() => window._store.getState().startTimeMachine(false));
        await wait(2500);
        const tm = await scanFrames(page, 6200, `async () => {
          const t = window.__scene.tm; const y0 = t.data.yearStart;
          const s = window._store.getState(); if (s.tmPhase === 'tour') s.setTmPhase('scrub');
          const sweep = (a, b, ms) => new Promise((res) => {
            const t0 = performance.now();
            const step = () => { const k = Math.min(1, (performance.now() - t0) / ms); t.targetYear = (a + (b - a) * k) - y0; if (k < 1) requestAnimationFrame(step); else res(); };
            requestAnimationFrame(step);
          });
          await sweep(2018, 2022, 3000); await sweep(2022, 2018, 3000);
          t.targetYear = Math.round(t.targetYear);
        }`);
        const phase = await page.evaluate(() => window._store.getState().tmPhase);
        check('a-tm', tm.max < 64 && tm.nonFinite === 0 && tm.frames > 10, { ...tm, tmPhase: phase });
      }
      if (errors.length) console.log(`page errors: ${errors.join(' | ')}`);
    } finally { await browser.close(); }
  }
  // ── (f) the centre light is an option: off by default, on with light=1 ──
  if (!skip.has('f')) {
    const readLight = async (url) => {
      const browser = await launch();
      try {
        const [page] = await browser.pages();
        await page.setViewport(VIEW);
        await page.goto(url, { waitUntil: 'networkidle2', timeout: 60000 });
        await page.waitForFunction('window._store !== undefined', { timeout: 20000 });
        await page.waitForFunction(
          'window.__scene && window.__scene.instancedMesh && window.__scene.instancedMesh.material && window.__scene.instancedMesh.material.uniforms && window.__scene.instancedMesh.material.uniforms.uCentreLight',
          { timeout: 20000, polling: 100 },
        );
        return await page.evaluate(() => window.__scene.instancedMesh.material.uniforms.uCentreLight.value);
      } finally { await browser.close(); }
    };
    const off = await readLight(targetDefault);
    const on = await readLight(target);
    check('f', off === 0 && on === 1, { default: off, withLight1: on });
  }
  console.log(fail.length ? `FAILED: ${fail.join(', ')}` : 'ALL PASS');
  code = fail.length ? 4 : 0;
} catch (e) {
  console.error(`verify-look-light: ${e.stack || e.message}`);
  code = 1;
}
process.exit(code);
