import { useEffect, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import useStore from '../store';
import { sceneRefs } from '../sceneRefs';
import {
  buildTimeMachineData, accentPicks, ACCENT_BUDGET, ACCENT_MAX_RATE,
} from '../utils/timeMachineData';
import { fmtFull, fmtWord, captionNames } from '../utils/captions';
import { glossOf, plainName } from '../content/plainWords';
import { READ_PER_CHAR_MS } from '../utils/storyTiming';
import { fireRipple } from './SelectionRipple';
import {
  DUR, springStep, staggeredArrival, settleScale,
  TM_EXIT, TM_EXIT_FAST, TM_EXIT_REDUCED, TM_ENTER_DUR,
  TM_STAIR, TM_SETTLE, TM_SHRINK_INK, TM_MICRO, AMBIENT,
} from '../utils/motion';
import { TIER } from '../utils/tiers';
import { CC } from '../utils/constants';
import { fireGhosts, clearGhosts } from './GhostShells';
import { showMoverLabel, hideMoverLabel, syncMoverLabel } from './ui/MoverLabel';
import { morphRadiusAt, computeLagFactors } from './DiseaseNodes';
import TourBurst from './TourBurst';
import { filmLabelsOff } from './OvertureSequence';
import { DET, detonationPush, detonationMoment, flashColor, flashScale, burstCount } from '../utils/detonation';
// The exit's camera glide is the film's release glide, literally: same seat,
// same easeGlide, same residual, same arming window and decay. "The second
// handover must be indistinguishable from the first" (ADDENDUM 1 section 1) is
// not a code convenience, it is the point, so these are imported rather than
// restated.
import {
  SEAT, seatPos, easeGlide, handoverSpeed, sramp,
  HANDOVER_LEAD, HANDOVER_DECAY, REST_ROTATE_SPEED,
} from './OvertureSequence';

// The scrub engine's critically damped spring (DIRECTION section 3, scrubber
// interaction feel: "each node follows its target through a critically
// damped spring with a 120ms time constant").
const TAU = DUR.tick / 1000;

// The 2020 detonation's white-core flash (DIRECTION section 3, pause 3), stage
// 4: twice its old size, 200 ms on the clock rather than 12 rendered frames
// (83 ms at 144 Hz), and drawn with normal blending at a colour of luminance
// 0.80 so the frame stays under the bloom threshold (src/utils/detonation.js).
// A soft ball: full strength facing the lens, falling to nothing at its rim.
const FLASH_VERT = `
varying vec3 vN;
varying vec3 vV;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vN = normalize(normalMatrix * normal);
  vV = normalize(-mv.xyz);
  gl_Position = projectionMatrix * mv;
}`;
const FLASH_FRAG = `
uniform vec3 uColor;
uniform float uOpacity;
varying vec3 vN;
varying vec3 vV;
void main() {
  float ndv = max(dot(normalize(vN), normalize(vV)), 0.0);
  vec4 diffuseColor = vec4(uColor, uOpacity * ndv * ndv);
  vec3 outgoingLight = diffuseColor.rgb;
  #include <opaque_fragment>
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
// Drawn after every other transparent layer (halos -2, rings 1, particles 2).
const FLASH_ORDER = 10;

// Exit blend duration: how long `tm.exit` takes to ramp 0->1 after the machine
// closes, mixing the last Time Machine radius toward the normal
// papers/mortality radius before DiseaseNodes stops calling radiusAt at all.
// 1.10 s, up from 0.40 (ADDENDUM 1 section 1, and amendment A3, which adds
// travel beats to the over-700 ms exemption: "node travel is world motion and
// mass takes time"). Thirty-five years collapse back into the whole record,
// giants landing last. Every close uses it, automatic or manual.
const EXIT_DUR = TM_EXIT.radius.dur / 1000;
// The mirror, for header re-entry.
const ENTER_DUR = TM_ENTER_DUR / 1000;

// ─── Tour vocabulary (DIRECTION section 3 + 4, ADDENDUM 1 section 2.2) ───────
// The tour ratchets instead of lerping. A leg used to be one continuous eased
// tween from pause year to pause year, capped at six year-steps, so every
// intermediate year was motion blur: thirty-five years went by and the eye
// never got a before and an after. Now one year is 240 ms of travel plus a
// 120 ms dwell, and the dwell is the whole point — it is a still frame at a
// real year, which is what makes the change legible.
//
//   legs of 8 years or fewer   pure staircase, 360 ms a year
//   legs longer than 8 years   1.30 s sweep of the first S-6, then 6 stairs
//   single-year legs           650 ms, unchanged (2019->2020 keeps back.out)
//   the rewind                 1.30 s, unchanged, accents suppressed
//
// Shorter and far more legible, which is the whole trade: 30.30 s against the
// shipped 33.35 s.
const STEP = TM_STAIR.single / 1000;          // 0.65, a single-year leg
const STAIR_TRAVEL = TM_STAIR.travel / 1000;  // 0.24, one stair's travel
const STAIR_YEAR = TM_STAIR.year / 1000;      // 0.36, travel plus dwell
const SWEEP = TM_STAIR.sweep / 1000;          // 1.30, the long leg's rush
const REWIND = TM_STAIR.rewind / 1000;        // 1.30
// Inside the finale hold: the cooling line reads first, then the galaxy dims
// around rheumatic heart disease and the flatline caption takes the frame.
//
// 1.9, not 1.8, and the extra 100 ms is load-bearing rather than cosmetic
// (wave 1 concern 4). The exit opens FINALE_HOLD after the flatline cue, so the
// exit's own moment is FINALE_SPLIT + FINALE_HOLD into the finale hold; at 1.8
// that was 4.4 against a 4.5 s hold, and the tour's last 100 ms ran underneath
// a choreography that had already taken the frame. At 1.9 the two coincide
// exactly: `finaleExitAt(tl) === tl.end` for any file whose finale hold is the
// boarded one, the six holds still total 21.00 s and the tour still totals
// 30.30 s. FINALE_HOLD stays the addendum's own 2.6.
export const FINALE_SPLIT = 1.9;
// The 2020 camera move: a micro push-in onto the node that detonates, 15
// percent closer, so the shockwave leaves frame center rather than a corner.
// ── The 2020 camera move (round-5 gate, the round's only major) ─────────────
// A micro push-in onto the node that detonates, so the shockwave leaves frame
// centre rather than a corner. It used to be relative — 15 percent of the
// camera's own distance from the origin, applied as a distance from COVID-19 —
// and by 2020 it had inherited both HIV push-ins, so "15 percent closer"
// compounded into a seat 133 units from the origin: INSIDE a layout of radius
// 803, with hypertension 70 units off the lens rendering at 128 px against the
// ringed, captioned COVID-19 node's 50. The subject was out-silhouetted 2.6 to 1
// for the whole four-second climax, which is exactly the perspective-upstaging
// the client flagged once and the 2021 peak already fixes.
//
// It is now the same designed seat the HIV pauses take: a multiple of the
// layout's own radius on COVID-19's own ray, outside the layout, so the
// detonating node is the nearest body in frame and the hold is a still frame
// rather than a recovery. Still a push-in — 1.18 layout radii is nearer than the
// overview the peak returns to (camDist, 2.0 to 2.4 layout radii) — and the move
// still rides the year-step, so the eruption and the framing are one gesture.
// Measured by tools/verify-r6fix.mjs (r6fix-2020-hold): COVID-19 goes from 50 px
// behind hypertension's 152 to 30 px ahead of the field, for the whole hold.
export const DETONATION_SEAT = 1.18;
// ── The two HIV pauses' seats (round-5 gate, clarity) ───────────────────────
// These used to be relative push-ins (0.62 then 0.80 of the camera's own
// distance from the origin, applied as a distance from the node) and they had
// the detonation's disease in miniature: at 1996 the compounded pull left the
// camera 502 units out, i.e. INSIDE a layout whose own radius is 803, with
// leukemia 302 units off the lens at 25 px against the captioned HIV/AIDS node's
// 8.5. The caption's whole claim is that this node grew, and it was the
// twelfth-largest thing on screen.
//
// The fix is one rule, and it is geometric rather than aesthetic: a pause frames
// its subject from OUTSIDE the layout, on the subject's own ray. Then nothing
// can sit between the lens and the node to collect a perspective boost the data
// never earned, the subject is the nearest body in frame, and its size on screen
// is its size in the table. Both seats are fractions of the layout's own
// radius, measured from the origin along the node's own direction, so neither
// can inherit the other's drift and the pair reproduces from any approach.
//
// The direction's shape is unchanged: the camera still leaves the overview for
// these two pauses only, still drifts onto the node the caption is about, and
// still goes deeper for the fade (1.08 is nearer than 1.20). What changed is
// that "deeper" now means deeper toward the node rather than further into the
// crowd. Measured by tools/verify-r6fix.mjs (r6fix-hiv-pause): HIV/AIDS goes
// from 8.5 px and twelfth to 15 px and first, leading by 1.5x.
//
// The unit is the LAYOUT's own radius, not camDist, and that is load-bearing
// rather than a detail. camDist is 2.0x the layout on desktop and 2.4x in
// portrait — a wider seat, because a narrow viewport needs one to fit the same
// galaxy — so a camDist-relative seat silently framed mobile 70 percent further
// out and handed the pause straight back to heart disease (measured: HIV 4.8 px
// against heart disease 5.3 px). In layout radii the same number means the same
// framing on any viewport, and "outside the layout" becomes what it should have
// been all along: a value greater than 1.
export const HIV_SURGE_SEAT = 1.20;
export const HIV_FADE_SEAT = 1.08;
const COVID_EMBER = '#ff4d1a';
// The finale's isolation reaches the halos too: HighlightSystem can only dim
// instance colors, and an undimmed additive glow would keep 152 diseases
// burning around the one that never surged. Ramped over 480 ms, released the
// moment the focus does.
const FINALE_GLOW = 0.55;
const GLOW_RAMP = 0.48;

export const TOUR_HOLDS = [3.0, 3.5, 3.0, 4.0, 3.0, 4.5];

// How long the finale's closing shot holds after the flatline cue before the
// exit begins (ADDENDUM 1 section 1). This replaces FINALE_HANDOVER = 2.5 and
// the "Scrub the decades." chip, which is deleted from the automatic path
// entirely: the shipped sequence ended in a permanent park, and "the fix is not
// a smaller park, it is an exit".
export const FINALE_HOLD = 2.6;

/**
 * When the exit opens, on the tour's own clock: the flatline cue plus
 * FINALE_HOLD, capped at the timeline's end so a shorter (decade-only) data
 * file whose finale hold is under FINALE_SPLIT + FINALE_HOLD still exits rather
 * than running past its last frame. Pure, so the one moment the whole ending
 * restage hangs on is a unit test rather than a stopwatch.
 * @param {object} tl a timeline from buildTourTimeline
 */
export function finaleExitAt(tl) {
  if (!tl || !tl.pauses.length) return null;
  const lastPause = tl.pauseAt[tl.pauses.length - 1];
  return Math.min(lastPause + FINALE_SPLIT + FINALE_HOLD, tl.end);
}

// The exit's sound: moment 3's release pad, reused at -4 dB against the film's
// own (ADDENDUM 1 section 1, exit table t = 0.00).
export const EXIT_PAD_DB = -4;

const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);

/**
 * The layout's own radius: how far the furthest node sits from the origin. The
 * unit the pause seats are expressed in, so "outside the galaxy" is a number
 * greater than 1 on any viewport and after any data refresh, rather than a
 * fraction of a camDist that is itself 2.0x this on a desktop and 2.4x in
 * portrait. Recomputed per cue (a handful of times per tour) rather than cached,
 * because the positions are the live ones and a layout toggle moves them.
 * @param {Array<ArrayLike<number>>} curPos the store's live position array
 */
export function layoutRadius(curPos) {
  let m = 0;
  if (!curPos) return 1;
  for (let i = 0; i < curPos.length; i++) {
    const p = curPos[i];
    if (!p) continue;
    const L = Math.hypot(p[0], p[1], p[2]);
    if (L > m) m = L;
  }
  return m > 1e-6 ? m : 1;
}
const easeExpoOut = (p) => (p >= 1 ? 1 : 1 - Math.pow(2, -10 * p));
const easeSineInOut = (p) => -(Math.cos(Math.PI * p) - 1) / 2;
// back.out(1.2): the tour's single sanctioned overshoot, reserved for the
// detonation (DIRECTION section 4, two motion families).
const BACK_C1 = 1.2;
const BACK_C3 = BACK_C1 + 1;
const easeBackOut = (p) => 1 + BACK_C3 * Math.pow(p - 1, 3) + BACK_C1 * Math.pow(p - 1, 2);

/**
 * The tour's pause board, resolved against whatever span the data file actually
 * carries. Years outside the file are dropped and a collision with an earlier
 * pause is skipped, so a shorter (decade-only) file still produces a strictly
 * increasing board that opens on its first year and closes on its last.
 */
export function buildTourPauses(data, extra = null) {
  const first = data.yearStart;
  const last = data.yearStart + data.nYears - 1;
  const spec = [
    [first, 'rules'],
    [1996, 'hivSurge'],
    [2019, 'hivFade'],
    [2020, 'detonation'],
    [2021, 'peak'],
    [last, 'finale'],
  ];
  const out = [];
  for (let i = 0; i < spec.length; i++) {
    const [year, kind] = spec[i];
    const hold = TOUR_HOLDS[i] + ((extra && extra[kind]) || 0);
    if (year < first || year > last) continue;
    const prev = out[out.length - 1];
    if (prev && year <= prev.year) {
      // The closing shot always owns the last slot; anything else that lands on
      // an occupied year simply merges into it.
      if (kind === 'finale') out[out.length - 1] = { year, yearIdx: year - first, kind, hold };
      continue;
    }
    out.push({ year, yearIdx: year - first, kind, hold });
  }
  return out;
}

/**
 * One leg of the tour, appended to `segs` as a staircase (ADDENDUM 1 section
 * 2.2). Every segment carries the `kind` it belongs to and the year rate it
 * travels at, so the accent gate G2 ("suppressed whenever |d(year)/dt| exceeds
 * 4.0 years per second") is read off the timeline rather than differentiated
 * out of a noisy per-frame delta.
 *
 * The dwell is not a segment: it is the gap between one stair's `t1` and the
 * next stair's `t0`, which `tourYearAt` already resolves by holding the last
 * segment's destination. That keeps the year a step function of the clock with
 * no special case, and makes "held for at least 120 ms" a property of the
 * built timeline that a test can read.
 *
 * @returns {number} the clock time the leg ends at
 */
function pushLeg(segs, t0, from, to, reduced, detonation, cues) {
  const steps = Math.abs(to - from);
  if (steps === 0) return t0;
  if (reduced) {
    // Reduced motion: the whole leg collapses to a zero-duration step, exactly
    // as it did before the staircase existed. Rate is infinite by construction
    // and every accent is dropped anyway.
    segs.push({ t0, t1: t0, from, to, ease: easeExpoOut, kind: 'stepped', rate: Infinity });
    return t0;
  }
  if (steps === 1) {
    segs.push({
      t0, t1: t0 + STEP, from, to,
      ease: detonation ? easeBackOut : easeExpoOut,
      kind: 'single', rate: 1 / STEP,
    });
    return t0 + STEP;
  }
  const dir = to > from ? 1 : -1;
  let t = t0;
  let y = from;
  if (steps > TM_STAIR.stairCap) {
    // A rush of years, then an arrival that ticks.
    const swept = steps - TM_STAIR.sweepTail;
    const mid = from + dir * swept;
    // ADDENDUM 1 section 4 item 3: the sweep gets the bigger move (9 degrees of
    // truck, 6 percent of dolly) so the fast-forward has motion under it rather
    // than being a pure numeral change.
    if (cues) cues.push({ t, kind: 'camera-leg', deg: AMBIENT.leg.sweepDeg, dolly: AMBIENT.leg.sweepDolly, dur: SWEEP });
    segs.push({ t0: t, t1: t + SWEEP, from, to: mid, ease: easeSineInOut, kind: 'sweep', rate: swept / SWEEP });
    t += SWEEP;
    y = mid;
  }
  // The staircase's own move: 4 degrees of truck and 3 percent of dolly across
  // the whole run of stairs, both sine.inOut, released at the pause (the
  // pause's own camera cue fires on the frame the last stair lands and
  // overwrites this tween, which is what "the existing per-pause cues are
  // unchanged and still win" means in code).
  const stairT0 = t;
  while (y !== to) {
    const next = y + dir;
    segs.push({ t0: t, t1: t + STAIR_TRAVEL, from: y, to: next, ease: easeExpoOut, kind: 'stair', rate: 1 / STAIR_YEAR });
    t += STAIR_YEAR; // travel, then the dwell that makes the year legible
    y = next;
  }
  if (cues && t > stairT0) {
    cues.push({ t: stairT0, kind: 'camera-leg', deg: AMBIENT.leg.stairDeg, dolly: AMBIENT.leg.stairDolly, dur: t - stairT0 });
  }
  return t;
}

/**
 * The year rate the tour is travelling at, in years per second, at time `t`:
 * the rate of the segment `t` falls inside, and zero in a dwell or a hold. This
 * is accent gate G2's input. Deliberately the segment's own average rate rather
 * than the instantaneous derivative of its easing: expo.out opens at an
 * enormous slope for a millisecond and closes at nearly zero, and gating on
 * that would suppress the first frame of every stair and pass the last frame of
 * the rewind. The addendum's own numbers are segment rates (staircase 2.78,
 * sweep 13.1, rewind 26.2, single-year leg 1.54).
 */
export function tourRateAt(segs, t) {
  for (let i = 0; i < segs.length; i++) {
    const sg = segs[i];
    if (t < sg.t0) return 0;
    if (t <= sg.t1) return sg.t1 > sg.t0 ? sg.rate : Infinity;
  }
  return 0;
}

/**
 * Builds the whole tour as data: travel segments (pure functions of time) plus
 * discrete cues fired once as the clock crosses them. Same split the overture
 * uses, and for the same reason: the harness can seek any pause and get exactly
 * the frame the board describes.
 * @param {object} data the Time Machine radius table (nYears/yearStart)
 * @param {number} startYearIdx where the galaxy stands when the tour opens
 * @param {boolean} [reduced] prefers-reduced-motion: every leg collapses to a
 *   zero-duration step (a hold-to-hold jump, no year tween) and the
 *   detonation's back.out overshoot — the tour's one sanctioned overshoot —
 *   is dropped for the same non-overshoot curve every other leg uses.
 *   tourYearAt still resolves a zero-duration segment correctly: its
 *   `t >= sg.t1` branch (== sg.t0 here) always fires before the eased branch
 *   that would divide by zero is ever reached, so the year just snaps.
 *   Pause holds, captions and the shockwave/flash cues are untouched — only
 *   the travel between pauses stops tweening.
 */
export function buildTourTimeline(data, startYearIdx, reduced = false, extra = null) {
  const pauses = buildTourPauses(data, extra);
  const segs = [];
  const cues = [];
  const pauseAt = [];
  let t = 0;
  const rewindDur = reduced ? 0 : REWIND;

  // The opening rewind: the galaxy deflates back to the first year on screen
  // while the camera pulls to the overview seat.
  cues.push({ t: 0, kind: 'camera-home', effect: true });
  if (startYearIdx !== pauses[0].yearIdx) {
    const back = Math.abs(startYearIdx - pauses[0].yearIdx);
    segs.push({
      t0: 0, t1: rewindDur, from: startYearIdx, to: pauses[0].yearIdx, ease: easeExpoOut,
      kind: 'rewind', rate: rewindDur > 0 ? back / rewindDur : Infinity,
    });
    t = rewindDur;
  }

  for (let i = 0; i < pauses.length; i++) {
    const p = pauses[i];
    if (i > 0) {
      const from = pauses[i - 1].yearIdx;
      const detonation = p.kind === 'detonation';
      // The push-in rides the year-step itself, so the move and the eruption
      // are one gesture rather than two.
      if (detonation) cues.push({ t, kind: 'camera-node', node: 'covid-19', seat: DETONATION_SEAT, dur: reduced ? 0 : STEP, effect: true });
      // ── The long leg hands its caption back (round-5 gate, clarity) ──
      // Captions used to be set only at pause arrivals, so the 1996 card ("HIV
      // research climbed with the epidemic... 4,747 in 1996") stayed on screen
      // for the entire 23-year run to 2019 while the numeral rolled 1997 through
      // 2018 above it. Film grammar, but a careful stranger reads a mismatch
      // between a frozen sentence and a moving year, and this piece has spent
      // five rounds refusing to let a numeral be stale.
      //
      // The rule is the leg's own shape rather than a named year: a leg long
      // enough to sweep is a leg long enough that its opening caption stops
      // describing the frame. Short legs (every other one on this board) keep
      // their caption all the way across, which is what makes the detonation's
      // two single-year steps read as one continuous sentence.
      if (Math.abs(p.yearIdx - from) > TM_STAIR.stairCap) {
        cues.push({ t, kind: 'caption', caption: null });
      }
      // Reduced motion keeps its held frame: no leg choreography, same as every
      // other camera move on that path.
      t = pushLeg(segs, t, from, p.yearIdx, reduced, detonation, reduced ? null : cues);
    }
    pauseAt.push(t);
    if (p.kind === 'finale') {
      cues.push({ t, kind: 'camera-home', effect: true });
      cues.push({ t, kind: 'caption', caption: 'cooling' });
      cues.push({ t: t + FINALE_SPLIT, kind: 'caption', caption: 'flatline' });
      cues.push({ t: t + FINALE_SPLIT, kind: 'focus', focus: 'rheumatic-heart-disease' });
      // The closing shot recenters on the flatline without closing in: the
      // point is the 152 diseases dimmed around it, so they stay in frame. No
      // `factor` on purpose — a relative pull from wherever the camera
      // happens to be would inherit the tour's compounded push-ins (the HIV
      // and detonation drifts) instead of the designed overview distance.
      cues.push({ t: t + FINALE_SPLIT, kind: 'camera-node', node: 'rheumatic-heart-disease', effect: true });
    } else {
      cues.push({ t, kind: 'caption', caption: p.kind });
      // The two HIV pauses are the one place the camera leaves the overview: it
      // drifts onto the node the caption is about, then deeper for the fade.
      // Both are designed seats on HIV's own ray rather than relative pulls —
      // see HIV_SURGE_SEAT for why that is the difference between a subject and
      // a bystander.
      if (p.kind === 'hivSurge') cues.push({ t, kind: 'camera-node', node: 'hiv-aids', seat: HIV_SURGE_SEAT, effect: true });
      if (p.kind === 'hivFade') cues.push({ t, kind: 'camera-node', node: 'hiv-aids', seat: HIV_FADE_SEAT, effect: true });
      if (p.kind === 'detonation') cues.push({ t, kind: 'shockwave', effect: true });
      // The peak's own recenter (review gate round 2, P2 #7). By 2021 the
      // camera is arriving from the tour's other designed seats
      // (HIV_SURGE_SEAT, HIV_FADE_SEAT, DETONATION_SEAT, none of them the
      // overview) rather than from wherever a relative pull would have left
      // it, and riding that framing straight into the peak unrecentred still
      // leaves heart disease about two and a half times the size of
      // COVID-19, directly under a caption whose whole claim is that
      // attention moved to COVID. No `seat` and no `factor`, the finale's
      // pattern: recenter on the node the sentence is about, at the designed
      // overview distance, so the true 2021 number one (141,958 papers) is
      // also the biggest thing in the frame.
      if (p.kind === 'peak') cues.push({ t, kind: 'camera-node', node: 'covid-19', effect: true });
    }
    t += p.hold;
  }

  cues.sort((a, b) => a.t - b.t);
  return { segs, cues, pauses, pauseAt, end: t };
}

// The disease each pause is about, which the tour's labels always keep (stage
// 4): the rules card has none, the finale is COVID-19's cooling until the
// flatline hands the frame to rheumatic heart disease.
const PAUSE_SUBJECT = {
  rules: null,
  hivSurge: 'hiv-aids',
  hivFade: 'hiv-aids',
  detonation: 'covid-19',
  peak: 'covid-19',
  finale: 'covid-19',
};

/**
 * The current pause's subject at tour time `t`: the latest pause reached, kept
 * across the leg that follows it. Pure, and allocation-free (it runs per frame).
 * @param {object} tl a timeline from buildTourTimeline
 * @param {number} t tour seconds
 * @returns {string|null} a disease id
 */
export function tourSubjectAt(tl, t) {
  if (!tl || !tl.pauses.length) return null;
  let k = -1;
  for (let i = 0; i < tl.pauseAt.length; i++) {
    if (t >= tl.pauseAt[i]) k = i; else break;
  }
  if (k < 0) return null;
  const kind = tl.pauses[k].kind;
  if (kind === 'finale' && t >= tl.pauseAt[k] + FINALE_SPLIT) return 'rheumatic-heart-disease';
  return PAUSE_SUBJECT[kind] || null;
}

// How far ahead of the field the scrubber's target may sit and still count as a
// deliberate step rather than a drag or a flick. One year plus half a detent:
// an arrow key snaps to the neighbouring year, so its target is never more than
// one away, while a drag or a flick parks the target wherever the pointer went.
const SCRUB_LEAD = 1.5;

/**
 * Accent gate G2's input on the manual scrub, where there is no timeline to
 * read a segment rate off: the years-per-second implied by how long the field
 * spent on the year it just left, plus the flick guard above. Same quantity the
 * tour's `tourRateAt` returns, measured instead of boarded, so one threshold
 * governs both paths.
 * @param {number} dtSinceCross seconds since the previous detent crossing
 * @param {number} lead |targetYear - yearFloat| at the moment of the crossing
 */
export function scrubRate(dtSinceCross, lead) {
  if (!(lead <= SCRUB_LEAD)) return Infinity;
  return dtSinceCross > 0 ? 1 / dtSinceCross : Infinity;
}

/** Year (as a fractional year index) at time t. Holds park on the pause year. */
export function tourYearAt(segs, t) {
  if (!segs.length) return 0;
  let y = segs[0].from;
  for (let i = 0; i < segs.length; i++) {
    const sg = segs[i];
    if (t >= sg.t1) { y = sg.to; continue; }
    if (t >= sg.t0) {
      const p = clamp01((t - sg.t0) / (sg.t1 - sg.t0));
      return sg.from + (sg.to - sg.from) * sg.ease(p);
    }
    break;
  }
  return y;
}

// ─── Caption copy ────────────────────────────────────────────────────────────

/**
 * A disease label as it should read inside a sentence: plain title case drops to
 * lower case ("Rheumatic Heart Disease" -> "rheumatic heart disease"), while
 * anything the data spells in caps or with digits is left exactly as filed
 * (HIV/AIDS, COVID-19, COPD).
 */
export function midSentence(label) {
  if (!label) return '';
  return label
    .split(' ')
    .map((w) => (w === w.toUpperCase() || /\d/.test(w) ? w : w.toLowerCase()))
    .join(' ');
}

// A disease's name and its plain description, for the micro line.
// A disease's plain description for the micro line: the description alone
// when the line above already starts with the name, else "{name}: {description}."
const plainLine = (d, above) => {
  const name = plainName(d);
  return above && above.startsWith(name) ? `${cap1(glossOf(d))}.` : `${name}: ${glossOf(d)}.`;
};

// The pauses whose micro line this plan added, and the seconds each one's
// hold gains so the new line costs no reading time: the reading rate readMs
// uses, times the line's length.
const MICRO_ADDED = ['hivSurge', 'detonation'];
export function tourExtraHolds(caps) {
  const out = {};
  for (const k of MICRO_ADDED) {
    const m = caps && caps[k] && caps[k].micro;
    if (m) out[k] = (READ_PER_CHAR_MS * m.length) / 1000;
  }
  return out;
}
const cap1 = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);

const valueAt = (d, year) => {
  const start = Number.isFinite(d.yearStart) ? d.yearStart : 2015;
  const v = Array.isArray(d.yearlyPapers) ? d.yearlyPapers[year - start] : 0;
  return Number.isFinite(v) ? v : 0;
};
const peakOf = (d) => {
  const yp = Array.isArray(d.yearlyPapers) ? d.yearlyPapers : [];
  let best = -Infinity;
  let idx = 0;
  for (let i = 0; i < yp.length; i++) if (yp[i] > best) { best = yp[i]; idx = i; }
  return { value: best > -Infinity ? best : 0, year: (Number.isFinite(d.yearStart) ? d.yearStart : 2015) + idx };
};

/**
 * Every numeral the tour shows, derived from the live series at build time. A
 * weekly PubMed refresh moves the numbers and the copy follows; nothing here is
 * transcribed from the direction board.
 */
export function buildTourCaptions(diseases, idMap, data) {
  const first = data.yearStart;
  const last = data.yearStart + data.nYears - 1;
  const hiv = diseases[idMap['hiv-aids']];
  const covid = diseases[idMap['covid-19']];
  const rhd = diseases[idMap['rheumatic-heart-disease']];

  const caps = {
    rules: {
      lines: [`${data.nYears} years of research, year by year.`],
      data: 'Sphere size: research papers from that year.',
    },
  };

  if (hiv) {
    // Clamped on both ends: a decade-fallback data file (yearStart well after
    // 1990) must not let this land before the file's own first year, which
    // would read the pre-file zero floor and print a "0 papers" line.
    const surgeYear = Math.max(first, Math.min(1996, last));
    caps.hivSurge = {
      lines: ['HIV research climbed with the epidemic.'],
      data: `${hiv.label}: ${fmtFull(valueAt(hiv, first))} papers in ${first}, ${fmtFull(valueAt(hiv, surgeYear))} in ${surgeYear}.`,
    };
    // The pause that first names a disease says what it is (plan 6).
    caps.hivSurge.micro = plainLine(hiv, caps.hivSurge.data);
    const pk = peakOf(hiv);
    // Round 3 (finding 3): the caption used to pair the peak against the
    // fixed pause year (2019), a 9.1% dip that undersells the argument while
    // papers rose across large stretches of the pause's own 1996-2019 travel
    // window. Pairing the peak against the latest year on file instead is the
    // honest, stronger comparison the same series actually supports.
    caps.hivFade = {
      // The line states only what the series shows: a peak year and a decline
      // since. "Faded long before the epidemic did" asserted that the epidemic
      // had not faded, which this file cannot show and an epidemiologist would
      // dispute; the data line beside it already carries the annual toll.
      lines: [`Attention peaked in ${pk.year} and has fallen since.`],
      data: `${hiv.label} papers peaked at ${fmtFull(pk.value)} in ${pk.year}. ${fmtWord(hiv.mortality)} people still die of it every year.`,
      // Carry-over C (direction, deferred from Task 13): the in-world sparkline
      // this pause draws beneath the node it's about (DIRECTION section 3,
      // pause 2: "its ten-year sparkline draws in-world beneath it").
      sparklineFor: 'hiv-aids',
      // Per-pause ceiling (review gate round 2, P3 #12). Against the shared
      // maxYearly ceiling (COVID's 2021 spike, several times HIV's best year)
      // HIV's whole 35-year arc flattened into a line hugging the bottom of
      // the box, so the pause meant to show attention fading showed no fade.
      // Its own peak as the ceiling, still with a zero baseline, restores the
      // climb and the decline the caption is describing. The finale keeps the
      // shared ceiling on purpose: there the flatness is the argument.
      sparklineCeiling: Math.max(
        0,
        ...(Array.isArray(hiv.yearlyPapers) ? hiv.yearlyPapers.filter(Number.isFinite) : [0])
      ),
    };
  }

  if (covid) {
    const pk = peakOf(covid);
    caps.detonation = {
      lines: ['Then a new disease detonated.'],
      data: `${covid.label}: ${fmtFull(valueAt(covid, 2019))} papers in 2019, ${fmtFull(valueAt(covid, 2020))} in 2020.`,
    };
    caps.detonation.micro = plainLine(covid, caps.detonation.data);
    caps.peak = {
      lines: ['Research can move this fast.'],
      data: `${fmtFull(pk.value)} ${covid.label} papers in ${pk.year} alone.`,
    };
    // The spine, said once (Task 6, 2026-09-10 plan): the two HIV pauses and
    // the detonation only imply it by adjacency. Every numeral is scanned
    // from the file: the years HIV took to reach its own best year, and the
    // first year COVID-19 exceeded that value. Omitted if no such year exists.
    if (hiv) {
      const hp = peakOf(hiv);
      const years = hp.year - hiv.yearStart;
      const series = Array.isArray(covid.yearlyPapers) ? covid.yearlyPapers : [];
      const idx = series.findIndex((v) => Number.isFinite(v) && v > hp.value);
      if (years > 0 && idx >= 0) {
        const passYear = (covid.yearStart ?? first) + idx;
        caps.peak.lines.push(
          `${hiv.label} took ${years} years to reach ${fmtFull(hp.value)} papers a year. ${covid.label} passed that in ${passYear}.`
        );
      }
    }
    caps.cooling = {
      lines: [`The surge cools: ${fmtFull(valueAt(covid, last))} papers in ${last}.`],
    };
  }

  if (rhd) {
    const pk = peakOf(rhd);
    const flat = {
      lines: [`${cap1(midSentence(rhd.label))} never surged at all.`],
      data: `Its best year: ${fmtFull(pk.value)} papers. Its toll: ${fmtWord(rhd.mortality)} deaths, every year.`,
      // Carry-over C: the finale's own flat in-world sparkline (DIRECTION
      // section 3, pause 5: "its flat in-world sparkline").
      sparklineFor: 'rheumatic-heart-disease',
    };
    if (covid) {
      // Within one disease: the sum of rheumatic heart disease's own series,
      // summed here rather than transcribed. Never a cross-disease total.
      const series = Array.isArray(rhd.yearlyPapers) ? rhd.yearlyPapers : [];
      const total = series.reduce((a, b) => a + (Number.isFinite(b) ? b : 0), 0);
      // The span is named rather than counted: "all 35 years" leaves the reader
      // to work out which 35, beside a sum that only means anything with its
      // range attached.
      flat.micro = `${covid.label} drew more papers in 2020 than ${midSentence(rhd.label)} drew across ${first} to ${last} combined (${fmtFull(valueAt(covid, 2020))} versus ${fmtFull(total)}).`;
    }
    caps.flatline = flat;
  }

  caps.handover = { lines: ['Scrub the decades.'], handover: true };
  return caps;
}

// ─────────────────────────────────────────────────────────────────────────────
// Almost-null-rendering engine half of the Time Machine. Owns `sceneRefs.tm`,
// the interface DiseaseNodes' render loop already guards on (Task 9):
//   { active: bool, yearFloat: number, targetYear: number, data, radiusAt(i), exit: number }
// and, since Task 13, the auto-tour that drives yearFloat during 'tour'. Its
// only rendered output is the 2020 detonation's white-core flash mesh
// (carry-over D), an isolated primitive that owns no shared scene state.
export default function TimeMachine({ camDist = 900 }) {
  const tmRef = useRef(null);
  const velRef = useRef(0);
  const tourRef = useRef({ tl: null, caps: null, t0: 0, fired: null, paused: null, pendingSeek: null, exitAt: null });
  // The exit choreography's clock and one-shot bookkeeping. `t0` is the frame
  // clock the exit began at; `fired` guards the staged channels; `glide` is the
  // camera segment the velocity-matched handover is computed from.
  const exitRef = useRef(null);
  const glowRef = useRef(0);
  // The accent engine's bookkeeping. `detent` is the integer year the field is
  // standing on, which is the edge gate G1 watches; `crossedAt` is when it last
  // changed, which is what the manual scrub's rate is measured across;
  // `pendingLabel` is accent 5 waiting out its 360 ms dwell.
  const accentRef = useRef({ detent: -1, crossedAt: 0, lastStepRate: 0, pendingLabel: null });
  // prefers-reduced-motion, read once on mount (same pattern as
  // OvertureSequence's own reducedRef): the tour becomes stepped year holds
  // under it — no year tweens, no shockwave overshoot (see buildTourTimeline
  // and runCue above). Captions, holds and the shockwave/flash cues fire on
  // the same schedule either way.
  const reducedRef = useRef(false);
  useEffect(() => {
    reducedRef.current =
      typeof window !== 'undefined' &&
      !!window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }, []);
  // The 2020 moment (stage 4, review fix): the flash, the burst and the push
  // all read the tour clock through detonationMoment, so a held (seeked) tour
  // time holds all three. `momentRef` is this frame's reading, reused.
  const momentRef = useRef({ detT: -1, flash: 0, burst: -1 });
  // The burst of motes (TourBurst reads it): COVID-19's index and this frame's
  // progress, 0..1, or -1 when none is in flight.
  const burstRef = useRef({ idx: -1, p: -1 });
  const flashMeshRef = useRef(null);
  // Fix (review): the flash fires once per tour (occasionally replayed by the
  // verify harness's seek), not every frame, so its geometry/material are
  // allocated only for the ~12 frames they're needed rather than held for the
  // component's whole lifetime — allocFlash/disposeFlash below own that,
  // instead of a permanent useMemo pair that was never disposed.
  const flashResRef = useRef(null);
  const allocFlash = () => {
    const c = flashColor();
    return {
      geo: new THREE.SphereGeometry(1, 32, 24),
      mat: new THREE.ShaderMaterial({
        uniforms: {
          uColor: { value: new THREE.Vector3(c[0], c[1], c[2]) },
          uOpacity: { value: 0 },
        },
        vertexShader: FLASH_VERT,
        fragmentShader: FLASH_FRAG,
        transparent: true,
        blending: THREE.NormalBlending,
        depthWrite: false,
        // depthTest off is a deliberate overdraw tradeoff: the flash must read
        // through the galaxy for its 200 ms regardless of which nodes are
        // nearer the camera; one sphere for 200 ms costs nothing measurable.
        depthTest: false,
      }),
    };
  };
  const disposeFlash = () => {
    // Read by PostFX: bloom stays awake while the white-core flash draws.
    sceneRefs.postfx.flash = false;
    const r = flashResRef.current;
    if (!r) return;
    r.geo.dispose();
    r.mat.dispose();
    flashResRef.current = null;
    const mesh = flashMeshRef.current;
    if (mesh) { mesh.geometry = null; mesh.material = null; }
  };
  useEffect(() => disposeFlash, []); // safety net: dispose if still live on unmount

  if (!tmRef.current) {
    const diseases = useStore.getState().diseases;
    const count = diseases.length;
    const data = buildTimeMachineData(diseases);
    const lastYear = data.nYears - 1;

    // Mass-weighted stagger for both blends, the same direction-independent
    // table DiseaseNodes' morph already uses (one per disease list, computed
    // from the larger of a node's two radii). "Giants landing last" in the exit
    // table is exactly this.
    const lag = computeLagFactors(diseases);

    const tm = {
      active: false,
      yearFloat: lastYear,
      targetYear: lastYear,
      data,
      lag,
      exit: 0,
      // 1 = fully inside the Time Machine. Ramps 0 -> 1 over 650 ms on a
      // manual (header) entry; the narrated tour opens at 1.
      enter: 1,
      // Mass-weighted stagger on both blends, off under reduced motion.
      stagger: true,
      // Years per second, published for accent gate G2 and for the rail (the
      // year numeral drops to 55 percent and 0.6px of blur while a sweep runs
      // past it). Written once per frame by the engine below.
      rate: 0,
      // Accent 3, the year-step settle: at most three live records of
      // { i, t0, amp }, read by radiusAt against `clockMs`. A node that is not
      // settling multiplies by exactly 1, and every settle returns to exactly
      // 1.000 at 240 ms, so the settled frame is always exactly the mapping.
      settles: [],
      clockMs: 0,
      radiusAt: null,
    };

    // radiusAt(i): DiseaseNodes calls this with only the instance index (its
    // existing call site is `tm.radiusAt(i)`), so the exit-blend fallback —
    // mixing toward the normal morph radius — is computed in here, reading
    // sizeMode/fx.morphOverride directly rather than depending on DiseaseNodes'
    // own smoothed morph state (which this component has no access to).
    tm.radiusAt = (i) => {
      const { radii, nYears } = tm.data;
      const yf = tm.yearFloat < 0 ? 0 : (tm.yearFloat > nYears - 1 ? nYears - 1 : tm.yearFloat);
      const y0 = Math.floor(yf);
      const y1 = y0 + 1 < nYears ? y0 + 1 : y0;
      const frac = yf - y0;
      const r0 = radii[y0 * count + i];
      const r1 = radii[y1 * count + i];
      // Accent 3 rides here, multiplicatively, because this is the one place a
      // node's Time Machine radius is decided. `settleScale` is exactly 1
      // outside its own 240 ms window, so an unaccented node's radius is
      // bit-identical to the mapping and the cost of the lookup is a scan of a
      // list that is empty or three long.
      let settle = 1;
      const ss = tm.settles;
      for (let k = 0; k < ss.length; k++) {
        if (ss[k].i === i) { settle = settleScale(tm.clockMs - ss[k].t0, ss[k].amp); break; }
      }
      const tmR = (r0 + (r1 - r0) * frac) * settle;
      if (tm.exit <= 0 && tm.enter >= 1) return tmR;

      const store = useStore.getState();
      const fx = sceneRefs.fx;
      // Fix (review): the Time Machine only ever exits into the normal galaxy
      // view, whose sizeMode toggle is discrete — morphT here is always the
      // *settled* destination (0 or 1), never a live scripted transition, so
      // this is a lookup of the landing radius, not a curve to ease along.
      // Reusing DiseaseNodes' own morphRadiusAt (lag=1, irrelevant at a
      // settled endpoint — the endpoint invariant holds for every L) keeps
      // this in lockstep with the shared morph formula instead of a second,
      // independently-drifting copy of the smoothstep curve.
      const morphT = fx.morphOverride != null ? fx.morphOverride : (store.sizeMode === 'mortality' ? 1 : 0);
      const d = store.diseases[i];
      const normalR = morphRadiusAt(d, morphT, 1);
      // Both blends are the same lerp between the same two endpoints, shaped by
      // arrival() under this node's own lag (amendment A1 sanctions it for
      // exactly these two channels). arrival is clamped to [0,1], so no frame
      // of either blend can show a radius outside its endpoints — the delta
      // list's item-8 acceptance, guaranteed by construction rather than
      // sampled.
      // Reduced motion drops the stagger with every other ramp: L = 1 makes
      // staggeredArrival the plain arrival curve, one dissolve for all 153.
      const L = tm.stagger === false ? 1 : tm.lag[i];
      if (tm.exit > 0) {
        const e = staggeredArrival(tm.exit, L);
        return tmR + (normalR - tmR) * e;
      }
      const e = staggeredArrival(tm.enter, L);
      return normalR + (tmR - normalR) * e;
    };

    // The 2020 push (stage 4): written into this one array while it lives and
    // published as sceneRefs.nodeOffset, null the rest of the time.
    tm.pushOut = new Float32Array(count * 3);
    // The current pause's subject, -1 outside the tour; NodeLabels keeps it.
    tm.subjectIdx = -1;
    // The burst's mote count: one per PAPERS_PER_MOTE COVID-19 papers in 2020.
    {
      const ci = diseases.findIndex((d) => d.id === 'covid-19');
      const d = ci >= 0 ? diseases[ci] : null;
      const y = d && d.yearlyPapers ? 2020 - (d.yearStart != null ? d.yearStart : data.yearStart) : -1;
      tm.burstN = d && y >= 0 && y < d.yearlyPapers.length ? burstCount(d.yearlyPapers[y]) : 0;
    }

    tmRef.current = tm;
    sceneRefs.tm = tm;
    if (typeof window !== 'undefined') window.__tm = tm;
  }

  // Unmount: clear the published exit flag. With no frame loop left to refresh
  // it, a stale tmExitLive would hold the camera in 'tween' forever.
  useEffect(() => () => {
    sceneRefs.tmExitLive = false;
    if (tmRef.current && sceneRefs.nodeOffset === tmRef.current.pushOut) sceneRefs.nodeOffset = null;
  }, []);

  // The push's two writers: live (offsets into the array, published) and off
  // (exact zeros and null). Off on any skip, scrub, exit or seek frame.
  const clearPush = () => {
    const tm = tmRef.current;
    if (sceneRefs.nodeOffset === tm.pushOut) {
      tm.pushOut.fill(0);
      sceneRefs.nodeOffset = null;
    }
  };
  // The flash at this frame's opacity: its geometry and material exist only
  // while the tour clock is inside its 200 ms (allocated on the way in,
  // disposed on the way out), and bloom's gate is told while it draws.
  const stepFlash = (opacity, idx, store, tm) => {
    const mesh = flashMeshRef.current;
    const p = idx >= 0 ? store.curPos[idx] : null;
    if (!(opacity > 0) || !p || !mesh) {
      if (mesh && mesh.visible) mesh.visible = false;
      if (flashResRef.current) disposeFlash();
      return;
    }
    if (!flashResRef.current) {
      flashResRef.current = allocFlash();
      mesh.geometry = flashResRef.current.geo;
      mesh.material = flashResRef.current.mat;
    }
    sceneRefs.postfx.flash = true;
    mesh.visible = true;
    mesh.renderOrder = FLASH_ORDER;
    mesh.position.set(p[0], p[1], p[2]);
    mesh.scale.setScalar(flashScale(tm.radiusAt ? tm.radiusAt(idx) : 0));
    flashResRef.current.mat.uniforms.uOpacity.value = opacity;
  };
  // Ends the flash and the burst at once (a skip, a scrub, an exit).
  const clearMoment = (store, tm) => {
    stepFlash(0, -1, store, tm);
    burstRef.current.p = -1;
  };
  const stepPush = (detT, curPos, covidIdx) => {
    const tm = tmRef.current;
    if (reducedRef.current || !(detT >= 0) || detT >= DET.end || covidIdx < 0) { clearPush(); return; }
    detonationPush(curPos, covidIdx, detT, tm.pushOut);
    sceneRefs.nodeOffset = tm.pushOut;
  };

  // ── Any input during the tour hands the scrubber over, at the year on screen ──
  // The same guard also covers the finale's held frame: the tour can end
  // naturally (tmPhase already 'scrub') with the flatline focus/caption still
  // parked from the closing shot. Without this, only a rail-drag, arrow key,
  // Escape, or the close button released them — a plain click on another node
  // left the dim/isolation locked on indefinitely (Task 13 review finding 1).
  useEffect(() => {
    const handover = (e) => {
      const s = useStore.getState();
      // The methodology panel owns Escape (and, while it's up, every other
      // keydown that would otherwise hand the tour over or release the
      // finale) — the panel wins; closing it is the only effect while open
      // (fix-14 review finding 4).
      if (s.methodologyOpen) return;
      // The mobile ending chip owns its own tap (round-6 gate finding: the tap
      // dead zone). This capture listener sits on window, so it always runs
      // ahead of the chip's own click handler no matter how the chip's local
      // listeners are configured — the only way to keep a tap on the chip from
      // being read as "any input" is to recognise the chip here and step
      // aside, the same way the methodology panel steps aside above. Letting
      // this fall through to tmExitSkip() would fast-forward the exit and
      // (Header.jsx's exitCue effect clears on tmExitMode 'fast') unmount the
      // chip out from under the finger before its own click ever fires — the
      // chip would vanish and the Time Machine would never open. A tap here
      // is always meant to open the instrument, so it is excluded from the
      // fast-forward outright and left for the chip's own onClick.
      if (e && e.target && e.target.closest && e.target.closest('[data-mg-tm-chip]')) return;
      // The skip pill steps aside the same way: its press means "end the
      // opening, take me home", so it must reach the pill's own handler (which
      // requests the exit) rather than be read as "any input" and hand the
      // rail over at the year on screen.
      if (e && e.target && e.target.closest && e.target.closest('[data-mg-skip]')) return;
      // Focus navigation is not intent: Tab (and a bare modifier press) must
      // be able to carry keyboard focus to the skip pill without being read
      // as "any input" and handing the tour over before focus can land on
      // the button. Once the pill is focused, its Enter/Space keydown targets
      // the button itself and the data-mg-skip carve-out above applies.
      if (e && e.type === 'keydown' &&
          (e.key === 'Tab' || e.key === 'Shift' || e.key === 'Control' || e.key === 'Alt' || e.key === 'Meta')) return;
      // Skip during the exit (ADDENDUM 1 section 1): any input fast-forwards
      // to the landed state over 240 ms. Checked before the tour branch
      // because by now tmPhase is already 'idle'.
      if (exitRef.current && !exitRef.current.landed) {
        s.tmExitSkip();
        return;
      }
      if (s.tmPhase === 'tour') {
        // The one exception to "the opening sequence ends at the home screen",
        // stated in the addendum so nobody removes it: a tour the viewer
        // interrupted is not a park. If any input hands the scrubber over
        // mid-tour, the viewer owns the rail and it stays up until they close
        // it. The exit sequence runs only when the tour reaches its own end
        // untouched — which is exactly what dropping `exitAt` here guarantees,
        // since the tour clock stops being read the moment the phase leaves
        // 'tour'.
        const tm = tmRef.current;
        if (tm) tm.targetYear = Math.round(tm.yearFloat);
        tourRef.current.exitAt = null;
        s.setTmFocusIdx(-1);
        s.setTmCaption(tourRef.current.caps ? tourRef.current.caps.handover : { lines: ['Scrub the decades.'], handover: true });
        s.setTmPhase('scrub');
        return;
      }
      if (s.tmPhase === 'scrub' && s.tmFocusIdx >= 0) {
        s.setTmFocusIdx(-1);
        s.setTmCaption(null);
      }
    };
    const opts = { capture: true, passive: true };
    window.addEventListener('pointerdown', handover, opts);
    window.addEventListener('keydown', handover, opts);
    window.addEventListener('wheel', handover, opts);
    window.addEventListener('touchstart', handover, opts);
    return () => {
      window.removeEventListener('pointerdown', handover, opts);
      window.removeEventListener('keydown', handover, opts);
      window.removeEventListener('wheel', handover, opts);
      window.removeEventListener('touchstart', handover, opts);
    };
  }, []);

  // ── Dev hook: deterministic pause capture for the verify harness ──
  //   await window.__tour.seek(3)    → jump to the 2020 pause and hold the frame
  //   await window.__tour.seek(5.4)  → 40 percent into the finale hold (flatline)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const waitFrames = (n) => new Promise((res) => {
      let k = n;
      const tick = () => (--k <= 0 ? res(true) : requestAnimationFrame(tick));
      requestAnimationFrame(tick);
    });
    window.__tour = {
      seek: (pauseIndex, frames = 14) => {
        const s = useStore.getState();
        if (!s.introStarted || s.introPhase < 5) s.skipIntro();
        if (sceneRefs.introScales) sceneRefs.introScales.fill(1);
        // The film must be finished, not merely inactive: OvertureSequence
        // restarts it on the next frame otherwise, and its takeover would tear
        // the seeked tour straight back down.
        if (!s.overtureDone) s.finishOverture();
        // Ending the film this way skips its own finish: its names go too
        // (only the film's own object; filmLabelsOff checks).
        filmLabelsOff();
        tourRef.current.tl = null;
        tourRef.current.exitAt = null;
        exitRef.current = null;
        sceneRefs.tmExitLive = false; // the seek drops any live exit with it
        useStore.getState().setTmFocusIdx(-1);
        useStore.getState().startTimeMachine(true);
        useStore.getState().setTmPhase('tour');
        tourRef.current.pendingSeek = pauseIndex;
        return waitFrames(frames);
      },
      resume: () => { tourRef.current.paused = null; },
      // The exit choreography's live state, for the harness's own acceptance
      // checks (delta-list items 1 and 5).
      exit: () => {
        const ex = exitRef.current;
        if (!ex) return null;
        return { ...ex, fired: [...ex.fired], glide: ex.glide ? { t0: ex.glide.t0, t1: ex.glide.t1 } : null };
      },
      state: () => {
        const r = tourRef.current;
        const tm = tmRef.current;
        return {
          phase: useStore.getState().tmPhase,
          t: r.paused,
          end: r.tl ? r.tl.end : null,
          pauseAt: r.tl ? r.tl.pauseAt : null,
          year: tm ? tm.data.yearStart + tm.yearFloat : null,
          yearFloat: tm ? tm.yearFloat : null,
          targetYear: tm ? tm.targetYear : null,
          focus: useStore.getState().tmFocusIdx,
        };
      },
    };
    return () => { delete window.__tour; };
  }, []);

  // Executes one timeline cue. Kept out of the builder so the timeline stays
  // pure data (and testable without a scene). `reduced` forces every camera
  // move this fires to duration 0 (a snap, not a fly) — the same "no year
  // tweens" rule as the segments above, applied to the camera cues that live
  // outside buildTourTimeline's own duration math (camera-home's duration is
  // fixed at REWIND here, not threaded through the cue).
  const runCue = (cue, caps, reduced) => {
    const s = useStore.getState();
    switch (cue.kind) {
      case 'caption': {
        const next = caps[cue.caption] || null;
        s.setTmCaption(next);
        // A card that names the mover retires its micro-label on the same frame
        // it arrives, so the detonation and the peak never render a frame
        // carrying both numerals for one disease.
        syncMoverLabel(next);
        break;
      }
      case 'focus': {
        const idx = s.idMap[cue.focus];
        if (idx !== undefined) s.setTmFocusIdx(idx);
        break;
      }
      case 'shockwave': {
        const idx = s.idMap['covid-19'];
        if (idx !== undefined) {
          fireRipple(idx, COVID_EMBER);
          // The white-core flash, the burst and the push are not started here:
          // they are functions of the tour clock past this cue's time
          // (detonationMoment, read every tour frame below), so a seek that
          // holds a tour time shows exactly what playback shows at it.
        }
        // The muffled 2020 boom (DIRECTION section 5, moment 4): smaller than
        // the thesis ignition, history rhymes but does not shout.
        if (typeof window !== 'undefined') window.__mgAudio?.play?.('tmBoom');
        break;
      }
      case 'camera-home':
        // No radius: CameraRig's fly-back branch (docs/superpowers/plans/reference/
        // sceneCore.md item 6) flies to the fixed, designed camDist rather than a
        // distance relative to wherever the camera already is — the one branch
        // that guarantees a wide framing regardless of how far the tour's earlier
        // push-ins (HIV, detonation) left the camera pulled in. `radius: null`
        // is explicit here, the same pattern store.deselect uses for its own
        // fly-home.
        s.setFlyTarget({ position: [0, 0, 0], radius: null, duration: reduced ? 0 : REWIND, ease: 'sine.inOut' });
        break;
      case 'camera-leg': {
        // ADDENDUM 1 section 4 item 3. A truck and a dolly about whatever the
        // controls are currently looking at, so a leg that leaves a pause
        // framed on HIV orbits HIV rather than snapping the target home. Both
        // are read off the live camera at the moment the leg opens, which is
        // what makes this one extra flyTarget per leg and no state at all.
        const cam = sceneRefs.camera;
        const controls = sceneRefs.controls;
        if (!cam) break;
        const tx = controls ? controls.target.x : 0;
        const ty = controls ? controls.target.y : 0;
        const tz = controls ? controls.target.z : 0;
        const ox = cam.position.x - tx, oy = cam.position.y - ty, oz = cam.position.z - tz;
        const a = (cue.deg * Math.PI) / 180;
        const k = 1 - cue.dolly;
        const ca = Math.cos(a), sa = Math.sin(a);
        s.setFlyTarget({
          position: [tx, ty, tz],
          cameraPos: [
            tx + (ox * ca - oz * sa) * k,
            ty + oy * k,
            tz + (ox * sa + oz * ca) * k,
          ],
          duration: cue.dur,
          ease: 'sine.inOut',
        });
        break;
      }
      case 'camera-node': {
        const idx = s.idMap[cue.node];
        const cam = sceneRefs.camera;
        if (idx !== undefined && cam && s.curPos[idx]) {
          const p = s.curPos[idx];
          const duration = reduced ? 0 : (cue.dur || REWIND);
          if (cue.seat != null) {
            // A designed seat on the node's OWN ray: the camera stands `seat`
            // layout radii from the origin, in the node's direction, so the node
            // is the nearest body in frame and nothing can sit between it and
            // the lens. Absolute by construction, which is the whole point — a
            // relative pull inherits every earlier push-in and ends up inside
            // the layout with a bystander filling the frame — and measured in
            // the layout's own units, so one number frames the same shot on a
            // desktop and in portrait.
            const L = Math.hypot(p[0], p[1], p[2]) || 1;
            const k = (layoutRadius(s.curPos) * cue.seat) / L;
            s.setFlyTarget({
              position: [p[0], p[1], p[2]],
              cameraPos: [p[0] * k, p[1] * k, p[2] * k],
              duration,
              ease: 'sine.inOut',
            });
            break;
          }
          // Distance measured off wherever the viewer already is, so the drift
          // is proportional to the current framing rather than a fixed seat —
          // except when the cue omits `factor` (the finale's recenter), which
          // asks for the same designed-camDist overview `camera-home` uses.
          const radius = cue.factor != null ? cam.position.length() * cue.factor : null;
          s.setFlyTarget({
            position: [p[0], p[1], p[2]],
            radius,
            duration,
            ease: 'sine.inOut',
          });
        }
        break;
      }
      default:
        break;
    }
  };

  // ─── The accent engine (ADDENDUM 1 section 2.3) ────────────────────────────
  // Four gates, all required. G1 (integer-year crossings) and G2 (the rate) are
  // here, because only the running engine knows where the year is and how fast
  // it got there; G3 (three nodes, each clearing 0.25 radius units) and G4 (the
  // tier budget) are `accentPicks`, pure over the built table.
  //
  // Everything an accent writes is transient and returns to identity: the ghost
  // pool empties itself, the settle multiplier is exactly 1.000 outside its
  // 240 ms, the ring is the selection ripple's own one-shot, and the micro-label
  // tears itself down. An at-rest frame is byte-identical with accents on or off.
  const TIER_BUDGET = ACCENT_BUDGET[TIER] || 1;

  // `gate` and `shown` are the same number on the tour and deliberately
  // different on the manual scrub, because they answer different questions.
  // The gate asks "how fast were the twelve months just crossed", which is a
  // property of a completed step and is what G2 was written against. The rail
  // asks "is the numeral a readable year right now or a blur of digits", which
  // is the instantaneous velocity. Publishing the gate's own 1/dt to the rail
  // dimmed the numeral for a third of a second after every deliberate step,
  // because on the frame after a crossing that quantity is 1/0.016 s.
  const stepAccents = (tm, gate, shown, nowMs) => {
    const acc = accentRef.current;
    tm.rate = shown;

    // Expire settles. Three at most, so this is a scan of a list that is empty
    // almost all the time.
    for (let k = tm.settles.length - 1; k >= 0; k--) {
      if (nowMs - tm.settles[k].t0 >= TM_SETTLE.dur) tm.settles.splice(k, 1);
    }

    // Accent 5 is armed on the crossing and spent only if the year is still
    // standing on that detent one stair later. That is the literal reading of
    // "only during a step whose dwell is at least 360 ms", and it needs no
    // knowledge of whether a tour or a hand is driving.
    const pending = acc.pendingLabel;
    if (pending) {
      if (Math.round(tm.yearFloat) !== pending.detent) acc.pendingLabel = null;
      else if (nowMs - pending.t0 >= TM_MICRO.dwell) {
        acc.pendingLabel = null;
        // Checked here rather than at the crossing, and that is the whole
        // subtlety: the crossing happens mid-step, while the *previous* pause's
        // caption is still up. The caption this label would duplicate is the one
        // standing when the dwell is served, which is now.
        const s = useStore.getState();
        const d = s.diseases[pending.index];
        if (!captionNames(s.tmCaption, d && d.label)) showMoverLabel(pending.index, pending.delta);
      }
    }

    // ── G1: the integer-year crossing ──
    const detent = Math.round(tm.yearFloat);
    if (detent === acc.detent) return;
    const from = acc.detent;
    const dt = (nowMs - acc.crossedAt) / 1000;
    acc.detent = detent;
    acc.crossedAt = nowMs;
    if (from < 0) return; // nothing was left behind: this is the first detent seen
    acc.lastStepRate = gate;
    // ── G2: nothing fires above 4.0 years per second ──
    // The rewind (26 yr/s), the sweep (13 yr/s) and any hard flick, killed;
    // every staircase step (2.78), every single-year leg (1.54) and every
    // deliberate scrub, passed.
    if (!(gate <= ACCENT_MAX_RATE)) return;
    // Not a neighbouring year: a seek, a jump, or the frame the machine opened
    // on. There is no "year just left" to hold a shell at.
    if (Math.abs(detent - from) !== 1) return;

    // ── G3 and G4 ──
    const picks = accentPicks(tm.data, from, detent, TIER_BUDGET);
    if (!picks.length) return;
    const store = useStore.getState();
    const reduced = reducedRef.current;

    // Accent 1, the hero: a shell at the radius the node had in the year just
    // left. Every tier, and the only accent reduced motion keeps (as a single
    // 300 ms dissolve).
    fireGhosts(
      picks.map((p) => ({
        index: p.index,
        radius: p.from,
        // The radius the node is landing on. Not a second shell — the shell is
        // still placed at `from` and never scales — but the pool needs it to
        // know how many screen pixels of annulus this accent actually buys, and
        // how hard to draw it so the hero accent survives a wide framing.
        to: p.to,
        color: CC[store.diseases[p.index].category],
      })),
      reduced
    );
    // Reduced motion drops rings, settles and micro-labels entirely.
    if (reduced) return;

    // Accent 3, the year-step settle: 4.5 / 3.0 / 2.0 percent by rank, starting
    // on the frame the detent lands.
    for (const p of picks) {
      const amp = TM_SETTLE.amps[p.rank - 1];
      if (amp > 0) tm.settles.push({ i: p.index, t0: nowMs, amp });
    }

    // Accent 2, the mover ring: rank-1 only, and only above its own much higher
    // threshold. Color says direction — the category color on growth, tertiary
    // ink on shrinkage, never the detonation's ember.
    const top = picks[0];
    if (!top.ring) return;
    const d = store.diseases[top.index];
    fireRipple(top.index, top.delta >= 0 ? CC[d.category] : TM_SHRINK_INK);

    // Accent 4's upgrade is the rail's own (it owns the numeral); accent 5 is
    // armed here. Both numerals in it are the difference of two file values,
    // which is the precedent the rail's hover chip already set.
    const yearStart = tm.data.yearStart;
    acc.pendingLabel = {
      index: top.index,
      delta: valueAt(d, yearStart + detent) - valueAt(d, yearStart + from),
      detent,
      t0: nowMs,
    };
  };

  // Everything the accents own, dropped on the same frame. Called when the
  // machine closes, when a skip fast-forwards it, and when a harness seek jumps
  // the year: no orphan ghost, no half-applied settle, no floating label.
  const clearAccents = (tm) => {
    const acc = accentRef.current;
    acc.pendingLabel = null;
    acc.detent = -1;
    tm.settles.length = 0;
    tm.rate = 0;
    clearGhosts();
    hideMoverLabel();
  };

  // ─── The exit choreography (ADDENDUM 1 section 1) ──────────────────────────
  // Opens when the finale's closing shot has held FINALE_HOLD seconds after the
  // flatline cue, and lands 2.60 s later on the home screen. The table it
  // follows lives in motion.js so the rail, the hint row, the header and the
  // tests all read the same offsets.

  const beginExit = (clock) => {
    const s = useStore.getState();
    const mode = reducedRef.current ? 'reduced' : 'normal';
    const tm = tmRef.current;
    // Reduced motion drops the mass-weighted stagger with everything else: the
    // radii come home as one 300 ms dissolve, not a staggered blend.
    if (tm) tm.stagger = mode !== 'reduced';
    exitRef.current = {
      t0: clock,
      mode,
      fired: new Set(),
      glide: null,
      handoverArmed: false,
      handoverBase: 0,
      landed: false,
      glow0: sceneRefs.fx.glowSuppress,
      fastAt: 0,
    };
    // Published here rather than waiting for the next frame loop, so it lands
    // in the same beat as the store's tmPhase 'idle'. A frame's lag between
    // the two is a frame where the exit has begun but CameraRig still reads
    // 'ambient', and the harness's "wait for idle at rest" latched onto
    // exactly that gap.
    sceneRefs.tmExitLive = true;
    s.beginTmExit(mode);
    // Moment 3's release pad, reused at -4 dB against the film's own: the same
    // exhale, quieter, because this is the second handover and not the first.
    if (typeof window !== 'undefined') window.__mgAudio?.play?.('release', { gainDb: EXIT_PAD_DB });
    // Reduced motion: no glide. The camera takes the rest seat outright.
    if (mode === 'reduced' && sceneRefs.cameraJump) {
      const p = seatPos(camDist, SEAT.rest);
      sceneRefs.cameraJump(p[0], p[1], p[2]);
    }
  };

  // Everything the exit still owes the viewer, applied at once. Shared by the
  // skip fast-forward and by the landing itself, so a skipped exit and a
  // watched one leave byte-identical state.
  const settleExit = () => {
    const s = useStore.getState();
    s.setTmIso(-1, 1);
    sceneRefs.fx.glowSuppress = 0;
    glowRef.current = 0;
    sceneRefs.fx.ember = 1;
    if (s.storyVisible === false) s.tmExitChrome();
    // The hint the viewer just watched play out in full is not an invitation
    // any more (exit table, t = 1.60).
    s.hintDismiss('timeMachine');
  };

  const stepExit = (clock) => {
    const ex = exitRef.current;
    // `landed` is the end of the 2.60 s choreography; `done` is the end of this
    // driver. They are not the same instant on purpose: the glide's handover
    // decays to the resting drift over a full second from the end of the glide
    // at 1.75 s, which runs 150 ms past the exit itself. Stopping at `landed`
    // truncated the decay and left the galaxy turning at 0.32 instead of 0.30
    // (delta-list item 5 asserts the film's exact terminal value).
    if (!ex || ex.done) return;
    const s = useStore.getState();

    // Re-entry mid-exit (the header button is live from t = 0): the instrument
    // wins, and the choreography stops writing rather than fighting it.
    if (s.tmPhase !== 'idle') { ex.landed = true; ex.done = true; return; }

    // ── Skip during the exit: 240 ms to the landed state ──
    if (s.tmExitMode === 'fast' && ex.mode !== 'fast') {
      ex.mode = 'fast';
      ex.fastAt = clock;
      // Camera tweens killed and seated at rest, in one call.
      if (sceneRefs.cameraJump) {
        const p = seatPos(camDist, SEAT.rest);
        sceneRefs.cameraJump(p[0], p[1], p[2]);
      }
      sceneRefs.handover.speed = REST_ROTATE_SPEED;
      ex.glide = null; // nothing left to arm; the pulse is cancelled with it
      settleExit();
    }

    if (ex.mode === 'fast') {
      if (clock - ex.fastAt >= TM_EXIT_FAST / 1000) { ex.landed = true; ex.done = true; }
      return;
    }

    const t = clock - ex.t0;
    const reduced = ex.mode === 'reduced';

    // ── Isolation release: dim 0.4 -> 1 and glowSuppress 0.55 -> 0, both on
    // the same 480 ms sine.inOut (300 ms straight dissolve under reduced
    // motion). HighlightSystem can only dim instance colors, so the halos need
    // the second channel or 152 diseases keep burning around the one that
    // never surged.
    const isoDur = (reduced ? TM_EXIT_REDUCED : TM_EXIT.isolation.dur) / 1000;
    if (!ex.landed && s.tmIsoIdx >= 0) {
      const p = t <= 0 ? 0 : t >= isoDur ? 1 : t / isoDur;
      const e = reduced ? p : easeSineInOut(p);
      if (p >= 1) {
        s.setTmIso(-1, 1);
        sceneRefs.fx.glowSuppress = 0;
        glowRef.current = 0;
      } else {
        // Quantized so a 480 ms ramp costs about thirty repaints of the
        // instance colors rather than one per frame at whatever the display
        // runs at.
        const dim = Math.round((0.4 + 0.6 * e) * 50) / 50;
        if (dim !== s.tmIsoDim) s.setTmIso(s.tmIsoIdx, dim);
        sceneRefs.fx.glowSuppress = ex.glow0 * (1 - e);
        glowRef.current = sceneRefs.fx.glowSuppress;
      }
    }

    // ── Camera: the release glide, again ──
    if (!reduced && !ex.landed && !ex.fired.has('camera') && t >= TM_EXIT.camera.at / 1000) {
      ex.fired.add('camera');
      const cam = sceneRefs.camera;
      const dur = TM_EXIT.camera.dur / 1000;
      const from = cam
        ? [cam.position.x, cam.position.y, cam.position.z]
        : seatPos(camDist, SEAT.rest);
      ex.glide = { t0: t, t1: t + dur, fromPos: from, to: SEAT.rest, ease: easeGlide };
      s.setFlyTarget({
        position: [0, 0, 0],
        cameraPos: seatPos(camDist, SEAT.rest),
        duration: dur,
        ease: easeGlide,
      });
    }

    // ── Velocity-matched handover, the film's own arming logic ──
    // The last 300 ms of the glide hand the orbit controls the glide's terminal
    // angular velocity; it then eases to the resting drift over 1 s. "The piece
    // hands control over twice and both times the frame the user touches is
    // already moving."
    const g = ex.glide;
    if (sceneRefs.handover.cancelled) {
      // The viewer took the orbit controls. CameraRig's onStart has already
      // reset the rate and killed the handover for good; nothing here may
      // write over that.
      ex.handoverDone = true;
    } else if (g) {
      const armAt = g.t1 - HANDOVER_LEAD;
      if (t >= armAt && t <= g.t1 + HANDOVER_DECAY) {
        if (!ex.handoverArmed) {
          ex.handoverArmed = true;
          ex.handoverBase = handoverSpeed(g, g.t1, camDist);
        }
        const base = ex.handoverBase;
        sceneRefs.handover.speed =
          t <= g.t1
            ? base
            : REST_ROTATE_SPEED + (base - REST_ROTATE_SPEED) * (1 - sramp(t, g.t1, g.t1 + HANDOVER_DECAY));
      } else if (ex.handoverArmed && t > g.t1 + HANDOVER_DECAY) {
        // Held at the resting drift, exactly as the film holds it: CameraRig's
        // idle rule would otherwise never re-arm autoRotate on its own, and the
        // home screen the exit lands on is a turning galaxy.
        sceneRefs.handover.speed = REST_ROTATE_SPEED;
        ex.handoverDone = true;
      }
    } else if (reduced || ex.fired.has('camera')) {
      // No glide will ever exist on this path (reduced motion has none, and a
      // dispatched camera channel that produced none cannot produce one
      // later): the resting drift is simply asserted. Note the guard — before
      // t = 0.15 the glide has merely not been dispatched yet, and treating
      // that as "no glide" ended the handover before it began.
      if (!ex.fired.has('rest')) {
        ex.fired.add('rest');
        sceneRefs.handover.speed = REST_ROTATE_SPEED;
      }
      ex.handoverDone = true;
    }

    if (ex.landed) {
      if (ex.handoverDone) ex.done = true;
      return;
    }

    // ── Staged state channels ──
    const fire = (key, atMs, fn) => {
      if (ex.fired.has(key)) return;
      if (t < (reduced ? 0 : atMs) / 1000) return;
      ex.fired.add(key);
      fn();
    };
    // The standing ember scar on the overlooked decile, re-asserted.
    fire('grade', TM_EXIT.grade.at, () => { sceneRefs.fx.ember = 1; });
    fire('chrome', TM_EXIT.chrome.at, () => s.tmExitChrome());
    fire('hints', TM_EXIT.hints.at, () => s.hintDismiss('timeMachine'));

    if (t >= TM_EXIT.total / 1000) {
      ex.landed = true;
      settleExit();
      if (ex.handoverDone) ex.done = true;
    }
  };

  useFrame((state, delta) => {
    const tm = tmRef.current;
    const dt = delta > 0.05 ? 0.05 : delta; // clamp so a stalled tab doesn't fling the spring
    const store = useStore.getState();
    const tmPhase = store.tmPhase;
    const maxY = tm.data.nYears - 1;
    const r = tourRef.current;
    // One clock for every accent channel, published so radiusAt (which is
    // called by DiseaseNodes, not from in here) can resolve a live settle
    // without reaching for performance.now() 153 times a frame.
    const nowMs = state.clock.getElapsedTime() * 1000;
    tm.clockMs = nowMs;

    // Outside the tour the 2020 moment owns nothing: no push, no subject, and
    // a live flash or burst (a skip, a scrub, an exit mid-moment) ends now.
    if (tmPhase !== 'tour') {
      clearPush();
      clearMoment(store, tm);
      tm.subjectIdx = -1;
    }

    // The exit choreography, run before anything else this frame: it owns the
    // glow channel and the radius blend's schedule while it lasts.
    const exiting = exitRef.current && !exitRef.current.landed;
    // Published for CameraRig's ownership line: an exit that is live this
    // frame, rather than the store's one-shot `tmExitAt` stamp, which nothing
    // clears (see sceneRefs.tmExitLive).
    sceneRefs.tmExitLive = !!exiting;
    if (exitRef.current) stepExit(state.clock.getElapsedTime());

    // The entry blend: 0 -> 1 over 650 ms on a manual open, so the instrument
    // arrives rather than cutting in.
    if (tm.enter < 1) {
      tm.enter += dt / ENTER_DUR;
      if (tm.enter > 1) tm.enter = 1;
    }

    // Halo suppression follows the finale's focus, and only ever writes the
    // shared grade channel when it has something to say (the film owns it
    // while it plays, and the exit owns it while it runs).
    const glowTarget = store.tmFocusIdx >= 0 ? FINALE_GLOW : 0;
    if (!exiting && !store.overtureActive && (glowTarget > 0 || glowRef.current > 0.001)) {
      if (reducedRef.current) {
        // Reduced motion: the finale's halo suppression snaps straight to its
        // target instead of ramping over GLOW_RAMP (Task 17 follow-up review,
        // finding 3) — the same "no ramp" rule the tour's year travel and
        // camera cues already follow under this flag.
        glowRef.current = glowTarget;
      } else {
        const k = Math.min(1, dt / GLOW_RAMP);
        glowRef.current += (glowTarget - glowRef.current) * k;
        if (glowRef.current < 0.001) glowRef.current = 0;
      }
      sceneRefs.fx.glowSuppress = glowRef.current;
    }

    if (tmPhase === 'scrub') {
      tm.active = true;
      tm.exit = 0;
      if (r.tl) { r.tl = null; r.paused = null; r.pendingSeek = null; }
      // The 2.5 s "Scrub the decades." chip that used to appear here is gone
      // from the automatic path (ADDENDUM 1 section 1). A tour that reaches its
      // own end now exits to the home screen instead of parking, and the chip
      // survives only where it was always right: the interrupted tour, set by
      // the window-level handover above.
      const target = tm.targetYear < 0 ? 0 : (tm.targetYear > maxY ? maxY : tm.targetYear);
      const [ny, nv] = springStep(tm.yearFloat, velRef.current, target, dt, TAU);
      velRef.current = nv;
      tm.yearFloat = ny;
      if (tm.yearFloat < 0) tm.yearFloat = 0;
      if (tm.yearFloat > maxY) tm.yearFloat = maxY;
      // The manual scrub's own G2 input, measured rather than boarded: the
      // years-per-second implied by the year just crossed, plus the flick guard.
      // A deliberate step passes; a drag or a flick does not. The rail gets the
      // spring's own instantaneous velocity instead, which is what "the numeral
      // is a blur of digits right now" actually means.
      stepAccents(
        tm,
        scrubRate(
          (nowMs - accentRef.current.crossedAt) / 1000,
          Math.abs(tm.targetYear - tm.yearFloat)
        ),
        Math.abs(velRef.current),
        nowMs
      );
    } else if (tmPhase === 'tour') {
      // The tour owns yearFloat outright: a pure function of the tour clock,
      // so a seeked frame and a played frame are the same frame.
      tm.active = true;
      tm.exit = 0;
      velRef.current = 0;
      const clock = state.clock.getElapsedTime();

      if (!r.tl) {
        r.caps = buildTourCaptions(store.diseases, store.idMap, tm.data);
        r.tl = buildTourTimeline(tm.data, Math.round(tm.yearFloat), reducedRef.current, tourExtraHolds(r.caps));
        r.t0 = clock;
        r.fired = new Set();
        r.paused = null;
        // The exit's own cue, computed off the flatline rather than off the
        // tour's end: the addendum starts the exit clock "when the finale's
        // closing shot has held FINALE_HOLD after the flatline cue". Capped at
        // the timeline's end so a shorter (decade-only) data file, whose finale
        // hold may be under FINALE_SPLIT + FINALE_HOLD, still exits rather than
        // running past its last frame.
        r.exitAt = finaleExitAt(r.tl);
        // The 2020 moment's own clock origin: the shockwave cue.
        r.detAt = -1;
        for (let k = 0; k < r.tl.cues.length; k++) {
          if (r.tl.cues[k].kind === 'shockwave') { r.detAt = r.tl.cues[k].t; break; }
        }
        r.covidIdx = store.idMap['covid-19'] !== undefined ? store.idMap['covid-19'] : -1;
        // The tour opens on a rewind: nothing was "just left", and the first
        // detent the engine sees must not read as a crossing.
        clearAccents(tm);
        accentRef.current.detent = Math.round(tm.yearFloat);
        accentRef.current.crossedAt = nowMs;
      }

      // Harness seek: reposition the clock, replay the state cues up to it, and
      // hold the frame. One-shot effects (the shockwave, camera moves) only
      // replay if they belong to the moment being captured.
      if (r.pendingSeek != null) {
        const pi = r.pendingSeek;
        r.pendingSeek = null;
        const i = Math.max(0, Math.min(r.tl.pauses.length - 1, Math.floor(pi)));
        const target = r.tl.pauseAt[i] + (pi - i) * r.tl.pauses[i].hold;
        r.t0 = clock - target;
        r.paused = target;
        r.fired = new Set();
        // Camera cues are framing state, not one-shot effects: only the most
        // recent one before the target is replayed, and it always is, so a
        // seeked pause is framed the way the played pause would be.
        let lastCam = null;
        for (let k = 0; k < r.tl.cues.length; k++) {
          const c = r.tl.cues[k];
          if (c.t > target) break;
          r.fired.add(k);
          // A leg's truck and dolly are relative to the camera at the moment
          // the leg opened, so they mean nothing replayed from a seeked seat:
          // a seeked frame is defined by its pause's own cue, which is always
          // the later one. Marked fired, never run.
          if (c.kind === 'camera-leg') continue;
          if (c.kind === 'camera-home' || c.kind === 'camera-node') { lastCam = c; continue; }
          if (c.effect && target - c.t > 0.4) continue;
          runCue(c, r.caps, reducedRef.current);
        }
        if (lastCam) runCue(lastCam, r.caps, reducedRef.current);
        tm.yearFloat = tourYearAt(r.tl.segs, target);
        tm.targetYear = tm.yearFloat;
        // A seek is a jump, not a crossing: drop anything the accents were
        // holding and re-seat the detent so the frame after a seek does not
        // fire a shell for a year the viewer never watched go by.
        clearAccents(tm);
        accentRef.current.detent = Math.round(tm.yearFloat);
        accentRef.current.crossedAt = nowMs;
        // A seek is a jump: the push starts over from the seeked clock on the
        // next frame.
        clearPush();
        return;
      }

      const t = r.paused != null ? r.paused : clock - r.t0;
      let y = tourYearAt(r.tl.segs, t);
      if (y < 0) y = 0;
      if (y > maxY) y = maxY;
      tm.yearFloat = y;
      tm.targetYear = y;

      // The skip pill (bottom right) asks to leave the tour for the home
      // screen now: the same exit choreography an untouched tour earns,
      // fast-forwarded exactly as any input during the exit would be. Under
      // reduced motion tmExitSkip refuses ('reduced' is already the short
      // form) and the reduced exit plays as itself. Consumed ahead of the cue
      // loop, so no same-frame story cue (a shockwave, a focus) fires into
      // the exit it just requested.
      if (store.tmSkipRequested) {
        tm.targetYear = Math.round(tm.yearFloat);
        clearPush();
        clearMoment(store, tm);
        tm.subjectIdx = -1;
        beginExit(clock);
        useStore.getState().tmExitSkip();
        return;
      }

      // The pause subject for the labels, and the 2020 push, both pure
      // functions of the tour clock, so a held (seeked) frame holds them too.
      {
        const sid = tourSubjectAt(r.tl, t);
        const si = sid ? store.idMap[sid] : undefined;
        tm.subjectIdx = si !== undefined ? si : -1;
      }
      // The 2020 moment, all three parts off one reading of the tour clock.
      {
        const m = detonationMoment(t, r.detAt, momentRef.current);
        const ci = r.covidIdx != null ? r.covidIdx : -1;
        stepPush(m.detT, store.curPos, ci);
        stepFlash(m.flash, ci, store, tm);
        // The burst: not on the phone tier (no particles there) and not under
        // reduced motion (held frames).
        burstRef.current.idx = ci;
        burstRef.current.p = TIER !== 'LOW' && !reducedRef.current ? m.burst : -1;
      }

      if (r.paused != null) { tm.rate = 0; return; }

      // Gate G2's input on the tour: the rate of the segment the clock is
      // inside, straight off the timeline, and zero in every dwell and hold. The
      // gate and the rail read the same number here, because a boarded segment
      // rate is both what the step travelled at and what the numeral is doing.
      const segRate = tourRateAt(r.tl.segs, t);
      stepAccents(tm, segRate, segRate, nowMs);

      for (let k = 0; k < r.tl.cues.length; k++) {
        if (!r.fired.has(k) && t >= r.tl.cues[k].t) {
          r.fired.add(k);
          runCue(r.tl.cues[k], r.caps, reducedRef.current);
        }
      }

      // The film ends at home. The closing shot holds FINALE_HOLD seconds past
      // the flatline, then the 2.60 s exit takes the viewer to the home screen
      // with the instrument in the header. Only reachable from an untouched
      // tour: any input before this moment has already run the window-level
      // handover, which drops r.exitAt and leaves the rail with the viewer.
      if (r.exitAt != null && t >= r.exitAt) {
        tm.targetYear = Math.round(tm.yearFloat);
        clearPush();
        beginExit(clock);
      }
    } else if (tm.active) {
      // idle, but still blending out: ramp the exit mix, then hand radius fully
      // back to DiseaseNodes' own morph. 1.10 s on every close, automatic or
      // manual ("closing again runs the same 1.10 s radius blend home").
      velRef.current = 0;
      if (r.tl) { r.tl = null; r.paused = null; r.pendingSeek = null; }
      r.exitAt = null; // the machine is closing; nothing left to hand over
      // Accents belong to the instrument, not to the galaxy it exits into: no
      // orphan shell survives the close, and no settle is left half-applied
      // while the radius blends home.
      if (tm.settles.length || accentRef.current.detent >= 0) clearAccents(tm);
      const ex = exitRef.current;
      let dur = EXIT_DUR;
      let hold = 0;
      if (ex && !ex.landed) {
        // Inside the automatic choreography the blend is a staged channel: it
        // waits out the rail's 100 ms head start, and a skip or reduced motion
        // compresses it to their own single durations.
        if (ex.mode === 'fast') dur = TM_EXIT_FAST / 1000;
        else if (ex.mode === 'reduced') dur = TM_EXIT_REDUCED / 1000;
        else hold = TM_EXIT.radius.at / 1000;
      }
      if (!ex || ex.landed || state.clock.getElapsedTime() - ex.t0 >= hold) {
        tm.exit += dt / dur;
        if (tm.exit >= 1) {
          tm.exit = 0;
          tm.enter = 1;
          tm.stagger = true;
          tm.active = false;
        }
      }
    }
  });

  // Almost entirely a null-rendering engine; the one exception is the 2020
  // flash mesh, an isolated additive sprite that touches nothing else in the
  // scene (no shared uniform, no ignite amount), so it cannot bloom anything
  // but itself. It carries no geometry/material of its own here — allocFlash/
  // disposeFlash wire those in only while a flash is actually live.
  // The burst of motes is its own small Points object (TourBurst), drawn only
  // while it flies.
  return (
    <>
      <mesh ref={flashMeshRef} visible={false} frustumCulled={false} renderOrder={FLASH_ORDER} />
      <TourBurst burstRef={burstRef} count={tmRef.current.burstN} />
    </>
  );
}
