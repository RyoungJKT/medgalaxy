// tools/verify-film-contrast.mjs
// Contrast of the title screen and of the film's words.
//
//   node tools/with-server.mjs --port 5308 -- tools/verify-film-contrast.mjs [--mobile]
//
// Method (the title measure of the stage 3 plan, Task 6 Step 4): two
// screenshots of one held moment, the second with the words made transparent
// (their glow kept, since it is drawn behind the glyphs). For each line, the
// background is the pixel at the 99th percentile of relative luminance inside
// the line's box in the transparent capture; the text is its CSS colour as
// drawn, blended over that pixel at its alpha times its settled opacity (a
// pulsing line at its keyframes' lowest opacity). WCAG ratio
// (L1 + 0.05) / (L2 + 0.05); every ratio must be 4.5 or more.
//
// Title: held fly-in moments 1.0, 2.5 and 4.0 s (window.__assembly.seek),
// then 3 s and 12 s into the sway after the fly-in, nothing clicked.
// Film: every caption line, the data line, the counter's digits and its unit
// at film times 1.0, 3.0, 7.0, 9.0, 12.0, 15.0, 19.0, 21.0 and 23.0, held
// with window.__overture.seek. A listed time with no words on screen fails,
// unless the film's cue list (filmCues in src/components/OvertureSequence.jsx,
// times from FILM) has no caption up then: captions are up from
// FILM.ATTENTION_IN to FILM.ATTENTION_OUT, from FILM.DIES_IN to FILM.B3 and
// from FILM.EXPLORE_IN to FILM.EXPLORE_OUT. With today's FILM none of the
// nine listed times falls outside those spans, so every one must have words.
//
// Text opacity is the opacity as drawn: one-shot animations are finished
// (Web Animations API) before the computed opacity is read; a repeating one
// (the prompt's pulse) counts at its keyframes' lowest opacity.
//
// Prints one line per measurement and PASS or FAIL per moment; exit 1 when
// any ratio is under 4.5.
import puppeteer from 'puppeteer-core';
import { mkdirSync, writeFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
import { FILM } from '../src/utils/filmTimeline.js';
import { withFilm } from './lib/opening-film.mjs';

const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const BASE = process.env.MG_URL;
const argv = process.argv.slice(2);
for (const a of argv) if (a !== '--mobile') { console.error(`unknown option: ${a}\nusage: node tools/verify-film-contrast.mjs [--mobile]`); process.exit(2); }
if (!BASE) { console.error('verify-film-contrast: run through tools/with-server.mjs (MG_URL is not set)'); process.exit(2); }
const MOBILE = argv.includes('--mobile');
const DEV = MOBILE ? 'mobile' : 'desktop';
const VIEW = MOBILE
  ? { width: 390, height: 844, deviceScaleFactor: 3, isMobile: true, hasTouch: true }
  : { width: 1440, height: 900, deviceScaleFactor: 2 };
const OUT = '.superpowers/sdd/2026-11-23-recut-relight-plan-3-film/scratch/t8/contrast';
mkdirSync(OUT, { recursive: true });
const MIN = 4.5;
const FLY = [1.0, 2.5, 4.0];
const SWAY = [3, 12];
const FILM_T = [1.0, 3.0, 7.0, 9.0, 12.0, 15.0, 19.0, 21.0, 23.0];
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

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
const lin = (c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
const lum = (c) => 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]);
const ratioOf = (a, b) => { const [hi, lo] = a > b ? [a, b] : [b, a]; return (hi + 0.05) / (lo + 0.05); };

// 99th percentile pixel (by luminance) inside a CSS-px box.
function p99(img, box, dpr) {
  const X = Math.max(0, Math.floor(box.x * dpr)), Y = Math.max(0, Math.floor(box.y * dpr));
  const X2 = Math.min(img.width, Math.ceil((box.x + box.w) * dpr)), Y2 = Math.min(img.height, Math.ceil((box.y + box.h) * dpr));
  const all = [];
  for (let y = Y; y < Y2; y++) for (let x = X; x < X2; x++) {
    const i = (y * img.width + x) * img.ch;
    const c = [img.data[i], img.data[i + 1], img.data[i + 2]];
    all.push([lum(c), c]);
  }
  if (!all.length) return null;
  all.sort((a, b) => a[0] - b[0]);
  return all[Math.min(all.length - 1, Math.floor(0.99 * all.length))];
}

// In the page: the measurable text items under `root`, each with its tight
// text box, its colour and the opacity it settles at (a pulsing animation at
// its lowest keyframe opacity), times the opacity of its ancestors.
const ITEMS = (sel) => {
  const root = document.querySelector(sel);
  if (!root) return [];
  const kf = {};
  for (const sh of document.styleSheets) {
    let rules; try { rules = sh.cssRules; } catch (e) { continue; }
    for (const r of rules) if (r.type === CSSRule.KEYFRAMES_RULE) {
      const ops = [...r.cssRules].map((k) => k.style.opacity).filter((v) => v !== '').map(Number);
      if (ops.length) kf[r.name] = Math.min(...ops);
    }
  }
  // Finish every one-shot animation under the root (and on its ancestors),
  // so the computed opacity read below is the animation's end state.
  for (const a of document.getAnimations()) {
    const t = a.effect && a.effect.getComputedTiming ? a.effect.getComputedTiming() : null;
    const target = a.effect && a.effect.target;
    if (!t || t.iterations === Infinity || !target) continue;
    if (root.contains(target) || target.contains(root)) a.finish();
  }
  const settled = (e) => {
    const cs = getComputedStyle(e);
    const names = cs.animationName.split(',').map((s) => s.trim());
    const counts = cs.animationIterationCount.split(',').map((s) => s.trim());
    let op = Number(cs.opacity);
    names.forEach((n, i) => { if ((counts[i] || counts[0]) === 'infinite' && kf[n] != null) op = kf[n]; });
    let p = e.parentElement, anc = 1;
    while (p && p !== document.body) { anc *= Number(getComputedStyle(p).opacity); p = p.parentElement; }
    return op * anc;
  };
  const out = [];
  const leaves = [...root.querySelectorAll('*')].filter((e) => [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()));
  for (const e of leaves) {
    if (e.closest('.mg-odometer-col')) continue;
    const r = document.createRange(); r.selectNodeContents(e);
    const b = r.getBoundingClientRect();
    if (b.width < 1 || b.height < 1) continue;
    out.push({ text: e.textContent.trim().slice(0, 48), x: b.x, y: b.y, w: b.width, h: b.height, color: getComputedStyle(e).color, op: settled(e) });
  }
  const dig = root.querySelector('.mg-odometer-col');
  if (dig) {
    const cols = [...root.querySelectorAll('.mg-odometer-col')];
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    // The visible window of each digit column (its parent clips the strip).
    for (const c of cols) { const b = (c.parentElement || c).getBoundingClientRect(); x0 = Math.min(x0, b.left); y0 = Math.min(y0, b.top); x1 = Math.max(x1, b.right); y1 = Math.max(y1, b.bottom); }
    out.push({ text: 'counter digits', x: x0, y: y0, w: x1 - x0, h: y1 - y0, color: getComputedStyle(dig).color, op: settled(dig) });
  }
  return out;
};

const browserArgs = [`--window-size=${VIEW.width},${VIEW.height}`, '--use-gl=angle'];
const rows = [];
let failures = 0;

async function measure(page, label, sel, offCss, wordsExpected = true) {
  const items = await page.evaluate(ITEMS, sel);
  if (!items.length) {
    if (wordsExpected) failures++;
    console.log(`  ${wordsExpected ? 'FAIL' : 'PASS'}  ${label}  no words on screen${wordsExpected ? ' (the cue list has a caption up here)' : ' (none expected by the cue list)'}`);
    rows.push({ label, none: true });
    return;
  }
  const drawn = await page.screenshot({ type: 'png' });
  const tag = await page.addStyleTag({ content: offCss });
  await wait(120);
  const bare = await page.screenshot({ type: 'png' });
  await tag.evaluate((n) => n.remove());
  await wait(60);
  const safe = label.replace(/[^a-z0-9.]+/gi, '-');
  writeFileSync(`${OUT}/${DEV}-${safe}-drawn.png`, drawn);
  writeFileSync(`${OUT}/${DEV}-${safe}-bare.png`, bare);
  const img = decodePng(bare);
  let worst = Infinity;
  for (const it of items) {
    const bg = p99(img, it, VIEW.deviceScaleFactor);
    if (!bg) continue;
    const m = /rgba?\(([^)]+)\)/.exec(it.color)[1].split(',').map((s) => Number(s.trim()));
    const a = (m.length > 3 ? m[3] : 1) * it.op;
    const asDrawn = [0, 1, 2].map((k) => a * m[k] + (1 - a) * bg[1][k]);
    const r = ratioOf(lum(asDrawn), bg[0]);
    worst = Math.min(worst, r);
    if (r < MIN) failures++;
    rows.push({ label, text: it.text, bgL: bg[0], textL: lum(asDrawn), alpha: a, ratio: r });
    console.log(`    ${label.padEnd(14)} ${it.text.padEnd(50)} bg p99 L ${bg[0].toFixed(4)}  text ${asDrawn.map((v) => Math.round(v)).join(',')} a ${a.toFixed(2)}  ratio ${r.toFixed(2)}${r < MIN ? '  UNDER 4.5' : ''}`);
  }
  console.log(`  ${worst >= MIN ? 'PASS' : 'FAIL'}  ${label}  lowest ${worst.toFixed(2)}`);
}

async function fonts(page) {
  await page.evaluate(async () => {
    const t0 = performance.now();
    while (performance.now() - t0 < 10000) {
      const l = document.querySelector('link[href*="IBM+Plex+Mono"]');
      if (!l || l.media !== 'print') break;
      await new Promise((r) => setTimeout(r, 50));
    }
    await Promise.all([300, 400, 500, 600, 700].map((w) => document.fonts.load(`${w} 16px "IBM Plex Mono"`)));
    await document.fonts.ready;
  });
}

console.log(`verify-film-contrast (${DEV}) on ${BASE}`);
// Title screen.
{
  const browser = await puppeteer.launch({ executablePath: CHROME, headless: 'new', args: browserArgs });
  try {
    const [page] = await browser.pages();
    await page.setViewport(VIEW);
    const u = new URL(withFilm(BASE)); u.searchParams.set('film', '1');
    await page.goto(u.href, { waitUntil: 'networkidle2', timeout: 60000 });
    await page.waitForFunction('window._store !== undefined', { timeout: 30000 });
    await fonts(page);
    await page.waitForFunction('window._store.getState().introStarted && window.__assembly !== undefined', { timeout: 30000, polling: 50 });
    await wait(3200); // the three lines' fade-ups end 2.6 s after mount
    const OFF = '[data-title-root] h1, [data-title-root] p { color: transparent !important; }';
    console.log('title over the fly-in and the sway');
    for (const t of FLY) {
      const ok = await page.evaluate((t) => window.__assembly.seek(t), t);
      if (ok === false) { console.log(`  fly ${t}: the fly-in had already landed, not measured`); failures++; continue; }
      await wait(700);
      await measure(page, `title fly ${t.toFixed(1)}`, '[data-title-root]', OFF);
    }
    await page.evaluate(() => window.__assembly && window.__assembly.resume());
    await page.waitForFunction('window._store.getState().introPhase >= 5', { timeout: 30000, polling: 20 });
    const t0 = Date.now();
    for (const s of SWAY) {
      while (Date.now() < t0 + s * 1000) await wait(20);
      if (await page.evaluate(() => window._store.getState().filmStarted)) throw new Error('the film started without a click');
      await measure(page, `title sway ${s}`, '[data-title-root]', OFF);
    }
  } finally { await browser.close(); }
}
// The film's words.
{
  const browser = await puppeteer.launch({ executablePath: CHROME, headless: 'new', args: browserArgs });
  try {
    const [page] = await browser.pages();
    await page.setViewport(VIEW);
    const u = new URL(withFilm(BASE)); u.searchParams.set('film', '1');
    await page.goto(u.href, { waitUntil: 'networkidle2', timeout: 60000 });
    await page.waitForFunction('window._store !== undefined && window.__overture !== undefined', { timeout: 30000 });
    await fonts(page);
    const OFF = '[data-mg-overture-caption] * { color: transparent !important; }';
    console.log('film captions (held)');
    for (const t of FILM_T) {
      await page.evaluate((t) => window.__overture.seek(t), t);
      await wait(1800); // entrances 300 ms, the counter's roll, size and colour changes
      const held = await page.evaluate(() => window.__overture.state().t);
      if (held !== t) { console.log(`  film ${t}: not held (state t ${held})`); failures++; continue; }
      const up = (t >= FILM.ATTENTION_IN && t < FILM.ATTENTION_OUT) || (t >= FILM.DIES_IN && t < FILM.B3) || (t >= FILM.EXPLORE_IN && t < FILM.EXPLORE_OUT);
      await measure(page, `film ${t.toFixed(1)}`, '[data-mg-overture-caption]', OFF, up);
    }
  } finally { await browser.close(); }
}
writeFileSync(`${OUT}/${DEV}-results.json`, JSON.stringify(rows, null, 1));
const measured = rows.filter((r) => !r.none);
const low = measured.reduce((a, b) => (a && a.ratio < b.ratio ? a : b), null);
console.log(`${failures ? 'FAIL' : 'PASS'}: ${measured.length} measurements, lowest ${low ? `${low.ratio.toFixed(2)} (${low.label}, ${low.text})` : 'n/a'}`);
process.exit(failures ? 1 : 0);
