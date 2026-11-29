// tools/verify-film.mjs
// Checks for the opening film (stage 3 of the recut): the title over the
// fly-in, the 25 second film from the title click, the seat on Sepsis, the
// still hold, the pulses, the skip, reduced motion and the returning visitor.
//
//   node tools/with-server.mjs --port 5308 -- tools/verify-film.mjs [--mobile] [--only name,name]
//
// Runs on the dev server (it imports the fly-in's ASM constants through the
// page, from /src). Each check prints PASS or FAIL with its numbers; the exit
// code is 1 when any fails, 2 on a usage error.
//
// Expectations come from FILM and FILM_SKIP (src/utils/filmTimeline.js), the
// data (data/diseases.json), the seat constants (src/utils/filmCamera.js), the
// rest seat (SEAT.rest, read from src/components/OvertureSequence.jsx) and
// window.__overture.state(); no expected number is typed in here.
//
// Checks (names for --only):
//   title            before the click: the fly-in starts by itself within 4 s
//                    of load, every sphere has landed ASM.total + 0.5 s after
//                    it began, overtureBeat stays 0, no skip pill, and for 6 s
//                    after the fly-in the camera's azimuth stays within 8.5
//                    degrees of the fly-in's end seat while it moves
//   length           wall time from the title click to overtureDone is
//                    FILM.END within 0.4 s, and at most FILM.END + 0.4
//   click-mid-flight a click 2.0 s into the fly-in: nothing in flight 0.6 s
//                    later, the full caption sequence, no camera jump
//   double-click     two clicks 150 ms apart: the film runs its full length
//   captions         sampled every 100 ms: attention, dies, hero, every,
//                    explore with the exact strings; at most two sentence
//                    lines and one data line or counter; the "dies" line is
//                    gone within 0.5 s of the "every" line
//   seat             held at 12.0 and 15.0: Sepsis's disc, measured in the
//                    screenshot, spans 30 to 36 percent of the frame height,
//                    its centre in the upper half, no caption box over it
//   still            FILM.TRAVEL1 to FILM.B3 in playback: camera position and
//                    orbit centre identical from frame to frame
//   alone            every other disc on screen has the same mean colour at
//                    15.0 as at 10.9 (within 2 of 255 per channel); bloom on
//                    (desktop; the phone tier has no post-processing)
//   pulse            13.5 to 20.0 in playback: Sepsis's mean disc luminance,
//                    every 50 ms, peaks at the pulse times within 0.25 s, as
//                    many peaks as pulses
//   no-tour          tmPhase 'idle' for 8 s after overtureDone
//   skip             skips at 2, 8, 12, 15: hero line on screen 2.3 s or more,
//                    the film ends within HOLD_END + RELEASE + 0.5 s of the
//                    skip, then the rest seat, orbit centre on the origin,
//                    controls on; a skip at 21 ends the film at once
//   reduced          reduced motion: no title, no fly-in, the camera moves only
//                    while the dip is above 0.9 (three positions in all), the
//                    full caption sequence, FILM.END long
//   returning        the seen mark set: done on the first frame, no title for
//                    2 s, controls on, rest seat; ?film=1 brings the title
//                    back; a localStorage that throws: the first-visit opening
//                    plays and no page error
//   seen             a watched film then a reload is a returning visit; a
//                    reload from the title shows the title again
//   replay           at home (desktop) "Replay the opening" loads an address
//                    with film=1 and the title is up
//   resize           1440x900 to 600x900 at film time 3: at 12.0 Sepsis is
//                    wholly in the frame and inside the portrait band
//   names            in the watched film: no disease name on screen before the
//                    hero cue or from beat 3; from FILM.HERO + 0.5 to FILM.B3
//                    the hero's name and its plain description (glossOf, read
//                    from the page) are on screen, alone, and touch neither the
//                    caption block nor the frame's edge
import puppeteer from 'puppeteer-core';
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
import { FILM, FILM_SKIP, PULSE, everyLine, FILM_HERO_ID } from '../src/utils/filmTimeline.js';
import { HERO_BAND, FOV_DEG } from '../src/utils/filmCamera.js';
import { fmtWord } from '../src/utils/captions.js';
import { withFilm } from './lib/opening-film.mjs';

const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const BASE = process.env.MG_URL;
const argv = process.argv.slice(2);
const usage = 'usage: node tools/verify-film.mjs [--mobile] [--only name,name]';
const ALL = ['title', 'length', 'click-mid-flight', 'double-click', 'captions', 'seat', 'still', 'alone',
  'pulse', 'no-tour', 'skip', 'reduced', 'returning', 'seen', 'replay', 'resize', 'names'];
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
if (ONLY && !ONLY.size) { console.error(`--only names no check\n${usage}\nchecks: ${ALL.join(', ')}`); process.exit(2); }
if (!BASE) { console.error('verify-film: run through tools/with-server.mjs (MG_URL is not set)'); process.exit(2); }
const MOBILE = argv.includes('--mobile');
const want = (k) => !ONLY || ONLY.has(k);
const OUT = '.superpowers/sdd/2026-11-23-recut-relight-plan-3-film/scratch/t8/verify-film';
mkdirSync(OUT, { recursive: true });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const DEV = MOBILE ? 'mobile' : 'desktop';
const VIEW = MOBILE
  ? { width: 390, height: 844, deviceScaleFactor: 3, isMobile: true, hasTouch: true }
  : { width: 1440, height: 900, deviceScaleFactor: 2 };

// ── Expectations from the sources ──
const SRC = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const SEEN_KEY = (/FILM_SEEN_KEY\s*=\s*'([^']+)'/.exec(SRC('src/utils/filmSeen.js')) || [])[1];
const restM = /rest:\s*\{\s*m:\s*([\d.]+),\s*az:\s*(-?[\d.]+),\s*el:\s*(-?[\d.]+)\s*\}/.exec(SRC('src/components/OvertureSequence.jsx'));
if (!SEEN_KEY || !restM) { console.error('verify-film: FILM_SEEN_KEY or SEAT.rest not found in the sources'); process.exit(2); }
const REST = { m: Number(restM[1]), el: Number(restM[3]) };
const DISEASES = JSON.parse(SRC('data/diseases.json'));
const N = DISEASES.length;
// The film's hero, by the film's own constant (src/utils/filmTimeline.js).
const HERO = DISEASES.find((d) => d.id === FILM_HERO_ID);
if (!HERO) { console.error(`verify-film: the film's hero "${FILM_HERO_ID}" is not in data/diseases.json`); process.exit(2); }
// The film's strings, rebuilt by the rule of filmCaptions(nDiseases, hero) in
// src/components/OvertureSequence.jsx (a JSX file, so not importable here):
// the literal words are parsed from that function's source, the numbers come
// from the data by the same rule.
const OVS = SRC('src/components/OvertureSequence.jsx');
const fcStart = OVS.indexOf('export function filmCaptions(');
const FC = fcStart >= 0 ? OVS.slice(fcStart, OVS.indexOf('\n}\n', fcStart)) : '';
const unq = (q) => (q == null ? null : q.slice(1, -1).replace(/\\(.)/g, '$1'));
const STR = `("(?:[^"\\\\]|\\\\.)*"|'(?:[^'\\\\]|\\\\.)*')`;
const parsed = {
  att: unq((new RegExp(`attention\\s*=\\s*\\{\\s*lines:\\s*\\[\\s*${STR}`).exec(FC) || [])[1]),
  data: (/data:\s*`\$\{nDiseases\}([^`]*)`/.exec(FC) || [])[1],
  dies: unq((new RegExp(`const DIES\\s*=\\s*${STR}`).exec(OVS) || [])[1]),
  diesUsed: /dies\s*=\s*\{\s*lines:\s*\[\s*DIES\s*\]/.test(FC),
  hero: /heroText\s*=\s*`\$\{hero\.label\}([^`$]*)\$\{fmtWord\(hero\.mortality\)\}([^`]*)`/.exec(FC),
  explore: unq((new RegExp(`explore\\s*=\\s*\\{\\s*lines:\\s*\\[\\s*${STR}`).exec(FC) || [])[1]),
};
{
  const missing = Object.entries(parsed).filter(([, v]) => !v).map(([k]) => k);
  if (!FC || missing.length) {
    console.error(`verify-film: could not parse filmCaptions in src/components/OvertureSequence.jsx (${FC ? `missing: ${missing.join(', ')}` : 'function not found'}); update the parser with the function`);
    process.exit(2);
  }
}
const S0 = {
  ATT: parsed.att,
  DATA: `${N}${parsed.data}`,
  DIES: parsed.dies,
  HERO: HERO ? `${HERO.label}${parsed.hero[1]}${fmtWord(HERO.mortality)}${parsed.hero[2]}` : null,
  EVERY: HERO ? everyLine(HERO.mortality) : null,
  EXPLORE: parsed.explore,
};
const S = Object.fromEntries(Object.entries(S0).map(([k, v]) => [k, v == null ? v : v.replace(/\u00a0/g, ' ')]));
const EXPECT_SEQ = HERO
  ? (S.EVERY ? ['attention', 'dies', 'hero', 'every', 'explore'] : ['attention', 'dies', 'hero', 'explore'])
  : ['attention', 'dies', 'explore'];

let failures = 0;
const results = [];
const check = (name, ok, detail) => {
  if (!ok) failures++;
  results.push({ name, ok, detail });
  console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  ${detail}` : ''}`);
  return ok;
};
const f = (v, d = 3) => (typeof v === 'number' && Number.isFinite(v) ? v.toFixed(d) : String(v));

// ── PNG decoding (8-bit RGB or RGBA, as Chrome writes them) ──
function decodePng(buf) {
  let o = 8; let width, height, ct; const idat = [];
  while (o < buf.length) {
    const len = buf.readUInt32BE(o); const type = buf.toString('ascii', o + 4, o + 8);
    const d = buf.subarray(o + 8, o + 8 + len);
    if (type === 'IHDR') { width = d.readUInt32BE(0); height = d.readUInt32BE(4); if (d[8] !== 8 || d[12] !== 0) throw new Error('png format'); ct = d[9]; }
    else if (type === 'IDAT') idat.push(d);
    else if (type === 'IEND') break;
    o += 12 + len;
  }
  const ch = ct === 6 ? 4 : ct === 2 ? 3 : null;
  if (!ch) throw new Error(`png colour type ${ct}`);
  const raw = inflateSync(Buffer.concat(idat));
  const stride = width * ch; const out = Buffer.alloc(height * stride);
  for (let y = 0; y < height; y++) {
    const ft = raw[y * (stride + 1)]; const src = y * (stride + 1) + 1; const dst = y * stride;
    for (let x = 0; x < stride; x++) {
      const v = raw[src + x]; const a = x >= ch ? out[dst + x - ch] : 0; const b = y ? out[dst - stride + x] : 0; const c = x >= ch && y ? out[dst - stride + x - ch] : 0;
      let r;
      if (ft === 0) r = v; else if (ft === 1) r = v + a; else if (ft === 2) r = v + b; else if (ft === 3) r = v + ((a + b) >> 1);
      else { const p = a + b - c; const pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c); r = v + (pa <= pb && pa <= pc ? a : pb <= pc ? b : c); }
      out[dst + x] = r & 255;
    }
  }
  return { width, height, ch, data: out };
}
const px = (img, x, y) => { const i = (y * img.width + x) * img.ch; return [img.data[i], img.data[i + 1], img.data[i + 2]]; };
const luma = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];

// Mean colour of the pixels within `frac` of a disc (CSS px in, image px out).
function discMean(img, scale, cx, cy, R, frac = 0.6) {
  const r = R * frac * scale, X = cx * scale, Y = cy * scale;
  const s = [0, 0, 0]; let n = 0;
  for (let y = Math.max(0, Math.floor(Y - r)); y <= Math.min(img.height - 1, Math.ceil(Y + r)); y++) {
    for (let x = Math.max(0, Math.floor(X - r)); x <= Math.min(img.width - 1, Math.ceil(X + r)); x++) {
      if ((x - X) ** 2 + (y - Y) ** 2 > r * r) continue;
      const c = px(img, x, y); s[0] += c[0]; s[1] += c[1]; s[2] += c[2]; n++;
    }
  }
  return n ? { mean: s.map((v) => v / n), n } : null;
}

// ── Page set-up ──
// Recorder: one entry per animation frame, from the first frame the store
// and the scene refs exist. Also stamps when the fly-in began and when the
// film ended, and whether the title element ever existed.
function RECORDER(opts) {
  if (opts.seen) { try { localStorage.setItem(opts.seenKey, '1'); } catch (e) { /* blocked */ } }
  if (opts.throwStorage) {
    const thrower = { configurable: true, get() { throw new DOMException('The operation is insecure.', 'SecurityError'); } };
    try { Object.defineProperty(window, 'localStorage', thrower); } catch (e) { /* not own */ }
    try { Object.defineProperty(Window.prototype, 'localStorage', thrower); } catch (e) { /* not configurable */ }
    try { void window.localStorage; window.__lsThrows = false; } catch (e) { window.__lsThrows = true; }
  }
  window.__titleSeen = false;
  // The real clicks: a capture-phase pointerdown stamp, before any app handler.
  window.__downs = [];
  window.addEventListener('pointerdown', () => window.__downs.push(performance.now()), true);
  const mo = new MutationObserver(() => { if (!window.__titleSeen && document.querySelector('[data-title-root]')) window.__titleSeen = true; });
  mo.observe(document, { childList: true, subtree: true });
  const rec = [];
  window.__rec = rec;
  window.__skipAtW = null;
  const capRead = () => {
    const cap = document.querySelector('[data-mg-overture-caption]');
    if (!cap) return null;
    const items = [...cap.querySelectorAll('.mg-overture-line')].map((e) => e.textContent);
    return { vis: cap.style.opacity !== '0', items, odo: !!cap.querySelector('.mg-odometer-col') };
  };
  // The name layer while the film runs: every label shown, with its name, its
  // description (when shown) and their box, and the caption block's box.
  const box = (r) => ({ l: r.left, t: r.top, r: r.right, b: r.bottom });
  const labRead = () => {
    const names = document.querySelectorAll('.lbl-name');
    if (!names.length) return { on: [], cap: null };
    const layer = names[0].parentElement.parentElement;
    const out = [];
    if (layer.style.visibility !== 'hidden' && layer.style.opacity !== '0') {
      for (const n of names) {
        const el = n.parentElement;
        if (el.style.display === 'none') continue;
        const g = el.querySelector('.lbl-gloss');
        const gOn = g && g.style.display !== 'none';
        out.push({ name: n.textContent, gloss: gOn ? g.textContent : null, box: box(el.getBoundingClientRect()) });
      }
    }
    const cap = document.querySelector('[data-mg-overture-caption]');
    return { on: out, cap: cap ? box(cap.getBoundingClientRect()) : null, vw: innerWidth, vh: innerHeight };
  };
  let subscribed = false;
  const tick = (ts) => {
    const st = window._store, sc = window.__scene;
    if (st && sc && sc.camera && sc.controls) {
      const s = st.getState();
      if (!subscribed) {
        subscribed = true;
        if (s.introStarted) window.__introAt = performance.now();
        if (s.overtureDone) window.__doneAt = performance.now();
        st.subscribe((n) => {
          if (n.introStarted && window.__introAt == null) window.__introAt = performance.now();
          if (n.overtureDone && window.__doneAt == null) window.__doneAt = performance.now();
        });
      }
      const o = window.__overture ? window.__overture.state() : null;
      const a = window.__assembly ? window.__assembly.state() : null;
      const c = sc.camera, ct = sc.controls;
      const fr = {
        w: performance.now(),
        ts,
        title: !!document.querySelector('[data-title-root]'),
        skip: !!document.querySelector('[data-mg-skip]'),
        is: s.introStarted, ip: s.introPhase, fs: s.filmStarted, fsa: s.filmStartedAt,
        act: s.overtureActive, done: s.overtureDone, beat: s.overtureBeat, tm: s.tmPhase,
        ft: o ? o.clock : null, kind: o ? o.kind : null, held: o ? o.t : null,
        pos: c ? [c.position.x, c.position.y, c.position.z] : null,
        tgt: ct ? [ct.target.x, ct.target.y, ct.target.z] : null,
        en: ct ? ct.enabled : null,
        dip: sc.filmDip ? sc.filmDip.a : null,
        asm: a ? { active: a.active, inFlight: a.inFlight, landed: a.landed } : null,
        bloom: sc.postfx ? !!sc.postfx.bloomOn : null,
        cap: capRead(),
        lab: s.overtureActive ? labRead() : null,
      };
      rec.push(fr);
      if (opts.marker) {
        // A frame marker the screencast can read: the index of this entry,
        // 4 bits per channel, in a corner box drawn with this frame.
        let m = document.getElementById('vf-marker');
        if (!m && document.body) {
          m = document.createElement('div'); m.id = 'vf-marker';
          m.style.cssText = 'position:fixed;left:0;bottom:0;width:12px;height:12px;z-index:2147483647;pointer-events:none';
          document.body.appendChild(m);
        }
        const k = rec.length - 1;
        if (m) m.style.background = `rgb(${(k & 15) * 16 + 8},${((k >> 4) & 15) * 16 + 8},${((k >> 8) & 15) * 16 + 8})`;
      }
      if (opts.skipAt != null && window.__skipAtW == null && o && o.clock != null && o.kind === 'normal' && s.filmStarted && o.clock >= opts.skipAt) {
        window.__skipAtW = performance.now();
        fr.skipped = true;
        s.skipOverture();
      }
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

async function openPage({ seen = false, throwStorage = false, reduced = false, query = null, skipAt = null, marker = false, view = VIEW, browser = null } = {}) {
  const own = !browser;
  const b = browser || await puppeteer.launch({
    executablePath: CHROME, headless: 'new',
    args: [`--window-size=${view.width},${view.height}`, '--use-gl=angle'],
  });
  const page = own ? (await b.pages())[0] : await b.newPage();
  const errors = [];
  const consoleErrors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });
  await page.setViewport(view);
  if (reduced) await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
  await page.evaluateOnNewDocument(RECORDER, { seen, seenKey: SEEN_KEY, throwStorage, skipAt, marker });
  // The film: behind ?opening=film since the opening story became the default.
  const u = new URL(withFilm(BASE));
  if (query) for (const [k, v] of new URLSearchParams(query)) u.searchParams.set(k, v);
  await page.goto(u.href, { waitUntil: 'networkidle2', timeout: 60000 });
  await page.waitForFunction('window._store !== undefined && window.__scene && window.__scene.camera', { timeout: 30000 });
  return { browser: b, page, errors, consoleErrors, close: () => (own ? b.close() : page.close()) };
}

const getRec = (page) => page.evaluate(() => window.__rec);
const stamps = (page) => page.evaluate(() => ({ downs: window.__downs || [], introAt: window.__introAt ?? null, doneAt: window.__doneAt ?? null, skipAtW: window.__skipAtW ?? null, titleSeen: window.__titleSeen, lsThrows: window.__lsThrows ?? null }));
const camDistOf = (page) => page.evaluate(() => window.__scene.controls.maxDistance / 4);
const waitDone = (page, ms = 60000) => page.waitForFunction('window._store.getState().overtureDone', { timeout: ms, polling: 50 });
const waitClock = (page, t, ms = 60000) => page.waitForFunction((t) => { const o = window.__overture && window.__overture.state(); return o && o.kind === 'normal' && o.clock != null && o.clock >= t; }, { timeout: ms, polling: 16 }, t);
// Clicks the title with a real mouse click; returns the capture-phase
// pointerdown stamp of that click (the real click, before any app handler).
async function clickTitle(page) {
  await page.waitForSelector('[data-title-root]', { timeout: 30000 });
  const n0 = await page.evaluate(() => window.__downs.length);
  await page.click('[data-title-root]');
  return page.evaluate((n0) => window.__downs[n0] ?? null, n0);
}
async function loadFonts(page) {
  await page.evaluate(async () => {
    const t0 = performance.now();
    while (performance.now() - t0 < 10000) {
      const l = document.querySelector('link[href*="IBM+Plex+Mono"]');
      if (!l || l.media !== 'print') break;
      await new Promise((r) => setTimeout(r, 50));
    }
    await Promise.all([400, 500, 600, 700].map((w) => document.fonts.load(`${w} 16px "IBM Plex Mono"`)));
    await document.fonts.ready;
  });
}

// ── Caption analysis ──
// On-screen text and the film's strings are compared with U+00A0 (the
// no-break space that joins a number and its unit word) read as a space.
const nb = (t) => (t == null ? t : String(t).replace(/\u00a0/g, ' '));
function classify(cap0) {
  if (!cap0 || !cap0.vis || !cap0.items.length) return { state: null };
  const cap = { ...cap0, items: cap0.items.map(nb) };
  const data = cap.items.filter((t) => t === S.DATA).length;
  const lines = cap.items.filter((t) => t !== S.DATA);
  const extra = data + (cap.odo ? 1 : 0);
  const eq = (a) => a.length === lines.length && a.every((t, i) => t === lines[i]);
  let state = 'unknown';
  if (eq([S.ATT]) && data === 1 && !cap.odo) state = 'attention';
  else if (eq([S.DIES]) && !data && !cap.odo) state = 'dies';
  else if (S.HERO && eq([S.DIES, S.HERO]) && cap.odo && !data) state = 'hero';
  else if (S.EVERY && eq([S.HERO, S.EVERY]) && cap.odo && !data) state = 'every';
  else if (eq([S.EXPLORE]) && !data && !cap.odo) state = 'explore';
  return { state, lines, data, extra, text: cap.items.join(' | ') + (cap.odo ? ' | [counter]' : '') };
}

// Samples every `step` ms from t0 to t1 (page clock): the latest frame at or
// before each sample time.
function resample(rec, t0, t1, step) {
  const out = []; let j = 0;
  for (let t = t0; t <= t1; t += step) {
    while (j + 1 < rec.length && rec[j + 1].w <= t) j++;
    if (rec[j].w <= t) out.push({ t, fr: rec[j] });
  }
  return out;
}

function captionReport(rec, t0, t1) {
  const samples = resample(rec, t0, t1, 100);
  const seq = []; const bad = []; let over = null; let lastDies = null, firstEvery = null;
  for (const { t, fr } of samples) {
    const c = classify(fr.cap);
    if (c.state === null) continue;
    if (c.state === 'unknown') { if (bad.length < 3) bad.push(`${f((t - t0) / 1000, 1)} s: ${c.text}`); continue; }
    if (c.lines.length > 2 || c.extra > 1) over = over || `${f((t - t0) / 1000, 1)} s: ${c.text}`;
    if (seq[seq.length - 1] !== c.state) seq.push(c.state);
    if (c.lines.includes(S.DIES)) lastDies = t;
    if (c.state === 'every' && firstEvery == null) firstEvery = t;
  }
  return { seq, bad, over, diesAfterEvery: firstEvery != null && lastDies != null ? (lastDies - firstEvery) / 1000 : null };
}
function captionCheck(name, rep) {
  const okSeq = rep.seq.join(',') === EXPECT_SEQ.join(',');
  const okDies = rep.diesAfterEvery == null ? !S.EVERY : rep.diesAfterEvery <= 0.5;
  return check(name, okSeq && !rep.bad.length && !rep.over && okDies,
    `sequence ${rep.seq.join(' > ') || '(none)'}${okSeq ? '' : ` (expected ${EXPECT_SEQ.join(' > ')})`}`
    + `${rep.bad.length ? `; unexpected text: ${rep.bad.join(' || ')}` : ''}${rep.over ? `; too many lines: ${rep.over}` : ''}`
    + `; "dies" last seen ${rep.diesAfterEvery == null ? 'n/a' : f(rep.diesAfterEvery, 2) + ' s'} after "every" arrived`);
}

// ── Camera helpers ──
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const DEG = 180 / Math.PI;
function restSeat(fr, camDist) {
  const rel = sub(fr.pos, fr.tgt);
  const dist = len(rel);
  const el = Math.asin(rel[1] / dist) * DEG;
  const tgt = len(fr.tgt);
  const ok = Math.abs(dist - camDist * REST.m) <= 0.02 * camDist * REST.m && Math.abs(el - REST.el) <= 1.5 && tgt <= 1 && fr.en === true;
  return { ok, text: `distance ${f(dist, 1)} (rest ${f(camDist * REST.m, 1)}), elevation ${f(el, 2)} deg (rest ${REST.el}), orbit centre ${f(tgt, 3)} from the origin, controls ${fr.en ? 'on' : 'off'}` };
}

// The film's hero (FILM_HERO_ID), and with 'all' every node, projected into
// CSS px, from the node frame (the radius drawn this frame) and the live camera.
async function project(page, which = 'hero') {
  return page.evaluate((which, heroId) => {
    const st = window._store.getState(); const sc = window.__scene; const cam = sc.camera; const nf = sc.nodeFrame;
    const rc = sc.canvasElement.getBoundingClientRect();
    const V = cam.position.constructor;
    const tan = Math.tan((cam.fov * Math.PI) / 360);
    const one = (i) => {
      const x = nf.data[i * 4], y = nf.data[i * 4 + 1], z = nf.data[i * 4 + 2], r = nf.data[i * 4 + 3];
      const v = new V(x, y, z);
      const d = v.distanceTo(cam.position);
      const view = v.clone().applyMatrix4(cam.matrixWorldInverse);
      const p = v.clone().project(cam);
      const frac = r < d ? Math.tan(Math.asin(r / d)) / tan : Infinity;
      return { i, sx: rc.left + (p.x * 0.5 + 0.5) * rc.width, sy: rc.top + (-p.y * 0.5 + 0.5) * rc.height, R: (frac * rc.height) / 2, frac, depth: -view.z, d, r };
    };
    const hi = st.idMap[heroId];
    if (which === 'hero') return { hero: one(hi), W: window.innerWidth, H: window.innerHeight };
    const all = [];
    for (let i = 0; i < st.diseases.length; i++) all.push(one(i));
    return { hero: one(hi), all, W: window.innerWidth, H: window.innerHeight };
  }, which, FILM_HERO_ID);
}

// Hide every DOM element that is not the canvas or one of its ancestors.
const HIDE_DOM = () => {
  const cv = window.__scene.canvasElement;
  for (const el of document.body.querySelectorAll('*')) {
    if (el === cv || el.contains(cv) || cv.contains(el)) continue;
    el.dataset.vfHidden = el.style.visibility || '-';
    el.style.visibility = 'hidden';
  }
};
const SHOW_DOM = () => {
  for (const el of document.querySelectorAll('[data-vf-hidden]')) {
    el.style.visibility = el.dataset.vfHidden === '-' ? '' : el.dataset.vfHidden;
    delete el.dataset.vfHidden;
  }
};

// Sepsis's disc measured in the screenshot, relative to the frame: along the
// row and the column through its projected centre, the silhouette is where
// the brightness (largest channel, smoothed over a few pixels) falls most
// steeply, searched from 0.6 to 1.4 of the projected radius. That finds the
// edge of a white-hot disc and of a dimmer lit sphere alike; the projected
// radius only bounds the search.
function measureDisc(img, scale, cx, cy, Rguess) {
  const X = Math.round(cx * scale), Y = Math.round(cy * scale);
  const R = Rguess * scale;
  const k = Math.max(2, Math.round(2 * scale));
  const val = (x, y) => (x < 0 || y < 0 || x >= img.width || y >= img.height ? 0 : Math.max(...px(img, x, y)));
  const edge = (dx, dy) => {
    const prof = [];
    const n = Math.ceil(1.4 * R) + 2 * k + 2;
    for (let r = 0; r <= n; r++) prof.push(val(X + dx * r, Y + dy * r));
    const sm = prof.map((_, r) => { let a = 0, c = 0; for (let j = r - 1; j <= r + 1; j++) if (j >= 0 && j < prof.length) { a += prof[j]; c++; } return a / c; });
    let best = { r: Math.round(R), drop: -Infinity };
    for (let r = Math.max(k, Math.floor(0.6 * R)); r <= Math.min(sm.length - 1 - k, Math.ceil(1.4 * R)); r++) {
      const drop = sm[r - k] - sm[r + k];
      if (drop > best.drop) best = { r, drop };
    }
    return best;
  };
  const up = edge(0, -1), down = edge(0, 1), left = edge(-1, 0), right = edge(1, 0);
  return { drop: Math.min(up.drop, down.drop, left.drop, right.drop), top: (Y - up.r) / scale, bottom: (Y + down.r) / scale, left: (X - left.r) / scale, right: (X + right.r) / scale };
}

// ── Runs (each opens its own browser, so every first visit is a fresh one) ──
const runs = {};

// A first visit watched to the end: title, length, captions, still, no-tour,
// and the first half of `seen` (the reload afterwards).
async function runFull() {
  const s = await openPage();
  try {
    const { page } = s;
    await loadFonts(page);
    await page.waitForFunction('window._store.getState().introPhase >= 5', { timeout: 40000, polling: 16 });
    const landedAt = await page.evaluate(() => performance.now());
    const ASM = await page.evaluate(async () => { const m = await import('/src/utils/assembly.js'); return { total: m.ASM.total }; });
    const heroWords = await page.evaluate(async (heroId) => {
      const m = await import('/src/content/plainWords.js');
      const s = window._store.getState();
      const d = s.diseases[s.idMap[heroId]];
      return { name: m.plainName(d), gloss: m.glossOf(d) };
    }, FILM_HERO_ID);
    await wait(6500);
    const clickW = await clickTitle(page);
    await waitDone(page, 60000);
    await wait(8200);
    const rec = await getRec(page);
    const st = await stamps(page);
    const camDist = await camDistOf(page);
    let reload = null;
    if (want('seen')) {
      await page.reload({ waitUntil: 'networkidle2', timeout: 60000 });
      await page.waitForFunction('window._store !== undefined && window.__rec && window.__rec.length > 0', { timeout: 30000 });
      await wait(2000);
      const r2 = await getRec(page);
      reload = { first: r2[0], st: await stamps(page), titleNow: r2.some((x) => x.title) };
    }
    return { rec, st, camDist, ASM, landedAt, clickW, errors: s.errors, reload, heroWords };
  } finally { await s.close(); }
}

async function runClickMid() {
  const s = await openPage();
  try {
    const { page } = s;
    await page.waitForFunction('window.__introAt != null', { timeout: 30000, polling: 16 });
    await page.waitForFunction(() => performance.now() - window.__introAt >= 2000, { timeout: 10000, polling: 8 });
    const clickW = await clickTitle(page);
    await waitDone(page, 60000);
    await wait(500);
    const st = await stamps(page);
    return { rec: await getRec(page), st, clickW, errors: s.errors };
  } finally { await s.close(); }
}

async function runDouble() {
  const s = await openPage();
  try {
    const { page } = s;
    await page.waitForFunction('window._store.getState().introPhase >= 5', { timeout: 40000, polling: 16 });
    await wait(1000);
    const box = await (await page.$('[data-title-root]')).boundingBox();
    const x = box.x + box.width / 2, y = box.y + box.height / 2;
    await page.mouse.click(x, y);
    await wait(150);
    await page.mouse.click(x, y);
    await waitDone(page, 60000);
    await wait(300);
    return { rec: await getRec(page), st: await stamps(page), errors: s.errors };
  } finally { await s.close(); }
}

// Held frames: 10.9, 12.0 and 15.0 (seat and alone).
async function runHeld() {
  const s = await openPage();
  try {
    const { page } = s;
    await loadFonts(page);
    await page.waitForFunction('window.__overture !== undefined', { timeout: 30000 });
    const out = {};
    for (const t of [10.9, 12.0, 15.0]) {
      await page.evaluate((t) => window.__overture.seek(t), t);
      await wait(1500);
      const held = await page.evaluate(() => window.__overture.state().t);
      const geo = await project(page, 'all');
      const capRect = await page.evaluate(() => {
        const cap = document.querySelector('[data-mg-overture-caption]');
        if (!cap || cap.style.opacity === '0') return null;
        const r = cap.getBoundingClientRect();
        return { l: r.left, t: r.top, r: r.right, b: r.bottom };
      });
      const drawn = await page.screenshot({ type: 'png' });
      writeFileSync(`${OUT}/${DEV}-held-${t}.png`, drawn);
      await page.evaluate(HIDE_DOM);
      await wait(150);
      const bare = await page.screenshot({ type: 'png' });
      await page.evaluate(SHOW_DOM);
      const bloom = await page.evaluate(() => (window.__scene.postfx ? window.__scene.postfx.bloomOn : null));
      const pulses = await page.evaluate(() => window.__overture.state().pulses);
      out[t] = { held, geo, capRect, drawn: decodePng(drawn), bare: decodePng(bare), bloom, pulses };
    }
    return out;
  } finally { await s.close(); }
}

// Playback with a screencast from 13.0 to 20.3 (pulse).
async function runPulse() {
  const s = await openPage({ marker: true });
  try {
    const { page } = s;
    await page.waitForFunction('window._store.getState().introPhase >= 5', { timeout: 40000, polling: 16 });
    await clickTitle(page);
    await waitClock(page, 12.6);
    const geo = await project(page);
    const origin = await page.evaluate(() => performance.timeOrigin);
    const cdp = await page.createCDPSession();
    const frames = [];
    cdp.on('Page.screencastFrame', (e) => {
      frames.push({ ts: e.metadata.timestamp, data: e.data });
      cdp.send('Page.screencastFrameAck', { sessionId: e.sessionId }).catch(() => {});
    });
    const maxWidth = Math.min(VIEW.width, 720);
    await cdp.send('Page.startScreencast', { format: 'png', maxWidth, maxHeight: Math.round((maxWidth * VIEW.height) / VIEW.width) + 4, everyNthFrame: 1 });
    await waitClock(page, 20.3);
    await cdp.send('Page.stopScreencast');
    const pulses = await page.evaluate(() => window.__overture.state().pulses);
    const rec = await getRec(page);
    return { geo, origin, frames, pulses, rec, errors: s.errors };
  } finally { await s.close(); }
}

async function runSkip(at) {
  const s = await openPage({ skipAt: at });
  try {
    const { page } = s;
    await page.waitForFunction('window._store.getState().introPhase >= 5', { timeout: 40000, polling: 16 });
    await wait(500);
    await clickTitle(page);
    await waitDone(page, 60000);
    await wait(1500);
    return { rec: await getRec(page), st: await stamps(page), camDist: await camDistOf(page), errors: s.errors };
  } finally { await s.close(); }
}

async function runReduced() {
  const s = await openPage({ reduced: true });
  try {
    const { page } = s;
    await waitDone(page, 60000);
    await wait(500);
    return { rec: await getRec(page), st: await stamps(page), errors: s.errors };
  } finally { await s.close(); }
}

async function runReturning() {
  const out = {};
  const s = await openPage({ seen: true });
  try {
    const { page } = s;
    await wait(2000);
    out.rec = await getRec(page);
    out.st = await stamps(page);
    out.camDist = await camDistOf(page);
    out.errors = s.errors;
    if (want('replay') && !MOBILE) {
      const before = page.url();
      const btn = await page.$('button.legend-replay');
      const vis = btn ? await btn.evaluate((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).display !== 'none'; }) : false;
      out.replay = { found: !!btn, visible: vis, before };
      if (btn && vis) {
        await Promise.all([page.waitForNavigation({ waitUntil: 'networkidle2', timeout: 60000 }), btn.click()]);
        out.replay.after = page.url();
        out.replay.title = await page.waitForSelector('[data-title-root]', { timeout: 15000 }).then(() => true, () => false);
      }
    }
  } finally { await s.close(); }
  if (want('returning')) {
    // The seen mark with ?film=1: the title is back.
    const s2 = await openPage({ seen: true, query: 'film=1' });
    try {
      out.film1Title = await s2.page.waitForSelector('[data-title-root]', { timeout: 15000 }).then(() => true, () => false);
    } finally { await s2.close(); }
    // A localStorage that throws on every access.
    const s3 = await openPage({ throwStorage: true });
    try {
      const { page } = s3;
      const st0 = await stamps(page);
      const title = await page.waitForSelector('[data-title-root]', { timeout: 15000 }).then(() => true, () => false);
      let started = false, caption = false, done = false;
      if (title) {
        await page.waitForFunction('window._store.getState().introPhase >= 5', { timeout: 40000, polling: 16 }).catch(() => {});
        await page.click('[data-title-root]');
        started = await page.evaluate(() => window._store.getState().filmStarted);
        caption = await page.waitForFunction(() => { const c = document.querySelector('[data-mg-overture-caption]'); return c && c.style.opacity !== '0'; }, { timeout: 4000, polling: 50 }).then(() => true, () => false);
        // The skip is ignored for SKIP_GRACE_MS after the click; ask after 1 s.
        await page.waitForFunction(() => performance.now() - window._store.getState().filmStartedAt >= 1000, { timeout: 5000, polling: 20 });
        await page.evaluate(() => window._store.getState().skipOverture());
        done = await waitDone(page, 15000).then(() => true, () => false);
        await wait(500);
      }
      out.throwing = { lsThrows: st0.lsThrows, title, started, caption, done, errors: [...s3.errors], consoleErrors: [...s3.consoleErrors] };
    } finally { await s3.close(); }
  }
  return out;
}

async function runSeenTitle() {
  const s = await openPage();
  try {
    const { page } = s;
    await page.waitForSelector('[data-title-root]', { timeout: 30000 });
    await wait(3000);
    await page.reload({ waitUntil: 'networkidle2', timeout: 60000 });
    const title = await page.waitForSelector('[data-title-root]', { timeout: 15000 }).then(() => true, () => false);
    const done = await page.evaluate(() => window._store.getState().overtureDone);
    return { title, done };
  } finally { await s.close(); }
}

async function runResize() {
  const s = await openPage({ view: { width: 1440, height: 900, deviceScaleFactor: 2 } });
  try {
    const { page } = s;
    await page.waitForFunction('window._store.getState().introPhase >= 5', { timeout: 40000, polling: 16 });
    await clickTitle(page);
    await waitClock(page, 3.0);
    await page.setViewport({ width: 600, height: 900, deviceScaleFactor: 2 });
    await waitClock(page, 12.0);
    const geo = await project(page);
    writeFileSync(`${OUT}/resize-12.png`, await page.screenshot({ type: 'png' }));
    return { geo };
  } finally { await s.close(); }
}

async function get(name, fn) { if (!runs[name]) runs[name] = await fn(); return runs[name]; }

// ── Checks ──
console.log(`verify-film (${DEV}) on ${BASE}`);
console.log(`  film strings (filmCaptions source + data): ${[S.ATT, S.DATA, S.DIES, S.HERO, S.EVERY, S.EXPLORE].map((x) => JSON.stringify(x)).join(' / ')}`);
const filmFrames = (rec, fromW) => rec.filter((x) => x.w >= fromW);

// The hero's name beside its sphere (plan 6): nothing named before the hero
// cue or from beat 3; between, the hero's name and description, alone, clear
// of the caption block and inside the frame.
function namesCheck(rec, hero) {
  const film = rec.filter((x) => x.act && x.kind === 'normal' && x.ft != null && x.lab);
  const early = film.filter((x) => x.ft < FILM.HERO - 0.05 && x.lab.on.length);
  // The layer reads sceneRefs.storyLabels in its own frame loop, so on the
  // frame the beat 3 cue fires this recorder (whose loop may run first) can
  // still see the names: one such frame is allowed, no more.
  const lateAll = film.filter((x) => (x.beat === 3 || x.ft >= FILM.B3 + 0.1) && x.lab.on.length);
  const firstB3 = film.findIndex((x) => x.beat === 3 || x.ft >= FILM.B3);
  const late = lateAll.filter((x) => film.indexOf(x) > firstB3);
  const mid = film.filter((x) => x.ft >= FILM.HERO + 0.5 && x.ft <= FILM.B3 - 0.1 && x.beat !== 3);
  const touch = (a, b) => a.l < b.r && b.l < a.r && a.t < b.b && b.t < a.b;
  let missing = 0, wrong = 0, others = 0, onCap = 0, outside = 0, first = null;
  for (const x of mid) {
    const on = x.lab.on;
    const h = on.find((o) => o.name === hero.name);
    if (!h) { missing++; continue; }
    if (h.gloss !== hero.gloss) wrong++;
    if (on.length > 1) others++;
    if (x.lab.cap && touch(h.box, x.lab.cap)) onCap++;
    if (h.box.l < 0 || h.box.t < 0 || h.box.r > x.lab.vw || h.box.b > x.lab.vh) outside++;
    if (!first) first = { ft: x.ft, box: h.box, cap: x.lab.cap };
  }
  const ok = mid.length > 30 && !early.length && !late.length && !missing && !wrong && !others && !onCap && !outside;
  const bx = (b) => (b ? `${f(b.l, 0)},${f(b.t, 0)} to ${f(b.r, 0)},${f(b.b, 0)}` : 'none');
  return check('names', ok,
    `${mid.length} frames from the hero cue to beat 3: "${hero.name}" with "${hero.gloss}" missing in ${missing}, wrong description in ${wrong}, with another name in ${others}, touching the caption in ${onCap}, outside the frame in ${outside}`
    + `; named before the hero cue in ${early.length} frames${early.length ? ` (first at ${f(early[0].ft, 2)} s: ${early[0].lab.on.map((o) => o.name).join(', ')})` : ''}`
    + `; named from beat 3 in ${late.length} frames after the first (${lateAll.length - late.length} on the cue's own frame)${late.length ? ` (first at ${f(late[0].ft, 2)} s)` : ''}`
    + (first ? `; at ${f(first.ft, 2)} s the label box ${bx(first.box)}, caption ${bx(first.cap)}` : ''));
}

async function checkGroupFull() {
  if (!['title', 'length', 'captions', 'still', 'no-tour', 'seen', 'names'].some(want)) return;
  console.log('run: first visit, watched to the end');
  let R;
  try { R = await get('full', runFull); } catch (e) { for (const n of ['title', 'length', 'captions', 'still', 'no-tour', 'seen', 'names'].filter(want)) check(n === 'seen' ? 'seen (watched, then reload)' : n, false, `run failed: ${e.message}`); return; }
  const { rec, st, camDist, ASM, landedAt, clickW } = R;
  if (want('names')) namesCheck(rec, R.heroWords);
  if (want('title')) {
    const introAt = st.introAt;
    const pre = rec.filter((x) => x.w < clickW);
    const landFr = rec.find((x) => x.w >= introAt + (ASM.total + 0.5) * 1000);
    const landed = landFr && (landFr.ip >= 5 || (landFr.asm && landFr.asm.inFlight === 0 && landFr.asm.landed === N));
    const ip5 = rec.find((x) => x.ip >= 5);
    const beat0 = pre.every((x) => x.beat === 0);
    const noPill = pre.every((x) => !x.skip);
    const titleUp = pre.filter((x) => x.w >= ip5.w).every((x) => x.title);
    const end = rec.find((x) => x.w >= ip5.w);
    const az = (x) => Math.atan2(x.pos[0] - x.tgt[0], x.pos[2] - x.tgt[2]) * DEG;
    const az0 = az(end);
    let maxDev = 0, moved = 0;
    for (const x of rec) {
      if (x.w < ip5.w || x.w > ip5.w + 6000) continue;
      let d = az(x) - az0; if (d > 180) d -= 360; if (d < -180) d += 360;
      maxDev = Math.max(maxDev, Math.abs(d));
      moved = Math.max(moved, len(sub(x.pos, end.pos)));
    }
    check('title', introAt != null && introAt <= 4000 && landed && beat0 && noPill && titleUp && maxDev <= 8.5 && moved > 0.5,
      `fly-in began ${f(introAt / 1000, 2)} s after load (max 4); ${ASM.total + 0.5} s later ${landed ? 'all landed' : `not all landed (phase ${landFr && landFr.ip}, asm ${JSON.stringify(landFr && landFr.asm)})`}; phase 5 at ${f((ip5.w - introAt) / 1000, 2)} s; beat ${beat0 ? 'stayed 0' : 'left 0'}; skip pill ${noPill ? 'never shown' : 'SHOWN'}; title ${titleUp ? 'up throughout' : 'NOT up throughout'}; azimuth over 6 s within ${f(maxDev, 2)} deg of the end seat (max 8.5), camera moved up to ${f(moved, 1)} units`);
  }
  if (want('length')) {
    // Timed from the real click (pointerdown, capture phase); the gap to the
    // app's own stamp (filmStartedAt) must stay under 0.1 s.
    const wall = (st.doneAt - clickW) / 1000;
    const fsa = (rec.find((x) => x.fs) || {}).fsa;
    const gap = fsa != null && clickW != null ? (fsa - clickW) / 1000 : NaN;
    const compressed = rec.some((x) => x.kind === 'compressed');
    check('length', clickW != null && Math.abs(wall - FILM.END) <= 0.4 && wall <= FILM.END + 0.4 && !compressed && gap >= 0 && gap <= 0.1,
      `real click to overtureDone ${f(wall)} s (FILM.END ${FILM.END} within 0.4); real click to filmStartedAt ${f(gap * 1000, 1)} ms (max 100)${compressed ? '; the compressed path ran' : ''}`);
    // The film is meant to end at or just before FILM.END from the real click:
    // over it is a warning, over FILM.END + 0.05 a failure.
    if (wall <= FILM.END) check('length-cap', true, `real click to overtureDone ${f(wall)} s, at or under FILM.END ${FILM.END}`);
    else if (wall <= FILM.END + 0.05) console.log(`  WARN  length-cap  real click to overtureDone ${f(wall)} s, over FILM.END ${FILM.END} by ${f((wall - FILM.END) * 1000, 0)} ms (fails above ${FILM.END + 0.05})`);
    else check('length-cap', false, `real click to overtureDone ${f(wall)} s, over FILM.END + 0.05 (${f(FILM.END + 0.05, 2)})`);
  }
  if (want('captions')) captionCheck('captions', captionReport(rec, clickW, st.doneAt));
  if (want('still')) {
    let maxP = 0, maxT = 0, n = 0, worst = null;
    for (let i = 1; i < rec.length; i++) {
      const a = rec[i - 1], b = rec[i];
      if (a.kind !== 'normal' || b.kind !== 'normal' || a.ft == null || b.ft == null || a.done || b.done) continue;
      if (a.ft < FILM.TRAVEL1 || b.ft > FILM.B3) continue;
      const dp = len(sub(a.pos, b.pos)), dt = len(sub(a.tgt, b.tgt));
      n++;
      if (dp > maxP || dt > maxT) worst = b.ft;
      maxP = Math.max(maxP, dp); maxT = Math.max(maxT, dt);
    }
    check('still', n > 100 && maxP === 0 && maxT === 0,
      `${n} frame pairs from ${FILM.TRAVEL1} to ${FILM.B3}: largest camera step ${maxP}, largest orbit-centre step ${maxT}${worst != null && (maxP || maxT) ? ` (at film ${f(worst)})` : ''}`);
  }
  if (want('no-tour')) {
    const after = rec.filter((x) => x.w >= st.doneAt && x.w <= st.doneAt + 8000);
    const span = after.length ? (after[after.length - 1].w - after[0].w) / 1000 : 0;
    const bad = after.filter((x) => x.tm !== 'idle');
    check('no-tour', span >= 7.9 && !bad.length, `${after.length} frames over ${f(span, 2)} s after overtureDone; tmPhase ${bad.length ? `left idle (${bad[0].tm})` : 'idle throughout'}`);
  }
  if (want('seen') && R.reload) {
    const r = R.reload;
    check('seen (watched, then reload)', !!r.first && r.first.done === true && !r.st.titleSeen && !r.titleNow,
      `first frame overtureDone ${r.first && r.first.done}; title element ${r.st.titleSeen ? 'APPEARED' : 'never appeared'} in 2 s`);
  }
  if (R.errors.length) console.log(`    page errors (full run): ${R.errors.join(' | ')}`);
}

async function checkClickMid() {
  if (!want('click-mid-flight')) return;
  console.log('run: click 2.0 s into the fly-in');
  let R;
  try { R = await get('mid', runClickMid); } catch (e) { check('click-mid-flight', false, `run failed: ${e.message}`); return; }
  const { rec, st, clickW } = R;
  writeFileSync(`${OUT}/${DEV}-click-mid-flight.json`, JSON.stringify({ clickW, st, rec: rec.filter((x) => x.w >= clickW - 1000 && x.w <= clickW + 1500) }));
  const at = rec.find((x) => x.w >= clickW + 600);
  const inflight = at && at.asm && at.asm.active ? at.asm.inFlight : 0;
  const clickAge = (clickW - st.introAt) / 1000;
  const rep = captionReport(rec, clickW, st.doneAt);
  // Jump: camera speed per frame (the frame's step over its duration, from
  // the rAF timestamps, so one long frame cannot fake a jump). A frame jumps
  // when its speed is more than 2.0 times the frame before's AND the frame
  // after's AND the camera's steady speed over the following 0.5 s (median).
  // Limit 2.0: the jump the film had (fixed since) read 2.86 on a desktop and
  // 3.03 on a phone; the fixed film reads 1.06 and 1.35.
  // Frames from 0.3 s before the click to 0.6 s after; steps under 0.5 world
  // units are not candidates.
  const sp = [];
  for (let i = 1; i < rec.length; i++) {
    const a = rec[i - 1], b = rec[i];
    const dt = (b.ts - a.ts) / 1000;
    const step = len(sub(a.pos, b.pos));
    sp.push({ w: b.w, ts: b.ts, step, dt, v: dt > 0 ? step / dt : NaN, ft: b.ft });
  }
  const median = (a) => { const s2 = a.filter(Number.isFinite).sort((x, y) => x - y); return s2.length ? s2[Math.floor(s2.length / 2)] : NaN; };
  let worst = null;
  for (let i = 1; i + 1 < sp.length; i++) {
    const c = sp[i];
    if (c.w < clickW - 300 || c.w > clickW + 600 || c.step < 0.5 || !Number.isFinite(c.v)) continue;
    const steady = median(sp.filter((x) => x.ts > c.ts && x.ts <= c.ts + 500).map((x) => x.v));
    const ratio = Math.min(c.v / sp[i - 1].v, c.v / sp[i + 1].v, c.v / steady);
    if (!worst || ratio > worst.ratio) worst = { ratio, c, prev: sp[i - 1], next: sp[i + 1], steady };
  }
  const noJump = !!worst && worst.ratio <= 2.0;
  const jt = worst ? `worst frame +${f((worst.c.w - clickW) / 1000, 3)} s: ${f(worst.c.step, 1)} units in ${f(worst.c.dt * 1000, 1)} ms = ${f(worst.c.v, 0)} u/s against ${f(worst.prev.v, 0)} before (${f(worst.prev.step, 1)} in ${f(worst.prev.dt * 1000, 1)} ms), ${f(worst.next.v, 0)} after (${f(worst.next.step, 1)} in ${f(worst.next.dt * 1000, 1)} ms) and ${f(worst.steady, 0)} steady; ratio ${f(worst.ratio, 2)} (jump above 2.0)` : 'no frames';
  const okSeq = rep.seq.join(',') === EXPECT_SEQ.join(',') && !rep.bad.length && !rep.over;
  check('click-mid-flight', clickAge >= 1.9 && clickAge <= 2.3 && inflight === 0 && okSeq && noJump,
    `clicked ${f(clickAge, 2)} s into the fly-in; in flight 0.6 s later: ${inflight} (phase ${at && at.ip}); captions ${rep.seq.join(' > ')}${okSeq ? '' : ` (expected ${EXPECT_SEQ.join(' > ')}${rep.bad.length ? `; ${rep.bad.join(' || ')}` : ''})`}; ${jt}`);
}

async function checkDouble() {
  if (!want('double-click')) return;
  console.log('run: double click on the title');
  let R;
  try { R = await get('double', runDouble); } catch (e) { check('double-click', false, `run failed: ${e.message}`); return; }
  // From the first real click (pointerdown). The film must start once: one
  // filmStartedAt value through the whole run, filmStarted never falling back,
  // and the film clock never stepping back.
  const click1 = R.st.downs[R.st.downs.length - 2];
  const wall = (R.st.doneAt - click1) / 1000;
  const fsas = [...new Set(R.rec.filter((x) => x.fs).map((x) => x.fsa))];
  let starts = 0, back = 0;
  for (let i = 1; i < R.rec.length; i++) {
    const a = R.rec[i - 1], b = R.rec[i];
    if (!a.fs && b.fs) starts++;
    if (a.kind === 'normal' && b.kind === 'normal' && a.ft != null && b.ft != null && b.ft < a.ft - 1e-6) back++;
  }
  const compressed = R.rec.some((x) => x.kind === 'compressed');
  check('double-click', R.st.downs.length >= 2 && Math.abs(wall - FILM.END) <= 0.4 && !compressed && fsas.length === 1 && starts === 1 && back === 0,
    `clicks ${R.st.downs.length} (${R.st.downs.length >= 2 ? f(R.st.downs[R.st.downs.length - 1] - click1, 0) + ' ms apart' : ''}); first click to overtureDone ${f(wall)} s (FILM.END ${FILM.END} within 0.4); filmStartedAt values ${fsas.length} (first click + ${fsas.length ? f(fsas[0] - click1, 1) : 'n/a'} ms); film started ${starts} time(s); clock stepped back ${back} time(s); compressed path ${compressed ? 'RAN' : 'never ran'}`);
}

async function checkHeld() {
  if (!want('seat') && !want('alone')) return;
  console.log('run: held frames 10.9, 12.0, 15.0');
  let H;
  try { H = await get('held', runHeld); } catch (e) { for (const n of ['seat', 'alone'].filter(want)) check(n, false, `run failed: ${e.message}`); return; }
  const scale = VIEW.deviceScaleFactor;
  if (want('seat')) {
    for (const t of [12.0, 15.0]) {
      const h = H[t];
      const pulseNear = (h.pulses || []).some((p) => Math.abs(t - (p + 0.5)) < 0.05);
      const g = h.geo.hero;
      const m = measureDisc(h.bare, scale, g.sx, g.sy, g.R);
      const span = (m.bottom - m.top) / h.geo.H;
      const centreY = (m.top + m.bottom) / 2;
      const c = h.capRect;
      const overlap = c && !(c.r < m.left || c.l > m.right || c.b < m.top || c.t > m.bottom);
      check(`seat ${t}`, h.held === t && span >= HERO_BAND[0] && span <= HERO_BAND[1] && centreY < h.geo.H / 2 && !overlap && !pulseNear,
        `disc ${f(m.top, 1)} to ${f(m.bottom, 1)} px of ${h.geo.H}: ${f(span * 100, 1)} percent of the frame height (band ${HERO_BAND[0] * 100} to ${HERO_BAND[1] * 100}; projected ${f(g.frac * 100, 1)}); centre at ${f((centreY / h.geo.H) * 100, 1)} percent from the top; width ${f(m.right - m.left, 1)} px; caption box ${c ? `top ${f(c.t, 1)}` : 'none'}${overlap ? ' OVERLAPS the disc' : ', clear'}${pulseNear ? '; a pulse peak lands here' : ''}; weakest edge drop ${f(m.drop, 0)} of 255`);
    }
  }
  if (want('alone')) {
    // The controller's rule: for every other disc on screen, the change of
    // its mean colour from 10.9 to 15.0 against the change of the empty
    // ground just outside it (1.3 to 1.8 disc radii, leaving out pixels inside
    // any other disc or a caption box). Per channel the disc's change must be
    // at least min(0, ground change) - 2 and at most max(0, ground change) + 2:
    // a disc that ignited rises far more than its ground; one lit (or dimmed)
    // along with the ground around it moves with it.
    const A = H[10.9], B = H[15.0];
    const hero = B.geo.hero;
    const list = B.geo.all;
    const caps = [A.capRect, B.capRect].filter(Boolean);
    const groundMean = (img, p) => {
      const r0 = 1.3 * p.R * scale, r1 = 1.8 * p.R * scale, X = p.sx * scale, Y = p.sy * scale;
      const sum = [0, 0, 0]; let n = 0;
      for (let y = Math.max(0, Math.floor(Y - r1)); y <= Math.min(img.height - 1, Math.ceil(Y + r1)); y++) {
        for (let x = Math.max(0, Math.floor(X - r1)); x <= Math.min(img.width - 1, Math.ceil(X + r1)); x++) {
          const d2 = (x - X) ** 2 + (y - Y) ** 2;
          if (d2 < r0 * r0 || d2 > r1 * r1) continue;
          const cx = x / scale, cy = y / scale;
          if (list.some((q) => q.i !== p.i && q.depth > 0 && (cx - q.sx) ** 2 + (cy - q.sy) ** 2 <= q.R * q.R)) continue;
          if (caps.some((c) => cx >= c.l && cx <= c.r && cy >= c.t && cy <= c.b)) continue;
          const c = px(img, x, y); sum[0] += c[0]; sum[1] += c[1]; sum[2] += c[2]; n++;
        }
      }
      return n ? { mean: sum.map((v) => v / n), n } : null;
    };
    const rows = []; let bad = 0;
    for (const p of list) {
      if (p.i === hero.i || !(p.depth > 0) || p.R < 3) continue;
      if (p.sx - p.R < 0 || p.sy - p.R < 0 || p.sx + p.R > B.geo.W || p.sy + p.R > B.geo.H) continue;
      // Skip a disc covered in part by a nearer one (Sepsis included).
      if (list.some((q) => q.i !== p.i && q.depth > 0 && q.depth < p.depth && Math.hypot(q.sx - p.sx, q.sy - p.sy) < q.R + p.R * 0.6)) continue;
      const pa = A.geo.all[p.i];
      if (Math.hypot(pa.sx - p.sx, pa.sy - p.sy) > 0.5 || Math.abs(pa.R - p.R) > 0.5) continue; // moved between the frames: not comparable
      const ca = discMean(A.bare, scale, p.sx, p.sy, p.R), cb = discMean(B.bare, scale, p.sx, p.sy, p.R);
      const ga = groundMean(A.bare, p), gb = groundMean(B.bare, p);
      if (!ca || !cb || !ga || !gb || ga.n < 20) continue;
      const dd = [0, 1, 2].map((k) => cb.mean[k] - ca.mean[k]);
      const dg = [0, 1, 2].map((k) => gb.mean[k] - ga.mean[k]);
      const ok = dd.every((v, k) => v >= Math.min(0, dg[k]) - 2 && v <= Math.max(0, dg[k]) + 2);
      if (!ok) bad++;
      const name = DISEASES[p.i] ? DISEASES[p.i].id : String(p.i);
      rows.push(`${name} disc ${dd.map((v) => f(v, 1)).join('/')} ground ${dg.map((v) => f(v, 1)).join('/')}${ok ? '' : ' OVER'}`);
    }
    const bloomOk = MOBILE ? true : B.bloom === true;
    check('alone', !bad && bloomOk,
      `${rows.length} other discs measured${rows.length < 2 ? ' (fewer than 2: the seat keeps neighbours out of the frame; not a failure)' : ''}; change 10.9 to 15.0 per channel (R/G/B of 255): ${rows.join('; ') || 'none'}; bloom at 15.0 ${B.bloom === null ? 'n/a' : B.bloom ? 'on' : 'off'}${MOBILE ? ' (phone tier: no post-processing, not required)' : ''}`);
  }
}

async function checkPulse() {
  if (!want('pulse')) return;
  console.log('run: playback with a screencast, 13.0 to 20.3');
  let P;
  try { P = await get('pulse', runPulse); } catch (e) { check('pulse', false, `run failed: ${e.message}`); return; }
  // Each screencast frame carries the recorder's frame marker (bottom left),
  // so its film time is the clock of the frame it shows, not the time it was
  // captured (capture runs a few frames behind). The marker holds the index
  // modulo 4096; the capture time picks the nearest matching entry.
  const g = P.geo.hero;
  const series = []; let unread = 0;
  for (const fr of P.frames) {
    const img = decodePng(Buffer.from(fr.data, 'base64'));
    const sc = img.width / VIEW.width;
    const c = px(img, Math.round(6 * sc), img.height - 1 - Math.round(6 * sc));
    const q = c.map((v) => Math.round((v - 8) / 16));
    if (q.some((v, k) => v < 0 || v > 15 || Math.abs(c[k] - (v * 16 + 8)) > 3)) { unread++; continue; }
    const k = q[0] + (q[1] << 4) + (q[2] << 8);
    const wCap = fr.ts * 1000 - P.origin;
    let best = null;
    for (let i = k; i < P.rec.length; i += 4096) if (!best || Math.abs(P.rec[i].w - wCap) < Math.abs(best.w - wCap)) best = P.rec[i];
    if (!best || best.kind !== 'normal' || best.ft == null) continue;
    const m = discMean(img, sc, g.sx, g.sy, g.R, 0.95);
    if (!m) continue;
    series.push({ t: best.ft, L: luma(m.mean), lag: wCap - best.w });
  }
  series.sort((a, b) => a.t - b.t);
  // Every 50 ms, interpolated between the two samples around each time.
  const grid = [];
  for (let k = 0, j = 0; k <= Math.round((20.0 - 13.5) / 0.05); k++) {
    const t = Math.round((13.5 + k * 0.05) * 1000) / 1000;
    while (j + 1 < series.length && series[j + 1].t <= t) j++;
    const a = series[j], b = series[j + 1];
    if (!a || a.t > t) continue;
    grid.push({ t, L: b && b.t > a.t ? a.L + ((t - a.t) / (b.t - a.t)) * (b.L - a.L) : a.L });
  }
  const inWin = series.filter((x) => x.t >= 13.5 && x.t <= 20.0);
  const rate = inWin.length / 6.5;
  const Ls = grid.map((x) => x.L);
  const lo = Math.min(...Ls), hi = Math.max(...Ls);
  const prom = Math.max(1.0, 0.3 * (hi - lo));
  // A peak: the highest sample in its +-0.4 s window, rising by `prom` above
  // the lowest sample in the 1.0 s before it.
  const peaks = [];
  for (let i = 0; i < grid.length; i++) {
    const win = grid.filter((x) => Math.abs(x.t - grid[i].t) <= 0.4);
    if (grid[i].L < Math.max(...win.map((x) => x.L))) continue;
    if (peaks.length && grid[i].t - peaks[peaks.length - 1] < 0.4) continue;
    const pre = grid.filter((x) => x.t < grid[i].t && x.t >= grid[i].t - 1.0);
    if (!pre.length || grid[i].L - Math.min(...pre.map((x) => x.L)) < prom) continue;
    // The peak's time between samples: the vertex of the parabola through the
    // sample and its two neighbours.
    let tp = grid[i].t;
    if (i > 0 && i + 1 < grid.length) {
      const a = grid[i - 1].L, b = grid[i].L, c = grid[i + 1].L, den = a - 2 * b + c;
      if (den < 0) tp += Math.max(-0.5, Math.min(0.5, (0.5 * (a - c)) / den)) * 0.05;
    }
    peaks.push(tp);
  }
  // The envelope peaks PULSE.rise after each pulse (filmTimeline.js), so a
  // peak is expected at pulse time + PULSE.rise, within 0.25 s.
  const expect = (P.pulses || []).filter((p) => p >= 13.5 && p <= 20.0).map((p) => p + PULSE.rise);
  const matched = expect.map((p) => peaks.find((q) => Math.abs(q - p) <= 0.25));
  const offs = expect.map((p, i) => (matched[i] != null ? matched[i] - p : null));
  const fastEnough = rate >= 15;
  const ok = fastEnough && peaks.length === expect.length && matched.every((m) => m != null);
  writeFileSync(`${OUT}/${DEV}-pulse-series.json`, JSON.stringify({ series, grid, peaks, expect }));
  const lags = series.map((x) => x.lag).sort((a, b) => a - b);
  check('pulse', ok, `${fastEnough ? '' : 'SAMPLING TOO SLOW: '}${f(rate, 1)} samples a second (min 15); ${series.length} screencast frames (${unread} without a readable marker; capture ran ${f(lags[Math.floor(lags.length / 2)], 0)} ms behind the frame shown, median); disc luminance ${f(lo, 1)} to ${f(hi, 1)}; peaks at ${peaks.map((p) => f(p, 2)).join(', ') || 'none'}; expected (pulse + PULSE.rise ${PULSE.rise}) at ${expect.map((p) => f(p, 2)).join(', ') || 'none'}; offsets ${offs.map((o) => (o == null ? 'unmatched' : `${o >= 0 ? '+' : ''}${f(o, 3)}`)).join(', ')} s (bound 0.25)${ok ? '' : ` (matched ${matched.filter((m) => m != null).length} of ${expect.length})`}`);
}

async function checkSkip() {
  if (!want('skip')) return;
  const limit = FILM_SKIP.HOLD_END + FILM_SKIP.RELEASE + 0.5;
  for (const at of [2, 8, 12, 15, 21]) {
    console.log(`run: skip at ${at}`);
    let R;
    try { R = await runSkip(at); } catch (e) { check(`skip ${at}`, false, `run failed: ${e.message}`); continue; }
    const { rec, st, camDist } = R;
    if (st.skipAtW == null) { check(`skip ${at}`, false, 'the skip never fired'); continue; }
    const after = (st.doneAt - st.skipAtW) / 1000;
    const skipFr = rec.find((x) => x.skipped);
    if (at === 21) {
      check('skip 21', after <= 0.3, `skipped at film ${f(skipFr && skipFr.ft)}; overtureDone ${f(after)} s later (at once: 0.3 s or less)`);
      continue;
    }
    let heroS = 0;
    for (let i = 1; i < rec.length; i++) {
      const c = rec[i - 1].cap;
      if (c && c.vis && S.HERO && c.items.map(nb).includes(nb(S.HERO))) heroS += (rec[i].w - rec[i - 1].w) / 1000;
    }
    const endFr = rec.find((x) => x.w >= st.doneAt) || rec[rec.length - 1];
    const seat = restSeat(endFr, camDist);
    const compressed = rec.some((x) => x.kind === 'compressed');
    check(`skip ${at}`, heroS >= 2.3 && after <= limit && seat.ok,
      `skipped at film ${f(skipFr && skipFr.ft)}${compressed ? '' : ' (no compressed path)'}; hero line on screen ${f(heroS, 2)} s (min 2.3); overtureDone ${f(after)} s after the skip (max ${limit}); at the end: ${seat.text}`);
    if (R.errors.length) console.log(`    page errors: ${R.errors.join(' | ')}`);
  }
}

async function checkReduced() {
  if (!want('reduced')) return;
  console.log('run: reduced motion');
  let R;
  try { R = await get('reduced', runReduced); } catch (e) { check('reduced', false, `run failed: ${e.message}`); return; }
  const { rec, st } = R;
  const startFr = rec.find((x) => x.fs);
  const fsa = startFr ? startFr.fsa : null;
  const flyIn = rec.some((x) => x.asm && x.asm.active && x.asm.inFlight > 0);
  const film = rec.filter((x) => x.w <= st.doneAt);
  let positions = 1; const badMoves = [];
  for (let i = 1; i < film.length; i++) {
    const d = len(sub(film[i].pos, film[i - 1].pos)) + len(sub(film[i].tgt, film[i - 1].tgt));
    if (d > 1e-6) {
      positions++;
      if (!(film[i].dip > 0.9)) badMoves.push(`film ${f(film[i].ft, 2)} dip ${f(film[i].dip, 2)} step ${f(d, 2)}`);
    }
  }
  const wall = fsa != null ? (st.doneAt - fsa) / 1000 : NaN;
  const rep = captionReport(rec, fsa ?? 0, st.doneAt);
  const okSeq = rep.seq.join(',') === EXPECT_SEQ.join(',') && !rep.bad.length && !rep.over;
  check('reduced', !st.titleSeen && !flyIn && !badMoves.length && positions === 3 && okSeq && Math.abs(wall - FILM.END) <= 0.4,
    `title ${st.titleSeen ? 'APPEARED' : 'never'}; fly-in ${flyIn ? 'RAN' : 'none'}; camera positions ${positions} (expected 3)${badMoves.length ? `; moves outside the dip: ${badMoves.slice(0, 4).join(', ')}${badMoves.length > 4 ? ` and ${badMoves.length - 4} more` : ''}` : ', every move inside the dip'}; captions ${rep.seq.join(' > ')}${okSeq ? '' : ` (expected ${EXPECT_SEQ.join(' > ')}${rep.bad.length ? `; ${rep.bad.join(' || ')}` : ''})`}; film ${f(wall)} s (FILM.END ${FILM.END} within 0.4)`);
}

async function checkReturning() {
  if (!want('returning') && !(want('replay') && !MOBILE)) return;
  console.log('run: returning visitor');
  let R;
  try { R = await get('returning', runReturning); } catch (e) { for (const n of ['returning', 'replay'].filter(want)) check(n, false, `run failed: ${e.message}`); return; }
  if (want('returning')) {
    const first = R.rec[0];
    const last = R.rec[R.rec.length - 1];
    const seat = restSeat(last, R.camDist);
    check('returning (seen mark)', first.done === true && !R.st.titleSeen && seat.ok && !R.errors.length,
      `first frame overtureDone ${first.done}; title ${R.st.titleSeen ? 'APPEARED' : 'never'} over ${f((last.w - first.w) / 1000, 2)} s; ${seat.text}${R.errors.length ? `; page errors: ${R.errors.join(' | ')}` : ''}`);
    check('returning (?film=1)', R.film1Title === true, `title ${R.film1Title ? 'up' : 'NOT up'} with the seen mark and film=1`);
    const T = R.throwing;
    check('returning (throwing storage)', T.lsThrows === true && T.title && T.started && T.caption && T.done && !T.errors.length && !T.consoleErrors.length,
      `localStorage ${T.lsThrows ? 'throws' : 'DOES NOT throw (override failed)'}; title ${T.title ? 'up' : 'NOT up'}; click started the film ${T.started}; caption ${T.caption ? 'shown' : 'NOT shown'}; skip finished it ${T.done}; page errors ${T.errors.length ? T.errors.join(' | ') : 'none'}; console errors ${T.consoleErrors.length ? T.consoleErrors.join(' | ') : 'none'}`);
  }
  if (want('replay') && !MOBILE) {
    const r = R.replay;
    const film1 = r && r.after ? new URL(r.after).searchParams.get('film') === '1' : false;
    check('replay', !!r && r.found && r.visible && film1 && r.title === true,
      `button ${r && r.found ? (r.visible ? 'shown' : 'NOT shown') : 'NOT found'}; loaded ${r && r.after ? r.after : '(nothing)'}; title ${r && r.title ? 'up' : 'NOT up'}`);
  }
}

async function checkSeen() {
  if (!want('seen')) return;
  console.log('run: leave on the title, reload');
  let R;
  try { R = await runSeenTitle(); } catch (e) { check('seen (left on the title, reload)', false, `run failed: ${e.message}`); return; }
  check('seen (left on the title, reload)', R.title && !R.done, `title ${R.title ? 'up' : 'NOT up'} after the reload; overtureDone ${R.done}`);
}

async function checkResize() {
  if (!want('resize')) return;
  console.log('run: resize 1440x900 to 600x900 at film time 3');
  let R;
  try { R = await runResize(); } catch (e) { check('resize', false, `run failed: ${e.message}`); return; }
  const { hero: g, W, H } = R.geo;
  const inside = g.sx - g.R >= 0 && g.sy - g.R >= 0 && g.sx + g.R <= W && g.sy + g.R <= H && g.depth > 0;
  // The projected size is computed exactly (FOV_DEG); 1e-6 for float error.
  const inBand = g.frac >= HERO_BAND[0] - 1e-6 && g.frac <= HERO_BAND[1] + 1e-6;
  check('resize', inside && inBand,
    `frame ${W}x${H}; Sepsis centre (${f(g.sx, 1)}, ${f(g.sy, 1)}), radius ${f(g.R, 1)} px: ${inside ? 'wholly inside' : 'NOT wholly inside'}; height ${f(g.frac * 100, 2)} percent of the frame (band ${HERO_BAND[0] * 100} to ${HERO_BAND[1] * 100}, ${FOV_DEG} degree field); centre ${f((g.sy / H) * 100, 1)} percent from the top`);
}

const t0 = Date.now();
for (const fn of [checkGroupFull, checkClickMid, checkDouble, checkHeld, checkPulse, checkSkip, checkReduced, checkReturning, checkSeen, checkResize]) {
  try { await fn(); } catch (e) { check(`harness (${fn.name})`, false, e.stack || e.message); }
}
if (want('replay') && MOBILE) console.log('  (replay is a desktop check: the phone legend has no replay button)');
writeFileSync(`${OUT}/${DEV}-results.json`, JSON.stringify(results, null, 1));
// A selection that checked nothing (on a phone, --only replay) is a usage
// error, never a pass: the usage line, not a "0 of 0" summary.
if (!results.length) { console.error(`verify-film: no check ran\n${usage}`); process.exit(2); }
console.log(`${failures ? 'FAIL' : 'PASS'}: ${results.length - failures} of ${results.length} passed (${DEV}, ${f((Date.now() - t0) / 1000, 0)} s)`);
process.exit(failures ? 1 : 0);
