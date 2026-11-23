import { useEffect, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import useStore from '../store';
import { useMinute, minuteBlocked } from '../minuteStore';
import { sceneRefs } from '../sceneRefs';
import { groundFor } from '../utils/stage';
import { nR, nRM } from '../utils/helpers';
import { TIER } from '../utils/tiers';
import {
  MINUTE, minuteSubjects, flashSchedule, sparkSchedule, timesByDisease, minuteCounts,
  flashAt, sparkAt, litAt, minuteFx, minuteCaptions, minuteCues,
  actAt, nextActTime, clockAt, tallyAt, ringExampleOrder, exampleEvents, minuteLabelPlan, labelIndexAt,
} from '../utils/minuteStory';
import { plainName } from '../content/plainWords';
import {
  heroSeat, heroSeatSteps, travelPath, screenBox, FOV_DEG, HERO_FRAC, HERO_FRAC_PORTRAIT, HERO_Y, HERO_Y_PORTRAIT, CLEAR_MIN,
} from '../utils/filmCamera';
import {
  SEAT, seatPos, validSeat, sramp, easeGlide, REST_ROTATE_SPEED, HANDOVER_LEAD, HANDOVER_DECAY,
  REDUCED_DIP, shapeChanged,
} from './OvertureSequence';
import { isControl } from './StoryEngine';

// ─── "One minute": the engine ────────────────────────────────────────────────
// A prologue that teaches the picture (what a ball, its size, its ring, a red
// flash and a white spark mean; the camera eases toward one ring example
// while the clock holds at 0:00), then sixty seconds of real time on the map,
// in one continuous take: the field drains and takes its deaths sizes during
// the prologue, the camera travels to the most studied
// disease and holds, travels to the one with the fewest papers for each death
// and holds, rises to a high wide seat and turns slowly while the lit group
// ignites, then pulls back to the home seat and hands the camera over the way
// the opening film does. The numbers, the schedule and the captions are
// src/utils/minuteStory.js; this file is the camera and the engine that plays
// them on one clock, built like the opening film (OvertureSequence.jsx):
// every continuous channel and the camera's pose are pure functions of the
// story clock, every caption is a cue fired once as the clock crosses it, so a
// held frame (window.__minute.seek) is the frame playback draws there.

const DEG = Math.PI / 180;
const TAN_HALF = Math.tan((FOV_DEG * DEG) / 2);
const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const smooth = (x) => { const c = clamp01(x); return c * c * (3 - 2 * c); };
const ramp = (t, a, b) => clamp01((t - a) / (b - a));

// The camera's numbers.
export const MINUTE_CAM = {
  // Share of the frame height a close subject fills (its deaths radius), and
  // where its centre sits from the top (the film's hero line, above the
  // caption band).
  HOLD_FRAC: 0.26,
  HOLD_FRAC_PORTRAIT: 0.26 * (HERO_FRAC_PORTRAIT / HERO_FRAC),
  // During a close hold: a push-in of this share of the distance and an arc
  // of this many degrees about the subject.
  PUSH: 0.04,
  ARC_DEG: 3,
  // The high wide seat: elevation, and the share of the frame's shorter side
  // the whole layout sphere fits inside.
  WIDE_EL: 50,
  WIDE_FILL: 0.8,
  // The slow turn of the wide hold (WIDE_SEAT to WIDE_OUT), kept at the same
  // rate through the finale until the pull-back.
  WIDE_TURN_DEG: 12,
  // The wide hold pushes in, slowly and without a stop, from WIDE_FILL at
  // WIDE_SEAT to this share of the shorter side at PULL0 (eased back when a
  // lit sphere would leave the frame).
  WIDE_FILL_END: 1.15,
  // A lit sphere counts as in frame inside this margin (frame heights).
  LIT_MARGIN: 0.02,
  // The wide and finale shots frame the map between the clock block (top)
  // and the caption block (bottom), these shares of the frame height (with
  // the name layer's 8 px margin): the map's centre at the middle of that
  // area, and no lit sphere behind either block, so each can be named.
  KEEP_TOP: 0.12,
  KEEP_BOTTOM: 0.29,
  KEEP_TOP_PORTRAIT: 0.11,
  KEEP_BOTTOM_PORTRAIT: 0.30,
  // The fill the wide shot may lower itself to, at the least, to keep the lit
  // group inside that area.
  WIDE_FILL_MIN: 0.5,
  // When the shot is framed smaller, it still pushes in by at least this.
  WIDE_PUSH_MIN: 0.1,
  // The opening turn eases from the camera's own turn to the resting rate
  // over this long.
  OPEN_EASE: 2,
  // Escape or "skip story": the glide home, and the channels' ease to rest,
  // scaled with the distance to go: RELEASE when near, up to RELEASE_MAX,
  // at RELEASE_RATE home distances (camDist) per second.
  RELEASE: 1.2,
  RELEASE_MAX: 2.0,
  RELEASE_RATE: 0.58,
  // Space or the right arrow: the camera blends from where it was into the
  // next act over this long instead of cutting.
  JUMP_BLEND: 0.9,
  // The finale's ignition gain (sceneRefs.story.litGain) at full burn.
  LIT_GAIN: 3,
  // The flash's swell on a sphere's radius (DiseaseNodes FLASH_SWELL): the
  // clearance counts every sphere at its largest.
  SWELL: 0.12,
  // How far a sphere wanders from its resting place in the idle drift
  // (IdleDrift.jsx: 12, 12 and 10 units on the three axes).
  DRIFT: Math.hypot(12, 12, 10),
  // A new paper is named under the tally ("+1 research paper: <name>") for
  // this long from the spark, written once through the store with the
  // tally's rise.
  PAPER_LINE: 2.6,
  // The prologue's ring example: the camera eases toward it until its deaths
  // radius fills this share of the frame height (portrait: scaled as the
  // close holds are), moving at most EX_PUSH_MAX of the way; it is accepted
  // only if it ends at most EX_FAR times that distance away, unhidden, with
  // CLEAR_MIN kept.
  EX_FRAC: 0.1,
  EX_FRAC_PORTRAIT: 0.1 * (HERO_FRAC_PORTRAIT / HERO_FRAC),
  EX_PUSH_MAX: 0.85,
  EX_FAR: 1.6,
  // The opening's look-at point eases to the origin over this long.
  OPEN_TARGET: 5,
};

// How long the release glide takes for `dist` to go.
export function releaseTime(dist, camDist) {
  const t = dist / (MINUTE_CAM.RELEASE_RATE * camDist);
  return Math.min(MINUTE_CAM.RELEASE_MAX, Math.max(MINUTE_CAM.RELEASE, t));
}

// The release glide's arrival rate, as a share of its average rate: the film's
// residual, which the handover turns into the controls' own turn.
// easeGlide's own slope at its end.
const RESIDUAL = (easeGlide(1) - easeGlide(1 - 1e-6)) / 1e-6;

// ── Small vector helpers (plan building only; the frame path uses none that
// allocate) ──
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const dist3 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
function norm(a) { const l = len(a); return l > 0 ? [a[0] / l, a[1] / l, a[2] / l] : [0, 0, 1]; }
const mkPose = () => ({ pos: [0, 0, 0], target: [0, 0, 0] });
function copyPose(o, p) {
  for (let k = 0; k < 3; k++) { o.pos[k] = p.pos[k]; o.target[k] = p.target[k]; }
  return o;
}
function setPose(o, pos, target) {
  for (let k = 0; k < 3; k++) { o.pos[k] = pos[k]; o.target[k] = target[k]; }
  return o;
}

// Turns v about the world up axis by angle a (radians), into out[off..]. A
// positive angle raises the azimuth atan2(x, z); the controls' autoRotate and
// every turn in this story lower it, so they pass a negative angle.
function rotY(v, a, out, off = 0) {
  const c = Math.cos(a), s = Math.sin(a);
  const x = v[0], z = v[2];
  out[off] = x * c + z * s;
  out[off + 1] = v[1];
  out[off + 2] = -x * s + z * c;
  return out;
}

// Cubic Hermite ease on 0..1 with start slope m0 and end slope m1 (units of
// the move per unit of its time): matches the speed a move starts and ends
// with to the motion before and after it, so the camera never stops dead.
export function easeHermite(p, m0, m1) {
  const x = clamp01(p);
  const x2 = x * x, x3 = x2 * x;
  return (x3 - 2 * x2 + x) * m0 + (-2 * x3 + 3 * x2) + (x3 - x2) * m1;
}
const slopeCap = (m) => (m > 0 ? Math.min(m, 2.5) : 0);

// ∫ from 0 to x of (1 - smooth(τ / D)) dτ: a rate that eases from one value
// to another over D seconds, integrated (no allocation, closed form).
function easedIntegral(x, D) {
  if (x <= 0) return 0;
  const u = x / D;
  if (u >= 1) return D / 2;
  return x - D * (u * u * u - (u * u * u * u) / 2);
}

// The resting turn's rate in radians per second for an OrbitControls speed.
const turnRate = (speed) => (speed * 2 * Math.PI) / 60;

// Angular rate about the origin, in OrbitControls speed units, between two
// positions dt apart (a falling azimuth is a positive speed), held to 0..3:
// the film's rule for the handover.
export function turnSpeedOf(a, b, dt) {
  let d = Math.atan2(b[0], b[2]) - Math.atan2(a[0], a[2]);
  if (d > Math.PI) d -= 2 * Math.PI;
  if (d < -Math.PI) d += 2 * Math.PI;
  const speed = (-(d / dt) * 60) / (2 * Math.PI);
  return clamp01(speed / 3) * 3;
}

// Angle (radians) the controls' turn carries the camera `x` s after a landing
// handed over at speed `base`: base easing to the resting speed over the
// film's HANDOVER_DECAY.
export function restTurnAngle(base, x) {
  if (x <= 0) return 0;
  return turnRate(REST_ROTATE_SPEED * x + (base - REST_ROTATE_SPEED) * easedIntegral(x, HANDOVER_DECAY));
}

// The direction the resting turn moves the camera at the rest seat.
function restArrive() {
  const az = SEAT.rest.az * DEG;
  return [-Math.cos(az), 0, Math.sin(az)];
}

// ─── The field ───────────────────────────────────────────────────────────────

// Every sphere at the largest it gets in the story (the larger of its papers
// and deaths sizes, with the flash's swell, plus `drift`), and the deaths size
// drawn during the holds; R: the radius of the whole layout about the origin.
// The engine plans on the layout's resting positions (catPos), the centre of
// the idle drift, with `drift` = MINUTE_CAM.DRIFT, so the plan does not depend
// on the drift's phase at the press and keeps clear wherever a sphere drifts.
export function minuteField(diseases, curPos, drift = 0) {
  const spheres = new Array(diseases.length);
  let R = 0;
  for (let i = 0; i < diseases.length; i++) {
    const d = diseases[i];
    const pos = [curPos[i][0], curPos[i][1], curPos[i][2]];
    const rShown = nRM(d.mortality || 0);
    const r = Math.max(nR(d.papers), rShown) * (1 + MINUTE_CAM.SWELL) + drift;
    spheres[i] = { pos, r, rShown };
    R = Math.max(R, len(pos) + r);
  }
  return { spheres, R };
}

// ─── Seats ───────────────────────────────────────────────────────────────────

// A close hold: the camera at `dist` from `pivot` along `dir`, looking at a
// point under the pivot so its centre sits `yFrac` from the top of the frame.
// During the hold (s 0..1) the camera arcs `arc` radians about the pivot's
// vertical and pushes in by MINUTE_CAM.PUSH of the distance.
export function holdPose(h, s, out) {
  const d = h.dist * (1 - h.push * s);
  const a = h.arc * s;
  const c = Math.cos(a), sn = Math.sin(a);
  const dx = h.dir[0] * c + h.dir[2] * sn, dy = h.dir[1], dz = -h.dir[0] * sn + h.dir[2] * c;
  const px = h.pivot[0] + dx * d, py = h.pivot[1] + dy * d, pz = h.pivot[2] + dz * d;
  out.pos[0] = px; out.pos[1] = py; out.pos[2] = pz;
  // The camera's up axis, looking from the camera at the pivot along -dir.
  const fx = -dx, fy = -dy, fz = -dz;
  // right = fwd x worldUp = (-fz, 0, fx)
  let rx = -fz, rz = fx;
  const rl = Math.hypot(rx, rz);
  if (rl < 1e-9) { rx = 1; rz = 0; } else { rx /= rl; rz /= rl; }
  // up = right x fwd
  const ux = -rz * fy, uy = rz * fx - rx * fz, uz = rx * fy;
  const shift = (0.5 - h.yFrac) * 2 * TAN_HALF * d;
  out.target[0] = h.pivot[0] - ux * shift;
  out.target[1] = h.pivot[1] - uy * shift;
  out.target[2] = h.pivot[2] - uz * shift;
  return out;
}

// The seat for a close pass on disease `idx`, framing the subject's deaths
// radius at HOLD_FRAC of the frame height. Candidates come from the opening
// film's heroSeat search (25 turns about a base direction; it frames at the
// film's HERO_FRAC, so it is handed the radius that HERO_FRAC at the hold's
// distance stands for), run from four base directions: from where the camera
// is, and from outside the subject (away from the layout's centre, and that
// turned 60 degrees either way), so a seat on the outer side of the subject,
// looking in across the field, is always on the list. The film's rules
// decide first: no blockers; then the fewest rivals; then a way in from the
// camera that keeps CLEAR_MIN. Among the seats still tied, the one with the
// most of the field behind the subject wins: `behind`, the number of other
// spheres (at their drawn deaths size) whose image is on screen and whose
// centre lies farther from the camera than the subject's far side. A seat
// that fails, or none at all, falls back to the film's wide seat, so a bad
// seat never reaches the camera.
export function behindCount(pos, target, field, idx, aspect) {
  const subj = field.spheres[idx];
  const f = norm(sub(target, pos));
  const depthOf = (q) => (q[0] - pos[0]) * f[0] + (q[1] - pos[1]) * f[1] + (q[2] - pos[2]) * f[2];
  const far = depthOf(subj.pos) + subj.rShown;
  let n = 0;
  for (let i = 0; i < field.spheres.length; i++) {
    if (i === idx) continue;
    const o = field.spheres[i];
    if (depthOf(o.pos) <= far) continue;
    const b = screenBox(pos, target, o.pos, o.rShown, aspect);
    if (b.onScreen && !b.crossing) n++;
  }
  return n;
}

// The search's fixed part for subject `idx`: the radius handed to heroSeat,
// the other spheres, and the three bases outside the subject (none of which
// depend on where the camera is).
export function seatSearch(field, idx, portrait, camDist) {
  const subj = idx >= 0 ? field.spheres[idx] : null;
  if (!subj || !(subj.rShown > 0)) return null;
  const frac = portrait ? MINUTE_CAM.HOLD_FRAC_PORTRAIT : MINUTE_CAM.HOLD_FRAC;
  const filmFrac = portrait ? HERO_FRAC_PORTRAIT : HERO_FRAC;
  const k = Math.sin(Math.atan(filmFrac * TAN_HALF)) / Math.sin(Math.atan(frac * TAN_HALF));
  const others = [];
  for (let i = 0; i < field.spheres.length; i++) if (i !== idx) others.push(field.spheres[i]);
  const out0 = len(subj.pos) > 1e-6 ? norm(subj.pos) : [0, 0, 1];
  const far = 4 * camDist;
  const outer = [];
  for (const a of [0, 60, -60]) {
    const d = rotY(out0, a * DEG, [0, 0, 0]);
    outer.push([subj.pos[0] + d[0] * far, subj.pos[1] + d[1] * far, subj.pos[2] + d[2] * far]);
  }
  return { subj, hero: { pos: subj.pos, r: subj.rShown * k }, others, outer };
}

// The hold closeSeat builds from an accepted heroSeat candidate.
export function holdFromSeat(subj, c, idx, portrait) {
  return {
    pivot: [...subj.pos], dir: norm(sub(c.pos, subj.pos)), dist: c.dist, yFrac: portrait ? HERO_Y_PORTRAIT : HERO_Y,
    push: MINUTE_CAM.PUSH, arc: 0, idx, fallback: false, candidate: c.candidate,
  };
}

// `seatOf` is heroSeat itself unless the caller hands in a memo of it (the
// engine does, filled ahead of the press); it must return what heroSeat
// returns for the same arguments, so the seat is the same either way.
export function closeSeat({ field, idx, from, fromTarget = [0, 0, 0], portrait, aspect, camDist, seatOf = heroSeat }) {
  const search = seatSearch(field, idx, portrait, camDist);
  const subj = search ? search.subj : null;
  const seats = [];
  if (search) {
    const bases = [from, ...search.outer];
    bases.forEach((base, bi) => {
      let cand = null;
      try {
        cand = seatOf({ hero: search.hero, from: base, fromTarget: bi === 0 ? fromTarget : subj.pos, spheres: search.others, portrait, aspect }, idx);
      } catch (e) {
        cand = null;
      }
      if (!cand || !validSeat(cand)) return;
      const way = travelPath({ from, fromTarget, to: cand.pos, toTarget: cand.target, spheres: field.spheres });
      seats.push({
        cand, base: bi, rivals: cand.rivals.length, clear: way.clearance,
        behind: behindCount(cand.pos, cand.target, field, idx, aspect),
      });
    });
  }
  if (seats.length) {
    const minRivals = Math.min(...seats.map((x) => x.rivals));
    let pool = seats.filter((x) => x.rivals === minRivals);
    if (pool.some((x) => x.clear >= CLEAR_MIN)) pool = pool.filter((x) => x.clear >= CLEAR_MIN);
    let best = pool[0];
    for (const x of pool) if (x.behind > best.behind) best = x;
    return {
      ...holdFromSeat(subj, best.cand, idx, portrait),
      behind: best.behind, base: best.base,
      considered: seats.map((x) => ({ base: x.base, rivals: x.rivals, clear: x.clear, behind: x.behind })),
    };
  }
  const pos = seatPos(camDist, portrait ? SEAT.morphPortrait : SEAT.morph);
  return {
    pivot: [0, 0, 0], dir: norm(pos), dist: len(pos), yFrac: 0.5,
    push: MINUTE_CAM.PUSH, arc: 0, idx, fallback: true, candidate: null, behind: 0, base: -1, considered: [],
  };
}

// The arc's direction: the way the camera was already moving sideways as it
// came in, so the hold carries the travel on.
function arcSign(h, from) {
  const p = holdPose(h, 0, mkPose()).pos;
  const chord = sub(p, from);
  const tx = h.dir[2], tz = -h.dir[0];
  return chord[0] * tx + chord[2] * tz >= 0 ? 1 : -1;
}

// The high wide seat: elevation WIDE_EL above the azimuth `az`, far enough
// that the whole layout sphere (radius R) fits inside WIDE_FILL of the
// frame's shorter side, its centre on the film's hero line.
export function halfShortOf(portrait, aspect) {
  const a = aspect > 0 ? aspect : portrait ? 0.46 : 1.6;
  return a >= 1 ? TAN_HALF : TAN_HALF * a;
}
// Distance at which a sphere of radius R about the origin fills `fill` of the
// frame's shorter side.
const fillDist = (R, fill, halfShort) => R / Math.sin(Math.atan(fill * halfShort));

// The band the wide and finale shots keep their lit spheres in: { top,
// bottom } as shares of the frame height from the top and from the bottom,
// and yFrac, the middle of the area between them.
export function wideBand(portrait) {
  const top = portrait ? MINUTE_CAM.KEEP_TOP_PORTRAIT : MINUTE_CAM.KEEP_TOP;
  const bottom = portrait ? MINUTE_CAM.KEEP_BOTTOM_PORTRAIT : MINUTE_CAM.KEEP_BOTTOM;
  return { top, bottom, yFrac: (top + 1 - bottom) / 2 };
}

export function wideSeat(R, az, portrait, aspect, fill = MINUTE_CAM.WIDE_FILL) {
  const halfShort = halfShortOf(portrait, aspect);
  const dist = fillDist(R, fill, halfShort);
  const el = MINUTE_CAM.WIDE_EL * DEG;
  const dir = [Math.cos(el) * Math.sin(az), Math.sin(el), Math.cos(el) * Math.cos(az)];
  const h = { pivot: [0, 0, 0], dir, dist, yFrac: wideBand(portrait).yFrac, push: 0, arc: 0 };
  return { ...holdPose(h, 0, mkPose()), dist, h };
}

// Speed (world units per unit of u) at the start and the end of a path.
function pathSpeeds(path) {
  const e = 1e-3;
  const a = path.at(0).pos, b = path.at(e).pos, c = path.at(1 - e).pos, d = path.at(1).pos;
  return { s0: dist3(a, b) / e, s1: dist3(c, d) / e };
}

// A path to `to` that arrives along `arrive` when that keeps clear, else the
// better of it and the path that arrives along its own line of sight.
function clearPath(o) {
  const a = travelPath(o);
  if (a.clearance >= 60 || !o.arrive) return a;
  const b = travelPath({ ...o, arrive: undefined });
  return b.clearance > a.clearance ? b : a;
}

// A travel segment from t0 to t1 on `path`, entering at world speed v0 and
// arriving at v1.
function travelSeg(path, t0, t1, v0, v1) {
  const T = t1 - t0;
  const { s0, s1 } = pathSpeeds(path);
  return {
    kind: 'travel', t0, t1, path,
    m0: slopeCap(s0 > 0 ? (v0 * T) / s0 : 0),
    m1: slopeCap(s1 > 0 ? (v1 * T) / s1 : 0),
  };
}

// World speed of a hold at its start (per second of the hold).
function holdSpeed(h, T) {
  const e = 1e-3;
  return dist3(holdPose(h, 0, mkPose()).pos, holdPose(h, e, mkPose()).pos) / e / T;
}
function holdDir(h) {
  const e = 1e-3;
  return norm(sub(holdPose(h, e, mkPose()).pos, holdPose(h, 0, mkPose()).pos));
}

/**
 * The camera plan of the minute. Pure: no store, no three.js.
 *
 * @param {object} o
 * @param {number[]} o.from Where the camera is at the press.
 * @param {number[]} [o.fromTarget] What it looks at.
 * @param {{spheres: {pos, r, rShown}[], R: number}} o.field minuteField(...).
 * @param {{a: number, b: number}} o.subjects Indices of the two close passes.
 * @param {number[]} o.rest The home seat the story ends on.
 * @param {boolean} [o.portrait] @param {number} [o.aspect]
 * @param {number} [o.turn0] The camera's own turn at the press (OrbitControls
 *   speed units), carried into the opening turn.
 * @returns the seats, the timed segments minutePose reads, each path's
 *   clearance, and `handBase`, the speed the pull-back hands the controls.
 */
/**
 * The plan's opening alone (0 to A_TRAVEL0): the field drains while the
 * camera keeps turning about the origin, its own turn easing to the resting
 * rate. minutePlan starts from it; the engine plays it while the rest of the
 * plan is built over the next frames.
 */
export function openingPlan({ from, fromTarget = [0, 0, 0], turn0 = 0, field, example = null, portrait = false }) {
  const plan = {
    from: [...from], fromTarget: [...fromTarget], turn0: turnRate(turn0), restRate: turnRate(REST_ROTATE_SPEED),
    segs: [{ kind: 'open', t0: 0, t1: MINUTE.A_TRAVEL0 }], clearance: {}, ex: null,
  };
  if (field && example && field.spheres[example.i]) plan.ex = exampleApproach(plan, field.spheres[example.i], example.i, portrait, example.push);
  plan.exPose = minutePose(plan, MINUTE.APPROACH1, mkPose());
  return plan;
}

// ─── The prologue's ring example ─────────────────────────────────────────────

// The approach to sphere `s` (index `idx`): during APPROACH0..APPROACH1 the
// look-at point eases onto it and the camera moves the share `k` of the way
// toward it, so its deaths radius fills EX_FRAC of the frame height (or as
// near as EX_PUSH_MAX allows); the opening's turn carries on throughout.
function exampleApproach(plan, s, idx, portrait, push = true) {
  const frac = portrait ? MINUTE_CAM.EX_FRAC_PORTRAIT : MINUTE_CAM.EX_FRAC;
  const want = s.rShown / Math.sin(Math.atan(frac * TAN_HALF));
  const p1 = openTurn(plan, MINUTE.APPROACH1, [0, 0, 0]);
  const d1 = dist3(p1, s.pos);
  const k = push && d1 > want ? Math.min(MINUTE_CAM.EX_PUSH_MAX, (d1 - want) / d1) : 0;
  return { idx, pos: [...s.pos], k, want };
}

// The camera position of the opening's turn alone at time t.
function openTurn(plan, t, out) {
  const x = Math.max(0, t);
  const th = plan.restRate * x + (plan.turn0 - plan.restRate) * easedIntegral(x, MINUTE_CAM.OPEN_EASE);
  return rotY(plan.from, -th, out);
}

// Whether the approach in `plan` keeps CLEAR_MIN from every sphere from
// APPROACH0 to A_TRAVEL0, and, from APPROACH1 on, leaves the example in
// sight (no other sphere, at its drawn size, across the line to it) and no
// farther than EX_FAR times the distance it wants. `ringR` > 0: also no other
// sphere seen inside the example's ring (its centre within the ring's
// radius on screen and the sphere at least a pixel's worth of the frame), so
// the ring reads as that ball's. Scalar arithmetic only: no allocation in
// the loops.
const _okPose = mkPose();
function approachOk(plan, field, ringR = 0) {
  const ex = plan.ex;
  const P = _okPose;
  const sp = field.spheres;
  const sR = sp[ex.idx].rShown;
  // Sampled every 0.1 s, with a margin for the motion between samples.
  for (let t = MINUTE.APPROACH0; t <= MINUTE.A_TRAVEL0 + 1e-9; t += 0.1) {
    minutePose(plan, t, P);
    const px = P.pos[0], py = P.pos[1], pz = P.pos[2];
    for (let j = 0; j < sp.length; j++) {
      const o = sp[j];
      if (Math.hypot(px - o.pos[0], py - o.pos[1], pz - o.pos[2]) - o.r < CLEAR_MIN + 5) return false;
    }
    if (t < MINUTE.APPROACH1) continue;
    const tx = ex.pos[0] - px, ty = ex.pos[1] - py, tz = ex.pos[2] - pz;
    const dS = Math.hypot(tx, ty, tz);
    if (dS > MINUTE_CAM.EX_FAR * ex.want) return false;
    const fx = tx / dS, fy = ty / dS, fz = tz / dS;
    for (let j = 0; j < sp.length; j++) {
      if (j === ex.idx) continue;
      const o = sp[j];
      const rx = o.pos[0] - px, ry = o.pos[1] - py, rz = o.pos[2] - pz;
      const along = rx * fx + ry * fy + rz * fz;
      if (along <= 0) continue;
      const off = Math.hypot(rx - fx * along, ry - fy * along, rz - fz * along);
      if (along < dS && off < o.rShown * (1 + MINUTE_CAM.SWELL) + MINUTE_CAM.DRIFT + sR * 0.5) return false;
      // Inside the ring on screen: the angle off the line of sight against
      // the ring's angular radius, for a sphere big enough to be seen.
      if (ringR > 0 && off / along < ringR / dS && o.rShown / along > 0.002) return false;
    }
  }
  return true;
}

// The prologue's ring example for a play from `from`, { i, push }: the first
// disease of ringExampleOrder whose approach keeps clear and in sight with
// no other sphere inside its ring; then the first that keeps clear and in
// sight; then the first the camera can turn to without moving closer (no
// push); null if none.
export function exampleSeat({ diseases, subjects, field, from, fromTarget = [0, 0, 0], turn0 = 0, portrait = false }) {
  const order = ringExampleOrder(diseases, subjects);
  const base = openingPlan({ from, fromTarget, turn0 });
  for (const pass of ['clear-ring', 'push', 'turn']) {
    const push = pass !== 'turn';
    for (const i of order) {
      if (!field.spheres[i]) continue;
      base.ex = exampleApproach(base, field.spheres[i], i, portrait, push);
      if (!push) base.ex.want = Infinity;
      if (approachOk(base, field, pass === 'clear-ring' ? nR(diseases[i].papers) : 0)) return { i, push };
    }
  }
  return null;
}

export function minutePlan({ from, fromTarget = [0, 0, 0], field, subjects, rest, portrait = false, aspect, turn0 = 0, camDist, seatOf, example = null }) {
  const M = MINUTE;
  const cd = camDist || len(rest) / SEAT.rest.m;
  const spheres = field.spheres;
  const plan = openingPlan({ from, fromTarget, turn0, field, example, portrait });
  const P = mkPose();

  minutePose(plan, M.A_TRAVEL0, P);
  const openEnd = copyPose(mkPose(), P);
  const eO = 1e-3;
  const vOpen = dist3(minutePose(plan, M.A_TRAVEL0 - eO, mkPose()).pos, openEnd.pos) / eO;

  // Close pass A.
  const holdA = closeSeat({ field, idx: subjects.a, from: openEnd.pos, fromTarget: openEnd.target, portrait, aspect, camDist: cd, seatOf });
  holdA.arc = arcSign(holdA, openEnd.pos) * MINUTE_CAM.ARC_DEG * DEG;
  const TA = M.A_OUT - M.A_SEAT;
  const pathA = clearPath({ from: openEnd.pos, fromTarget: openEnd.target, ...holdTo(holdA), spheres, arrive: holdDir(holdA) });
  plan.segs.push(travelSeg(pathA, M.A_TRAVEL0, M.A_SEAT, vOpen, holdSpeed(holdA, TA)));
  plan.segs.push({ kind: 'hold', t0: M.A_SEAT, t1: M.A_OUT, h: holdA });
  const aEnd = holdPose(holdA, 1, mkPose());

  // Close pass B.
  const holdB = closeSeat({ field, idx: subjects.b, from: aEnd.pos, fromTarget: aEnd.target, portrait, aspect, camDist: cd, seatOf });
  holdB.arc = arcSign(holdB, aEnd.pos) * MINUTE_CAM.ARC_DEG * DEG;
  const TB = M.B_OUT - M.B_SEAT;
  const pathB = clearPath({ from: aEnd.pos, fromTarget: aEnd.target, ...holdTo(holdB), spheres, arrive: holdDir(holdB) });
  // Leaving A at the push-in's own speed (the departure's direction is the
  // path's; the speed is matched).
  plan.segs.push(travelSeg(pathB, M.A_OUT, M.B_SEAT, holdSpeed(holdA, TA), holdSpeed(holdB, TB)));
  plan.segs.push({ kind: 'hold', t0: M.B_SEAT, t1: M.B_OUT, h: holdB });
  const bEnd = holdPose(holdB, 1, mkPose());

  // The rise to the high wide seat, arriving along the slow turn at its
  // speed. The seat's azimuth is chosen so the turn ends above the home
  // seat: the long move is the rise (6 s), and the pull-back (3.6 s) is
  // mostly a descent home, as gentle as the film's.
  const omega = (MINUTE_CAM.WIDE_TURN_DEG * DEG) / (M.WIDE_OUT - M.WIDE_SEAT);
  const az = SEAT.rest.az * DEG + omega * (M.PULL0 - M.WIDE_SEAT);
  // The wide hold: the slow turn and a steady push-in from WIDE_FILL to
  // WIDE_FILL_END, the map's centre in the middle of the area between the
  // clock and the caption (wideBand). The push is eased back until every lit
  // sphere stays inside that area through the finale; if even no push is not
  // enough, the whole shot is framed smaller (to WIDE_FILL_MIN at the least).
  const halfShort = halfShortOf(portrait, aspect);
  const frameAspect = aspect > 0 ? aspect : portrait ? 0.46 : 1.6;
  const band = wideBand(portrait);
  const wide0 = wideSeat(field.R, az, portrait, aspect);
  const turn = {
    kind: 'wide', t0: M.WIDE_SEAT, t1: M.PULL0, omega, R: field.R, halfShort,
    f0: MINUTE_CAM.WIDE_FILL, f1: MINUTE_CAM.WIDE_FILL_END,
    h: { pivot: [0, 0, 0], dir: [...wide0.h.dir], dist: wide0.dist, yFrac: wide0.h.yFrac, push: 0, arc: 0 },
  };
  const turnOnly = { segs: [turn] };
  const litIn = () => {
    const m = MINUTE_CAM.LIT_MARGIN;
    for (let t = M.LIT0; t <= M.PULL0 + 1e-9; t += 0.25) {
      minutePose(turnOnly, t, P);
      for (const i of subjects.lit || []) {
        const o = spheres[i];
        const b = screenBox(P.pos, P.target, o.pos, o.rShown * (1 + MINUTE_CAM.SWELL), frameAspect);
        if (!b.box) return false;
        if (b.box.x[0] < -frameAspect / 2 + m || b.box.x[1] > frameAspect / 2 - m) return false;
        if (b.box.y[0] < -0.5 + Math.max(m, band.bottom) || b.box.y[1] > 0.5 - Math.max(m, band.top)) return false;
      }
    }
    return true;
  };
  const easeBack = () => { while (turn.f1 > turn.f0 + 1e-9 && !litIn()) turn.f1 = Math.max(turn.f0, turn.f1 - 0.025); };
  easeBack();
  if (!litIn()) {
    // Even no push keeps a lit sphere behind a block: the largest fill that
    // holds still is found, the shot starts WIDE_PUSH_MIN below it so it can
    // still push in, and the push is eased back from WIDE_FILL_END again.
    let f = turn.f0;
    while (f > MINUTE_CAM.WIDE_FILL_MIN + 1e-9) {
      f = Math.max(MINUTE_CAM.WIDE_FILL_MIN, f - 0.025);
      turn.f0 = f; turn.f1 = f;
      if (litIn()) break;
    }
    turn.f0 = Math.max(MINUTE_CAM.WIDE_FILL_MIN, f - MINUTE_CAM.WIDE_PUSH_MIN);
    turn.f1 = MINUTE_CAM.WIDE_FILL_END;
    easeBack();
  }
  const wide = wideSeat(field.R, az, portrait, aspect, turn.f0);
  turn.h.dist = wide.dist;
  const vWide = omega * Math.hypot(wide.pos[0], wide.pos[2]);
  const wideArrive = norm([-wide.pos[2], 0, wide.pos[0]]);
  const pathW = clearPath({ from: bEnd.pos, fromTarget: bEnd.target, to: wide.pos, toTarget: wide.target, spheres, arrive: wideArrive });
  plan.segs.push(travelSeg(pathW, M.B_OUT, M.WIDE_SEAT, holdSpeed(holdB, TB), vWide));
  plan.segs.push(turn);
  minutePose(plan, M.PULL0, P);
  const wEnd = copyPose(mkPose(), P);
  const eW = 1e-3;
  const vWideEnd = dist3(minutePose(plan, M.PULL0 - eW, mkPose()).pos, wEnd.pos) / eW;

  // The pull-back to the home seat, arriving along the resting turn with the
  // film's residual rate, which the handover gives the controls.
  const pathR = travelPath({ from: wEnd.pos, fromTarget: wEnd.target, to: rest, toTarget: [0, 0, 0], spheres, arrive: restArrive() });
  const pull = travelSeg(pathR, M.PULL0, M.PULL1, vWideEnd, 0);
  pull.m1 = RESIDUAL;
  plan.segs.push(pull);
  const dt = 0.02;
  const pa = minutePose(plan, M.PULL1 - dt, mkPose()).pos;
  const pb = minutePose(plan, M.PULL1, mkPose()).pos;
  plan.handBase = turnSpeedOf(pa, pb, dt);
  plan.segs.push({ kind: 'rest', t0: M.PULL1, t1: Infinity, pos: [...rest] });

  plan.a = holdA;
  plan.b = holdB;
  plan.wide = { pos: wide.pos, target: wide.target, dist: wide.dist, omega, fill0: turn.f0, fillEnd: turn.f1, distEnd: fillDist(field.R, turn.f1, halfShort), band };
  plan.rest = [...rest];
  plan.clearance = { a: pathA.clearance, b: pathB.clearance, wide: pathW.clearance, rest: pathR.clearance };
  return plan;
}

function holdTo(h) {
  const p = holdPose(h, 0, mkPose());
  return { to: p.pos, toTarget: p.target };
}

/**
 * The camera's pose at story time t, written into `out` ({ pos, target }).
 * Pure and allocation-free: playback and a held seek write the same pose.
 */
export function minutePose(plan, t, out) {
  const segs = plan.segs;
  let s = segs[0];
  for (let k = 0; k < segs.length; k++) { s = segs[k]; if (t < s.t1) break; }
  switch (s.kind) {
    case 'open': {
      const x = Math.max(0, Math.min(t, s.t1));
      openTurn(plan, x, out.pos);
      const e = smooth(x / MINUTE_CAM.OPEN_TARGET);
      for (let k = 0; k < 3; k++) out.target[k] = plan.fromTarget[k] * (1 - e);
      const ex = plan.ex;
      if (ex) {
        const a = smooth((x - MINUTE.APPROACH0) / (MINUTE.APPROACH1 - MINUTE.APPROACH0));
        const m = ex.k * a;
        for (let k = 0; k < 3; k++) {
          out.pos[k] += (ex.pos[k] - out.pos[k]) * m;
          out.target[k] += (ex.pos[k] - out.target[k]) * a;
        }
      }
      return out;
    }
    case 'travel':
      return s.path.at(easeHermite((t - s.t0) / (s.t1 - s.t0), s.m0, s.m1), out);
    case 'hold':
      return holdPose(s.h, clamp01((t - s.t0) / (s.t1 - s.t0)), out);
    case 'wide': {
      const x = Math.max(0, t - s.t0);
      const fill = s.f0 + (s.f1 - s.f0) * easeHermite(x / (s.t1 - s.t0), 0, 1);
      s.h.dist = fillDist(s.R, fill, s.halfShort);
      s.h.arc = -s.omega * x;
      return holdPose(s.h, 1, out);
    }
    case 'rest':
    default: {
      rotY(s.pos, -restTurnAngle(plan.handBase, t - s.t0), out.pos);
      out.target[0] = 0; out.target[1] = 0; out.target[2] = 0;
      return out;
    }
  }
}

// Reduced motion: six held frames (home, the ring example, A, B, the wide
// seat, home) placed under 300 ms dips centred on these times.
export const REDUCED_PLACES = [MINUTE.APPROACH0, MINUTE.A_SEAT, MINUTE.B_SEAT, MINUTE.WIDE_SEAT, MINUTE.PULL1];
export function reducedPose(plan, t, out) {
  if (t < REDUCED_PLACES[0]) return setPose(out, plan.from, plan.fromTarget);
  if (t < REDUCED_PLACES[1]) return copyPose(out, plan.exPose);
  if (t < REDUCED_PLACES[2]) return holdPose(plan.a, 0, out);
  if (t < REDUCED_PLACES[3]) return holdPose(plan.b, 0, out);
  if (t < REDUCED_PLACES[4]) return setPose(out, plan.wide.pos, plan.wide.target);
  return setPose(out, plan.rest, [0, 0, 0]);
}
export function reducedDip(t) {
  return dipAtList(t, REDUCED_PLACES);
}

// The film's dip (OvertureSequence dipAt: rises over REDUCED_DIP s, opaque at
// its centre, falls over REDUCED_DIP s), written with index loops and a
// single-centre form so the frame loop builds no array or iterator.
export function dipOne(t, c) {
  const D = REDUCED_DIP;
  let v = 0;
  if (t === c) v = 1;
  else if (t >= c - D && t < c) v = 1 - (c - t) / D;
  else if (t > c && t < c + D) v = 1 - (t - c) / D;
  return clamp01(v);
}
export function dipAtList(t, centres) {
  let a = 0;
  for (let k = 0; k < centres.length; k++) { const v = dipOne(t, centres[k]); if (v > a) a = v; }
  return a;
}

// ─── The grade ───────────────────────────────────────────────────────────────

// minuteFx with the visitor's own sizing: a visitor already in the deaths
// sizes (base 1) stays there instead of shrinking to the papers sizes first.
export function storyFx(t, o, base, reduced) {
  if (reduced) reducedMinuteFx(t, o);
  else minuteFx(t, o);
  if (o.morph != null && base > 0) o.morph = base + (1 - base) * o.morph;
  return o;
}

// Reduced motion: each ramp of the grade is the film's 300 ms dissolve.
const DISSOLVE = 0.3;
// The seat work ahead (prewarm): the longest slice of it, in milliseconds,
// and, where requestIdleCallback is missing (Safari), the gap between slices.
// It starts PREWARM_REST_MS after home comes to rest and pauses whenever home
// is not at rest.
export const PREWARM_SLICE_MS = 4;
export const PREWARM_GAP_MS = 32;
export const PREWARM_REST_MS = 1500;
// The shortest glide home of the orbit centre after a grab in the middle of
// the release (seconds).
const GRAB_GLIDE = 0.6;
export function reducedMinuteFx(t, o) {
  const M = MINUTE;
  if (!(t > 0) || t >= M.END) { o.desat = 0; o.morph = null; o.glowSuppress = 0; o.ember = 1; return o; }
  const back = ramp(t, M.UNMORPH0, M.UNMORPH0 + DISSOLVE);
  o.desat = ramp(t, 0, DISSOLVE) * (1 - back);
  o.glowSuppress = o.desat;
  o.ember = Math.max(1 - ramp(t, 0, DISSOLVE), back);
  if (t >= M.UNMORPH0 + DISSOLVE) o.morph = null;
  else if (t >= M.UNMORPH0) o.morph = 1 - back;
  else o.morph = ramp(t, M.MORPH0, M.MORPH0 + DISSOLVE);
  return o;
}

// The rest every exit leaves: the grade as the film's settle leaves it, the
// story's channels off and zero, the ignition gain back to 1.
export const FX_REST = { morphOverride: null, ignite: 0, desat: 0, ember: 1, glowSuppress: 0, pulse: 0 };
export function settleMinute() {
  const fx = sceneRefs.fx;
  fx.morphOverride = null;
  fx.ignite = 0;
  fx.desat = 0;
  fx.ground = groundFor(false, 0);
  fx.ember = 1;
  fx.glowSuppress = 0;
  fx.pulse = 0;
  const st = sceneRefs.story;
  st.on = false;
  st.flash.fill(0);
  st.spark.fill(0);
  st.lit.fill(0);
  st.litMax = 0;
  st.litGain = 1;
  if (sceneRefs.filmDip) sceneRefs.filmDip.a = 0;
}

// fx.ground is recomputed only when the drain changed (or someone else wrote
// it): groundFor builds closures, and the frame loop must not allocate.
let groundDesat = NaN;
let groundLast = null;
function writeFx(o) {
  const fx = sceneRefs.fx;
  fx.desat = o.desat;
  if (o.desat !== groundDesat || fx.ground !== groundLast) {
    fx.ground = groundFor(false, o.desat);
    groundDesat = o.desat;
    groundLast = fx.ground;
  }
  fx.ignite = 0;
  fx.ember = o.ember;
  fx.glowSuppress = o.glowSuppress;
  fx.morphOverride = o.morph;
  fx.pulse = 0;
}

function writePose(p) {
  if (sceneRefs.cameraPose) sceneRefs.cameraPose(p.pos[0], p.pos[1], p.pos[2], p.target[0], p.target[1], p.target[2]);
}

function ensureLen(a, n) {
  return a && a.length >= n ? a : new Float32Array(n);
}

// ─── The engine ──────────────────────────────────────────────────────────────
// No React in here, so the tests can run it on a fake clock. `env`:
//   camDist, reduced (prefers-reduced-motion), low (the phone tier), shape()
//   -> { portrait, aspect } (the window's shape now).
export function createMinuteEngine(env = {}) {
  const r = {
    mode: 'idle',          // 'run' | 'release' | 'hand' | 'idle'
    plan: null,
    sched: null,
    cues: null,
    fired: new Set(),
    t0: 0,
    paused: null,
    resume: false,
    pendingSeek: null,
    lastT: -Infinity,
    nextReq: 0,
    base: 0,
    pose: mkPose(),
    tmp: mkPose(),
    prev: [0, 0, 0],
    vel: [0, 0, 0],
    lastClock: null,
    hasPrev: false,
    fx: { desat: 0, morph: null, glowSuppress: 0, ember: 1 },
    blend: null,
    rel: null,
    hArmed: false,
    tallyNext: -Infinity,
    tallyT: Infinity,
    clockShown: -1,
    act: -1,
    snap: { flash: new Float32Array(0), spark: new Float32Array(0), lit: new Float32Array(0) },
  };
  const camDist = () => env.camDist || 1120;
  const reduced = () => !!env.reduced;
  // The window's shape, written into one reused object (no allocation in the
  // frame loop).
  const shapeNow = { portrait: false, aspect: 1.6 };
  const shape = () => {
    if (env.shape) {
      const s = env.shape(shapeNow);
      if (s !== shapeNow) { shapeNow.portrait = !!s.portrait; shapeNow.aspect = s.aspect; }
    }
    return shapeNow;
  };

  function stopStore() {
    if (useMinute.getState().active) useMinute.getState().stop();
  }

  // The plan, finished in stages after a press (see begin).
  const now = () => (typeof performance !== 'undefined' ? performance.now() : 0);
  function stepPlan() {
    const t0 = now();
    const b = r.build, ps = r.planShape;
    const P = minutePose(r.plan, MINUTE.A_TRAVEL0, mkPose());
    const sA = seatSearch(b.field, b.subjects.a, ps.portrait, b.camDist);
    if (sA) {
      try {
        seatOf({ hero: sA.hero, from: P.pos, fromTarget: P.target, spheres: sA.others, portrait: ps.portrait, aspect: ps.aspect }, b.subjects.a);
      } catch (e) { /* closeSeat drops a failed search */ }
    }
    r.planStage = 2;
    r.stepMs = now() - t0;
  }
  function finishPlan() {
    const t0 = now();
    r.plan = minutePlan({ ...r.build, portrait: r.planShape.portrait, aspect: r.planShape.aspect });
    r.planStage = 0;
    r.finishMs = now() - t0;
  }

  // ── The seat cache ──
  // The seat searches (heroSeat, about 25 ms each) that do not depend on the
  // camera at the press are run ahead, while home is at rest (prewarm), and
  // kept per scope: the data, the field's positions, the frame's shape and
  // the home distance. The plan reads them through `seatOf`, a memo that
  // returns exactly what heroSeat returns for the same arguments, so the plan
  // is the same with or without the cache. The work ahead runs as steps
  // (heroSeatSteps, which can stop between any two candidates or path bends),
  // in slices of at most a few milliseconds; a press finds whatever is
  // missing and works it out then, as before.
  const cache = {
    diseases: null, field: null, portrait: null, aspect: null, camDist: null, map: new Map(),
    tasks: null,   // the searches still to start: functions that return a step generator
    cur: null,     // the search in progress (a step generator), resumable
    unitMs: 0,     // the longest single step seen, to stop a slice before its budget
    stats: { done: false, slices: 0, maxSliceMs: 0, totalMs: 0 },
  };
  const sameField = (a, b) => {
    if (!a || !b || a.spheres.length !== b.spheres.length || a.R !== b.R) return false;
    for (let i = 0; i < a.spheres.length; i++) {
      const p = a.spheres[i], q = b.spheres[i];
      if (p.r !== q.r || p.rShown !== q.rShown || p.pos[0] !== q.pos[0] || p.pos[1] !== q.pos[1] || p.pos[2] !== q.pos[2]) return false;
    }
    return true;
  };
  // The scope for these inputs; a different scope empties the cache and
  // starts the work ahead over.
  function scopeFor(diseases, field, portrait, aspect, cd) {
    if (cache.diseases === diseases && cache.portrait === portrait && cache.aspect === aspect && cache.camDist === cd && sameField(cache.field, field)) {
      return cache.field;
    }
    cache.diseases = diseases; cache.field = field; cache.portrait = portrait; cache.aspect = aspect; cache.camDist = cd;
    cache.map = new Map();
    cache.tasks = null;
    cache.cur = null;
    cache.stats.done = false;
    return field;
  }
  const seatKey = (a, idx) => `${idx}|${a.portrait ? 1 : 0}|${a.aspect}|${a.hero.r}|${a.from[0]},${a.from[1]},${a.from[2]}|${a.fromTarget[0]},${a.fromTarget[1]},${a.fromTarget[2]}`;
  function seatOf(args, idx) {
    const key = seatKey(args, idx);
    if (cache.map.has(key)) return cache.map.get(key);
    const v = heroSeat(args);
    cache.map.set(key, v);
    return v;
  }
  // seatOf as steps: the same memo, filled by heroSeatSteps.
  function* seatSteps(args, idx) {
    const key = seatKey(args, idx);
    if (cache.map.has(key)) return cache.map.get(key);
    let v = null;
    try { v = yield* heroSeatSteps(args); } catch (e) { return null; }
    if (!cache.map.has(key)) cache.map.set(key, v);
    return cache.map.get(key);
  }
  // The searches to run ahead: the outer seats of both subjects, then pass
  // B's search from the end of every accepted outer seat of A (either arc).
  function prewarmTasks(field, subjects, portrait, aspect, cd) {
    const tasks = [];
    const sA = seatSearch(field, subjects.a, portrait, cd);
    const sB = seatSearch(field, subjects.b, portrait, cd);
    const run = (s, idx, from, fromTarget) => seatSteps({ hero: s.hero, from, fromTarget, spheres: s.others, portrait, aspect }, idx);
    if (sA) for (const base of sA.outer) tasks.push(() => run(sA, subjects.a, base, sA.subj.pos));
    if (sB) for (const base of sB.outer) tasks.push(() => run(sB, subjects.b, base, sB.subj.pos));
    if (sA && sB) {
      for (const base of sA.outer) {
        tasks.push(function* () {
          const c = yield* run(sA, subjects.a, base, sA.subj.pos);
          if (!c || !validSeat(c)) return;
          for (const sign of [1, -1]) {
            const h = holdFromSeat(sA.subj, c, subjects.a, portrait);
            h.arc = sign * MINUTE_CAM.ARC_DEG * DEG;
            const e = holdPose(h, 1, mkPose());
            yield* run(sB, subjects.b, e.pos, e.target);
          }
        });
      }
    }
    return tasks;
  }
  // One slice of the work ahead, of at most `budgetMs`: steps run until the
  // next one (at the longest step seen so far) would pass the budget. The
  // first slice of a scope only sets the work up. Returns how many searches
  // are left (0: done). Run only while home is at rest (the component decides when).
  function prewarm(budgetMs = PREWARM_SLICE_MS) {
    const t0 = now();
    const st = useStore.getState();
    const { portrait, aspect } = shape();
    const cd = camDist();
    const stats = cache.stats;
    if (!cache.tasks || portrait !== cache.portrait || aspect !== cache.aspect || cd !== cache.camDist || st.diseases !== cache.diseases) {
      const field = scopeFor(st.diseases, minuteField(st.diseases, st.catPos || st.curPos, MINUTE_CAM.DRIFT), portrait, aspect, cd);
      if (!cache.tasks) cache.tasks = prewarmTasks(field, minuteSubjects(st.diseases), portrait, aspect, cd);
    } else {
      for (;;) {
        if (!cache.cur) {
          if (!cache.tasks.length) break;
          cache.cur = cache.tasks.shift()();
        }
        const u0 = now();
        const step = cache.cur.next();
        const u = now() - u0;
        if (u > cache.unitMs) cache.unitMs = u;
        if (step.done) cache.cur = null;
        if (now() - t0 + cache.unitMs > budgetMs) break;
      }
    }
    const ms = now() - t0;
    stats.slices++;
    stats.totalMs += ms;
    if (ms > stats.maxSliceMs) stats.maxSliceMs = ms;
    stats.done = !cache.cur && cache.tasks.length === 0;
    return cache.tasks.length + (cache.cur ? 1 : 0);
  }

  // What the work ahead has done: window.__minute.state().prewarm.
  function prewarmState() {
    const p = cache.stats;
    return { done: p.done, slices: p.slices, maxSliceMs: Math.round(p.maxSliceMs * 100) / 100, totalMs: Math.round(p.totalMs * 10) / 10 };
  }

  function begin(clock) {
    const tBegin = typeof performance !== 'undefined' ? performance.now() : 0;
    const st = useStore.getState();
    const { diseases, curPos, catPos } = st;
    const n = diseases.length;
    const subjects = minuteSubjects(diseases);
    const flashes = flashSchedule(diseases);
    const sparks = sparkSchedule(diseases);
    const litOrder = new Int16Array(n).fill(-1);
    subjects.lit.forEach((i, k) => { litOrder[i] = k; });
    const counts = minuteCounts(flashes, sparks);
    r.sched = {
      n, subjects, flashes, sparks, counts, litOrder,
      flashT: timesByDisease(flashes, n), sparkT: timesByDisease(sparks, n),
      labels: diseases.map((d) => plainName(d)),
      example: null,
    };
    const captions = minuteCaptions(diseases, subjects, counts);
    r.cues = minuteCues(captions);
    // The names' cursors (the plan itself is built once the example is known).
    r.nameK = -1;
    r.pinNext = 0;
    r.pinT = -Infinity;

    const rest = seatPos(camDist(), SEAT.rest);
    let from = rest, fromTarget = [0, 0, 0], turn0 = 0;
    const cam = sceneRefs.camera, ctl = sceneRefs.controls;
    // A seek builds from the home seat, so a held frame does not depend on
    // where the camera was; a press builds from where the camera is, turning
    // as it was.
    if (r.pendingSeek == null && cam) {
      from = [cam.position.x, cam.position.y, cam.position.z];
      if (ctl) {
        fromTarget = [ctl.target.x, ctl.target.y, ctl.target.z];
        if (ctl.autoRotate) turn0 = ctl.autoRotateSpeed || 0;
      }
    }
    const { portrait, aspect } = shape();
    const field = scopeFor(diseases, minuteField(diseases, catPos || curPos, MINUTE_CAM.DRIFT), portrait, aspect, camDist());
    // The prologue's ring example, kept for the whole play (a rebuilt plan
    // approaches the same disease). Its one flash and one spark go on its
    // channels only: the tally and the last caption read the schedules.
    const tEx = typeof performance !== 'undefined' ? performance.now() : 0;
    const example = exampleSeat({ diseases, subjects, field, from, fromTarget, turn0, portrait });
    r.exampleMs = typeof performance !== 'undefined' ? performance.now() - tEx : 0;
    const ev = exampleEvents(example ? example.i : -1, captions);
    // The names the story shows (the example its subject while the prologue
    // is about it), and the finale's pins (filled in place).
    r.names = minuteLabelPlan(subjects, captions, example ? example.i : -1);
    if (ev) {
      r.sched.flashT[ev.i].unshift(ev.flash);
      r.sched.sparkT[ev.i].unshift(ev.spark);
      r.sched.example = ev;
    }
    r.build = { from, fromTarget, field, subjects, rest, turn0, camDist: camDist(), seatOf, example, portrait };
    r.planShape = { portrait, aspect };
    // A press plays the opening at once and builds the rest of the plan over
    // the next two frames (the one search that starts from the live pose, then
    // the plan from the cache); a seek builds it all now.
    if (r.pendingSeek != null) {
      r.plan = minutePlan({ ...r.build, portrait, aspect });
      r.planStage = 0;
    } else {
      r.plan = openingPlan(r.build);
      r.planStage = 1;
      r.justBegun = true;
    }
    r.rebuilds = 0;
    r.base = st.storyView === 'deaths' ? 1 : st.storyView === 'papers' ? 0 : st.sizeMode === 'mortality' ? 1 : 0;

    const story = sceneRefs.story;
    story.flash = ensureLen(story.flash, n);
    story.spark = ensureLen(story.spark, n);
    story.lit = ensureLen(story.lit, n);
    story.flash.fill(0); story.spark.fill(0); story.lit.fill(0);
    story.litGain = 1;
    story.on = true;
    r.snap.flash = ensureLen(r.snap.flash, n);
    r.snap.spark = ensureLen(r.snap.spark, n);
    r.snap.lit = ensureLen(r.snap.lit, n);

    sceneRefs.handover.speed = null;
    sceneRefs.handover.cancelled = false;
    sceneRefs.minuteLive = true;
    // The chrome (header, filter bar, legend, home band) fades out on the
    // overlay (HtmlOverlay.jsx, keyed on useMinute.active); uiRevealed stays.
    if (st.hoveredNode) st.setHovered(null);

    r.mode = 'run';
    r.t0 = clock;
    r.cueNext = 0;
    r.lastT = -Infinity;
    r.nextReq = useMinute.getState()._nextReq;
    r.blend = null;
    r.rel = null;
    r.hArmed = false;
    r.tallyNext = -Infinity;
    r.tallyT = Infinity;
    r.clockShown = -1;
    r.act = -1;
    r.paperK = 0;
    r.paperHeld = false;
    r.hasPrev = false;
    // How long the press's own work took (the harness reads it).
    r.beginMs = typeof performance !== 'undefined' ? performance.now() - tBegin : 0;
  }

  // The engine's own end, and any exit once the channels are at rest.
  function finishAll() {
    settleMinute();
    sceneRefs.storyLabels = null;
    sceneRefs.minuteLive = false;
    const st = useStore.getState();
    if (!st.uiRevealed) st.setUiRevealed(true);
    r.mode = 'idle';
    r.rel = null;
    r.blend = null;
    r.paused = null;
    r.pendingSeek = null;
    stopStore();
  }

  // Something else took the scene (the tour, a story, the roulette, a pick or
  // a sphere click): everything at rest at once, the camera theirs.
  function claim(why) {
    // Pressed this frame and not begun yet: still hand the story row back.
    if (r.mode === 'idle') { stopStore(); return; }
    // A view mode (which does not move the camera) entered during the glide
    // home: the camera and the orbit centre finish going home from where the
    // glide has them, as a deselect does, instead of stopping off centre.
    if (why === 'view' && (r.mode === 'release' || r.mode === 'hand')) {
      useStore.getState().setFlyTarget({ position: [0, 0, 0], radius: null });
    }
    sceneRefs.handover.speed = null;
    if (sceneRefs.controls) sceneRefs.controls.autoRotateSpeed = REST_ROTATE_SPEED;
    finishAll();
  }

  // Escape, "skip story", or "next" in the last act: a glide home over
  // RELEASE with the channels easing to rest. kind 'hand': the visitor took
  // the camera; it stays theirs and only the orbit centre glides home.
  function release(clock, kind) {
    const story = sceneRefs.story;
    const n = r.sched ? r.sched.n : 0;
    r.snap.flash.set(story.flash.subarray(0, n));
    r.snap.spark.set(story.spark.subarray(0, n));
    r.snap.lit.set(story.lit.subarray(0, n));
    const fx = sceneRefs.fx;
    const ctl = sceneRefs.controls;
    // The camera as it stands (the controls may have it after the pull-back).
    const cam = sceneRefs.camera;
    if (cam) {
      r.pose.pos[0] = cam.position.x; r.pose.pos[1] = cam.position.y; r.pose.pos[2] = cam.position.z;
      if (ctl) { r.pose.target[0] = ctl.target.x; r.pose.target[1] = ctl.target.y; r.pose.target[2] = ctl.target.z; }
    }
    const rel = {
      kind, c0: clock,
      fx: { desat: fx.desat, glowSuppress: fx.glowSuppress, ember: fx.ember, morph: fx.morphOverride },
      litGain: story.litGain,
      from: copyPose(mkPose(), r.pose),
      target0: ctl ? [ctl.target.x, ctl.target.y, ctl.target.z] : [...r.pose.target],
      placed: false,
      landed: false,
      D: MINUTE_CAM.RELEASE,
    };
    if (kind !== 'hand' && !reduced()) {
      const field = minuteField(useStore.getState().diseases, useStore.getState().curPos);
      const rest = seatPos(camDist(), SEAT.rest);
      rel.D = releaseTime(dist3(rel.from.pos, rest), camDist());
      rel.path = travelPath({ from: rel.from.pos, fromTarget: rel.from.target, to: rest, toTarget: [0, 0, 0], spheres: field.spheres, arrive: restArrive() });
      const { s0 } = pathSpeeds(rel.path);
      const v = r.hasPrev ? len(r.vel) : 0;
      rel.m0 = slopeCap(s0 > 0 ? (v * rel.D) / s0 : 0);
      rel.m1 = RESIDUAL;
      const e = 0.02 / rel.D;
      const pa = rel.path.at(easeHermite(1 - e, rel.m0, rel.m1)).pos;
      const pb = rel.path.at(1).pos;
      rel.base = turnSpeedOf(pa, pb, 0.02);
      rel.rest = rest;
    }
    r.rel = rel;
    sceneRefs.storyLabels = null;
    r.mode = kind === 'hand' ? 'hand' : 'release';
    r.paused = null;
    r.pendingSeek = null;
    r.blend = null;
    sceneRefs.handover.speed = null;
    if (kind === 'hand') sceneRefs.handover.cancelled = true;
    else sceneRefs.handover.cancelled = false;
    const st = useStore.getState();
    if (!st.uiRevealed) st.setUiRevealed(true);
    stopStore();
    stepRelease(clock);
  }

  function stepRelease(clock) {
    const rel = r.rel;
    const D = rel.D;
    const tau = clock - rel.c0;
    const story = sceneRefs.story;
    const n = r.sched ? r.sched.n : 0;

    // Channels.
    if (tau < D) {
      const k = reduced() ? ramp(tau, 0, DISSOLVE) : sramp(tau, 0, D);
      const f = rel.fx;
      const o = r.fx;
      o.desat = f.desat * (1 - k);
      o.glowSuppress = f.glowSuppress * (1 - k);
      o.ember = f.ember + (1 - f.ember) * k;
      o.morph = f.morph == null ? null : f.morph + (r.base - f.morph) * k;
      writeFx(o);
      const keep = 1 - k;
      for (let i = 0; i < n; i++) {
        story.flash[i] = r.snap.flash[i] * keep;
        story.spark[i] = r.snap.spark[i] * keep;
        story.lit[i] = r.snap.lit[i] * keep;
      }
      story.litGain = 1 + (rel.litGain - 1) * keep;
    } else if (story.on) {
      settleMinute();
      sceneRefs.minuteLive = false;
    }

    // Camera.
    const cancelled = sceneRefs.handover.cancelled;
    if (rel.kind === 'hand' || cancelled) {
      // The hand has the camera: the orbit centre finishes its glide home.
      // A grab in the middle of the glide starts that from where the glide
      // has the centre now, over what is left of it (at least GRAB_GLIDE),
      // so the centre does not jump back to where the release began.
      const ctl = sceneRefs.controls, cam = sceneRefs.camera;
      if (!rel.grab) {
        const mid = rel.kind !== 'hand';
        rel.grab = {
          c0: mid ? clock : rel.c0,
          D: mid ? Math.max(D - tau, GRAB_GLIDE) : D,
          from: mid && ctl ? [ctl.target.x, ctl.target.y, ctl.target.z] : rel.target0,
        };
      }
      const g = rel.grab;
      const gt = clock - g.c0;
      if (ctl && gt <= g.D) {
        const e = sramp(gt, 0, g.D);
        ctl.target.set(g.from[0] * (1 - e), g.from[1] * (1 - e), g.from[2] * (1 - e));
        if (cam) cam.lookAt(ctl.target);
      }
      if (gt > g.D && ctl) { ctl.target.set(0, 0, 0); if (cam) cam.lookAt(ctl.target); }
      if (tau > D && gt > g.D) { r.mode = 'idle'; r.rel = null; }
      return;
    }
    if (reduced()) {
      // A dip in place of the glide: the camera is placed at home on the
      // frame the sheet is opaque.
      const c = REDUCED_DIP;
      if (sceneRefs.filmDip) sceneRefs.filmDip.a = dipOne(tau, c);
      if (!rel.placed && tau >= c) {
        rel.placed = true;
        setPose(r.pose, seatPos(camDist(), SEAT.rest), [0, 0, 0]);
        writePose(r.pose);
      }
      if (tau > 2 * c && tau >= D) {
        if (sceneRefs.filmDip) sceneRefs.filmDip.a = 0;
        sceneRefs.handover.speed = REST_ROTATE_SPEED;
        r.mode = 'idle'; r.rel = null;
      }
      return;
    }
    if (tau < D) {
      rel.path.at(easeHermite(tau / D, rel.m0, rel.m1), r.pose);
      writePose(r.pose);
    } else if (!rel.landed) {
      rel.landed = true;
      rotY(rel.rest, -restTurnAngle(rel.base, tau - D), r.pose.pos);
      r.pose.target[0] = 0; r.pose.target[1] = 0; r.pose.target[2] = 0;
      writePose(r.pose);
    }
    if (tau >= D - HANDOVER_LEAD && tau <= D + HANDOVER_DECAY) {
      sceneRefs.handover.speed = tau <= D ? rel.base
        : REST_ROTATE_SPEED + (rel.base - REST_ROTATE_SPEED) * (1 - sramp(tau, D, D + HANDOVER_DECAY));
    } else if (tau > D + HANDOVER_DECAY) {
      sceneRefs.handover.speed = REST_ROTATE_SPEED;
      r.mode = 'idle';
      r.rel = null;
    }
  }

  // Captions (and every other cue) up to t, as if the clock had played there.
  // A blend from where the camera and the grade are now into the plan at the
  // new clock (a jump to the next act, a rebuilt plan), over JUMP_BLEND.
  // One reused object.
  const blendObj = { c0: 0, from: mkPose(), fx: { desat: 0, glowSuppress: 0, ember: 1, morph: null }, off: mkPose(), first: true };
  function startBlend(clock) {
    const b = blendObj;
    b.c0 = clock;
    copyPose(b.from, r.pose);
    b.fx.desat = r.fx.desat; b.fx.glowSuppress = r.fx.glowSuppress; b.fx.ember = r.fx.ember; b.fx.morph = r.fx.morph;
    b.first = true;
    r.blend = b;
  }

  // The cues are in time order: a cursor, no array, no iterator.
  function fireUpTo(t) {
    const cues = r.cues;
    while (r.cueNext < cues.length && t >= cues[r.cueNext].t) {
      const c = cues[r.cueNext];
      r.cueNext++;
      if (c.id === 'caption') useMinute.getState()._set({ caption: c.caption });
    }
  }

  function writeStory(t) {
    const s = r.sched;
    const story = sceneRefs.story;
    for (let i = 0; i < s.n; i++) {
      story.flash[i] = flashAt(t, s.flashT[i]);
      story.spark[i] = sparkAt(t, s.sparkT[i]);
      story.lit[i] = litAt(t, s.litOrder[i]);
    }
    // The ignition gain rides the lit ramp (its first member's), never a switch.
    story.litGain = 1 + (MINUTE_CAM.LIT_GAIN - 1) * litAt(t, 0);
  }

  // The clock, the act, the tally and the newest paper's line, each written
  // only when it changes. The paper line shows for PAPER_LINE after its spark
  // (a held seek inside that window shows it too, held at its place).
  function writeReadouts(t) {
    const set = useMinute.getState()._set;
    const c = clockAt(t);
    if (c !== r.clockShown) { r.clockShown = c; set({ clock: c }); }
    const a = actAt(t);
    if (a !== r.act) { r.act = a; set({ act: a }); }
    // The names follow the acts (B's until its caption ends): set only when
    // they change, never per frame.
    const nk = labelIndexAt(r.names, t);
    if (nk !== r.nameK) { r.nameK = nk; sceneRefs.storyLabels = r.names.acts[nk]; }
    syncPins(t);
    if (t >= r.tallyNext || t < r.tallyT) {
      const s = r.sched;
      const tally = tallyAt(t, s.flashes, s.sparks);
      const j = tally.papers - 1;
      const sp = j >= 0 ? s.sparks[j] : null;
      const showPaper = sp && t - sp.t < MINUTE_CAM.PAPER_LINE;
      const held = r.paused != null;
      const cur = useMinute.getState().tally;
      const patch = cur.deaths === tally.deaths && cur.papers === tally.papers ? {} : { tally };
      if (showPaper) {
        if (r.paperK !== j + 1 || r.paperHeld !== held) {
          patch.paper = { k: j + 1, label: s.labels[sp.i], since: t - sp.t, held };
          r.paperK = j + 1;
          r.paperHeld = held;
        }
      } else if (r.paperK !== 0) {
        patch.paper = null;
        r.paperK = 0;
      }
      if (patch.tally || 'paper' in patch) set(patch);
      r.tallyT = t;
      const nf = tally.deaths < s.flashes.length ? s.flashes[tally.deaths].t : Infinity;
      const ns = tally.papers < s.sparks.length ? s.sparks[tally.papers].t : Infinity;
      const np = showPaper ? sp.t + MINUTE_CAM.PAPER_LINE : Infinity;
      r.tallyNext = Math.min(nf, ns, np);
    }
  }

  // The finale's names: each lit disease is pinned from the moment it starts
  // to light, pushed into the one pinned array the finale's names hold. A
  // clock that went back (a seek) empties it and fills it again to t.
  function syncPins(t) {
    const nm = r.names;
    if (t < r.pinT) { nm.pinned.length = 0; r.pinNext = 0; }
    r.pinT = t;
    while (r.pinNext < nm.pins.length && t >= nm.pins[r.pinNext].t) {
      nm.pinned.push(nm.pins[r.pinNext].i);
      r.pinNext++;
    }
  }

  // The camera's real motion (the controls hold it after the pull-back), for
  // a release that enters the glide at the speed the camera has.
  const _cam = [0, 0, 0];
  function trackVelocity(clock) {
    const cam = sceneRefs.camera;
    let p = r.pose.pos;
    if (cam) { _cam[0] = cam.position.x; _cam[1] = cam.position.y; _cam[2] = cam.position.z; p = _cam; }
    if (r.hasPrev && r.lastClock != null) {
      const dt = clock - r.lastClock;
      if (dt > 1e-4 && dt < 0.25) for (let k = 0; k < 3; k++) r.vel[k] = (p[k] - r.prev[k]) / dt;
    }
    for (let k = 0; k < 3; k++) r.prev[k] = p[k];
    r.lastClock = clock;
    r.hasPrev = true;
  }

  function frame(clock) {
    const m = useMinute.getState();

    if (r.mode === 'release' || r.mode === 'hand') {
      const st = useStore.getState();
      if (minuteBlocked(st) || st.selectedNode != null) { claim(); return; }
      if (!m.active) { stepRelease(clock); return; }
      // Pressed again during the glide: start over from here.
      settleMinute();
      r.mode = 'idle';
    }

    if (r.mode === 'idle') {
      if (!m.active) return;
      begin(clock);
    }

    // ── run ──
    const st = useStore.getState();
    if (minuteBlocked(st) || st.selectedNode != null) { claim(); return; }
    if (!m.active) { release(clock, 'stop'); return; }
    if (sceneRefs.handover.cancelled && r.paused == null) { release(clock, 'hand'); return; }

    if (r.pendingSeek != null) {
      const T = Math.max(0, Math.min(r.pendingSeek, MINUTE.END - 1e-3));
      r.pendingSeek = null;
      r.t0 = clock - T;
      r.paused = T;
      r.resume = false;
      r.cueNext = 0;
      r.blend = null;
      r.hArmed = false;
      sceneRefs.handover.speed = null;
      r.tallyT = Infinity;
      r.paperK = -1;
      useMinute.getState()._set({ caption: null });
      fireUpTo(T);
      r.lastT = T;
    }
    if (r.resume) {
      r.t0 = clock - r.paused;
      r.paused = null;
      r.resume = false;
      // The readouts are written again (a held paper line runs on).
      r.tallyT = Infinity;
    }

    // Space or the right arrow: the next act. The clock jumps; the camera and
    // the grade blend from where they were into the new act's.
    if (m._nextReq !== r.nextReq) {
      r.nextReq = m._nextReq;
      if (r.paused == null) {
        const tNow = clock - r.t0;
        const tn = nextActTime(tNow);
        if (tn >= MINUTE.END) { release(clock, 'next'); return; }
        startBlend(clock);
        r.t0 = clock - tn;
      }
    }

    const t = r.paused != null ? r.paused : clock - r.t0;
    const prevT = r.lastT;
    r.lastT = t;

    // The press frame itself does no plan work.
    if (r.planStage) {
      if (r.paused != null || t >= MINUTE.A_TRAVEL0 - 1) finishPlan();
      else if (r.justBegun) { /* next frame */ } else if (r.planStage === 1) stepPlan();
      else finishPlan();
    }
    r.justBegun = false;

    // The frame changed shape (a rotation, a resize to portrait): the plan is
    // rebuilt for the new shape. Before the travel the opening does not
    // depend on it; after, the camera blends into the new plan the way a jump
    // does, and the story carries on.
    if (shapeChanged(r.planShape, shape())) {
      r.planShape.portrait = shapeNow.portrait;
      r.planShape.aspect = shapeNow.aspect;
      r.plan = minutePlan({ ...r.build, portrait: shapeNow.portrait, aspect: shapeNow.aspect });
      r.planStage = 0;
      r.rebuilds = (r.rebuilds || 0) + 1;
      if (r.paused == null && t >= MINUTE.A_TRAVEL0) startBlend(clock);
    }

    if (t >= MINUTE.END) {
      fireUpTo(t);
      if (prevT < MINUTE.PULL1 && !reduced()) {
        // A clock that jumped over the pull-back (a hidden tab) lands on the
        // home seat carried on by the resting turn.
        minutePose(r.plan, t, r.pose);
        writePose(r.pose);
      } else if (reduced()) {
        reducedPose(r.plan, t, r.pose);
        writePose(r.pose);
      }
      if (!sceneRefs.handover.cancelled) sceneRefs.handover.speed = REST_ROTATE_SPEED;
      finishAll();
      return;
    }

    // ── Channels ──
    const o = storyFx(t, r.fx, r.base, reduced());
    const b = r.blend;
    let w = 0;
    if (b) {
      const tau = clock - b.c0;
      w = reduced() ? (tau < REDUCED_DIP ? 1 : 0) : 1 - sramp(tau, 0, MINUTE_CAM.JUMP_BLEND);
      if (w > 0 && !reduced()) {
        o.desat += (b.fx.desat - o.desat) * w;
        o.glowSuppress += (b.fx.glowSuppress - o.glowSuppress) * w;
        o.ember += (b.fx.ember - o.ember) * w;
        if (o.morph != null && b.fx.morph != null) o.morph += (b.fx.morph - o.morph) * w;
      }
    }
    writeFx(o);
    writeStory(t);

    // ── Camera ──
    if (reduced()) {
      reducedPose(r.plan, t, r.tmp);
      let a = reducedDip(t);
      if (b && w > 0) {
        // A jump: hold the frame we had until the dip is opaque.
        copyPose(r.tmp, b.from);
        a = Math.max(a, dipOne(clock - b.c0, REDUCED_DIP));
      } else if (b) {
        a = Math.max(a, dipOne(clock - b.c0, REDUCED_DIP));
        if (clock - b.c0 > 2 * REDUCED_DIP) r.blend = null;
      }
      if (sceneRefs.filmDip) sceneRefs.filmDip.a = a;
      copyPose(r.pose, r.tmp);
      writePose(r.pose);
    } else if (r.paused != null || t < MINUTE.PULL1 || prevT < MINUTE.PULL1) {
      minutePose(r.plan, t, r.tmp);
      if (b) {
        if (b.first) {
          for (let k = 0; k < 3; k++) {
            b.off.pos[k] = b.from.pos[k] - r.tmp.pos[k];
            b.off.target[k] = b.from.target[k] - r.tmp.target[k];
          }
          b.first = false;
        }
        for (let k = 0; k < 3; k++) {
          r.tmp.pos[k] += b.off.pos[k] * w;
          r.tmp.target[k] += b.off.target[k] * w;
        }
        if (w <= 0) r.blend = null;
      }
      copyPose(r.pose, r.tmp);
      writePose(r.pose);
    }
    trackVelocity(clock);
    // A held frame overrides any hand on the controls (the harness's hold).
    if (r.paused != null) sceneRefs.handover.cancelled = false;

    // ── The velocity-matched handover into the resting turn (the film's) ──
    if (!reduced() && r.paused == null && !sceneRefs.handover.cancelled) {
      const P1 = MINUTE.PULL1;
      if (t >= P1 - HANDOVER_LEAD && t <= P1 + HANDOVER_DECAY) {
        r.hArmed = true;
        const base = r.plan.handBase;
        sceneRefs.handover.speed = t <= P1 ? base
          : REST_ROTATE_SPEED + (base - REST_ROTATE_SPEED) * (1 - sramp(t, P1, P1 + HANDOVER_DECAY));
      } else if (t > P1 + HANDOVER_DECAY) {
        sceneRefs.handover.speed = REST_ROTATE_SPEED;
      }
    }

    writeReadouts(t);
    fireUpTo(t);
  }

  function state() {
    if (r.planStage && r.build) finishPlan();
    const p = r.plan;
    const story = sceneRefs.story;
    let litMax = 0;
    for (let i = 0; i < story.lit.length; i++) if (story.lit[i] > litMax) litMax = story.lit[i];
    const seat = (h) => (h ? {
      pos: holdPose(h, 0, mkPose()).pos, target: holdPose(h, 0, mkPose()).target, dist: h.dist,
      fallback: !!h.fallback, idx: h.idx, arcDeg: h.arc / DEG, push: h.push,
    } : null);
    const mm = useMinute.getState();
    const sl = sceneRefs.storyLabels;
    return {
      pre: MINUTE.PRE,
      labels: sl ? { subject: sl.subject, pinned: [...sl.pinned], cap: sl.cap, capPhone: sl.capPhone } : null,
      example: r.sched && r.sched.example ? { ...r.sched.example } : null,
      mode: r.mode,
      t: r.paused != null ? r.paused : (r.mode === 'run' ? r.lastT : null),
      held: r.paused != null,
      act: mm.act,
      clock: mm.clock,
      tally: { ...mm.tally },
      caption: mm.caption,
      rebuilds: r.rebuilds || 0, beginMs: r.beginMs, exampleMs: r.exampleMs, stepMs: r.stepMs, finishMs: r.finishMs,
      shape: r.planShape ? { ...r.planShape } : null,
      plan: p ? {
        a: seat(p.a), b: seat(p.b),
        wide: { pos: [...p.wide.pos], target: [...p.wide.target], dist: p.wide.dist, omegaDeg: p.wide.omega / DEG, fill0: p.wide.fill0, fillEnd: p.wide.fillEnd },
        example: p.exPose ? { pos: [...p.exPose.pos], target: [...p.exPose.target], idx: p.ex ? p.ex.idx : -1, k: p.ex ? p.ex.k : 0 } : null,
        rest: [...p.rest], clearance: { ...p.clearance }, handBase: p.handBase,
      } : null,
      subjects: r.sched ? { ...r.sched.subjects, lit: [...r.sched.subjects.lit] } : null,
      counts: r.sched ? { ...r.sched.counts } : null,
      fx: { ...sceneRefs.fx },
      storyOn: !!story.on,
      litMax,
      litGain: story.litGain,
      pose: { pos: [...r.pose.pos], target: [...r.pose.target] },
      prewarm: prewarmState(),
    };
  }

  return {
    r,
    frame,
    claim,
    seek(t) { r.pendingSeek = t; },
    resume() { if (r.paused != null) r.resume = true; },
    prewarm,
    prewarmState,
    cacheSize: () => cache.map.size,
    state,
    pose: (t, out) => minutePose(r.plan, t, out || mkPose()),
  };
}

// ─── The work ahead's clock ──────────────────────────────────────────────────
// Starts PREWARM_REST_MS after home comes to rest (atRest()), then runs one
// slice of `work(budgetMs)` per idle callback, never past the callback's time
// remaining, or one per PREWARM_GAP_MS timer where requestIdleCallback is
// missing (Safari). The first slice that finds home busy stops; the work
// keeps what it has, and the next wake() at rest waits PREWARM_REST_MS again.
// No standing poll: wake() comes from the store changes that matter, and
// `waiting()` (only the minute's own glide home still running) looks again
// every PREWARM_GAP_MS * 16 until it ends. `work` returns what is left; 0 is
// done until restart(). `timers`: { setTimeout, clearTimeout, ric, cic }.
export function createPrewarmScheduler({ work, atRest, waiting = () => false, timers }) {
  const T = timers;
  let restId = null, sliceId = null, sliceIdle = false, lookId = null;
  let done = false;
  const stopSlices = () => {
    if (sliceId == null) return;
    if (sliceIdle && T.cic) T.cic(sliceId); else T.clearTimeout(sliceId);
    sliceId = null;
  };
  const next = () => {
    if (T.ric) { sliceIdle = true; sliceId = T.ric(slice); }
    else { sliceIdle = false; sliceId = T.setTimeout(() => slice(null), PREWARM_GAP_MS); }
  };
  function slice(deadline) {
    sliceId = null;
    if (!atRest()) { wake(); return; }
    const budget = deadline ? Math.min(PREWARM_SLICE_MS, deadline.timeRemaining()) : PREWARM_SLICE_MS;
    // Too little idle time in this callback: ask for the next one.
    if (budget >= 1 && work(budget) === 0) { done = true; return; }
    next();
  }
  function wake() {
    if (done) return;
    if (atRest()) {
      if (restId != null || sliceId != null) return;
      restId = T.setTimeout(() => {
        restId = null;
        if (atRest()) next(); else wake();
      }, PREWARM_REST_MS);
      return;
    }
    if (restId != null) { T.clearTimeout(restId); restId = null; }
    stopSlices();
    if (waiting() && lookId == null) {
      lookId = T.setTimeout(() => { lookId = null; wake(); }, PREWARM_GAP_MS * 16);
    }
  }
  function restart() {
    done = false;
    if (restId != null) { T.clearTimeout(restId); restId = null; }
    stopSlices();
    wake();
  }
  function dispose() {
    done = true;
    if (restId != null) T.clearTimeout(restId);
    if (lookId != null) T.clearTimeout(lookId);
    stopSlices();
    restId = lookId = null;
  }
  return { wake, restart, dispose, busy: () => restId != null || sliceId != null };
}

// ─────────────────────────────────────────────────────────────────────────────
function prefersReduced() {
  return typeof window !== 'undefined' && !!window.matchMedia &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}
// Writes the window's shape into `out` (reused by the engine every frame).
function windowShape(out) {
  const ok = typeof window !== 'undefined' && window.innerHeight > 0;
  out.portrait = ok && window.innerHeight > window.innerWidth;
  out.aspect = ok ? window.innerWidth / window.innerHeight : undefined;
  return out;
}

export default function MinuteStory({ camDist }) {
  const envRef = useRef(null);
  if (!envRef.current) envRef.current = { camDist, reduced: prefersReduced(), low: TIER === 'LOW', shape: windowShape };
  envRef.current.camDist = camDist;
  const ref = useRef(null);
  if (!ref.current) ref.current = createMinuteEngine(envRef.current);

  useEffect(() => {
    const eng = ref.current;
    // Anything else that takes the scene ends the minute first (store.js).
    sceneRefs.minuteEnd = (why) => eng.claim(why);

    // No tooltips over the story.
    const unsubHover = useStore.subscribe(
      (s) => s.hoveredNode,
      (h) => { if (h && sceneRefs.minuteLive) useStore.getState().setHovered(null); }
    );

    // Space or the right arrow: the next act. A key on a focused control is
    // that control's.
    const onKey = (e) => {
      if (e.key !== ' ' && e.key !== 'ArrowRight') return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (!useMinute.getState().active) return;
      if (isControl(e.target)) return;
      e.preventDefault();
      if (e.repeat) return;
      useMinute.getState().next();
    };
    window.addEventListener('keydown', onKey);

    // Dev hook, in the shape of window.__overture:
    //   await window.__minute.seek(33)  → hold the story clock at 33 s
    //   window.__minute.resume()        → let it play on from there
    const waitFrames = (n) => new Promise((res) => {
      let k = n;
      const tick = () => (--k <= 0 ? res(true) : requestAnimationFrame(tick));
      requestAnimationFrame(tick);
    });
    // The seat searches that do not depend on the camera at the press run
    // ahead in slices (createPrewarmScheduler), only while home is at rest,
    // woken by the changes that matter; again after a resize or a change of
    // layout or data.
    let dragging = false;
    const homeQuiet = () => {
      const st = useStore.getState();
      return !!st.uiRevealed && !st.overtureActive && !minuteBlocked(st) && !useMinute.getState().active &&
        st.selectedNode == null && !st.spotlightActive && st.activeMode == null && !dragging;
    };
    const warm = createPrewarmScheduler({
      work: (budget) => eng.prewarm(budget),
      // window.__mgPrewarmOff (set before load): a measuring run without it.
      atRest: () => !window.__mgPrewarmOff && homeQuiet() && eng.r.mode === 'idle',
      // Only the minute's own glide home is still running: look again soon.
      waiting: () => homeQuiet() && eng.r.mode !== 'idle',
      timers: {
        setTimeout: (f, ms) => window.setTimeout(f, ms),
        clearTimeout: (id) => window.clearTimeout(id),
        ric: typeof window.requestIdleCallback === 'function' ? (cb) => window.requestIdleCallback(cb) : null,
        cic: typeof window.cancelIdleCallback === 'function' ? (id) => window.cancelIdleCallback(id) : null,
      },
    });
    const REST_KEYS = ['uiRevealed', 'overtureActive', 'tmPhase', 'storyActive', 'roulettePhase', 'supernovaPhase',
      'selectedNode', 'spotlightActive', 'activeMode'];
    const unsubWarm = useStore.subscribe((s, p) => {
      if (s.diseases !== p.diseases || s.catPos !== p.catPos || s.curPos !== p.curPos || s.layoutMode !== p.layoutMode) {
        warm.restart();
        return;
      }
      for (const k of REST_KEYS) if (s[k] !== p[k]) { warm.wake(); return; }
    });
    const unsubWarmM = useMinute.subscribe((s, p) => { if (s.active !== p.active) warm.wake(); });
    const onResize = () => warm.restart();
    const onDown = () => { dragging = true; warm.wake(); };
    const onUp = () => { if (!dragging) return; dragging = false; warm.wake(); };
    window.addEventListener('resize', onResize);
    window.addEventListener('pointerdown', onDown, true);
    window.addEventListener('pointerup', onUp, true);
    window.addEventListener('pointercancel', onUp, true);
    warm.wake();

    window.__minute = {
      seek: (t, frames = 12) => {
        if (!useMinute.getState().active && eng.r.mode !== 'run') {
          if (!useMinute.getState().start()) return Promise.resolve(false);
        }
        eng.seek(t);
        return waitFrames(frames);
      },
      resume: () => eng.resume(),
      state: () => eng.state(),
      cacheSize: () => eng.cacheSize(),
    };
    return () => {
      unsubHover();
      unsubWarm();
      unsubWarmM();
      warm.dispose();
      window.removeEventListener('resize', onResize);
      window.removeEventListener('pointerdown', onDown, true);
      window.removeEventListener('pointerup', onUp, true);
      window.removeEventListener('pointercancel', onUp, true);
      window.removeEventListener('keydown', onKey);
      if (sceneRefs.minuteEnd) sceneRefs.minuteEnd = null;
      delete window.__minute;
    };
  }, []);

  useFrame((state) => {
    ref.current.frame(state.clock.getElapsedTime());
  });

  return null;
}
