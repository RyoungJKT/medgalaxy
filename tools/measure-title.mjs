// tools/measure-title.mjs
// When the title appears: the time from navigation start to the first
// contentful paint and to the first frame in which the title's main heading
// is up, for a first-time visitor on a cold load.
//
//   node tools/with-server.mjs --preview --port N -- tools/measure-title.mjs --label L [--runs 5] [--throttle]
//   node tools/measure-title.mjs --compare <base> <now>
//
// Measure mode appends one round to docs/verify/recut/title-<label>.json. Each
// run launches a new headless browser (so a new profile: empty HTTP cache,
// empty storage, no compiled code or shader cache from an earlier run), with
// a viewport of 1440 by 900 at pixel ratio 2 and prefers-reduced-motion set
// to no-preference, so the visitor is a first-time visitor and gets the title
// screen. --throttle applies 4 times CPU slowdown and the "Fast 3G" network
// profile of puppeteer (180000 bytes/s down, 84375 up, 562.5 ms latency).
//
// Per run, on the page's clock (performance.now(), which counts from
// navigation start):
//   firstContentfulPaint  the "first-contentful-paint" paint timing entry.
//   titleUp               the first animation frame in which the heading is in
//                         the document, its box is non-empty and lies wholly
//                         inside the viewport, and the heading and every one
//                         of its ancestors up to <html> has a computed opacity
//                         of 0.99 or more. The heading's own fade-in (a CSS
//                         animation, 0.3 s delay and 1.2 s long, the same on
//                         both builds) counts, so the title is up when it can
//                         be read.
//   headingMounted        the first animation frame in which the heading is in
//                         the document at all (opacity not checked); for
//                         reading the result, not for the verdict.
// The watcher is a requestAnimationFrame loop installed with
// evaluateOnNewDocument, so it runs before any page script.
//
// The heading rule, the same on the stage 0 build (481c9ac) and on today's:
// the first <h1> in the document whose text, with all whitespace removed and
// lower-cased, is "thecartographyofhumandisease". Both builds render the
// title in src/components/ui/LandingOverlay.jsx as an <h1> holding
// "The Cartography<br />of Human Disease" and have no other <h1>. Today's
// build adds data-title-root on the overlay's root, which 481c9ac lacks, so
// that attribute is not used. The <br /> gives no space in textContent, hence
// the whitespace-free comparison.
//
// Compare mode reads title-<base>.json and title-<now>.json and prints, for
// each label and each condition (unthrottled, throttled), the median and the
// range of firstContentfulPaint and titleUp over every run of every round,
// and each round's median titleUp. base is taken as the old build and now as
// the new one. It exits 1 when, in any condition both labels hold, now's
// median titleUp is later than base's by more than the larger of 50 ms and
// base's own titleUp range (max minus min); 2 on a usage error or when the two
// labels share no condition; 0 otherwise. The last line says which.
//
// Exit codes in measure mode: 0 when every run saw both times (the round is
// then written); 1 when a run did not (nothing is written); 2 on a usage error.
import puppeteer, { PredefinedNetworkConditions } from 'puppeteer-core';
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const OUT_DIR = resolve(ROOT, 'docs/verify/recut');
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const VIEW = { width: 1440, height: 900, deviceScaleFactor: 2 };
const HEADING_KEY = 'thecartographyofhumandisease';
const OPACITY_MIN = 0.99;
const CPU_SLOWDOWN = 4;
const NETWORK = 'Fast 3G';
const ALLOW_MS = 50;
const LABEL_RE = /^[A-Za-z0-9._-]{1,64}$/;

const args = process.argv.slice(2);
const usage = [
  'usage: node tools/with-server.mjs [--preview] --port N -- tools/measure-title.mjs --label L [--runs 5] [--throttle]',
  '       node tools/measure-title.mjs --compare <base> <now>',
].join('\n');
const fail = (msg) => { console.error(`${msg}\n${usage}`); process.exit(2); };
const fileFor = (label) => resolve(OUT_DIR, `title-${label}.json`);

function median(xs) {
  const s = [...xs].sort((a, b) => a - b);
  const n = s.length;
  if (!n) return null;
  return n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2;
}
const fmt = (x) => (x == null ? '-' : `${Math.round(x)}`);

// ---------------------------------------------------------------- compare
if (args[0] === '--compare') {
  if (args.length !== 3) fail('--compare takes exactly two labels');
  const [baseLabel, nowLabel] = args.slice(1);
  for (const l of [baseLabel, nowLabel]) if (!LABEL_RE.test(l)) fail(`bad label: ${l}`);
  const load = (label) => {
    const f = fileFor(label);
    if (!existsSync(f)) fail(`no file for label "${label}": ${f}`);
    return JSON.parse(readFileSync(f, 'utf8'));
  };
  const data = { base: load(baseLabel), now: load(nowLabel) };
  const COND = [['unthrottled', false], ['throttled', true]];
  const stats = (doc, throttled) => {
    const rounds = doc.rounds.filter((r) => r.throttled === throttled);
    if (!rounds.length) return null;
    const runs = rounds.flatMap((r) => r.runs);
    const t = runs.map((r) => r.titleUp);
    const f = runs.map((r) => r.firstContentfulPaint);
    return {
      rounds: rounds.length, runs: runs.length,
      titleMedian: median(t), titleMin: Math.min(...t), titleMax: Math.max(...t),
      fcpMedian: median(f), fcpMin: Math.min(...f), fcpMax: Math.max(...f),
      perRound: rounds.map((r) => ({ at: r.at, url: r.url, median: median(r.runs.map((x) => x.titleUp)) })),
    };
  };
  console.log(`base = ${baseLabel} (the old build), file ${fileFor(baseLabel)}`);
  console.log(`now  = ${nowLabel} (the new build), file ${fileFor(nowLabel)}`);
  const verdicts = [];
  for (const [name, throttled] of COND) {
    const b = stats(data.base, throttled);
    const n = stats(data.now, throttled);
    if (!b && !n) continue;
    console.log(`\n${name}${throttled ? ` (${CPU_SLOWDOWN}x CPU, ${NETWORK})` : ''}`);
    for (const [tag, label, s] of [['base', baseLabel, b], ['now ', nowLabel, n]]) {
      if (!s) { console.log(`  ${tag} ${label}: no rounds in this condition`); continue; }
      console.log(`  ${tag} ${label}: ${s.rounds} round(s), ${s.runs} run(s)`);
      console.log(`    titleUp               median ${fmt(s.titleMedian)} ms, range ${fmt(s.titleMin)} to ${fmt(s.titleMax)} ms`);
      console.log(`    firstContentfulPaint  median ${fmt(s.fcpMedian)} ms, range ${fmt(s.fcpMin)} to ${fmt(s.fcpMax)} ms`);
      for (const r of s.perRound) console.log(`    round ${r.at}  titleUp median ${fmt(r.median)} ms  (${r.url})`);
    }
    if (!b || !n) { console.log('  not compared: only one label has rounds in this condition'); continue; }
    const diff = n.titleMedian - b.titleMedian;
    const allow = Math.max(ALLOW_MS, b.titleMax - b.titleMin);
    const ok = diff <= allow;
    console.log(`  now minus base, median titleUp: ${diff >= 0 ? '+' : ''}${fmt(diff)} ms (allowance ${fmt(allow)} ms): ${ok ? 'pass' : 'FAIL'}`);
    verdicts.push({ name, diff, allow, ok });
  }
  if (!verdicts.length) {
    console.log('\nVERDICT: not compared, the two labels share no condition.');
    process.exit(2);
  }
  const bad = verdicts.filter((v) => !v.ok);
  const part = (v) => `${v.name} ${v.diff >= 0 ? '+' : ''}${fmt(v.diff)} ms (allowance ${fmt(v.allow)} ms)`;
  console.log('');
  if (bad.length) {
    console.log(`VERDICT: the new build's title (${nowLabel}) is later than the old build's (${baseLabel}) by ${bad.map((v) => `${fmt(v.diff)} ms ${v.name}, allowance ${fmt(v.allow)} ms`).join('; ')}.`);
    process.exit(1);
  }
  const early = verdicts.every((v) => v.diff <= 0);
  console.log(`VERDICT: the new build's title (${nowLabel}) is no later than the old build's (${baseLabel})${early ? '' : ' beyond the allowance'}: ${verdicts.map(part).join('; ')}.`);
  process.exit(0);
}

// ---------------------------------------------------------------- measure
{
  const VALUE = new Set(['--label', '--runs']);
  const FLAG = new Set(['--throttle']);
  for (let i = 0; i < args.length; i++) {
    if (VALUE.has(args[i])) { if (args[i + 1] == null) fail(`${args[i]} expects a value`); i++; }
    else if (!FLAG.has(args[i])) fail(`unknown option: ${args[i]}`);
  }
}
const get = (f) => { const i = args.indexOf(f); return i >= 0 ? args[i + 1] : null; };
const label = get('--label');
if (!label || !LABEL_RE.test(label)) fail('--label is required: letters, digits, dot, dash or underscore');
const runsArg = get('--runs');
const runs = runsArg == null ? 5 : Number(runsArg);
if (!Number.isInteger(runs) || runs < 1 || runs > 50) fail('--runs must be a whole number from 1 to 50');
const throttled = args.includes('--throttle');
const url = process.env.MG_URL;
if (!url) fail('MG_URL is not set: run this through tools/with-server.mjs');

// Installed before any page script. Records the first frame the heading is in
// the document, and the first frame it is up.
function watcher(key, minOpacity) {
  const w = window;
  w.__titleT = { mounted: null, up: null };
  const find = () => {
    for (const h of document.getElementsByTagName('h1')) {
      if ((h.textContent || '').replace(/\s+/g, '').toLowerCase() === key) return h;
    }
    return null;
  };
  const isUp = (h) => {
    const r = h.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    if (!(r.width > 0 && r.height > 0)) return false;
    if (r.left < 0 || r.top < 0 || r.right > vw || r.bottom > vh) return false;
    for (let el = h; el; el = el.parentElement) {
      if (parseFloat(getComputedStyle(el).opacity) < minOpacity) return false;
    }
    return true;
  };
  const tick = () => {
    const now = performance.now();
    const h = find();
    if (h && h.isConnected) {
      if (w.__titleT.mounted == null) w.__titleT.mounted = now;
      if (isUp(h)) { w.__titleT.up = now; return; }
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

async function oneRun(i) {
  const browser = await puppeteer.launch({
    executablePath: CHROME, headless: 'new',
    args: [`--window-size=${VIEW.width},${VIEW.height}`, '--use-gl=angle'],
  });
  try {
    // A fresh context on top of the fresh profile: empty cache and storage.
    const ctx = await browser.createBrowserContext();
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.setViewport(VIEW);
    await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'no-preference' }]);
    await page.setCacheEnabled(false);
    if (throttled) {
      await page.emulateCPUThrottling(CPU_SLOWDOWN);
      await page.emulateNetworkConditions(PredefinedNetworkConditions[NETWORK]);
    }
    await page.evaluateOnNewDocument(watcher, HEADING_KEY, OPACITY_MIN);
    const deadline = throttled ? 180000 : 60000;
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: deadline });
    await page.waitForFunction('window.__titleT && window.__titleT.up != null', { timeout: deadline, polling: 50 });
    // The paint entry can be queued a moment after the frame it describes.
    await page.waitForFunction(
      "performance.getEntriesByType('paint').some((e) => e.name === 'first-contentful-paint')",
      { timeout: 10000, polling: 50 },
    );
    const r = await page.evaluate(() => ({
      firstContentfulPaint: performance.getEntriesByType('paint').find((e) => e.name === 'first-contentful-paint').startTime,
      titleUp: window.__titleT.up,
      headingMounted: window.__titleT.mounted,
    }));
    const run = {
      firstContentfulPaint: Math.round(r.firstContentfulPaint * 10) / 10,
      titleUp: Math.round(r.titleUp * 10) / 10,
      headingMounted: Math.round(r.headingMounted * 10) / 10,
    };
    if (errors.length) run.pageErrors = errors.slice(0, 5);
    console.log(`run ${i + 1}/${runs}: firstContentfulPaint ${fmt(run.firstContentfulPaint)} ms, titleUp ${fmt(run.titleUp)} ms (heading mounted ${fmt(run.headingMounted)} ms)${errors.length ? `, ${errors.length} page error(s)` : ''}`);
    if (run.titleUp < run.firstContentfulPaint) console.log(`  note: titleUp is earlier than firstContentfulPaint on this run`);
    return run;
  } finally {
    await browser.close();
  }
}

const condition = throttled ? `throttled (${CPU_SLOWDOWN}x CPU, ${NETWORK})` : 'unthrottled';
console.log(`measure-title: label ${label}, ${runs} run(s), ${condition}, ${url}`);
const results = [];
try {
  for (let i = 0; i < runs; i++) results.push(await oneRun(i));
} catch (e) {
  console.error(`run ${results.length + 1} failed: ${e.message}`);
  console.error('nothing written');
  process.exit(1);
}

const file = fileFor(label);
mkdirSync(OUT_DIR, { recursive: true });
const doc = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : { label, rounds: [] };
doc.rounds.push({
  at: new Date().toISOString(),
  throttled,
  cpuSlowdown: throttled ? CPU_SLOWDOWN : 1,
  network: throttled ? NETWORK : null,
  url,
  viewport: VIEW,
  runs: results,
});
writeFileSync(file, `${JSON.stringify(doc, null, 2)}\n`);
const t = results.map((r) => r.titleUp);
const f = results.map((r) => r.firstContentfulPaint);
console.log(`round: titleUp median ${fmt(median(t))} ms (range ${fmt(Math.min(...t))} to ${fmt(Math.max(...t))}), firstContentfulPaint median ${fmt(median(f))} ms (range ${fmt(Math.min(...f))} to ${fmt(Math.max(...f))})`);
console.log(`appended round ${doc.rounds.length} to ${file}`);
