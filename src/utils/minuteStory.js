// "One minute": sixty seconds of real time on the map. A red flash on a
// sphere is one death from that disease and a white spark is one new paper,
// both at the rate the data gives. Pure module, built like the opening film's
// timeline (src/utils/filmTimeline.js): plain numbers, every continuous
// channel a function of one clock, captions as data that cues fire once.
// Every time is in seconds on the story clock, which starts at the press.
import { SECONDS_PER_YEAR } from './filmTimeline';
import { igniteWeights } from './igniteWeights';
import { ringGroup, GROUP } from './lookState';
import { mortalitySourceLabel } from './mortalityLabel';
import { fmtFull } from './captions';
import { hashAt } from './assembly';

export const MINUTE = {
  CLOCK: 60,
  END: 65,
  DRAIN_END: 2.0,
  MORPH0: 1.0,
  MORPH1: 4.5,
  OPEN_LINE: 0.5,
  A_TRAVEL0: 5.0,
  A_SEAT: 9.0,
  A_LINE: 9.4,
  A_OUT: 17.0,
  B_SEAT: 21.0,
  B_LINE: 21.4,
  B_OUT: 30.0,
  WIDE_SEAT: 36.0,
  WIDE_LINE: 36.4,
  WIDE_OUT: 49.0,
  LIT0: 49.5,
  LIT_STEP: 0.45,
  LIT_RISE: 1.2,
  LIT_LINE: 50.0,
  PULL0: 60.0,
  PULL1: 63.6,
  UNMORPH0: 61.2,
  UNMORPH1: 62.6,
  LINE2_AFTER: 2.2,
};

// Open, close pass A, close pass B, the wide shot, the finale, the release.
export const MINUTE_ACTS = [0, 5.0, 17.0, 30.0, 49.5, 60.0];

export const FLASH = { rise: 0.18, fall: 1.1 };
export const SPARK = { rise: 0.1, fall: 0.9 };

// The last caption leaves 0.7 s before the end, as the film's release line does.
const LAST_OUT = 64.3;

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
// minute: the first at phase(i) * interval, then one every interval.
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
      out.push({ t, i });
    }
  }
  return out.sort(byTime);
}

// One spark per new paper on the whole map at the last year's rate: event k at
// (k + 0.5) / rate, on a disease picked by a fixed hash of k weighted by that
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
    out.push({ t, i: lo });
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

function subjectCaption(id, d, t, end, year) {
  const dw = isGlobal(d) ? intervalWords(deathInterval(d)) : null;
  const pw = intervalWords(paperInterval(d));
  const first = dw ? `${d.label}. One death every ${dw}.` : `${d.label}. No global death figure.`;
  const second = pw ? `One new paper every ${pw}.` : `No new papers in ${year}.`;
  const src = mortalitySourceLabel(d.mortalitySource, d.mortalityYear);
  return {
    id, t, end,
    lines: [first, second],
    lineTimes: [t, t + MINUTE.LINE2_AFTER],
    data: src ? `${src} · PubMed, ${year}` : `PubMed, ${year}`,
  };
}

// The six captions (fewer only on degenerate data): { id, t, end, lines, lineTimes, data }. Each line appears
// at its lineTimes entry and stays until `end`. counts: minuteCounts(...).
// low: the phone tier, which draws no sparks.
export function minuteCaptions(diseases, subjects, counts, low) {
  const year = lastYear(diseases);
  const nGlobal = diseases.filter(isGlobal).length;
  const one = (id, t, end, line, data) => ({ id, t, end, lines: [line], lineTimes: [t], data });
  const { flashes, sparks, flashDiseases } = counts;
  // A subject the data cannot supply (-1, degenerate data) has no caption.
  const subject = (id, idx, t, end) => (idx >= 0 && diseases[idx] ? subjectCaption(id, diseases[idx], t, end, year) : null);
  return [
    one('open', MINUTE.OPEN_LINE, MINUTE.A_TRAVEL0, 'One minute, in real time.',
      low ? "A flash is one death, at each disease's own rate."
        : 'A red flash is one death. A white spark is one new paper.'),
    subject('a', subjects.a, MINUTE.A_LINE, MINUTE.A_OUT),
    subject('b', subjects.b, MINUTE.B_LINE, MINUTE.B_OUT),
    one('wide', MINUTE.WIDE_LINE, MINUTE.WIDE_OUT, 'The same minute, across the whole map.',
      `${count(nGlobal, 'disease')} with a global death figure. Some figures overlap.`),
    one('lit', MINUTE.LIT_LINE, MINUTE.PULL0,
      `${count(subjects.lit.length, 'disease')} get the fewest papers for each death.`,
      'The lowest tenth by papers per death.'),
    one('total', MINUTE.PULL0, LAST_OUT,
      `In that minute: ${count(flashes, 'death')} across ${count(flashDiseases, 'disease')}, ${sparks === 1 ? '1 new paper' : `${fmtFull(sparks)} new papers`}.`,
      `Figures for different diseases can overlap. Papers: PubMed, ${year}.`),
  ].filter(Boolean);
}

// Discrete cues { t, id, caption? }, sorted: one per caption line (the caption
// as it reads from then on, or null to clear it), and 'end' at END. A caption
// that ends where the next begins hands over without a clear in between.
export function minuteCues(captions) {
  const cues = [];
  const starts = new Set(captions.map((c) => c.t));
  for (const c of captions) {
    c.lineTimes.forEach((t, k) => {
      cues.push({ t, id: 'caption', caption: { lines: c.lines.slice(0, k + 1), data: c.data } });
    });
    if (!starts.has(c.end)) cues.push({ t: c.end, id: 'caption', caption: null });
  }
  cues.push({ t: MINUTE.END, id: 'end' });
  return cues.map((c, k) => ({ c, k })).sort((x, y) => x.c.t - y.c.t || x.k - y.k).map((x) => x.c);
}

// Indices of the cues the clock has reached and not yet fired, in order.
export function dueMinuteCues(cues, fired, t) {
  const out = [];
  for (let i = 0; i < cues.length; i++) if (!fired.has(i) && t >= cues[i].t) out.push(i);
  return out;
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

// Whole seconds 0..60, shown as m:ss.
export function clockAt(t) {
  return Math.max(0, Math.min(MINUTE.CLOCK, Math.floor(t)));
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
