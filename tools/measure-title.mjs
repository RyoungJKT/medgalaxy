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
//   entry                 the address of the page's entry script, read from
//                         the loaded document: /assets/index-<hash>.js on a
//                         preview of a build, /src/main.jsx on a dev server.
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
// the new one.
//
//   node tools/measure-title.mjs --compare <base> <now> [--conditions unthrottled,throttled]
//
// Both conditions are compared unless --conditions names the ones to compare;
// a named condition that either label holds no round of is a usage error
// (exit 2), so exit 0 never rests on one condition by accident. The allowance
// is the larger of 50 ms and the range of base's round medians (the highest
// round median less the lowest), a spread that neither grows with more rounds
// nor follows one slow run; the old figure (base's whole titleUp range over
// every run) is printed beside it for reading. Rounds pooled under one label
// must share one entry script (see `entry`): a label whose rounds name two
// different ones is refused with exit 2 and a line naming both, as is a round
// that has none recorded (saved before the entry was recorded). Exit 1 when,
// in any compared condition, now's median titleUp is later than base's by
// more than the allowance; 2 on a usage error, a corrupt or unreadable result
// file, or a refusal above; 0 otherwise. The last line says which.
//
// Exit codes in measure mode: 0 when every run saw both times and the entry
// script (the round is then written); 1 when a run did not (nothing is
// written); 2 on a usage error or a corrupt result file to append to.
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
const CONDITIONS = ['unthrottled', 'throttled'];
const LABEL_RE = /^[A-Za-z0-9._-]{1,64}$/;

const args = process.argv.slice(2);
const usage = [
  'usage: node tools/with-server.mjs [--preview] --port N -- tools/measure-title.mjs --label L [--runs 5] [--throttle]',
  '       node tools/measure-title.mjs --compare <base> <now> [--conditions unthrottled,throttled]',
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

// A result file, read and checked for the shape this tool writes. Anything
// else is a corrupt file: exit 2 with the reason (never 1, which means later).
function readDoc(file) {
  let doc;
  try {
    doc = JSON.parse(readFileSync(file, 'utf8'));
  } catch (e) {
    fail(`corrupt result file ${file}: ${e.message}`);
  }
  const num = (x) => typeof x === 'number' && Number.isFinite(x);
  const bad = !doc || typeof doc !== 'object' || !Array.isArray(doc.rounds) ? 'no rounds list'
    : doc.rounds.map((r, i) => (!r || typeof r.throttled !== 'boolean' || !Array.isArray(r.runs) || !r.runs.length
      ? `round ${i + 1} has no runs or no condition`
      : r.runs.some((x) => !x || !num(x.titleUp) || !num(x.firstContentfulPaint)) ? `round ${i + 1} has a run without both times` : null))
      .find(Boolean);
  if (bad) fail(`corrupt result file ${file}: ${bad}`);
  return doc;
}

// ---------------------------------------------------------------- compare
if (args[0] === '--compare') {
  const rest = args.slice(1);
  let wanted = CONDITIONS;
  const ci = rest.indexOf('--conditions');
  if (ci >= 0) {
    const v = rest[ci + 1];
    if (!v || v.startsWith('--')) fail('--conditions needs a comma-separated list: unthrottled, throttled');
    wanted = [...new Set(v.split(',').map((x) => x.trim()).filter(Boolean))];
    const unknown = wanted.filter((c) => !CONDITIONS.includes(c));
    if (!wanted.length || unknown.length) fail(`bad --conditions: ${unknown.join(', ') || v} (known: ${CONDITIONS.join(', ')})`);
    rest.splice(ci, 2);
  }
  if (rest.length !== 2 || rest.some((a) => a.startsWith('--'))) fail('--compare takes exactly two labels');
  const [baseLabel, nowLabel] = rest;
  for (const l of [baseLabel, nowLabel]) if (!LABEL_RE.test(l)) fail(`bad label: ${l}`);
  const load = (label) => {
    const f = fileFor(label);
    if (!existsSync(f)) fail(`no file for label "${label}": ${f}`);
    const doc = readDoc(f);
    // One label, one build: every run of every round names the same entry.
    const entries = new Set(doc.rounds.flatMap((r) => r.runs.map((x) => x.entry || null)));
    if (entries.has(null)) fail(`label "${label}" has runs with no entry script recorded (saved before it was); measure it again under a new label`);
    if (entries.size > 1) fail(`label "${label}" pools rounds of different entry scripts: ${[...entries].join(' and ')}; give each build its own label`);
    return { doc, entry: [...entries][0] };
  };
  const base = load(baseLabel);
  const now = load(nowLabel);
  const data = { base: base.doc, now: now.doc };
  console.log(`entry scripts: base ${base.entry}, now ${now.entry}`);
  const COND = [['unthrottled', false], ['throttled', true]].filter(([name]) => wanted.includes(name));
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
  const missing = [];
  console.log(`base = ${baseLabel} (the old build), file ${fileFor(baseLabel)}`);
  console.log(`now  = ${nowLabel} (the new build), file ${fileFor(nowLabel)}`);
  const verdicts = [];
  for (const [name, throttled] of COND) {
    const b = stats(data.base, throttled);
    const n = stats(data.now, throttled);
    console.log(`\n${name}${throttled ? ` (${CPU_SLOWDOWN}x CPU, ${NETWORK})` : ''}`);
    for (const [tag, label, s] of [['base', baseLabel, b], ['now ', nowLabel, n]]) {
      if (!s) { console.log(`  ${tag} ${label}: no rounds in this condition`); continue; }
      console.log(`  ${tag} ${label}: ${s.rounds} round(s), ${s.runs} run(s)`);
      console.log(`    titleUp               median ${fmt(s.titleMedian)} ms, range ${fmt(s.titleMin)} to ${fmt(s.titleMax)} ms`);
      console.log(`    firstContentfulPaint  median ${fmt(s.fcpMedian)} ms, range ${fmt(s.fcpMin)} to ${fmt(s.fcpMax)} ms`);
      for (const r of s.perRound) console.log(`    round ${r.at}  titleUp median ${fmt(r.median)} ms  (${r.url})`);
    }
    if (!b || !n) {
      console.log(`  not compared: ${!b && !n ? 'neither label has' : 'only one label has'} rounds in this condition`);
      missing.push(name);
      continue;
    }
    const diff = n.titleMedian - b.titleMedian;
    const medians = b.perRound.map((r) => r.median);
    const roundSpread = Math.max(...medians) - Math.min(...medians);
    const allow = Math.max(ALLOW_MS, roundSpread);
    const ok = diff <= allow;
    console.log(`  allowance: the larger of ${ALLOW_MS} ms and base's spread of round medians (${fmt(roundSpread)} ms over ${medians.length} round(s)) = ${fmt(allow)} ms; ` +
      `base's whole titleUp range, the old figure, is ${fmt(b.titleMax - b.titleMin)} ms`);
    console.log(`  now minus base, median titleUp: ${diff >= 0 ? '+' : ''}${fmt(diff)} ms (allowance ${fmt(allow)} ms): ${ok ? 'pass' : 'FAIL'}`);
    verdicts.push({ name, diff, allow, ok });
  }
  if (missing.length) {
    console.log(`\nVERDICT: not compared in ${missing.join(' and ')}: both labels need rounds in every compared condition ` +
      `(${COND.map((c) => c[0]).join(', ')}); measure the missing ones, or name the conditions to compare with --conditions.`);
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
// The file this round is appended to, read (and checked) before any run.
const file = fileFor(label);
const doc = existsSync(file) ? readDoc(file) : { label, rounds: [] };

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
    const r = await page.evaluate(() => {
      // The entry script: the build's /assets/index-<hash>.js, or the dev
      // server's /src/main.jsx (its /@vite/client is not the entry).
      const srcs = [...document.querySelectorAll('script[type="module"][src]')]
        .map((el) => new URL(el.src, location.href).pathname)
        .filter((p) => !p.startsWith('/@'));
      return {
        firstContentfulPaint: performance.getEntriesByType('paint').find((e) => e.name === 'first-contentful-paint').startTime,
        titleUp: window.__titleT.up,
        headingMounted: window.__titleT.mounted,
        entry: srcs.find((p) => /^\/assets\/index-[^/]+\.js$/.test(p) || p === '/src/main.jsx') || srcs[0] || null,
      };
    });
    if (!r.entry) throw new Error('no entry script found in the loaded page');
    const run = {
      firstContentfulPaint: Math.round(r.firstContentfulPaint * 10) / 10,
      titleUp: Math.round(r.titleUp * 10) / 10,
      headingMounted: Math.round(r.headingMounted * 10) / 10,
      entry: r.entry,
    };
    if (errors.length) run.pageErrors = errors.slice(0, 5);
    console.log(`run ${i + 1}/${runs}: firstContentfulPaint ${fmt(run.firstContentfulPaint)} ms, titleUp ${fmt(run.titleUp)} ms (heading mounted ${fmt(run.headingMounted)} ms, entry ${run.entry})${errors.length ? `, ${errors.length} page error(s)` : ''}`);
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

mkdirSync(OUT_DIR, { recursive: true });
// One label, one build: a round of another entry script is not pooled.
const entries = new Set(results.map((x) => x.entry));
const older = new Set(doc.rounds.flatMap((rd) => rd.runs.map((x) => x.entry || 'none recorded')));
if (entries.size > 1 || (older.size && [...older].some((e) => !entries.has(e)))) {
  console.error(`label "${label}" would pool different entry scripts: ${[...new Set([...older, ...entries])].join(' and ')}; nothing written, give this build its own label`);
  process.exit(2);
}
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
