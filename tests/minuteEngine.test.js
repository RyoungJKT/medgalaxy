// "One minute": the camera plan and the engine. Every expectation is
// computed from the data and the constants by the same rules, never typed in,
// so the weekly data refresh cannot break them.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import useStore from '../src/store';
import { useMinute } from '../src/minuteStore';
import { sceneRefs } from '../src/sceneRefs';
import { MINUTE, MINUTE_ACTS, minuteSubjects, flashSchedule, sparkSchedule } from '../src/utils/minuteStory';
import { fracAt, project, CLEAR_MIN, HERO_Y, HERO_Y_PORTRAIT, FOV_DEG } from '../src/utils/filmCamera';
import { SEAT, seatPos, REST_ROTATE_SPEED } from '../src/components/OvertureSequence';
import { groundFor } from '../src/utils/stage';
import {
  MINUTE_CAM, minutePlan, minutePose, minuteField, closeSeat, holdPose, reducedPose, reducedDip,
  REDUCED_PLACES, storyFx, reducedMinuteFx, settleMinute, createMinuteEngine, easeHermite, FX_REST,
  behindCount, releaseTime,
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

const SHAPES = [
  { name: 'desktop', portrait: false, aspect: 1.6, camDist: 1120, yFrac: HERO_Y, frac: MINUTE_CAM.HOLD_FRAC },
  { name: 'phone', portrait: true, aspect: 390 / 844, camDist: 1920, yFrac: HERO_Y_PORTRAIT, frac: MINUTE_CAM.HOLD_FRAC_PORTRAIT },
];

function planFor(sh, extra = {}) {
  const rest = seatPos(sh.camDist, SEAT.rest);
  return minutePlan({ from: rest, fromTarget: [0, 0, 0], field, subjects, rest, portrait: sh.portrait, aspect: sh.aspect, camDist: sh.camDist, ...extra });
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

      it('the wide seat is 50 degrees up with the whole layout inside 80 percent of the shorter side', () => {
        const w = plan.wide.pos;
        expect(Math.asin(w[1] / len(w)) / DEG).toBeCloseTo(MINUTE_CAM.WIDE_EL, 6);
        const halfShort = sh.aspect >= 1 ? TAN_HALF : TAN_HALF * sh.aspect;
        const share = Math.tan(Math.asin(field.R / len(w))) / halfShort;
        expect(share).toBeCloseTo(MINUTE_CAM.WIDE_FILL, 6);
        expect(field.R).toBeGreaterThan(0);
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
        expect(shareAt(MINUTE.WIDE_SEAT)).toBeCloseTo(MINUTE_CAM.WIDE_FILL, 6);
        expect(shareAt(MINUTE.PULL0)).toBeCloseTo(plan.wide.fillEnd, 6);
        expect(plan.wide.fillEnd).toBeLessThanOrEqual(MINUTE_CAM.WIDE_FILL_END);
        expect(plan.wide.fillEnd).toBeGreaterThan(MINUTE_CAM.WIDE_FILL);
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
            expect(b.box.y[0]).toBeGreaterThanOrEqual(-0.5 + m - 1e-9);
            expect(b.box.y[1]).toBeLessThanOrEqual(0.5 - m + 1e-9);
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
        const seams = [MINUTE.A_TRAVEL0, MINUTE.A_SEAT, MINUTE.A_OUT, MINUTE.B_SEAT, MINUTE.B_OUT, MINUTE.WIDE_SEAT, MINUTE.PULL0];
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
        for (const t of [0, 3.3, 7, 12.5, 19, 25, 33, 42, 55, 61, 64]) {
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

  it('reduced motion: five held frames joined by dips', () => {
    const plan = planFor(SHAPES[0]);
    const seen = [];
    const o = mk();
    for (let t = 0; t < MINUTE.END; t += 0.05) {
      const k = reducedPose(plan, t, o).pos.join(',');
      if (seen[seen.length - 1] !== k) seen.push(k);
    }
    expect(seen.length).toBe(5);
    expect(seen[0]).toBe(seen[4]);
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
    const n = Math.round(66 * FPS);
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
    expect(captions.size).toBeGreaterThanOrEqual(6);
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
    run(0, 30);
    unsub();
    const flashes = flashSchedule(diseases).filter((e) => e.t <= 30).length;
    const sparks = sparkSchedule(diseases).filter((e) => e.t <= 30).length;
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
    const pure = minutePlan({ from: b.from, fromTarget: b.fromTarget, field: minuteField(diseases, useStore.getState().catPos, MINUTE_CAM.DRIFT), subjects: b.subjects, rest: b.rest, turn0: b.turn0, camDist: b.camDist, portrait: false, aspect: 1.6 });
    const o1 = holdPose(engine.r.plan.a, 0.5, { pos: [0, 0, 0], target: [0, 0, 0] });
    const o2 = holdPose(pure.a, 0.5, { pos: [0, 0, 0], target: [0, 0, 0] });
    expect(o1).toEqual(o2);
    const q1 = { pos: [0, 0, 0], target: [0, 0, 0] }, q2 = { pos: [0, 0, 0], target: [0, 0, 0] };
    for (let t = 0; t < 66; t += 0.5) expect(minutePose(engine.r.plan, t, q1)).toEqual(minutePose(pure, t, q2));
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
      for (let t = 4; t < 66; t += 0.5) expect(minutePose(engine.r.plan, t, q1)).toEqual(minutePose(p1, t, q2));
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
    run(0, 66);
    unsub();
    // One write per spark, naming the sparking disease, with the tally's rise.
    expect(seen.map((x) => x.label)).toEqual(sparks.map((e) => diseases[e.i].label));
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
    expect(useMinute.getState().paper).toMatchObject({ k: 1, label: diseases[sp.i].label });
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
    expect(p).toMatchObject({ k: 1, label: diseases[sp.i].label, held: true });
    expect(p.since).toBeCloseTo(0.4, 9);
    engine.seek(sp.t + MINUTE_CAM.PAPER_LINE + 0.1);
    engine.frame(102);
    expect(useMinute.getState().paper).toBe(null);
    engine.seek(sp.t - 0.1);
    engine.frame(103);
    expect(useMinute.getState().paper).toBe(null);
  });

  for (const T of [3, 12, 33, 52, 61]) {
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
    let c = run(0, 12);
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
    let c = run(0, 12);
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
    // Next in the last act releases.
    run(c + 1 / FPS, 61);
    useMinute.getState().next();
    run(61 + 1 / FPS, 64);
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
      run(0, 12);
      expect(sceneRefs.story.on).toBe(true);
      go();
      try {
        atRest();
        expect(row(useStore.getState())).toBe(true);
        engine.frame(12.5);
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

  for (const flipAt of [2, 25]) {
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
      expect(Math.tan(Math.asin(field.R / len(w))) / halfShort).toBeCloseTo(MINUTE_CAM.WIDE_FILL, 3);
      let prev = after;
      for (let k = 2; k < 2 * FPS; k++) {
        engine.frame(c + k / FPS);
        const p = poses[poses.length - 1];
        expect(d3(prev, p)).toBeLessThan(15);
        prev = p;
      }
      run(c + 2, 67);
      atRest();
      expect(engine.state().rebuilds).toBe(1);
    });
  }

  it('a tab hidden past the end lands in the end state on the home seat', () => {
    useMinute.getState().start();
    run(0, 20);
    engine.frame(80);
    atRest();
    const last = poses[poses.length - 1];
    expect(len(last)).toBeCloseTo(len(seatPos(1120, SEAT.rest)), 3);
  });

  it('a held seek equals playback at the same time', () => {
    useMinute.getState().start();
    engine.frame(0);
    engine.frame(33);
    const played = poses[poses.length - 1];
    const playedFx = { ...sceneRefs.fx };
    const playedFlash = Float32Array.from(sceneRefs.story.flash);
    const playedCaption = useMinute.getState().caption;
    const playedTally = { ...useMinute.getState().tally };
    useMinute.getState().stop();
    run(33 + 1 / FPS, 36);
    makeEngine();
    useMinute.getState().start();
    engine.seek(33);
    engine.frame(100);
    engine.frame(101);
    const held = poses[poses.length - 1];
    for (let k = 0; k < 6; k++) expect(held[k]).toBeCloseTo(played[k], 9);
    expect(sceneRefs.fx.desat).toBe(playedFx.desat);
    expect(sceneRefs.fx.morphOverride).toBe(playedFx.morphOverride);
    expect(Array.from(sceneRefs.story.flash)).toEqual(Array.from(playedFlash));
    expect(engine.state().t).toBe(33);
    expect(useMinute.getState().caption).toEqual(playedCaption);
    expect(useMinute.getState().tally).toEqual(playedTally);
    expect(useMinute.getState().clock).toBe(33);
  });

  it('reduced motion: held frames only, placed under dips, and the end at rest', () => {
    makeEngine({ reduced: true });
    useMinute.getState().start();
    const seen = new Set();
    let maxDip = 0;
    const n = Math.round(66 * FPS);
    for (let k = 0; k <= n; k++) {
      engine.frame(k / FPS);
      maxDip = Math.max(maxDip, sceneRefs.filmDip.a);
    }
    // Home, A, B, wide, home: five held frames (home twice), in that order.
    const seq = [];
    for (const p of poses) { const k = p.join(','); if (seq[seq.length - 1] !== k) seq.push(k); seen.add(k); }
    expect(seq.length).toBe(5);
    expect(seq[0]).toBe(seq[4]);
    expect(maxDip).toBeGreaterThan(0.9);
    atRest();
  });

  it('the finale ignites with the gain riding the lit ramp, only in the finale', () => {
    useMinute.getState().start();
    run(0, 49);
    expect(sceneRefs.story.litGain).toBe(1);
    run(49 + 1 / FPS, 58);
    expect(sceneRefs.story.litGain).toBeCloseTo(MINUTE_CAM.LIT_GAIN, 6);
    expect(engine.state().litMax).toBeGreaterThan(0.99);
  });
});
