// "One minute": sixty seconds of real time on the map. A red flash on a
// sphere is one death from that disease and a white spark is one new paper,
// both at the rate the data gives. Pure module, built like the opening film's
// timeline (src/utils/filmTimeline.js): plain numbers, every continuous
// channel a function of one clock, captions as data that cues fire once.
// Every time is in seconds of story time, which starts at the press: a
// prologue of PRE seconds, then the minute itself, PRE to PRE + 60.
import { SECONDS_PER_YEAR } from './filmTimeline';
import { igniteWeights } from './igniteWeights';
import { ringGroup, GROUP, ringVisibility } from './lookState';
import { readMs } from './storyTiming';
import { plainName, plainSource } from '../content/plainWords';
import { nR, nRM } from './helpers';
import { fmtFull } from './captions';
import { hashAt } from './assembly';

// The prologue (0 to PRE) teaches the picture while the clock holds at 0:00:
// what a ball is, what its size means, what its ring means, and what a red
// flash and a white spark mean. Its caption times follow the reading rule
// (readMs in storyTiming.js): every line is up for its reading time before the
// next one comes, and the small line for its own. The minute runs from PRE to
// PRE + 60 on the clock; every later time is the old story's time moved by PRE.

// Reading time in seconds (storyTiming.js readMs).
const readS = (text) => readMs(text) / 1000;

// The prologue's words, fixed.
export const PROLOGUE = {
  names: 'Every ball on this map is one disease.',
  namesData: 'The largest ones carry their names.',
  size: "Now a ball's size shows how many people it kills each year.",
  sizeData: 'Deaths: the latest worldwide estimate for each disease.',
  ring: 'The thin ring around a ball shows how much it is studied.',
  ringData: 'More research papers, a bigger ring. Counted in PubMed, the main index of medical research.',
  // The ring caption's swap: what a ring with no ball and a dashed ring mean
  // (Rings.jsx draws a ring dashed when the disease has no worldwide death
  // figure; lookState.hasSphere gives no ball in the deaths sizes to a
  // disease with no figure or zero deaths).
  ringSwap: 'An empty ring: no deaths to show for that disease. A dashed ring: no worldwide death count.',
  flash: 'A red flash: one person has just died of that disease.',
  spark: 'A white spark on a ring: one new research paper.',
};

// The ring caption holds its small line, then its swap, each for its own
// reading time (never less than the 6.3 s it held before), rounded up to a
// tenth of a second. The symbol caption, its example and the minute follow.
const RING_LINE = 10.4;
const RING_HOLD = Math.max(6.3, Math.ceil((readS(PROLOGUE.ringData) + readS(PROLOGUE.ringSwap)) * 10 - 1e-6) / 10);
const RING_OUT = RING_LINE + RING_HOLD;
const SYMBOL_LINE = RING_OUT + 0.3;
const SYMBOL_OUT = SYMBOL_LINE + 8.2;
const P = SYMBOL_OUT + 0.3;
export const MINUTE = {
  PRE: P,
  CLOCK: 60,
  END: P + 68,
  // The prologue's four captions.
  NAMES_LINE: 0.5,
  NAMES_OUT: 4.6,
  SIZE_LINE: 4.9,
  SIZE_OUT: 10.1,
  RING_LINE,
  RING_OUT,
  SYMBOL_LINE,
  SYMBOL_OUT,
  // The camera eases toward the ring example during the ring caption.
  APPROACH0: 10.4,
  APPROACH1: 14.4,
  // The example flash and spark come this long after their caption line.
  EX_AFTER: 0.7,
  DRAIN_END: 2.0,
  // The sizes change from papers to deaths inside the size caption.
  MORPH0: 5.4,
  MORPH1: 8.9,
  // The minute.
  OPEN_LINE: P + 0.2,
  A_TRAVEL0: P + 5.0,
  A_SEAT: P + 9.0,
  A_LINE: P + 9.0,
  A_OUT: P + 17.0,
  B_SEAT: P + 21.0,
  B_LINE: P + 21.0,
  B_OUT: P + 30.0,
  WIDE_SEAT: P + 36.0,
  WIDE_LINE: P + 36.4,
  WIDE_OUT: P + 49.0,
  LIT0: P + 49.5,
  LIT_STEP: 0.45,
  LIT_RISE: 1.2,
  LIT_LINE: P + 50.0,
  PULL0: P + 60.0,
  PULL1: P + 63.6,
  UNMORPH0: P + 61.2,
  UNMORPH1: P + 62.6,
  // The last caption leaves 0.7 s before the end, as the film's release line does.
  LAST_OUT: P + 67.3,
};

// The prologue, the open, close pass A, close pass B, the wide shot, the
// finale, the release.
export const MINUTE_ACTS = [0, MINUTE.PRE, MINUTE.A_TRAVEL0, MINUTE.A_OUT, MINUTE.B_OUT, MINUTE.LIT0, MINUTE.PULL0];

export const FLASH = { rise: 0.18, fall: 1.1 };
export const SPARK = { rise: 0.1, fall: 0.9 };

// Hash salts: the phase of each disease's first death, and the pick of the
// disease a spark lands on.
const SALT_PHASE = 211;
const SALT_SPARK = 223;

function smooth01(x) {
  const c = x < 0 ? 0 : x > 1 ? 1 : x;
  return c * c * (3 - 2 * c);
}

function sramp(t, a, b) {
  return smooth01((t - a) / (b - a));
}

const isGlobal = (d) => ringGroup(d) === GROUP.GLOBAL;
const lastPapers = (d) => {
  const y = d && d.yearlyPapers;
  return y && y.length ? y[y.length - 1] : 0;
};
const ppd = (d) => d.papers / d.mortality;

// ─── Intervals ───────────────────────────────────────────────────────────────

// The calendar year of the last value of yearlyPapers.
export function lastYear(diseases) {
  let y = -Infinity;
  for (const d of diseases) {
    if (d.yearlyPapers && d.yearlyPapers.length) {
      y = Math.max(y, d.yearStart + d.yearlyPapers.length - 1);
    }
  }
  return Number.isFinite(y) ? y : null;
}

// Seconds between two deaths, and between two new papers in the last year.
export function deathInterval(d) {
  return d.mortality > 0 ? SECONDS_PER_YEAR / d.mortality : Infinity;
}

export function paperInterval(d) {
  const p = lastPapers(d);
  return p > 0 ? SECONDS_PER_YEAR / p : Infinity;
}

const plural = (n, unit) => `${n} ${unit}${n === 1 ? '' : 's'}`;

// "3.5 seconds", "85 seconds", "3 minutes", "1 hour 33 minutes", "15 hours",
// "2 days". Null when there is no interval.
export function intervalWords(seconds) {
  const s = seconds;
  if (!(s > 0) || !Number.isFinite(s)) return null;
  if (s < 10) {
    const one = Math.round(s * 10) / 10;
    return Number.isInteger(one) ? plural(one, 'second') : `${one.toFixed(1)} seconds`;
  }
  if (s < 90) return plural(Math.round(s), 'second');
  if (s < 90 * 60) return plural(Math.round(s / 60), 'minute');
  if (s < 10 * 3600) {
    const mins = Math.round(s / 60);
    const h = Math.floor(mins / 60);
    const m = mins - h * 60;
    return m === 0 ? plural(h, 'hour') : `${plural(h, 'hour')} ${plural(m, 'minute')}`;
  }
  if (s < 36 * 3600) return plural(Math.round(s / 3600), 'hour');
  return plural(Math.max(2, Math.round(s / 86400)), 'day');
}

// ─── Subjects ────────────────────────────────────────────────────────────────

// hero: the largest deaths with a global figure. This is the rule the opening
// film's hero answers to (the film itself looks it up by id, and the shader
// ignites the full ignite weight; today all three name the same disease).
// a: the most papers. b: the lowest papers per death with a global figure,
// not the hero and not a. lit: the ember decile of igniteWeights, ordered by
// papers per death, lowest first.
export function minuteSubjects(diseases) {
  let hero = -1, a = -1, b = -1;
  for (let i = 0; i < diseases.length; i++) {
    const d = diseases[i];
    if (a < 0 || d.papers > diseases[a].papers) a = i;
    if (isGlobal(d) && (hero < 0 || d.mortality > diseases[hero].mortality)) hero = i;
  }
  for (let i = 0; i < diseases.length; i++) {
    if (i === hero || i === a || !isGlobal(diseases[i])) continue;
    if (b < 0 || ppd(diseases[i]) < ppd(diseases[b])) b = i;
  }
  const { ember } = igniteWeights(diseases);
  const lit = [];
  for (let i = 0; i < diseases.length; i++) if (ember[i] === 1) lit.push(i);
  lit.sort((x, y) => ppd(diseases[x]) - ppd(diseases[y]) || x - y);
  return { a, b, hero, lit };
}

// ─── Schedules ───────────────────────────────────────────────────────────────

// A fixed phase in 0..1 for disease i: where in its first interval the first
// death falls, so the map does not flash in step at the press.
export function phase(i) {
  return hashAt(i, SALT_PHASE);
}

const byTime = (x, y) => x.t - y.t || x.i - y.i;

// One flash per death on every disease with a global death figure, inside the
// minute (PRE to PRE + CLOCK): the first at PRE + phase(i) * interval, then
// one every interval.
export function flashSchedule(diseases) {
  const out = [];
  for (let i = 0; i < diseases.length; i++) {
    const d = diseases[i];
    if (!isGlobal(d)) continue;
    const step = deathInterval(d);
    if (!Number.isFinite(step)) continue;
    const t0 = phase(i) * step;
    for (let k = 0; ; k++) {
      const t = t0 + k * step;
      if (!(t < MINUTE.CLOCK)) break;
      out.push({ t: MINUTE.PRE + t, i });
    }
  }
  return out.sort(byTime);
}

// One spark per new paper on the whole map at the last year's rate: event k at
// PRE + (k + 0.5) / rate, on a disease picked by a fixed hash of k weighted by that
// disease's papers in the last year.
export function sparkSchedule(diseases) {
  const cum = new Float64Array(diseases.length);
  let total = 0;
  for (let i = 0; i < diseases.length; i++) {
    const p = lastPapers(diseases[i]);
    total += p > 0 ? p : 0;
    cum[i] = total;
  }
  const out = [];
  if (!(total > 0)) return out;
  const rate = total / SECONDS_PER_YEAR;
  for (let k = 0; ; k++) {
    const t = (k + 0.5) / rate;
    if (!(t < MINUTE.CLOCK)) break;
    const u = hashAt(k, SALT_SPARK) * total;
    let lo = 0, hi = diseases.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (cum[mid] > u) hi = mid; else lo = mid + 1;
    }
    out.push({ t: MINUTE.PRE + t, i: lo });
  }
  return out;
}

// The schedule split per disease: n arrays of sorted times.
export function timesByDisease(events, n) {
  const out = Array.from({ length: n }, () => []);
  for (const e of events) out[e.i].push(e.t);
  return out;
}

// What the last caption counts: every flash, every spark, and how many
// diseases flashed at least once.
export function minuteCounts(flashes, sparks) {
  return {
    flashes: flashes.length,
    sparks: sparks.length,
    flashDiseases: new Set(flashes.map((e) => e.i)).size,
  };
}

// ─── Envelopes ───────────────────────────────────────────────────────────────

function envelope(x, env) {
  if (x < 0) return 0;
  if (x < env.rise) return smooth01(x / env.rise);
  const y = x - env.rise;
  if (y < env.fall) return 1 - smooth01(y / env.fall);
  return 0;
}

// The largest envelope of the events at or before t. `times` is sorted.
function peakAt(t, times, env) {
  if (!times || times.length === 0 || t < times[0]) return 0;
  const span = env.rise + env.fall;
  let lo = 0, hi = times.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (times[mid] <= t) lo = mid + 1; else hi = mid;
  }
  let best = 0;
  for (let k = lo - 1; k >= 0 && t - times[k] < span; k--) {
    const v = envelope(t - times[k], env);
    if (v > best) best = v;
  }
  return best;
}

export function flashAt(t, times) {
  return peakAt(t, times, FLASH);
}

export function sparkAt(t, times) {
  return peakAt(t, times, SPARK);
}

// The finale's ignition for the lit member at `order` (its place in lit): a
// LIT_RISE ramp from LIT0 + order * LIT_STEP, back to 0 across PULL0..UNMORPH1.
export function litAt(t, order) {
  if (order == null || order < 0) return 0;
  const start = MINUTE.LIT0 + order * MINUTE.LIT_STEP;
  const up = sramp(t, start, start + MINUTE.LIT_RISE);
  return up * (1 - sramp(t, MINUTE.PULL0, MINUTE.UNMORPH1));
}

// ─── The grade ───────────────────────────────────────────────────────────────

// desat, morph (null = the visitor's own size mode), glowSuppress and ember
// (the standing rim, off while the flashes speak for deaths). Drained and in
// deaths sizes from MORPH1 to UNMORPH0; at rest at 0 and from PULL1 on.
export function minuteFx(t, out) {
  const o = out || {};
  if (!(t > 0) || t >= MINUTE.END) {
    o.desat = 0; o.morph = null; o.glowSuppress = 0; o.ember = 1;
    return o;
  }
  const back = sramp(t, MINUTE.UNMORPH0, MINUTE.PULL1);
  o.desat = sramp(t, 0, MINUTE.DRAIN_END) * (1 - back);
  o.glowSuppress = o.desat;
  o.ember = Math.max(1 - sramp(t, 0, MINUTE.DRAIN_END), sramp(t, MINUTE.UNMORPH1, MINUTE.PULL1));
  if (t >= MINUTE.UNMORPH1) o.morph = null;
  else if (t >= MINUTE.UNMORPH0) o.morph = 1 - sramp(t, MINUTE.UNMORPH0, MINUTE.UNMORPH1);
  else o.morph = sramp(t, MINUTE.MORPH0, MINUTE.MORPH1);
  return o;
}


// ─── Captions ────────────────────────────────────────────────────────────────

const count = (n, unit) => `${fmtFull(n)} ${unit}${n === 1 ? '' : 's'}`;
const noStop = (text) => String(text).replace(/\.+$/, '');

export const RING_SMALL = 'Its ring is small because it is studied so little.';

// A caption whose lines come one after another at reading pace: line k
// appears when line k - 1 has been up for its reading time; the caption stays
// until `end` or until its last line (and its small line) have been up for
// theirs, whichever is later. `swap`: a small line that replaces `data` once
// the lines have been read, up for its own reading time. Shared by every
// story the minute's engine plays (edgeStory.js). `opts`: `at[k]`, the
// earliest time line k may appear (a shot it waits for); `dataFrom`, the line
// the small line first shows with (0: from the first).
export function paced(id, t, end, lines, data, swap, opts = {}) {
  const at = opts.at || [];
  const dataFrom = Math.min(opts.dataFrom || 0, lines.length - 1);
  const lineTimes = [t];
  for (let k = 1; k < lines.length; k++) lineTimes.push(Math.max(lineTimes[k - 1] + readS(lines[k - 1]), at[k] || -Infinity));
  let last = lineTimes[lines.length - 1] + readS(lines[lines.length - 1]);
  if (data) last = Math.max(last, lineTimes[dataFrom] + readS(data));
  const c = { id, t, end, lines, lineTimes, data: data || undefined };
  if (dataFrom > 0) c.dataFrom = dataFrom;
  if (swap) {
    c.swap = { t: last, data: swap };
    last = last + readS(swap);
  }
  c.end = Math.max(end, last);
  return c;
}

// The example flash and spark of the prologue: EX_AFTER after the caption
// line that explains each, read from the captions as built (an earlier
// caption that grows moves the symbol caption, and the example with it).
export function exampleTimes(captions) {
  const c = captions.find((x) => x.id === 'symbol');
  if (!c) return null;
  return { flash: c.lineTimes[0] + MINUTE.EX_AFTER, spark: c.lineTimes[1] + MINUTE.EX_AFTER };
}

// Whether d's papers ring is drawn smaller than its sphere in the deaths sizes
// (the ring shows once the sphere is 2 percent off the ring's radius).
export function ringDrawnSmall(d) {
  const ring = nR(d.papers);
  const ball = nRM(d.mortality || 0);
  return ring < ball && ringVisibility(ball, ring) > 0;
}

// A close subject's caption. `small`: its ring is drawn smaller than its
// ball, and the sentence that says why is the small line from the second line
// on (read while the camera still holds on the subject), the source line its
// swap.
function subjectCaption(id, d, t, end, year, only, small) {
  const name = plainName(d);
  const dw = isGlobal(d) ? intervalWords(deathInterval(d)) : null;
  const pw = intervalWords(paperInterval(d));
  const none = ringGroup(d) === GROUP.ZERO_DEATHS ? 'has no deaths counted under it worldwide' : 'has no worldwide death count';
  const first = dw ? `${name} kills one person every ${dw}.` : `${name} ${none}.`;
  const second = pw
    ? `A new research paper on it appears ${only ? 'only ' : ''}every ${pw}.`
    : `No new research papers on it in ${year}.`;
  const source = `${noStop(plainSource(d))}. Research papers: PubMed, ${year}.`;
  return small
    ? paced(id, t, end, [first, second], RING_SMALL, source, { dataFrom: 1 })
    : paced(id, t, end, [first, second], source, null);
}

// The captions in order: the prologue's four, then the minute's six (fewer
// only on degenerate data): { id, t, end, lines, lineTimes, data, swap? }.
// Each line appears at its lineTimes entry and stays until `end`; a caption
// never starts before the one before it has ended. counts: minuteCounts(...).
export function minuteCaptions(diseases, subjects, counts) {
  const M = MINUTE;
  const year = lastYear(diseases);
  const nGlobal = diseases.filter(isGlobal).length;
  const { flashes, sparks, flashDiseases } = counts;
  const nLit = subjects.lit.length;
  const specs = [
    ['names', M.NAMES_LINE, M.NAMES_OUT, [PROLOGUE.names], `${count(diseases.length, 'disease')}. ${PROLOGUE.namesData}`],
    ['size', M.SIZE_LINE, M.SIZE_OUT, [PROLOGUE.size], PROLOGUE.sizeData],
    ['ring', M.RING_LINE, M.RING_OUT, [PROLOGUE.ring], PROLOGUE.ringData, PROLOGUE.ringSwap],
    ['symbol', M.SYMBOL_LINE, M.SYMBOL_OUT, [PROLOGUE.flash, PROLOGUE.spark], null],
    ['open', M.OPEN_LINE, M.A_TRAVEL0, ['One real minute starts now.'], null],
    ['a', M.A_LINE, M.A_OUT],
    ['b', M.B_LINE, M.B_OUT],
    ['wide', M.WIDE_LINE, M.WIDE_OUT, ['The same minute, for every disease on the map.'],
      `Each flash is one death. ${count(nGlobal, 'disease')} ${nGlobal === 1 ? 'has' : 'have'} a worldwide death count.`],
    ['lit', M.LIT_LINE, M.PULL0,
      [nLit === 1 ? 'This disease gets the least research for every death.' : `These ${count(nLit, 'disease')} get the least research for every death.`],
      nLit === 1 ? 'It lights up, with its name.' : 'They light up one by one, with their names.'],
    ['total', M.PULL0, M.LAST_OUT,
      [`In that minute: ${count(flashes, 'death')}, across ${count(flashDiseases, 'disease')}.`,
        `And ${sparks === 1 ? '1 new research paper' : `${fmtFull(sparks)} new research papers`}.`],
      `Some deaths are counted under more than one disease. Research papers: PubMed, ${year}.`],
  ];
  const out = [];
  let prevEnd = -Infinity;
  for (const [id, t0, end, lines, data, swap] of specs) {
    const t = Math.max(t0, prevEnd);
    let c;
    if (id === 'a' || id === 'b') {
      const idx = subjects[id];
      // A subject the data cannot supply (-1, degenerate data) has no caption.
      if (!(idx >= 0 && diseases[idx])) continue;
      const d = diseases[idx];
      c = subjectCaption(id, d, t, Math.max(end, t), year, id === 'b', id === 'b' && ringDrawnSmall(d));
    } else {
      c = paced(id, t, Math.max(end, t), lines, data, swap);
    }
    out.push(c);
    prevEnd = c.end;
  }
  return out;
}

// Discrete cues { t, id, caption? }, sorted: one per caption line (the caption
// as it reads from then on), one for a swapped small line, a clear (caption
// null) at each end unless the next caption starts there, and 'end' at `end`
// (the story's end; MINUTE.END for the minute). A caption's small line shows
// from its `dataFrom` line on.
export function minuteCues(captions, end = MINUTE.END) {
  const cues = [];
  const starts = new Set(captions.map((c) => c.t));
  for (const c of captions) {
    c.lineTimes.forEach((t, k) => {
      cues.push({ t, id: 'caption', caption: { lines: c.lines.slice(0, k + 1), data: k >= (c.dataFrom || 0) ? c.data : undefined } });
    });
    if (c.swap) cues.push({ t: c.swap.t, id: 'caption', caption: { lines: c.lines.slice(), data: c.swap.data } });
    if (!starts.has(c.end)) cues.push({ t: c.end, id: 'caption', caption: null });
  }
  cues.push({ t: end, id: 'end' });
  return cues.map((c, k) => ({ c, k })).sort((x, y) => x.c.t - y.c.t || x.k - y.k).map((x) => x.c);
}

// Indices of the cues the clock has reached and not yet fired, in order.
export function dueMinuteCues(cues, fired, t) {
  const out = [];
  for (let i = 0; i < cues.length; i++) if (!fired.has(i) && t >= cues[i].t) out.push(i);
  return out;
}

// ─── The prologue's example ──────────────────────────────────────────────────

// How far off its sphere a ring must be drawn to serve as the example: 40
// percent larger or smaller.
export const RING_CONTRAST = 0.4;
// The ring that reads best as "the ring around a ball": drawn this many
// times the ball's radius (clearly larger, still next to the ball).
export const RING_NEAR = { min: 1.4, max: 2.5 };

// The diseases the prologue may show as its ring example, best first: a
// worldwide death count (it flashes as one death), not a close subject, the
// ring drawn at least RING_CONTRAST off the sphere in the deaths sizes. First
// a ring RING_NEAR times its ball; then any other ring around its ball
// (larger) before one inside it; within each, the larger ball first.
export function ringExampleOrder(diseases, subjects) {
  const out = [];
  for (let i = 0; i < diseases.length; i++) {
    const d = diseases[i];
    if (!isGlobal(d) || i === subjects.a || i === subjects.b) continue;
    const ratio = nR(d.papers) / nRM(d.mortality);
    if (Math.abs(ratio - 1) < RING_CONTRAST) continue;
    const near = ratio >= RING_NEAR.min && ratio <= RING_NEAR.max;
    out.push({ i, rank: near ? 0 : ratio > 1 ? 1 : 2, r: nRM(d.mortality) });
  }
  out.sort((x, y) => (x.rank - y.rank) || (y.r - x.r) || (x.i - y.i));
  return out.map((x) => x.i);
}

// The example events: one flash and one spark on disease `i`, at the times
// exampleTimes reads from the captions. Not counted: the tally and the last
// caption read the schedules.
export function exampleEvents(i, captions) {
  const t = i >= 0 ? exampleTimes(captions) : null;
  return t ? { i, flash: t.flash, spark: t.spark } : null;
}

// ─── Names ───────────────────────────────────────────────────────────────────

// The names the story shows (sceneRefs.storyLabels), built once per play:
// `acts[k]` from `times[k]` on (null: no names). The prologue's names; the
// ring example as the subject from APPROACH0 (the camera starts toward it)
// to the open line; the prologue's names again to the travel to A; close
// pass A; close pass B, kept until its caption has ended when that caption
// runs into the rise (`captions`: minuteCaptions(...)); the wide shot; the
// finale; none from the release on. `pinned`
// is the finale's one array, which the engine fills in place from `pins`
// ({ t, i }, in time order: each lit disease from the moment it starts to
// light).
export const LABEL_CAPS = {
  prologue: { cap: 14, capPhone: 6 },
  close: { cap: 6, capPhone: 2 },
  wide: { cap: 24, capPhone: 8 },
};
export function minuteLabelPlan(subjects, captions = [], example = -1) {
  const M = MINUTE;
  const pinned = [];
  const prologue = { subject: -1, pinned: [], ...LABEL_CAPS.prologue };
  const close = (i) => ({ subject: i >= 0 ? i : -1, pinned: [], ...LABEL_CAPS.close });
  const open = captions.find((c) => c.id === 'open');
  const capB = captions.find((c) => c.id === 'b');
  const tWide = capB ? Math.min(Math.max(M.B_OUT, capB.end), M.LIT0) : M.B_OUT;
  const acts = [
    prologue,
    example >= 0 ? close(example) : prologue,
    prologue,
    close(subjects.a),
    close(subjects.b),
    { subject: -1, pinned: [], ...LABEL_CAPS.wide },
    { subject: -1, pinned, ...LABEL_CAPS.wide },
    null,
  ];
  const times = [0, M.APPROACH0, open ? open.t : M.OPEN_LINE, M.A_TRAVEL0, M.A_OUT, tWide, M.LIT0, M.PULL0];
  const pins = subjects.lit.map((i, k) => ({ t: M.LIT0 + k * M.LIT_STEP, i }));
  return { acts, times, pinned, pins };
}

// The index into a label plan's acts at story time t.
export function labelIndexAt(plan, t) {
  let k = 0;
  for (let j = 1; j < plan.times.length; j++) if (t >= plan.times[j]) k = j;
  return k;
}

// ─── Acts, clock, tally ──────────────────────────────────────────────────────

export function actAt(t) {
  let a = 0;
  for (let k = 1; k < MINUTE_ACTS.length; k++) if (t >= MINUTE_ACTS[k]) a = k;
  return a;
}

// The start of the next act after t; END after the last.
export function nextActTime(t) {
  for (const a of MINUTE_ACTS) if (a > t) return a;
  return MINUTE.END;
}

// Whole seconds 0..60 of the minute, shown as m:ss: 0:00 through the prologue.
export function clockAt(t) {
  return Math.max(0, Math.min(MINUTE.CLOCK, Math.floor(t - MINUTE.PRE)));
}

function countUpTo(events, t) {
  let lo = 0, hi = events.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (events[mid].t <= t) lo = mid + 1; else hi = mid;
  }
  return lo;
}

// Flashes and sparks shown at or before t.
export function tallyAt(t, flashes, sparks) {
  return { deaths: countUpTo(flashes, t), papers: countUpTo(sparks, t) };
}
