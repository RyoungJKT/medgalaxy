// "To the edge": the third cinematic story. The map is arranged by how much
// each disease is studied (src/utils/layout.js: the most research papers at
// the centre, each less studied disease on a shell further out), so a flight
// from the centre to the rim is a walk down that ranking. The camera stops at
// four diseases, names each and says in plain words what it is, then turns at
// the rim to look back at the whole map, whose sizes change from research
// papers to deaths. Pure module, built like the minute's (minuteStory.js):
// plain numbers, captions as data the engine's cues fire once, every channel
// a function of one clock. The camera is the minute's engine
// (MinuteStory.jsx) playing this story's script.
import { ringGroup, hasSphere, GROUP } from './lookState';
import { readMs } from './storyTiming';
import { plainName, plainSource } from '../content/plainWords';
import { fmtFull, fmtWord } from './captions';
import { paced, minuteCues, minuteSubjects, PROLOGUE } from './minuteStory';
import { FILM_HERO_ID } from './filmTimeline';

// The story's clock: the lengths it is built from, in seconds. Every time of
// a play is computed from these and the reading rule (edgeTimeline): a
// caption line comes only after the line before it has been up for its
// reading time, and a shot lasts until its caption has been read.
export const EDGE = {
  LINE0: 0.5,         // the first caption line, after the press
  OPEN: 2.0,          // the camera keeps turning while the seats are found
  TRAVEL_IN: 4.0,     // from home to the first stop
  HOLD_MIN: 5.0,      // the shortest close hold
  LEG: 4.0,           // the shortest flight between two stops
  LEG_LINE: 0.4,      // a flight's caption comes this long after it starts
  GAP: 0.3,           // between one caption's end and the next shot
  LOOK_TRAVEL: 5.0,   // from the last stop out to the look back
  SIZE_IN: 1.0,       // a visitor in the deaths sizes eases to the papers sizes
  MORPH_AFTER: 0.4,   // the size change starts this long after its line
  MORPH_DUR: 3.5,
  PULL: 4.5,          // the flight home
  UNMORPH0: 1.2,      // the sizes go back, from this far into the flight home
  UNMORPH1: 2.6,
  TAIL: 1.0,          // the resting turn after landing, before the end
};

// The words that do not change with the data.
// The keys keep their first names (the check tools read them); the words
// are the ones a first-time viewer reads.
export const EDGE_WORDS = {
  attention: 'This map is arranged by how much each disease is studied.',
  centre: 'At its centre: the disease the world studies most.',
  outward: 'The further from the centre, the less a disease is studied.',
  far: 'From out here, the centre of the map is far away.',
  deaths: 'Now size every disease by the people it kills.',
  distance: 'Distance from the centre shows how little a disease is studied.',
  notDeaths: 'It is not how many people it kills.',
  deathsData: 'Deaths: the latest worldwide estimate for each disease.',
  ring: 'The ring around each ball shows its research papers.',
  // What a ring with no ball and a dashed ring mean: the prologue's of "One
  // minute", one copy.
  emptyRing: PROLOGUE.ringSwap,
};

// An English ordinal: 1st, 2nd, 3rd, 4th, ... 11th, 12th, 13th, 21st, 101st,
// 111th, 112th, 113th, 121st.
export function ordinal(n) {
  const v = Math.abs(Math.trunc(n));
  const teen = v % 100;
  const suf = teen >= 11 && teen <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][v % 10] || 'th';
  return `${Math.trunc(n)}${suf}`;
}

const isGlobal = (d) => ringGroup(d) === GROUP.GLOBAL;
const count = (n, unit) => `${fmtFull(n)} ${unit}${n === 1 ? '' : 's'}`;
const noStop = (text) => String(text).replace(/\.+$/, '');
const readS = (text) => readMs(text) / 1000;

// Every disease's place by research papers, most first: the order the layout
// uses (rank 1 at the centre). Equal counts keep the data's order, as the
// layout's sort does. Returns the indices in rank order.
export function edgeRanking(diseases) {
  return diseases.map((d, i) => i).sort((a, b) => diseases[b].papers - diseases[a].papers || a - b);
}

// The opening film's hero: the disease whose id the film flies to
// (OvertureSequence.jsx FILM_HERO_ID), looked up through the id map. With no
// such disease (an altered data set), the rule the hero answers to today
// (minuteStory.js minuteSubjects: the largest worldwide death count).
export function filmHero(diseases, idMap) {
  const ids = idMap || Object.fromEntries(diseases.map((d, i) => [d.id, i]));
  const i = ids[FILM_HERO_ID];
  return i != null && i >= 0 && i < diseases.length ? i : minuteSubjects(diseases).hero;
}

/**
 * The four stops, in flight order: { i, rank, role }. Stop 1 ('centre'): rank
 * 1. Stop 2 ('inner'): among the diseases with a worldwide death count in the
 * inner half of the ranks, the most deaths, not the opening film's hero and
 * not stop 1. Stop 3 ('outer'): the same in the outer half. Stop 4 ('edge'):
 * the last rank. A rule that finds no disease leaves its stop out.
 * @param {object[]} diseases @param {number} [hero] the film hero's index
 */
export function edgeStops(diseases, hero = filmHero(diseases)) {
  const order = edgeRanking(diseases);
  const n = order.length;
  if (!n) return [];
  const rank = new Map(order.map((i, k) => [i, k + 1]));
  const half = Math.floor(n / 2);
  const first = order[0];
  const last = n > 1 ? order[n - 1] : -1;
  const most = (from, to, skip) => {
    let best = -1;
    for (let k = from; k < to; k++) {
      const i = order[k];
      if (skip.includes(i) || !isGlobal(diseases[i])) continue;
      if (best < 0 || diseases[i].mortality > diseases[best].mortality) best = i;
    }
    return best;
  };
  const inner = most(0, half, [first, hero, last]);
  const outer = most(half, n, [first, inner, last]);
  const out = [{ i: first, rank: 1, role: 'centre' }];
  if (inner >= 0) out.push({ i: inner, rank: rank.get(inner), role: 'inner' });
  if (outer >= 0) out.push({ i: outer, rank: rank.get(outer), role: 'outer' });
  if (last >= 0) out.push({ i: last, rank: n, role: 'edge' });
  return out;
}

// The caption of a stop between the centre and the edge.
function middleCaption(id, d, rank, total, t) {
  const lines = [`${plainName(d)} is the ${ordinal(rank)} most studied of ${total} diseases.`, `It kills ${fmtWord(d.mortality)} people a year.`];
  return paced(id, t, 0, lines, `${count(d.papers, 'research paper')}. ${noStop(plainSource(d))}.`);
}

/**
 * The whole play: its captions in order and the times of its shots, from the
 * stops and the reading rule. `T`: open1 (the flight to stop 1 starts),
 * seats[k] and outs[k] (each close hold), legs[k] (the flight into stop k
 * starts; legs[0] = open1), look0 (the flight out to the look back), lookSeat,
 * morph0 and morph1 (papers sizes to deaths sizes), pull0 and pull1 (the
 * flight home), unmorph0 and unmorph1 (the sizes back), end, and acts (the
 * times Space jumps to: the start, each flight to a stop (the first one
 * included, so one press in the opening lands on stop 1), the look back, the
 * flight home).
 */
export function edgeTimeline(diseases, stops) {
  const E = EDGE;
  const total = diseases.length;
  const captions = [];
  const T = { open1: E.OPEN, seats: [], outs: [], legs: [], look0: 0, lookSeat: 0 };
  let outward = false;
  // A flight that starts at `t0` and is at least `min` long; the first one
  // after the centre carries the "further from the centre" line.
  const leg = (t0, min) => {
    if (outward || !captions.length) return t0 + min;
    outward = true;
    const c = paced('outward', t0 + E.LEG_LINE, 0, [EDGE_WORDS.outward], null);
    captions.push(c);
    return Math.max(t0 + min, c.end + E.GAP);
  };
  let t = 0;
  stops.forEach((s, k) => {
    const d = diseases[s.i];
    let c;
    let seat;
    if (k === 0) {
      seat = E.OPEN + E.TRAVEL_IN;
      T.legs.push(E.OPEN);
      if (s.role === 'centre') {
        c = paced('centre', E.LINE0, 0, [EDGE_WORDS.attention, EDGE_WORDS.centre],
          `${plainName(d)}: ${count(d.papers, 'research paper')}.`, null, { at: [0, seat], dataFrom: 1 });
      }
    } else {
      T.legs.push(t);
      seat = leg(t, E.LEG);
    }
    if (!c && s.role === 'edge') {
      c = paced('edge', seat, 0, [`And at the very edge: ${plainName(d)}.`, `${count(d.papers, 'research paper')}. The least studied of all ${total}.`],
        `${noStop(plainSource(d))}.`);
    } else if (!c) {
      c = middleCaption(s.role, d, s.rank, total, seat);
    }
    captions.push(c);
    T.seats.push(seat);
    t = Math.max(seat + E.HOLD_MIN, c.end + E.GAP);
    T.outs.push(t);
  });
  T.look0 = t;
  T.lookSeat = leg(t, E.LOOK_TRAVEL);
  const far = paced('far', T.lookSeat, 0, [EDGE_WORDS.far], null);
  captions.push(far);
  // The look back in two captions. The first comes as the sizes start to
  // change, with the ring explained as the rings appear (its small line from
  // the first line), then what an empty ring and a dashed ring mean (its
  // swap). The second says what distance means.
  const deaths = paced('deaths', far.end + E.GAP, 0, [EDGE_WORDS.deaths], EDGE_WORDS.ring, EDGE_WORDS.emptyRing);
  captions.push(deaths);
  const distance = paced('distance', deaths.end + E.GAP, 0, [EDGE_WORDS.distance, EDGE_WORDS.notDeaths], EDGE_WORDS.deathsData);
  captions.push(distance);
  T.morph0 = deaths.t + E.MORPH_AFTER;
  T.morph1 = T.morph0 + E.MORPH_DUR;
  T.pull0 = Math.max(distance.end + E.GAP, T.morph1);
  T.unmorph0 = T.pull0 + E.UNMORPH0;
  T.unmorph1 = T.pull0 + E.UNMORPH1;
  T.pull1 = T.pull0 + E.PULL;
  T.end = T.pull1 + E.TAIL;
  T.acts = [0, ...T.legs, T.look0, T.pull0];
  return { captions, T };
}

// The captions alone: { id, t, end, lines, lineTimes, data, dataFrom?, swap? }.
export function edgeCaptions(diseases, stops) {
  return edgeTimeline(diseases, stops).captions;
}

// The cues, as the minute's: one per caption line, the swapped small line, a
// clear at each end, and 'end' at the story's end (`end`; from the captions'
// own timeline when absent: the look back's last caption, and the size
// change that starts with its first, 'deaths').
export function edgeCues(captions, end) {
  let e = end;
  if (e == null) {
    const last = captions[captions.length - 1];
    const sizes = captions.find((c) => c.id === 'deaths') || last;
    e = (last ? Math.max(last.end + EDGE.GAP, sizes.t + EDGE.MORPH_AFTER + EDGE.MORPH_DUR) : 0) + EDGE.PULL + EDGE.TAIL;
  }
  return minuteCues(captions, e);
}

const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const smooth01 = (x) => { const c = clamp01(x); return c * c * (3 - 2 * c); };
const sramp = (t, a, b) => smooth01((t - a) / (b - a));
const lramp = (t, a, b) => clamp01((t - a) / (b - a));
const DISSOLVE = 0.3;

/**
 * The grade at story time t, into `o`: the field keeps its colours (no drain,
 * the standing rim on), and the spheres keep their papers sizes (so their
 * rings, which show only when a sphere leaves its papers size, stay hidden)
 * until the look back, where they take their deaths sizes, and back during
 * the flight home. `base` 1: a visitor already in the deaths sizes eases to
 * the papers sizes first and ends in deaths sizes again. Reduced motion: the
 * ramps are 300 ms dissolves. `T`: edgeTimeline(...).T.
 */
export function edgeFx(t, o = {}, T, base = 0, reduced = false) {
  o.desat = 0; o.glowSuppress = 0; o.ember = 1;
  if (!T || !(t > 0) || t >= T.end) { o.morph = null; return o; }
  // Plain numbers, no closure: this runs every frame.
  const r = reduced ? lramp : sramp;
  const back1 = T.unmorph0 + (reduced ? DISSOLVE : T.unmorph1 - T.unmorph0);
  if (t >= back1) o.morph = null;
  else if (t >= T.unmorph0) o.morph = 1 + (base - 1) * r(t, T.unmorph0, back1);
  else if (t >= T.morph0) o.morph = r(t, T.morph0, T.morph0 + (reduced ? DISSOLVE : T.morph1 - T.morph0));
  else o.morph = base * (1 - r(t, 0, reduced ? DISSOLVE : EDGE.SIZE_IN));
  return o;
}

// The names the story shows (sceneRefs.storyLabels), built once per play:
// `acts[k]` from `times[k]` on, the same shape as the minute's label plan
// (minuteLabelPlan), so the engine's label index plays both. The start names
// the largest spheres; each stop is the subject, with its plain description,
// from halfway through the flight to it (stop 1 from the flight's start) to
// halfway through the next flight; the look back names up to 20 (phone 8)
// with the four stops pinned; while the sizes are deaths (from the size
// change on) only the stops that keep a sphere in those sizes stay pinned (a
// disease with no worldwide death figure has none, and its name would sit
// over nothing); none from the flight home on. Each act's pinned array is
// built here once, so the names change only when the act does.
export const EDGE_CAPS = {
  start: { cap: 6, capPhone: 2 },
  close: { cap: 6, capPhone: 2 },
  look: { cap: 20, capPhone: 8 },
};
export function edgeLabelPlan(stops, T, diseases) {
  const acts = [{ subject: -1, pinned: [], ...EDGE_CAPS.start }];
  const times = [0];
  stops.forEach((s, k) => {
    acts.push({ subject: s.i, pinned: [], ...EDGE_CAPS.close });
    times.push(k === 0 ? T.open1 : (T.legs[k] + T.seats[k]) / 2);
  });
  acts.push({ subject: -1, pinned: stops.map((s) => s.i), ...EDGE_CAPS.look });
  times.push((T.look0 + T.lookSeat) / 2);
  if (diseases && T.morph0 < T.pull0) {
    const drawn = stops.filter((s) => diseases[s.i] && hasSphere(ringGroup(diseases[s.i]))).map((s) => s.i);
    acts.push({ subject: -1, pinned: drawn, ...EDGE_CAPS.look });
    times.push(T.morph0);
  }
  acts.push(null);
  times.push(T.pull0);
  return { acts, times, pinned: [], pins: [] };
}
