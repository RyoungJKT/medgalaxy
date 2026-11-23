// "One minute": the camera plan and the engine. Every expectation is
// computed from the data and the constants by the same rules, never typed in,
// so the weekly data refresh cannot break them.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import useStore from '../src/store';
import { useMinute } from '../src/minuteStore';
import { sceneRefs } from '../src/sceneRefs';
import { MINUTE, MINUTE_ACTS, minuteSubjects, flashSchedule, sparkSchedule, minuteLabelPlan, labelIndexAt, minuteCaptions, minuteCounts, exampleTimes, ringExampleOrder } from '../src/utils/minuteStory';
import { plainName } from '../src/content/plainWords';
import { fracAt, project, CLEAR_MIN, HERO_Y, HERO_Y_PORTRAIT, FOV_DEG } from '../src/utils/filmCamera';
import { SEAT, seatPos, REST_ROTATE_SPEED } from '../src/components/OvertureSequence';
import { groundFor } from '../src/utils/stage';
import {
  MINUTE_CAM, minutePlan, minutePose, minuteField, closeSeat, holdPose, reducedPose, reducedDip,
  REDUCED_PLACES, storyFx, reducedMinuteFx, settleMinute, createMinuteEngine, easeHermite, FX_REST,
  behindCount, releaseTime, exampleSeat, wideBand,
} from '../src/components/MinuteStory';
import { screenBox } from '../src/utils/filmCamera';

const DEG = Math.PI / 180;
const TAN_HALF = Math.tan((FOV_DEG * DEG) / 2);
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const d3 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const mk = () => ({ pos: [0, 0, 0], target: [0, 0, 0] });

const st0 = useStore.getState();
const diseases = st0.diseases;
const curPos = st0.curPos.map((p) => [...p]);
const subjects = minuteSubjects(diseases);
// The field the engine plans on: the resting layout, every sphere grown by
// the idle drift's reach.
const field = minuteField(diseases, st0.catPos, MINUTE_CAM.DRIFT);
const P = MINUTE.PRE;
const END1 = MINUTE.END + 1;

const SHAPES = [
  { name: 'desktop', portrait: false, aspect: 1.6, camDist: 1120, yFrac: HERO_Y, frac: MINUTE_CAM.HOLD_FRAC },
  { name: 'phone', portrait: true, aspect: 390 / 844, camDist: 1920, yFrac: HERO_Y_PORTRAIT, frac: MINUTE_CAM.HOLD_FRAC_PORTRAIT },
];

function exampleFor(sh) {
  const rest = seatPos(sh.camDist, SEAT.rest);
  return exampleSeat({ diseases, subjects, field, from: rest, fromTarget: [0, 0, 0], turn0: 0, portrait: sh.portrait });
}
function planFor(sh, extra = {}) {
  const rest = seatPos(sh.camDist, SEAT.rest);
  return minutePlan({ from: rest, fromTarget: [0, 0, 0], field, subjects, rest, portrait: sh.portrait, aspect: sh.aspect, camDist: sh.camDist, example: exampleFor(sh), ...extra });
}

// Smallest distance from the camera to any sphere's surface, at its largest.
function clearanceAt(pos) {
  let m = Infinity;
  for (const s of field.spheres) m = Math.min(m, d3(pos, s.pos) - s.r);
  return m;
}

describe('the camera plan', () => {
  for (const sh of SHAPES) {
    describe(sh.name, () => {
      const plan = planFor(sh);

      it('the prologue eases toward a ring example and holds it at the frame centre, in sight', () => {
        const pick = exampleFor(sh);
        expect(pick).toEqual({ i: expect.any(Number), push: true });
        expect(ringExampleOrder(diseases, subjects)).toContain(pick.i);
        expect(plan.ex.idx).toBe(pick.i);
        expect(plan.ex.k).toBeGreaterThan(0);
        const s = field.spheres[pick.i];
        // Before the ring caption the camera is the opening turn alone.
        const before = minutePose(plan, MINUTE.APPROACH0, mk());
        expect(len(before.target)).toBeLessThan(1e-6);
        for (let t = MINUTE.APPROACH1; t <= MINUTE.A_TRAVEL0; t += 0.5) {
          const p = minutePose(plan, t, mk());
          expect(d3(p.target, s.pos)).toBeLessThan(1e-6);
          const q = project(p.pos, p.target, s.pos);
          expect(q.y).toBeCloseTo(0.5, 6);
          expect(Math.abs(q.x)).toBeLessThan(1e-6);
          // Large enough to read: at least half the share it asks for.
          expect(fracAt(s.rShown, d3(p.pos, s.pos))).toBeGreaterThan(0.5 * (sh.portrait ? MINUTE_CAM.EX_FRAC_PORTRAIT : MINUTE_CAM.EX_FRAC));
        }
        expect(plan.exPose).toEqual(minutePose(plan, MINUTE.APPROACH1, mk()));
      });

      it('frames each close subject at the hold share, its centre on the film hero line', () => {
        for (const [h, idx] of [[plan.a, subjects.a], [plan.b, subjects.b]]) {
          expect(h.fallback).toBe(false);
          const p = holdPose(h, 0, mk());
          const s = field.spheres[idx];
          expect(fracAt(s.rShown, d3(p.pos, s.pos))).toBeCloseTo(sh.frac, 4);
          expect(project(p.pos, p.target, s.pos).y).toBeCloseTo(sh.yFrac, 3);
        }
      });

      it('the close holds push in by 4 percent and arc 3 degrees', () => {
        for (const h of [plan.a, plan.b]) {
          const p0 = holdPose(h, 0, mk()).pos, p1 = holdPose(h, 1, mk()).pos;
          expect(d3(p1, h.pivot) / d3(p0, h.pivot)).toBeCloseTo(1 - MINUTE_CAM.PUSH, 6);
          const a0 = Math.atan2(p0[0] - h.pivot[0], p0[2] - h.pivot[2]);
          const a1 = Math.atan2(p1[0] - h.pivot[0], p1[2] - h.pivot[2]);
          expect(Math.abs(a1 - a0) / DEG).toBeCloseTo(MINUTE_CAM.ARC_DEG, 4);
          expect(minutePose(plan, MINUTE.A_SEAT, mk()).pos).toEqual(holdPose(plan.a, 0, mk()).pos);
        }
      });

      it('the wide seat is 50 degrees up with the whole layout inside its fill (80 percent, or less to keep the lit group clear)', () => {
        const w = plan.wide.pos;
        expect(Math.asin(w[1] / len(w)) / DEG).toBeCloseTo(MINUTE_CAM.WIDE_EL, 6);
        const halfShort = sh.aspect >= 1 ? TAN_HALF : TAN_HALF * sh.aspect;
        const share = Math.tan(Math.asin(field.R / len(w))) / halfShort;
        expect(share).toBeCloseTo(plan.wide.fill0, 6);
        expect(plan.wide.fill0).toBeLessThanOrEqual(MINUTE_CAM.WIDE_FILL);
        expect(plan.wide.fill0).toBeGreaterThanOrEqual(MINUTE_CAM.WIDE_FILL_MIN);
        expect(field.R).toBeGreaterThan(0);
        // The map's centre sits in the middle of the area between the clock and the caption.
        const p = minutePose(plan, MINUTE.WIDE_SEAT, mk());
        const band = wideBand(sh.portrait);
        expect(project(p.pos, p.target, [0, 0, 0]).y).toBeCloseTo(band.yFrac, 3);
        expect(band.yFrac).toBeCloseTo((band.top + 1 - band.bottom) / 2, 9);
      });

      it('each close seat has the field behind its subject: the most of the accepted seats', () => {
        for (const h of [plan.a, plan.b]) {
          expect(h.considered.length).toBeGreaterThan(1);
          const p = holdPose(h, 0, mk());
          expect(behindCount(p.pos, p.target, field, h.idx, sh.aspect)).toBe(h.behind);
          // Among the seats with the fewest rivals that keep CLEAR_MIN, none
          // has more of the field behind the subject.
          const minR = Math.min(...h.considered.map((c) => c.rivals));
          const pool = h.considered.filter((c) => c.rivals === minR && c.clear >= CLEAR_MIN);
          for (const c of pool) expect(c.behind).toBeLessThanOrEqual(h.behind);
          // The field fills the background: at least a tenth of the other
          // spheres are on screen beyond the subject.
          expect(h.behind).toBeGreaterThanOrEqual(Math.ceil(0.1 * (diseases.length - 1)));
        }
      });

      it('the wide hold pushes in steadily to the end share, the lit group in frame throughout the finale', () => {
        const halfShort = sh.aspect >= 1 ? TAN_HALF : TAN_HALF * sh.aspect;
        const shareAt = (t) => Math.tan(Math.asin(field.R / len(minutePose(plan, t, mk()).pos))) / halfShort;
        expect(shareAt(MINUTE.WIDE_SEAT)).toBeCloseTo(plan.wide.fill0, 6);
        expect(shareAt(MINUTE.PULL0)).toBeCloseTo(plan.wide.fillEnd, 6);
        expect(plan.wide.fillEnd).toBeLessThanOrEqual(MINUTE_CAM.WIDE_FILL_END);
        expect(plan.wide.fillEnd).toBeGreaterThan(plan.wide.fill0);
        // Steadily closer: the distance falls on every step after the start.
        let prev = Infinity;
        for (let t = MINUTE.WIDE_SEAT + 0.5; t <= MINUTE.PULL0; t += 0.5) {
          const d = len(minutePose(plan, t, mk()).pos);
          expect(d).toBeLessThan(prev);
          prev = d;
        }
        const m = MINUTE_CAM.LIT_MARGIN;
        for (let t = MINUTE.LIT0; t <= MINUTE.PULL0; t += 0.25) {
          const p = minutePose(plan, t, mk());
          for (const i of subjects.lit) {
            const b = screenBox(p.pos, p.target, field.spheres[i].pos, field.spheres[i].rShown * (1 + MINUTE_CAM.SWELL), sh.aspect);
            expect(b.box.x[0]).toBeGreaterThanOrEqual(-sh.aspect / 2 + m - 1e-9);
            expect(b.box.x[1]).toBeLessThanOrEqual(sh.aspect / 2 - m + 1e-9);
            // Inside the area between the clock and the caption, so each can be named.
            const band = wideBand(sh.portrait);
            expect(b.box.y[0]).toBeGreaterThanOrEqual(-0.5 + band.bottom - 1e-9);
            expect(b.box.y[1]).toBeLessThanOrEqual(0.5 - band.top + 1e-9);
          }
        }
      });

      it('turns 12 degrees during the wide hold, the same way the resting turn goes', () => {
        const a = minutePose(plan, MINUTE.WIDE_SEAT, mk()).pos, b = minutePose(plan, MINUTE.WIDE_OUT, mk()).pos;
        const d = Math.atan2(b[0], b[2]) - Math.atan2(a[0], a[2]);
        expect(-d / DEG).toBeCloseTo(MINUTE_CAM.WIDE_TURN_DEG, 6);
      });

      it('lands on the home seat at the end of the pull-back and hands over at a turn rate', () => {
        const p = minutePose(plan, MINUTE.PULL1, mk());
        expect(d3(p.pos, seatPos(sh.camDist, SEAT.rest))).toBeLessThan(1e-6);
        expect(len(p.target)).toBeLessThan(1e-9);
        expect(plan.handBase).toBeGreaterThan(0);
        // After it: the resting turn, at the home distance.
        const q = minutePose(plan, MINUTE.END, mk()).pos;
        expect(len(q)).toBeCloseTo(len(p.pos), 6);
        expect(Math.atan2(q[0], q[2])).toBeLessThan(Math.atan2(p.pos[0], p.pos[2]));
      });

      it('keeps every sphere at least CLEAR_MIN away on every path and hold', () => {
        let worst = Infinity;
        const o = mk();
        for (let t = 0; t <= MINUTE.END; t += 0.01) worst = Math.min(worst, clearanceAt(minutePose(plan, t, o).pos));
        expect(worst).toBeGreaterThanOrEqual(CLEAR_MIN);
        for (const c of Object.values(plan.clearance)) expect(c).toBeGreaterThanOrEqual(CLEAR_MIN);
      });

      it('never cuts and never stops dead: the pose and its speed are continuous across every seam', () => {
        const h = 1e-5;
        const o = mk(), q = mk();
        const speed = (t, dt = h) => d3(minutePose(plan, t, o).pos, minutePose(plan, t + dt, q).pos) / dt;
        const seams = [MINUTE.APPROACH0, MINUTE.APPROACH1, MINUTE.A_TRAVEL0, MINUTE.A_SEAT, MINUTE.A_OUT, MINUTE.B_SEAT, MINUTE.B_OUT, MINUTE.WIDE_SEAT, MINUTE.PULL0];
        for (const T of seams) {
          const jump = d3(minutePose(plan, T - 1e-6, o).pos, minutePose(plan, T + 1e-6, q).pos);
          expect(jump).toBeLessThan(1e-2);
          const before = speed(T - 2 * h), after = speed(T + h);
          // Speeds either side of a seam agree (to a fifth of the larger,
          // plus 1 unit per second for the departures, whose direction is the
          // path's own).
          expect(Math.abs(before - after)).toBeLessThan(0.2 * Math.max(before, after) + 1);
        }
        // Moving all the way from the opening turn's ease-in (the camera was
        // still at the press) to the pull-back's end.
        for (let t = MINUTE_CAM.OPEN_EASE / 2; t < MINUTE.PULL1; t += 0.05) expect(speed(t, 1 / 240)).toBeGreaterThan(0.5);
      });

      it('is pure: the same t gives the same pose, written into the given object', () => {
        const o = mk();
        for (const t of [0, 3.3, 7, 12.5, 19, 25, P + 7, P + 12.5, P + 19, P + 33, P + 42, P + 55, P + 61, P + 64]) {
          const a = minutePose(plan, t, o);
          expect(a).toBe(o);
          const b = minutePose(plan, t, mk());
          expect(b.pos).toEqual(a.pos);
          expect(b.target).toEqual(a.target);
        }
      });
    });
  }

  it('carries the camera on at the turn it had at the press', () => {
    const sh = SHAPES[0];
    const plan = planFor(sh, { turn0: 1.5 });
    const h = 1 / 240;
    const a = minutePose(plan, 0, mk()).pos, b = minutePose(plan, h, mk()).pos;
    const rate = -(Math.atan2(b[0], b[2]) - Math.atan2(a[0], a[2])) / h;
    expect(rate).toBeCloseTo((1.5 * 2 * Math.PI) / 60, 2);
  });

  it('falls back to the wide seat when no seat beside the subject is clear', () => {
    const sh = SHAPES[0];
    const s = field.spheres[subjects.a];
    // A shell round the subject that blocks every candidate.
    const blocked = { spheres: [...field.spheres, { pos: [...s.pos], r: 5000, rShown: 1 }], R: field.R };
    const h = closeSeat({ field: blocked, idx: subjects.a, from: seatPos(1120, SEAT.rest), fromTarget: [0, 0, 0], portrait: false, aspect: 1.6, camDist: 1120 });
    expect(h.fallback).toBe(true);
    const p = holdPose(h, 0, mk());
    for (const v of [...p.pos, ...p.target]) expect(Number.isFinite(v)).toBe(true);
    const plan = minutePlan({ from: seatPos(1120, SEAT.rest), field: blocked, subjects, rest: seatPos(1120, SEAT.rest), aspect: sh.aspect, camDist: 1120 });
    expect(plan.a.fallback).toBe(true);
    for (let t = 0; t < MINUTE.END; t += 0.5) for (const v of minutePose(plan, t, mk()).pos) expect(Number.isFinite(v)).toBe(true);
  });

  it('the release takes longer the farther it has to go, 1.2 s to 2.0 s', () => {
    expect(releaseTime(100, 1120)).toBe(MINUTE_CAM.RELEASE);
    expect(releaseTime(10000, 1120)).toBe(MINUTE_CAM.RELEASE_MAX);
    expect(releaseTime(0.7 * MINUTE_CAM.RELEASE_RATE * 1120 * 2, 1120)).toBeCloseTo(1.4, 9);
    // From the wide seat at its closest the glide takes longer than from a close seat.
    const plan = planFor(SHAPES[0]);
    const rest = seatPos(1120, SEAT.rest);
    const fromWide = releaseTime(d3(minutePose(plan, MINUTE.PULL0, mk()).pos, rest), 1120);
    const fromA = releaseTime(d3(minutePose(plan, MINUTE.A_SEAT, mk()).pos, rest), 1120);
    expect(fromWide).toBeGreaterThan(fromA);
  });

  it('easeHermite runs 0 to 1 with the slopes asked for', () => {
    expect(easeHermite(0, 0.7, 0.3)).toBe(0);
    expect(easeHermite(1, 0.7, 0.3)).toBe(1);
    const e = 1e-6;
    expect(easeHermite(e, 0.7, 0.3) / e).toBeCloseTo(0.7, 4);
    expect((1 - easeHermite(1 - e, 0.7, 0.3)) / e).toBeCloseTo(0.3, 4);
  });

  it('reduced motion: six held frames joined by dips, one for the prologue', () => {
    const plan = planFor(SHAPES[0]);
    const seen = [];
    const o = mk();
    for (let t = 0; t < MINUTE.END; t += 0.05) {
      const k = reducedPose(plan, t, o).pos.join(',');
      if (seen[seen.length - 1] !== k) seen.push(k);
    }
    expect(seen.length).toBe(6);
    expect(seen[0]).toBe(seen[5]);
    expect(seen[1]).toBe(plan.exPose.pos.join(','));
    for (const c of REDUCED_PLACES) {
      expect(reducedDip(c)).toBe(1);
      expect(reducedDip(c + 0.31)).toBe(0);
    }
  });
});

describe('the grade', () => {
  it('a visitor in the deaths sizes stays in them', () => {
    const o = {};
    for (let t = 0.01; t < MINUTE.UNMORPH1; t += 0.1) expect(storyFx(t, o, 1, false).morph).toBe(1);
    expect(storyFx(MINUTE.UNMORPH1 + 0.01, o, 1, false).morph).toBe(null);
  });

  it('reduced motion ramps in 300 ms and rests at both ends', () => {
    const o = {};
    expect(reducedMinuteFx(0, o)).toMatchObject({ desat: 0, morph: null, glowSuppress: 0, ember: 1 });
    expect(reducedMinuteFx(0.3, o).desat).toBe(1);
    expect(reducedMinuteFx(MINUTE.END, o)).toMatchObject({ desat: 0, morph: null, glowSuppress: 0, ember: 1 });
  });
});

// ─── The engine on a fake clock ──────────────────────────────────────────────

const FPS = 60;
// The flash's peak: its rise (FLASH.rise) after the event.
const FLASH_PEAK = 0.18;
let poses;
let engine;

function atRest() {
  const fx = sceneRefs.fx;
  for (const [k, v] of Object.entries(FX_REST)) expect(fx[k]).toBe(v);
  expect(fx.ground).toBe(groundFor(false, 0));
  const s = sceneRefs.story;
  expect(s.on).toBe(false);
  for (const a of [s.flash, s.spark, s.lit]) expect(a.every((v) => v === 0)).toBe(true);
  expect(s.litGain).toBe(1);
  expect(useMinute.getState().active).toBe(false);
  expect(sceneRefs.minuteLive).toBe(false);
  expect(useStore.getState().uiRevealed).toBe(true);
}

// Frames from clock c0 to c1 at FPS, the clock exact on each frame.
function run(c0, c1) {
  const n = Math.round((c1 - c0) * FPS);
  for (let k = 0; k <= n; k++) engine.frame(c0 + k / FPS);
  return c0 + n / FPS;
}

function makeEngine(extra = {}) {
  engine = createMinuteEngine({ camDist: 1120, reduced: false, low: false, shape: () => ({ portrait: false, aspect: 1.6 }), ...extra });
  sceneRefs.minuteEnd = (why) => engine.claim(why);
  return engine;
}

describe('the engine', () => {
  beforeEach(() => {
    poses = [];
    sceneRefs.camera = null;
    sceneRefs.controls = null;
    sceneRefs.cameraPose = (px, py, pz, tx, ty, tz) => poses.push([px, py, pz, tx, ty, tz]);
    sceneRefs.handover.speed = null;
    sceneRefs.handover.cancelled = false;
    useStore.setState({ uiRevealed: true, storyVisible: true, selectedNode: null, tmPhase: 'idle', storyActive: null });
    makeEngine();
  });
  afterEach(() => {
    if (useMinute.getState().active) useMinute.getState().stop();
    engine.claim();
    settleMinute();
    sceneRefs.minuteEnd = null;
    sceneRefs.cameraPose = null;
  });

  it('plays the whole minute and ends at rest, the controls turning at the resting speed', () => {
    expect(useMinute.getState().start()).toBe(true);
    let sawLit = 0, sawFlash = 0, captions = new Set();
    const unsub = useMinute.subscribe((s) => { if (s.caption) captions.add(s.caption.lines[0]); });
    const n = Math.round(END1 * FPS);
    for (let k = 0; k <= n; k++) {
      engine.frame(k / FPS);
      const s = sceneRefs.story;
      if (s.on) {
        for (let i = 0; i < s.lit.length; i++) sawLit = Math.max(sawLit, s.lit[i]);
        for (let i = 0; i < s.flash.length; i++) sawFlash = Math.max(sawFlash, s.flash[i]);
      }
    }
    unsub();
    expect(sawLit).toBeGreaterThan(0.99);
    expect(sawFlash).toBeGreaterThan(0.99);
    expect(captions.size).toBeGreaterThanOrEqual(10);
    for (const p of poses) for (const v of p) expect(Number.isFinite(v)).toBe(true);
    // The chrome went away for the story and came back.
    atRest();
    expect(sceneRefs.handover.speed).toBe(REST_ROTATE_SPEED);
    expect(useStore.getState().storyVisible).toBe(true);
  });

  it('writes the clock and the tally only when they change, from the schedule', () => {
    useMinute.getState().start();
    let writes = 0;
    const unsub = useMinute.subscribe((s, p) => { if (s.tally !== p.tally) writes++; });
    run(0, P + 30);
    unsub();
    const flashes = flashSchedule(diseases).filter((e) => e.t <= P + 30).length;
    const sparks = sparkSchedule(diseases).filter((e) => e.t <= P + 30).length;
    expect(useMinute.getState().tally).toEqual({ deaths: flashes, papers: sparks });
    expect(writes).toBeLessThanOrEqual(flashes + sparks + 1);
    expect(useMinute.getState().clock).toBe(30);
  });

  it('the seat searches run ahead at rest; the press runs only the one from where the camera is, same plan', () => {
    let left = engine.prewarm();
    let steps = 1;
    // Slices of a few milliseconds each (PREWARM_SLICE_MS): many of them.
    while (left > 0 && steps < 5000) { left = engine.prewarm(); steps++; }
    expect(left).toBe(0);
    expect(engine.prewarmState()).toMatchObject({ done: true, slices: steps });
    const warmed = engine.cacheSize();
    expect(warmed).toBeGreaterThanOrEqual(6);
    // A second pass with nothing changed does no work.
    expect(engine.prewarm()).toBe(0);
    expect(engine.cacheSize()).toBe(warmed);
    useMinute.getState().start();
    // The press frame plays the opening only: no seat search in it.
    engine.frame(0);
    expect(engine.r.planStage).toBe(1);
    expect(engine.cacheSize()).toBe(warmed);
    expect(engine.r.plan.segs.length).toBe(1);
    // The next frame runs the one search from the live pose; the one after
    // builds the plan from the cache (B from A's end only if A took the seat
    // that starts from where the camera is).
    engine.frame(1 / FPS);
    expect(engine.r.planStage).toBe(2);
    expect(engine.cacheSize() - warmed).toBe(1);
    engine.frame(2 / FPS);
    expect(engine.r.planStage).toBe(0);
    expect(engine.cacheSize() - warmed).toBeLessThanOrEqual(2);
    // The plan is the pure plan of the same inputs.
    const b = engine.r.build;
    const pure = minutePlan({ from: b.from, fromTarget: b.fromTarget, field: minuteField(diseases, useStore.getState().catPos, MINUTE_CAM.DRIFT), subjects: b.subjects, rest: b.rest, turn0: b.turn0, camDist: b.camDist, portrait: false, aspect: 1.6, example: b.example });
    const o1 = holdPose(engine.r.plan.a, 0.5, { pos: [0, 0, 0], target: [0, 0, 0] });
    const o2 = holdPose(pure.a, 0.5, { pos: [0, 0, 0], target: [0, 0, 0] });
    expect(o1).toEqual(o2);
    const q1 = { pos: [0, 0, 0], target: [0, 0, 0] }, q2 = { pos: [0, 0, 0], target: [0, 0, 0] };
    for (let t = 0; t < END1; t += 0.5) expect(minutePose(engine.r.plan, t, q1)).toEqual(minutePose(pure, t, q2));
  });

  it('plans on the resting layout: the phase of the drift at the press does not change the plan', () => {
    const cp = useStore.getState().curPos;
    const saved = cp.map((p) => [...p]);
    useMinute.getState().start();
    engine.frame(0);
    const p1 = engine.r.plan;
    useMinute.getState().stop();
    run(1 / FPS, 3);
    try {
      cp.forEach((p, i) => { p[0] += 11 * Math.sin(i); p[1] -= 9 * Math.cos(i); p[2] += 7; });
      makeEngine();
      useMinute.getState().start();
      engine.frame(0);
      const q1 = mk(), q2 = mk();
      for (let t = 4; t < END1; t += 0.5) expect(minutePose(engine.r.plan, t, q1)).toEqual(minutePose(p1, t, q2));
      const bare = minuteField(diseases, useStore.getState().catPos);
      engine.r.build.field.spheres.forEach((sp, i) => expect(sp.r - bare.spheres[i].r).toBeCloseTo(MINUTE_CAM.DRIFT, 9));
    } finally {
      cp.forEach((p, i) => { p[0] = saved[i][0]; p[1] = saved[i][1]; p[2] = saved[i][2]; });
    }
  });

  it('a different frame shape empties the seat cache', () => {
    while (engine.prewarm() > 0);
    const n = engine.cacheSize();
    makeEngine({ shape: () => ({ portrait: true, aspect: 390 / 844 }) });
    expect(engine.cacheSize()).toBe(0);
    const env = { portrait: false };
    makeEngine({ shape: () => ({ portrait: env.portrait, aspect: env.portrait ? 390 / 844 : 1.6 }) });
    while (engine.prewarm() > 0);
    expect(engine.cacheSize()).toBe(n);
    env.portrait = true;
    engine.prewarm();
    expect(engine.cacheSize()).toBeLessThan(n);
  });

  it('names each new paper once as it lands, for PAPER_LINE, and clears it at the end', () => {
    const sparks = sparkSchedule(diseases).filter((e) => e.t < MINUTE.END);
    expect(sparks.length).toBeGreaterThan(0);
    useMinute.getState().start();
    const seen = [];
    let clears = 0;
    const unsub = useMinute.subscribe((s, p) => {
      if (s.paper === p.paper) return;
      if (s.paper) seen.push({ ...s.paper, tally: s.tally.papers, at: engine.state().t });
      else if (p.paper) clears++;
    });
    run(0, END1);
    unsub();
    // One write per spark, naming the sparking disease, with the tally's rise.
    expect(seen.map((x) => x.label)).toEqual(sparks.map((e) => plainName(diseases[e.i])));
    seen.forEach((x, j) => {
      expect(x.k).toBe(j + 1);
      expect(x.tally).toBe(j + 1);
      expect(x.held).toBe(false);
      expect(x.at - sparks[j].t).toBeGreaterThanOrEqual(0);
      expect(x.at - sparks[j].t).toBeLessThan(1.5 / FPS);
    });
    expect(clears).toBe(sparks.length);
    expect(useMinute.getState().paper).toBe(null);
  });

  it('the paper line is gone PAPER_LINE after its spark and on every exit', () => {
    const sp = sparkSchedule(diseases)[0];
    useMinute.getState().start();
    run(0, sp.t + MINUTE_CAM.PAPER_LINE - 0.05);
    expect(useMinute.getState().paper).toMatchObject({ k: 1, label: plainName(diseases[sp.i]) });
    run(sp.t + MINUTE_CAM.PAPER_LINE - 0.05 + 1 / FPS, sp.t + MINUTE_CAM.PAPER_LINE + 0.05);
    expect(useMinute.getState().paper).toBe(null);
    useMinute.getState().stop();
    makeEngine();
    useMinute.getState().start();
    run(0, sp.t + 0.5);
    expect(useMinute.getState().paper).not.toBe(null);
    useMinute.getState().stop();
    expect(useMinute.getState().paper).toBe(null);
  });

  it('a held seek inside the window shows the paper line, held at its place', () => {
    const sp = sparkSchedule(diseases)[0];
    useMinute.getState().start();
    engine.seek(sp.t + 0.4);
    engine.frame(100);
    engine.frame(101);
    const p = useMinute.getState().paper;
    expect(p).toMatchObject({ k: 1, label: plainName(diseases[sp.i]), held: true });
    expect(p.since).toBeCloseTo(0.4, 9);
    engine.seek(sp.t + MINUTE_CAM.PAPER_LINE + 0.1);
    engine.frame(102);
    expect(useMinute.getState().paper).toBe(null);
    engine.seek(sp.t - 0.1);
    engine.frame(103);
    expect(useMinute.getState().paper).toBe(null);
  });

  for (const T of [3, 12, P + 3, P + 12, P + 33, P + 52, P + 61]) {
    it(`Escape at ${T} s glides home with no cut and leaves everything at rest`, () => {
      useMinute.getState().start();
      const c = run(0, T);
      const before = poses[poses.length - 1];
      useMinute.getState().stop();
      engine.frame(c + 1 / FPS);
      const after = poses[poses.length - 1];
      // The glide starts where the story's camera was (after the pull-back
      // the controls hold it and the release starts from the last pose).
      expect(d3(before, after)).toBeLessThan(T > MINUTE.PULL1 ? 1e-6 : 40);
      run(c + 2 / FPS, c + 4.5);
      atRest();
      const last = poses[poses.length - 1];
      expect(len(last) - 1120).toBeLessThan(1);
      expect(engine.r.mode).toBe('idle');
    });
  }

  // Review M4: a glide home interrupted by a grab or a view mode.
  function fakeControls() {
    const target = { x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; } };
    const position = { x: 0, y: 0, z: 0 };
    sceneRefs.controls = { target, autoRotate: false, autoRotateSpeed: 0 };
    sceneRefs.camera = { position, lookAt() {} };
    // The rig places the pose the engine writes.
    sceneRefs.cameraPose = (px, py, pz, tx, ty, tz) => {
      poses.push([px, py, pz, tx, ty, tz]);
      position.x = px; position.y = py; position.z = pz;
      target.set(tx, ty, tz);
    };
    return sceneRefs.controls;
  }
  const tgt = (ctl) => [ctl.target.x, ctl.target.y, ctl.target.z];

  it('a grab in the middle of the glide home: the orbit centre carries on from where the glide has it', () => {
    const ctl = fakeControls();
    useMinute.getState().start();
    let c = run(0, P + 12);
    useMinute.getState().stop();
    c = run(c + 1 / FPS, c + 0.6);
    expect(engine.r.mode).toBe('release');
    const before = tgt(ctl);
    expect(len(before)).toBeGreaterThan(1);
    sceneRefs.handover.cancelled = true;
    engine.frame(c + 1 / FPS);
    const after = tgt(ctl);
    expect(d3(before, after)).toBeLessThan(0.05 * len(before) + 1);
    // Then on home, never further from it than it was.
    let prev = len(after);
    for (let k = 2; k < 6 * FPS; k++) {
      engine.frame(c + k / FPS);
      const l = len(tgt(ctl));
      expect(l).toBeLessThanOrEqual(prev + 1e-6);
      prev = l;
    }
    expect(prev).toBeLessThan(1e-6);
    expect(engine.r.mode).toBe('idle');
    atRest();
  });

  it('a view mode entered during the glide home: the camera and the orbit centre go home', () => {
    fakeControls();
    useMinute.getState().start();
    let c = run(0, P + 12);
    useMinute.getState().stop();
    run(c + 1 / FPS, c + 0.6);
    expect(engine.r.mode).toBe('release');
    useStore.setState({ flyTarget: null });
    try {
      useStore.getState().setActiveMode('explode');
      expect(useStore.getState().flyTarget).toEqual({ position: [0, 0, 0], radius: null });
      atRest();
      expect(engine.r.mode).toBe('idle');
    } finally {
      useStore.getState().setActiveMode(null);
    }
  });

  it('a drag takes the camera: no pose after it, the story ends, channels ease to rest', () => {
    useMinute.getState().start();
    const c = run(0, 12);
    sceneRefs.handover.cancelled = true;
    const n0 = poses.length;
    run(c + 1 / FPS, c + 2);
    expect(poses.length).toBe(n0);
    atRest();
  });

  it('Space jumps to the next act and the camera blends there without a cut', () => {
    useMinute.getState().start();
    let c = run(0, 2);
    const p0 = poses[poses.length - 1];
    useMinute.getState().next();
    engine.frame(c + 1 / FPS);
    const p1 = poses[poses.length - 1];
    expect(d3(p0, p1)).toBeLessThan(10);
    expect(engine.r.lastT).toBeCloseTo(MINUTE_ACTS[1], 6);
    c = run(c + 2 / FPS, c + 2);
    expect(engine.r.blend).toBe(null);
    // The camera is on the plan again.
    const want = engine.pose(engine.r.lastT);
    expect(d3(poses[poses.length - 1], want.pos)).toBeLessThan(1e-6);
    // The prologue is act 0: one press lands on the minute's open line.
    expect(useMinute.getState().caption.lines).toEqual(['One real minute starts now.']);
    expect(useMinute.getState().clock).toBeLessThanOrEqual(2);
    // Next in the last act releases (wall clock = story time + t0).
    const wall = engine.r.t0 + P + 61;
    run(c + 1 / FPS, wall);
    expect(engine.r.act).toBe(MINUTE_ACTS.length - 1);
    useMinute.getState().next();
    run(wall + 1 / FPS, wall + 3);
    atRest();
  });

  it('another experience ends it at once, the story row back before it starts', () => {
    useMinute.getState().start();
    expect(useStore.getState().storyVisible).toBe(false);
    run(0, 12);
    useStore.getState().selectDisease(0);
    atRest();
    expect(useStore.getState().selectedNode.index).toBe(0);
    expect(useStore.getState().storyVisible).toBe(true);
    useStore.getState().deselect();
  });

  const ENTRIES = [
    ['the tour', () => useStore.getState().startTimeMachine(true), (st) => st._tmSnapshot.storyVisible,
      () => { useStore.getState().stopTimeMachine(); useStore.setState({ _tmSnapshot: null, tmPhase: 'idle' }); }],
    ['a story chip', () => useStore.getState().setStoryActive('killers'), (st) => st.storyVisible,
      () => useStore.setState({ storyActive: null, storyCaption: '', storyStep: 0 })],
    ['the roulette', () => useStore.getState().startRoulette(), (st) => st._rouletteSnapshot.storyVisible,
      () => useStore.getState().stopRoulette()],
    ['the spotlight', () => useStore.getState().setSpotlightActive(true), (st) => st.storyVisible,
      () => useStore.getState().setSpotlightActive(false)],
    ['a view mode', () => useStore.getState().setActiveMode('explode'), (st) => st.storyVisible,
      () => useStore.getState().setActiveMode(null)],
  ];
  for (const [name, go, row, undo] of ENTRIES) {
    it(`${name} ends it at once, the story row handed back first`, () => {
      useMinute.getState().start();
      run(0, P + 12);
      expect(sceneRefs.story.on).toBe(true);
      go();
      try {
        atRest();
        expect(sceneRefs.storyLabels).toBe(null);
        expect(row(useStore.getState())).toBe(true);
        engine.frame(P + 12.5);
        expect(sceneRefs.story.on).toBe(false);
      } finally {
        undo();
      }
    });
  }

  it('a takeover in the frame between the press and the engine still hands the row back', () => {
    useMinute.getState().start();
    useStore.getState().startRoulette();
    try {
      expect(useMinute.getState().active).toBe(false);
      expect(useStore.getState()._rouletteSnapshot.storyVisible).toBe(true);
    } finally {
      useStore.getState().stopRoulette();
    }
    expect(useStore.getState().storyVisible).toBe(true);
  });

  for (const flipAt of [2, P + 25]) {
    it(`the frame turning portrait at ${flipAt} s rebuilds the plan for it and the camera blends, no cut`, () => {
      let sh = { portrait: false, aspect: 1.6 };
      makeEngine({ shape: () => sh });
      useMinute.getState().start();
      const c = run(0, flipAt);
      const before = poses[poses.length - 1];
      sh = { portrait: true, aspect: 390 / 844 };
      engine.frame(c + 1 / FPS);
      const after = poses[poses.length - 1];
      expect(engine.state().rebuilds).toBe(1);
      expect(engine.state().shape.portrait).toBe(true);
      expect(d3(before, after)).toBeLessThan(10);
      // The wide seat now fits the layout to the portrait frame's width.
      const halfShort = TAN_HALF * (390 / 844);
      const w = engine.state().plan.wide.pos;
      expect(Math.tan(Math.asin(field.R / len(w))) / halfShort).toBeCloseTo(engine.state().plan.wide.fill0, 3);
      let prev = after;
      for (let k = 2; k < 2 * FPS; k++) {
        engine.frame(c + k / FPS);
        const p = poses[poses.length - 1];
        expect(d3(prev, p)).toBeLessThan(15);
        prev = p;
      }
      run(c + 2, MINUTE.END + 2);
      atRest();
      expect(engine.state().rebuilds).toBe(1);
    });
  }

  it('a tab hidden past the end lands in the end state on the home seat', () => {
    useMinute.getState().start();
    run(0, P + 20);
    engine.frame(MINUTE.END + 15);
    atRest();
    const last = poses[poses.length - 1];
    expect(len(last)).toBeCloseTo(len(seatPos(1120, SEAT.rest)), 3);
  });

  it('a held seek equals playback at the same time', () => {
    useMinute.getState().start();
    engine.frame(0);
    engine.frame(P + 33);
    const played = poses[poses.length - 1];
    const playedFx = { ...sceneRefs.fx };
    const playedFlash = Float32Array.from(sceneRefs.story.flash);
    const playedCaption = useMinute.getState().caption;
    const playedTally = { ...useMinute.getState().tally };
    useMinute.getState().stop();
    run(P + 33 + 1 / FPS, P + 36);
    makeEngine();
    useMinute.getState().start();
    engine.seek(P + 33);
    engine.frame(100);
    engine.frame(101);
    const held = poses[poses.length - 1];
    for (let k = 0; k < 6; k++) expect(held[k]).toBeCloseTo(played[k], 9);
    expect(sceneRefs.fx.desat).toBe(playedFx.desat);
    expect(sceneRefs.fx.morphOverride).toBe(playedFx.morphOverride);
    expect(Array.from(sceneRefs.story.flash)).toEqual(Array.from(playedFlash));
    expect(engine.state().t).toBe(P + 33);
    expect(useMinute.getState().caption).toEqual(playedCaption);
    expect(useMinute.getState().tally).toEqual(playedTally);
    expect(useMinute.getState().clock).toBe(33);
  });

  it('reduced motion: held frames only, placed under dips, and the end at rest', () => {
    makeEngine({ reduced: true });
    useMinute.getState().start();
    const seen = new Set();
    let maxDip = 0;
    const n = Math.round(END1 * FPS);
    for (let k = 0; k <= n; k++) {
      engine.frame(k / FPS);
      maxDip = Math.max(maxDip, sceneRefs.filmDip.a);
    }
    // Home, the ring example, A, B, wide, home: six held frames (home
    // twice), in that order.
    const seq = [];
    for (const p of poses) { const k = p.join(','); if (seq[seq.length - 1] !== k) seq.push(k); seen.add(k); }
    expect(seq.length).toBe(6);
    expect(seq[0]).toBe(seq[5]);
    expect(maxDip).toBeGreaterThan(0.9);
    atRest();
  });

  it('the finale ignites with the gain riding the lit ramp, only in the finale', () => {
    useMinute.getState().start();
    run(0, P + 49);
    expect(sceneRefs.story.litGain).toBe(1);
    run(P + 49 + 1 / FPS, P + 58);
    expect(sceneRefs.story.litGain).toBeCloseTo(MINUTE_CAM.LIT_GAIN, 6);
    expect(engine.state().litMax).toBeGreaterThan(0.99);
  });

  it('the names follow the acts, set only when the act changes, the finale pinning each disease as it lights', () => {
    useMinute.getState().start();
    const caps = minuteCaptions(diseases, subjects, minuteCounts(flashSchedule(diseases), sparkSchedule(diseases)));
    engine.frame(0);
    const ex = engine.state().example ? engine.state().example.i : -1;
    const plan = minuteLabelPlan(subjects, caps, ex);
    const sets = [];
    let last = undefined;
    const n = Math.round(END1 * FPS);
    for (let k = 0; k <= n; k++) {
      const t = k / FPS;
      engine.frame(t);
      const sl = sceneRefs.storyLabels;
      if (sl !== last) { sets.push({ t, sl }); last = sl; }
      if (sl && engine.r.mode === 'run') {
        const k = labelIndexAt(plan, t);
        const want = plan.acts[k];
        expect(sl).toEqual(k === 6 ? { ...want, pinned: sl.pinned } : want);
        if (k === 6) {
          const lit = plan.pins.filter((p) => p.t <= t).map((p) => p.i);
          expect(sl.pinned).toEqual(lit);
        }
      }
    }
    // One object per act, the ring example named from the approach to the
    // open line, then null at the release; set at the act times, never between.
    expect(ex).toBeGreaterThanOrEqual(0);
    expect(sets.map((x) => x.sl && x.sl.subject)).toEqual([-1, ex, -1, subjects.a, subjects.b, -1, -1, null]);
    sets.forEach((x, k) => expect(x.t - plan.times[k]).toBeLessThan(1.5 / FPS));
    expect(sets[1].sl).toEqual({ subject: ex, pinned: [], cap: 6, capPhone: 2 });
    expect(sets[6].sl.pinned.length).toBe(subjects.lit.length);
    expect(sceneRefs.storyLabels).toBe(null);
  });

  it('Escape takes the names away at once; a seek back empties the finale pins and fills them to the new time', () => {
    useMinute.getState().start();
    engine.seek(MINUTE.LIT0 + 2 * MINUTE.LIT_STEP + 0.01);
    engine.frame(100);
    expect(engine.state().labels.pinned).toEqual(subjects.lit.slice(0, 3));
    engine.seek(MINUTE.LIT0 + 0.01);
    engine.frame(101);
    expect(engine.state().labels.pinned).toEqual(subjects.lit.slice(0, 1));
    engine.seek(P + 6);
    engine.frame(102);
    expect(engine.state().labels).toEqual({ subject: subjects.a, pinned: [], cap: 6, capPhone: 2 });
    expect(engine.state().pre).toBe(P);
    engine.resume();
    engine.frame(103);
    useMinute.getState().stop();
    engine.frame(103 + 1 / FPS);
    expect(sceneRefs.storyLabels).toBe(null);
  });

  it('the prologue: the clock holds 0:00, the example flashes and sparks on its channels and is not counted', () => {
    useMinute.getState().start();
    let flash = 0, spark = 0;
    const ex = () => engine.state().example;
    const { flash: EX_FLASH, spark: EX_SPARK } = exampleTimes(minuteCaptions(diseases, subjects, minuteCounts(flashSchedule(diseases), sparkSchedule(diseases))));
    run(0, EX_FLASH + FLASH_PEAK);
    expect(ex()).not.toBe(null);
    const i = ex().i;
    flash = sceneRefs.story.flash[i];
    run(EX_FLASH + FLASH_PEAK + 1 / FPS, EX_SPARK + 0.1);
    spark = sceneRefs.story.spark[i];
    expect(flash).toBeGreaterThan(0.9);
    expect(spark).toBeGreaterThan(0.9);
    expect(useMinute.getState().tally).toEqual({ deaths: 0, papers: 0 });
    expect(useMinute.getState().paper).toBe(null);
    expect(useMinute.getState().clock).toBe(0);
    run(EX_SPARK + 0.1 + 1 / FPS, P - 0.05);
    expect(useMinute.getState().clock).toBe(0);
    expect(useMinute.getState().tally).toEqual({ deaths: 0, papers: 0 });
    expect(engine.state().act).toBe(0);
    // The example stays named until the open line, after the minute starts.
    expect(engine.state().labels).toEqual({ subject: i, pinned: [], cap: 6, capPhone: 2 });
  });
});
