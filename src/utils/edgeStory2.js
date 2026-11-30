// "Fly to the edge v2": the same flight as version 1 (edgeStory.js), the same
// four stops and the same facts, in about half the time, as one fast move
// with motion graphics. Version 1's stops, seats and flight paths are used as
// they are (the camera plan is edgePlanSteps in MinuteStory.jsx); this module
// gives the shorter clock, the fewer caption lines, the grade and the effect
// channels. Pure, built like version 1's: plain numbers, captions as data the
// engine's cues fire once, every channel a function of one clock. Effect
// components only read the channels (sceneRefs.cine) and the per play data
// (sceneRefs.cineData).
import { edgeRanking, edgeStops, ordinal } from './edgeStory';
import { paced, PROLOGUE } from './minuteStory';
import { plainName, plainSource } from '../content/plainWords';
import { fmtFull, fmtWord } from './captions';
import { sceneRefs } from '../sceneRefs';

// The clock, in seconds, and the shapes of the camera moves.
export const EDGE2 = {
  LINE0: 0.3,          // the first caption line, after the press
  OPEN: 0.9,           // the camera keeps turning while the seats are found
  TRAVEL_IN: 2.6,      // from home to the first stop
  HOLD_MIN: 3.2,       // the shortest close hold
  LEG: 2.2,            // a flight between two stops
  GAP: 0.2,            // between one caption's end and the next shot
  LOOK_TRAVEL: 2.6,    // from the last stop out to the look back
  SIZE_IN: 0.6,        // a visitor in the deaths sizes eases to the papers sizes
  MORPH_AFTER: 0.3,    // the size wave starts this long after its line
  MORPH_DUR: 2.6,
  PULL_AFTER: 1.2,     // the flight home starts this long after the last line, at the least
  PULL: 3.0,           // the flight home
  UNMORPH0: 0.6,       // the sizes go back, from this far into the flight home
  UNMORPH1: 1.6,
  TAIL: 0.6,           // the resting turn after landing, before the end
  // Shapes.
  ROLL_DEG: 10,        // the bank through a flight
  ROLL_LOOK_DEG: 14,   // the bank of the pull out to the look back
  FOV_LAUNCH: 14,      // degrees added to the view at the peak of the launch
  FOV_LEG: 8,          // of a leg
  FOV_PULL: 10,        // of the pull out and the flight home
  PUSH_FRAC: 0.06,     // the push in of a close hold, a share of the distance to the target
  PUSH_OUT: 0.5,       // the push in eases back over this long after its hold
  SHOCK: 0.9,          // an arrival shockwave's length
  LAND: 0.5,           // the counter's landing decays over this long
  WAVE_WIDTH: 0.18,    // the size wave's front, a share of the rim's distance
  LOOK_TURN_DEG: 32,   // the look back's turn over its hold (version 1: 8)
  LOOK_PUSH: 0.18,     // and how much closer to the map's centre it ends
};

// The words that do not change with the data. `centre` and `edge` are the
// two sentences of the first caption.
export const EDGE2_WORDS = {
  centre: 'The most studied diseases sit at the centre.',
  edge: 'The least, at the edge.',
  deaths: 'Now each sphere is sized by the people it kills.',
  deathsData: 'Deaths: the latest worldwide estimate for each disease.',
  distance: 'Far from the centre means little studied, not few deaths.',
  // Why some diseases have no sphere in the deaths sizes: one copy, the
  // prologue's of "One minute" (as version 1).
  noSphere: PROLOGUE.noSphere,
};

// The opening story (kind 'intro'): v2's flight as what a first-time visitor
// sees after the title page, with three stops (v2's inner half stop left
// out) and four additions: what a sphere is and where its size comes from,
// before the flight; where the deaths come from, at the look back; one named
// fact on the opening film's hero, with a ring around its sphere (mark); a
// hand over line. It opens on a fade up from the dark the title leaves (dip).
export const INTRO = {
  DIP_UP: 0.9,         // the fade up from the dark sheet at the start
  LINE0: 0.6,          // the first caption line, once the picture is up
  MARK_IN: 0.4,        // the hero's ring draws in over this long
  MARK_OUT: 0.4,       // and goes over this long before its caption ends
  ONLY_FROM: 11,       // a hero ranked this far out or further is "only" that
  LOOK_TURN_DEG: 44,   // the look back's turn (it holds longer than v2's)
  LOOK_PUSH: 0.18,
};

export const INTRO_WORDS = {
  what1: 'Each sphere is a disease.',
  what2: 'Its size is its research papers on PubMed.',
  whatData: 'PubMed is the public index of medical research.',
  deathsData: 'Deaths: World Health Organization and other worldwide health studies.',
  explore: 'Click any sphere to explore.',
  exploreTouch: 'Tap any sphere to explore.',
};

// The opening's stops: v2's without the inner half's.
export function introStops(diseases) {
  return edgeStops(diseases).filter((s) => s.role !== 'inner');
}

const noStop = (text) => String(text).replace(/\.+$/, '');
const validIndex = (i, n) => Number.isInteger(i) && i >= 0 && i < n;

/**
 * The whole play: its captions in order and the times of its shots, in the
 * shapes of edgeTimeline's (edgeStory.js), from the stops and the reading
 * rule. The counter block carries rank and research papers, so no caption
 * repeats them: the first caption says how the map is arranged, the middle
 * stops say how many people each kills, the edge says it is the least
 * studied, the look back says what the sizes now show and what distance
 * means. The last caption stays up while the flight home begins.
 * `opts.intro` ({ hero, touch }): the opening's form. It opens on what a
 * sphere is (`what`), the flight starts once that is read, the look back's
 * small line says where the deaths come from (no swap), the hero's named
 * fact follows it (left out when `hero` is not a disease index), the
 * distance caption carries why some spheres are gone, and a hand over line
 * (`touch`: the touch screen's words) ends it. `T` gains dip1, hero0, hero1
 * and heroI (0, 0, 0 and -1 for v2).
 */
export function edge2Timeline(diseases, stops, opts = {}) {
  const E = EDGE2;
  const intro = opts.intro || null;
  const total = diseases.length;
  const captions = [];
  const T = { open1: E.OPEN, seats: [], outs: [], legs: [], look0: 0, lookSeat: 0 };
  let first;
  if (intro) {
    const what = paced('what', INTRO.LINE0, 0, [INTRO_WORDS.what1, INTRO_WORDS.what2], INTRO_WORDS.whatData, null, { dataFrom: 1 });
    captions.push(what);
    first = paced('centre', what.end + E.GAP, 0, [EDGE2_WORDS.centre, EDGE2_WORDS.edge], null);
    T.open1 = first.t + (E.OPEN - E.LINE0);
  } else {
    first = paced('centre', E.LINE0, 0, [EDGE2_WORDS.centre, EDGE2_WORDS.edge], null);
  }
  captions.push(first);
  let t = 0;
  stops.forEach((s, k) => {
    const d = diseases[s.i];
    let seat;
    let c = null;
    if (k === 0) {
      T.legs.push(T.open1);
      seat = T.open1 + E.TRAVEL_IN;
    } else {
      T.legs.push(t);
      seat = t + E.LEG;
    }
    if (k === 0) {
      c = first;
    } else if (s.role === 'edge') {
      c = paced('edge', seat, 0, [`The least studied of all ${fmtFull(total)} diseases.`], `${noStop(plainSource(d))}.`);
      captions.push(c);
    } else {
      c = paced(s.role, seat, 0, [`${plainName(d)} kills ${fmtWord(d.mortality)} people a year.`], `${noStop(plainSource(d))}.`);
      captions.push(c);
    }
    T.seats.push(seat);
    t = Math.max(seat + E.HOLD_MIN, c.end + E.GAP);
    T.outs.push(t);
  });
  if (!stops.length) t = Math.max(T.open1, first.end + E.GAP);
  T.look0 = t;
  T.lookSeat = t + E.LOOK_TRAVEL;
  const deaths = intro
    ? paced('deaths', T.lookSeat, 0, [EDGE2_WORDS.deaths], INTRO_WORDS.deathsData, null)
    : paced('deaths', T.lookSeat, 0, [EDGE2_WORDS.deaths], EDGE2_WORDS.deathsData, EDGE2_WORDS.noSphere);
  captions.push(deaths);
  T.dip1 = intro ? INTRO.DIP_UP : 0;
  T.hero0 = 0; T.hero1 = 0; T.heroI = -1;
  let prev = deaths;
  if (intro && validIndex(intro.hero, total)) {
    const d = diseases[intro.hero];
    const rank = edgeRanking(diseases).indexOf(intro.hero) + 1;
    const hero = paced('hero', deaths.end + E.GAP, 0, [
      `${plainName(d)} kills ${fmtWord(d.mortality)} people a year.`,
      `It is ${rank >= INTRO.ONLY_FROM ? 'only ' : ''}the ${ordinal(rank)} most studied of ${fmtFull(total)}.`,
    ], `${noStop(plainSource(d))}.`);
    captions.push(hero);
    T.hero0 = hero.t; T.hero1 = hero.end; T.heroI = intro.hero;
    prev = hero;
  }
  const distance = paced('distance', prev.end + E.GAP, 0, [EDGE2_WORDS.distance], intro ? EDGE2_WORDS.noSphere : null);
  captions.push(distance);
  T.morph0 = deaths.t + E.MORPH_AFTER;
  T.morph1 = T.morph0 + E.MORPH_DUR;
  T.pull0 = Math.max(distance.t + E.PULL_AFTER, T.morph1);
  T.unmorph0 = T.pull0 + E.UNMORPH0;
  T.unmorph1 = T.pull0 + E.UNMORPH1;
  T.pull1 = T.pull0 + E.PULL;
  T.end = Math.max(T.pull1 + E.TAIL, distance.end + E.GAP);
  if (intro) {
    const explore = paced('explore', distance.end + E.GAP, 0, [intro.touch ? INTRO_WORDS.exploreTouch : INTRO_WORDS.explore], null);
    captions.push(explore);
    T.end = Math.max(T.pull1 + E.TAIL, explore.end + E.GAP);
  }
  T.acts = [0, ...T.legs, T.look0, T.pull0];
  return { captions, T };
}

const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const smooth01 = (x) => { const c = clamp01(x); return c * c * (3 - 2 * c); };
const sramp = (t, a, b) => smooth01((t - a) / (b - a));
const lramp = (t, a, b) => clamp01((t - a) / (b - a));
// The inverse of smooth01 on 0..1.
const unsmooth01 = (y) => 0.5 - Math.sin(Math.asin(1 - 2 * clamp01(y)) / 3);
const DISSOLVE = 0.3;
const DEG = Math.PI / 180;

/**
 * The grade at story time t, into `o`: the contract of edgeFx (no drain, the
 * standing rim on, `morph` the papers to deaths blend or null). `morph` rises
 * linearly from 0 at morph0 to 1 at morph1 (the size wave gives each sphere
 * its own timing from it) and goes back during the flight home as version 1's
 * does. `base` 1: a visitor already in the deaths sizes eases to the papers
 * sizes first and ends in them again. Reduced motion: 300 ms dissolves.
 */
export function edge2Fx(t, o = {}, T, base = 0, reduced = false) {
  o.desat = 0; o.glowSuppress = 0; o.ember = 1;
  if (!T || !(t > 0) || t >= T.end) { o.morph = null; return o; }
  const back1 = T.unmorph0 + (reduced ? DISSOLVE : T.unmorph1 - T.unmorph0);
  if (t >= back1) o.morph = null;
  else if (t >= T.unmorph0) o.morph = 1 + (base - 1) * (reduced ? lramp(t, T.unmorph0, back1) : sramp(t, T.unmorph0, back1));
  else if (t >= T.morph0) o.morph = lramp(t, T.morph0, T.morph0 + (reduced ? DISSOLVE : T.morph1 - T.morph0));
  else o.morph = base * (1 - (reduced ? lramp(t, 0, DISSOLVE) : sramp(t, 0, EDGE2.SIZE_IN)));
  return o;
}

// The channels at rest (sceneRefs.cine). See the design's Channels table.
export const CINE_REST = Object.freeze({
  on: false, t: 0, warp: 0, roll: 0, fovAdd: 0, push: 0, bars: 0, hud: 0,
  rank: 1, papers: 0, land: 0, rings: 0, ringRank: 0, shockI: -1, shockK: 0, route: 0, wave: -1,
  dip: 0, markI: -1, mark: 0,
});

// Every field but `on` to its rest value.
export function restInto(out) {
  out.t = 0; out.warp = 0; out.roll = 0; out.fovAdd = 0; out.push = 0; out.bars = 0; out.hud = 0;
  out.rank = 1; out.papers = 0; out.land = 0; out.rings = 0; out.ringRank = 0;
  out.shockI = -1; out.shockK = 0; out.route = 0; out.wave = -1;
  out.dip = 0; out.markI = -1; out.mark = 0;
  return out;
}

// The flights, by index f: 0 the launch (home to stop 1), 1..m-1 the legs
// into stops 2..m, m the pull out to the look back, m + 1 the flight home.
function flightStart(T, f, m) {
  if (f < m) return T.legs[f];
  return f === m ? T.look0 : T.pull0;
}
function flightEnd(T, f, m) {
  if (f < m) return T.seats[f];
  return f === m ? T.lookSeat : T.pull1;
}
function fovPeak(f, m) {
  if (f === 0 && m > 0) return EDGE2.FOV_LAUNCH;
  return f >= m ? EDGE2.FOV_PULL : EDGE2.FOV_LEG;
}

// The counter's rank at t: whole at a stop, eased between the stops' ranks
// on each leg (reduced: it steps at each seat).
function rankAt(t, T, stops, reduced) {
  const m = stops.length;
  if (!m) return 1;
  let k = -1;
  for (let j = 0; j < m; j++) if (t >= T.seats[j]) k = j;
  if (k < 0) return stops[0].rank;
  if (k + 1 < m && !reduced && t >= T.legs[k + 1]) {
    const a = stops[k].rank, b = stops[k + 1].rank;
    return a + (b - a) * sramp(t, T.legs[k + 1], T.seats[k + 1]);
  }
  return stops[k].rank;
}

/**
 * The effect channels at story time t, into `out` (every field of CINE_REST
 * but `on`). `data`: edge2Data(...). Plain numbers, no closure and no
 * allocation: this runs every frame. Reduced motion: no streaks, bank, wider
 * view, push in, landing or shockwave, no wave (the sizes dissolve), the
 * counter steps instead of spinning.
 */
export function edge2Cine(t, out, T, data, reduced = false) {
  if (!T || !data || !(t > 0) || t >= T.end) {
    restInto(out);
    // The opening's first frame (its press) is already dark: the fade up
    // starts from the sheet, never from one bright frame.
    if (T && data && t === 0 && T.dip1 > 0) out.dip = 1;
    return out;
  }
  const E = EDGE2;
  const stops = data.stops;
  const m = stops.length;
  out.t = t;

  // The flights: streaks, bank and the wider view.
  out.warp = 0; out.roll = 0; out.fovAdd = 0;
  if (!reduced) {
    for (let f = 0; f < m + 2; f++) {
      const a = flightStart(T, f, m), b = flightEnd(T, f, m);
      if (!(t > a && t < b)) continue;
      const p = (t - a) / (b - a);
      const s = Math.sin(Math.PI * p);
      out.warp = s * s;
      const amp = (f === m ? E.ROLL_LOOK_DEG : E.ROLL_DEG) * DEG;
      out.roll = (f % 2 === 0 ? 1 : -1) * amp * s;
      // Peaks a third of the way into the first 85 percent, then 0.
      const q = p / 0.85;
      out.fovAdd = q < 1 - 1e-9 ? fovPeak(f, m) * 6.75 * q * (1 - q) * (1 - q) : 0;
      break;
    }
  }

  // The push in of each close hold, easing back over PUSH_OUT after it.
  out.push = 0;
  if (!reduced) {
    for (let k = 0; k < m; k++) {
      const s0 = T.seats[k], s1 = T.outs[k];
      if (t >= s0 && t <= s1) { out.push = sramp(t, s0, s1); break; }
      if (t > s1 && t < s1 + E.PUSH_OUT) { out.push = 1 - sramp(t, s1, s1 + E.PUSH_OUT); break; }
    }
  }

  out.bars = sramp(t, 0, 0.6) * (1 - sramp(t, T.end - 1, T.end));
  out.hud = m ? sramp(t, T.seats[0] - 0.5, T.seats[0]) * (1 - sramp(t, T.look0, T.look0 + 0.6)) : 0;

  // The counter.
  const rank = rankAt(t, T, stops, reduced);
  out.rank = rank;
  const ri = Math.round(rank) - 1;
  out.papers = ri >= 0 && ri < data.papersByRank.length ? data.papersByRank[ri] : 0;

  // The landing and the shockwave of the latest seat.
  out.land = 0; out.shockI = -1; out.shockK = 0;
  if (!reduced) {
    for (let k = m - 1; k >= 0; k--) {
      const s = T.seats[k];
      if (t < s) continue;
      if (t - s < E.LAND) out.land = 1 - (t - s) / E.LAND;
      if (t - s < E.SHOCK) { out.shockI = stops[k].i; out.shockK = (t - s) / E.SHOCK; }
      break;
    }
  }

  // The orbit rings and the route line.
  const ringsIn = m > 1 ? T.legs[1] : T.look0;
  const gone = 1 - sramp(t, T.pull0, T.pull0 + 1.2);
  out.rings = sramp(t, ringsIn, ringsIn + 0.6) * gone;
  out.ringRank = m && t >= T.seats[m - 1] ? data.n : rank;
  // Reduced motion: no draw on, a 0.6 s fade in whole.
  out.route = (reduced ? lramp(t, T.lookSeat - 0.4, T.lookSeat + 0.2) : sramp(t, T.lookSeat - 0.4, T.lookSeat + 1.4)) * gone;

  // The size wave.
  if (reduced || t < T.morph0 || t >= T.unmorph0) out.wave = -1;
  else out.wave = lramp(t, T.morph0, T.morph1);

  // The opening's fade up from dark, and the ring around its hero while the
  // named fact is up (reduced motion: 0.3 s linear fades).
  out.dip = T.dip1 > 0 ? 1 - sramp(t, 0, T.dip1) : 0;
  const h0 = T.hero0 || 0, h1 = T.hero1 || 0;
  if (h1 > h0) {
    out.markI = T.heroI;
    out.mark = reduced
      ? lramp(t, h0, h0 + DISSOLVE) * (1 - lramp(t, h1 - DISSOLVE, h1))
      : sramp(t, h0, h0 + INTRO.MARK_IN) * (1 - sramp(t, h1 - INTRO.MARK_OUT, h1));
  } else {
    out.markI = -1; out.mark = 0;
  }
  return out;
}

/**
 * What does not change during a play: { stops, n, rankOrder, ringRanks,
 * ringTimes, T, papersByRank, hero }. `rankOrder[k]` is the disease index at rank
 * k + 1; `ringRanks` every stop's rank and every 10th rank, sorted, once each
 * (none past the last stop's rank, which the counter never reaches);
 * `ringTimes[k]` the story time the counter first reaches `ringRanks[k]`;
 * `papersByRank[k]` the research papers of the disease at rank k + 1.
 * `reduced`: the counter steps at each seat, so do the ring times; kept as
 * `reduced` for the layers that draw (the hero's ring draws whole). `hero`:
 * the opening's named disease (T.heroI), -1 for v2.
 */
export function edge2Data(diseases, stops, T, reduced = false) {
  const order = edgeRanking(diseases);
  const n = order.length;
  const rankOrder = Int16Array.from(order);
  const papersByRank = Float64Array.from(order, (i) => diseases[i].papers);
  const top = stops.length ? Math.max(...stops.map((s) => s.rank)) : 1;
  const set = new Set(stops.map((s) => s.rank));
  for (let r = 10; r <= top; r += 10) set.add(r);
  const ringRanks = [...set].filter((r) => r >= 1 && r <= top).sort((a, b) => a - b);
  const ringTimes = ringRanks.map((R) => {
    if (!stops.length || R <= stops[0].rank) return 0;
    // Reduced motion: the counter steps at each seat (rankAt), so a ring is
    // reached at the seat of the first stop at or past its rank.
    if (reduced) {
      for (let k = 1; k < stops.length; k++) if (stops[k].rank >= R) return T.seats[k];
      return T.seats[stops.length - 1];
    }
    for (let k = 1; k < stops.length; k++) {
      const a = stops[k - 1].rank, b = stops[k].rank;
      if (R > b) continue;
      const p = unsmooth01((R - a) / (b - a));
      return T.legs[k] + p * (T.seats[k] - T.legs[k]);
    }
    return T.seats[stops.length - 1];
  });
  return { stops: stops.map((s) => ({ ...s })), n, rankOrder, ringRanks, ringTimes, T, papersByRank, hero: T.heroI ?? -1, reduced: !!reduced };
}

/**
 * The morph progress, 0..1, of a sphere at `share` (its distance from the
 * centre over the rim's) when the wave's front is at `wave`: -1 when there is
 * no wave. Wave 1 gives 1 for every share in 0..1.
 */
export function edge2WaveProgress(wave, share) {
  if (!(wave >= 0)) return -1;
  return smooth01((wave * (1 + EDGE2.WAVE_WIDTH) - share) / EDGE2.WAVE_WIDTH);
}

/**
 * The glide home after Escape or "skip story": the channels as they stood at
 * the release (`from`, a copy), eased to rest into `out` by `k` (0..1, the
 * grade's own factor in the engine's release). A wave in progress eases to
 * the visitor's own sizes (`base` 0: the front back to 0; 1: on to 1); the
 * counter eases back to rank 1 with its papers read from the data at the
 * rank it shows; the shockwave's disease holds and its ring runs on out to
 * its end (shockK to 1, where it has faded), never back onto the sphere; the
 * story clock runs on by `since` (seconds since the release began), so the
 * streaks keep moving while they fade. No allocation.
 */
export function edge2Release(from, out, k, base, data, since = 0) {
  const keep = 1 - k;
  out.t = from.t + since;
  out.warp = from.warp * keep; out.roll = from.roll * keep; out.fovAdd = from.fovAdd * keep;
  out.push = from.push * keep; out.bars = from.bars * keep; out.hud = from.hud * keep;
  out.land = from.land * keep; out.rings = from.rings * keep; out.route = from.route * keep;
  out.shockI = from.shockI; out.shockK = from.shockK + (1 - from.shockK) * k;
  out.rank = from.rank + (1 - from.rank) * k;
  out.ringRank = from.ringRank * keep;
  const ri = Math.round(out.rank) - 1;
  out.papers = data && ri >= 0 && ri < data.papersByRank.length ? data.papersByRank[ri] : from.papers * keep;
  out.wave = from.wave < 0 ? -1 : from.wave + ((base > 0 ? 1 : 0) - from.wave) * k;
  out.dip = from.dip * keep; out.mark = from.mark * keep; out.markI = from.markI;
  return out;
}

/**
 * The size wave's hand-off after a claim. A claim (a sphere click, a view
 * change, another story) puts the channels at rest in one frame, wave -1 with
 * them, and the spheres would jump from the wave's sizes (each its own
 * progress by its distance) to the plain morph's (one lagged progress for
 * all), which no single morph value can match. So the drawing side keeps the
 * eases it drew on the last wave frame (`hold`, one per sphere) and lets go
 * of them over WAVE_HANDOFF seconds into the live ones. Only when the wave
 * goes with the channels off: inside a play (the wave's own end, a seek) the
 * picture stays a function of the clock alone. `h` ({ live, k }) is the
 * caller's; returns the weight of the held eases this frame (1 on the first
 * frame after the claim, 0 when there is nothing to hold). No allocation.
 */
export const WAVE_HANDOFF = 0.4;
export function waveHandoffStep(h, wave, on, dt) {
  if (wave >= 0) { h.live = true; h.k = 0; return 0; }
  if (h.live) { h.live = false; h.k = on ? 0 : 1; return h.k; }
  if (h.k > 0) h.k = Math.max(0, h.k - (dt > 0 ? dt : 0) / WAVE_HANDOFF);
  return smooth01(h.k);
}
/** A sphere's ease under the hand-off: its live ease `e` and held ease `held` at weight `w`. */
export function waveHandoffEase(e, held, w) {
  if (!(w > 0)) return e;
  return w >= 1 ? held : e + (held - e) * w;
}

// Both at rest: the channels (every field, `on` false) and no play data.
export function settleCine() {
  const c = sceneRefs.cine;
  if (c) { restInto(c); c.on = false; }
  sceneRefs.cineData = null;
}
