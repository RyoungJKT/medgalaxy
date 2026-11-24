// "One minute": the camera plan and the engine. Every expectation is
// computed from the data and the constants by the same rules, never typed in,
// so the weekly data refresh cannot break them.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import useStore from '../src/store';
import { useMinute } from '../src/minuteStore';
import { sceneRefs } from '../src/sceneRefs';
import { MINUTE, MINUTE_ACTS, minuteSubjects, flashSchedule, sparkSchedule, minuteLabelPlan, labelIndexAt, minuteCaptions, minuteCounts, exampleTimes, exampleOrder } from '../src/utils/minuteStory';
import { plainName } from '../src/content/plainWords';
import { fracAt, project, CLEAR_MIN, HERO_Y, HERO_Y_PORTRAIT, FOV_DEG } from '../src/utils/filmCamera';
import { SEAT, seatPos, REST_ROTATE_SPEED } from '../src/components/OvertureSequence';
import { groundFor } from '../src/utils/stage';
import {
  MINUTE_CAM, minutePlan, minutePose, minuteField, closeSeat, holdPose, reducedPose, reducedDip,
  REDUCED_PLACES, storyFx, reducedMinuteFx, settleMinute, createMinuteEngine, easeHermite, FX_REST,
  behindCount, releaseTime, exampleSeat, wideBand,
  storyBand, captionBlockPx, clockBlockPx, captionStates, CAPTION_CSS, CLOCK_CSS, frameOf,
  edgePlan, edgePlanSteps, drainSteps, heldPose, followDrift, EDGE_CAM, seatSearch, lookCaptions,
} from '../src/components/MinuteStory';
import { edgeStops, edgeTimeline, EDGE_WORDS, edgeLabelPlan } from '../src/utils/edgeStory';
import { readFileSync } from 'node:fs';
import { nR } from '../src/utils/helpers';
import { screenBox } from '../src/utils/filmCamera';
import { ringGroup, hasSphere } from '../src/utils/lookState';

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

      it('the prologue eases toward an example sphere and holds it at the frame centre, in sight', () => {
        const pick = exampleFor(sh);
        expect(pick).toEqual({ i: expect.any(Number), push: true });
        expect(exampleOrder(diseases, subjects)).toContain(pick.i);
        expect(plan.ex.idx).toBe(pick.i);
        expect(plan.ex.k).toBeGreaterThan(0);
        const s = field.spheres[pick.i];
        // Before the approach the camera is the opening turn alone.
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

describe('the prologue example from a zoomed-in camera', () => {
  // Twelve directions spread over the sphere (a golden spiral), at the
  // camera distances the whole review measured the search failing from.
  const DIRS = [];
  for (let k = 0; k < 12; k++) {
    const y = 1 - (2 * (k + 0.5)) / 12;
    const rr = Math.sqrt(1 - y * y);
    const th = k * Math.PI * (3 - Math.sqrt(5));
    DIRS.push([rr * Math.cos(th), y, rr * Math.sin(th)]);
  }
  const DISTS = [700, 500, 400, 300, 120, 60];
  const cases = (ds) => {
    const subj = minuteSubjects(ds);
    const st = useStore.getState();
    const f = minuteField(ds, ds === diseases ? st.catPos : ds.map((d) => st.catPos[diseases.indexOf(d)]), MINUTE_CAM.DRIFT);
    const misses = [];
    for (const dist of DISTS) {
      for (const dir of DIRS) {
        const from = dir.map((v) => v * dist);
        for (const portrait of [false, true]) {
          const pick = exampleSeat({ diseases: ds, subjects: subj, field: f, from, fromTarget: [0, 0, 0], turn0: 0, portrait });
          if (!pick) { misses.push(`${dist} ${dir.map((v) => v.toFixed(2)).join(',')} ${portrait ? 'portrait' : 'wide'}`); continue; }
          // The pick is one of the example candidates.
          expect(exampleOrder(ds, subj)).toContain(pick.i);
        }
      }
    }
    return misses;
  };

  it('finds an example from every one of them on today\'s data', () => {
    expect(cases(diseases)).toEqual([]);
  });

  it('finds one with the first choice removed from the data', () => {
    const first = exampleOrder(diseases, subjects)[0];
    const ds = diseases.filter((_, i) => i !== first);
    expect(cases(ds)).toEqual([]);
  });

  it('the home seat still gets the first choice, pushed in', () => {
    for (const sh of SHAPES) {
      const pick = exampleFor(sh);
      expect(pick.push).toBe(true);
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
    // Nine captions: the prologue's three (no ring caption) and the minute's six.
    expect(captions.size).toBeGreaterThanOrEqual(9);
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
    const pure = minutePlan({ from: b.from, fromTarget: b.fromTarget, field: minuteField(diseases, useStore.getState().catPos, MINUTE_CAM.DRIFT), subjects: b.subjects, rest: b.rest, turn0: b.turn0, camDist: b.camDist, portrait: false, aspect: 1.6, example: b.example, frame: b.frame, captions: b.captions });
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
    // Home, the example, A, B, wide, home: six held frames (home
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
    // One object per act, the example named from the approach to the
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

  it('reads the phone layout at the press only, never in the frame loop', () => {
    let reads = 0, shapes = 0;
    makeEngine({ shape: () => { shapes++; return { portrait: false, aspect: 1.6 }; }, readMob: () => { reads++; } });
    useMinute.getState().start();
    run(0, P + 10);
    expect(shapes).toBeGreaterThan(FPS);
    expect(reads).toBe(1);
  });

  it('a names object the engine did not set is left alone by its exits', () => {
    const other = { subject: -1, pinned: [], cap: 1 };
    for (const exit of [
      () => engine.claim('tour'),
      () => { useMinute.getState().stop(); run(P + 12 + 1 / FPS, P + 14); },
    ]) {
      makeEngine();
      useMinute.getState().start();
      run(0, P + 12);
      expect(sceneRefs.storyLabels).not.toBe(null);
      sceneRefs.storyLabels = other;
      exit();
      expect(sceneRefs.storyLabels).toBe(other);
      sceneRefs.storyLabels = null;
      if (useMinute.getState().active) useMinute.getState().stop();
      engine.claim();
    }
  });

  it('unmount settles the story and clears its own names', () => {
    useMinute.getState().start();
    run(0, P + 12);
    expect(sceneRefs.story.on).toBe(true);
    expect(sceneRefs.storyLabels).not.toBe(null);
    engine.unmount();
    atRest();
    expect(sceneRefs.storyLabels).toBe(null);
    // Not its own: kept.
    const other = { subject: -1, pinned: [], cap: 1 };
    makeEngine();
    sceneRefs.storyLabels = other;
    engine.unmount();
    expect(sceneRefs.storyLabels).toBe(other);
    sceneRefs.storyLabels = null;
  });

  it('a harness seek for the other story kind does nothing and says false', () => {
    useMinute.getState().start('minute');
    run(0, 2);
    expect(engine.harnessSeek(20, 'edge')).toBe(false);
    expect(engine.r.pendingSeek).toBe(null);
    expect(useMinute.getState().kind).toBe('minute');
    expect(engine.harnessSeek(20, 'minute')).toBe(true);
    expect(engine.r.pendingSeek).toBe(20);
    useMinute.getState().stop();
    engine.claim();
    // Nothing playing: it starts the kind asked for.
    expect(engine.harnessSeek(5, 'edge')).toBe(true);
    expect(useMinute.getState().kind).toBe('edge');
  });
});

// ─── The band between the clock and the caption ──────────────────────────────

describe('the band between the clock and the caption', () => {
  it('mirrors the numbers the caption and the clock are styled with', () => {
    const cap = readFileSync(new URL('../src/components/ui/OvertureCaption.jsx', import.meta.url), 'utf8');
    const clk = readFileSync(new URL('../src/components/ui/StoryClock.jsx', import.meta.url), 'utf8');
    const C = CAPTION_CSS, K = CLOCK_CSS;
    const cl = ([lo, vw, hi]) => `'clamp(${lo}px, ${vw}vw, ${hi}px)'`;
    expect(cap).toContain(`LEAD_SIZE = ${cl(C.lead)}`);
    expect(cap).toContain(`EARLIER_SIZE = ${cl(C.earlier)}`);
    expect(cap).toContain(`DATA_SIZE = ${cl(C.data)}`);
    expect(cap).toContain(`bottom: mob ? ${C.bottom.mobile} : ${C.bottom.desktop}`);
    expect(cap).toContain(`lineHeight: ${C.lineHeight}`);
    expect(cap).toContain(`marginBottom: lead ? 0 : ${C.earlierGap}`);
    expect(cap).toContain(`marginTop: ${C.dataGap}`);
    expect(cap).toContain(`maxWidth: mob ? '${Math.round(C.width.mobile * 100)}vw' : '${Math.round(C.width.desktop * 100)}vw'`);
    expect(clk).toContain(`top: mob ? ${K.top.mobile} : ${K.top.desktop}`);
    expect(clk).toContain(`fontSize: mob ? ${K.clock.mobile} : ${K.clock.desktop}, lineHeight: ${K.clock.lineHeight}`);
    expect(cap).toContain(`fontSize: DATA_SIZE, lineHeight: ${C.dataLineHeight},`);
    expect(clk).toContain(`fontSize: mob ? ${K.tally.mobile} : ${K.tally.desktop}, marginTop: ${K.tally.gap}, lineHeight: ${K.tally.lineHeight},`);
    expect(clk).toContain(`fontSize: mob ? ${K.paper.mobile} : ${K.paper.desktop}, lineHeight: ${K.paper.lineHeight}`);
  });

  const SIZES = [[1920, 1080, false], [1440, 900, false], [1366, 768, false], [1280, 720, false], [390, 844, true]];
  // The caption's tallest case, from the CSS numbers: an earlier line, a lead
  // line and a small line, one row each, with their gaps; the clock's three rows.
  const px = ([lo, vw, hi], w) => Math.min(hi, Math.max(lo, (vw / 100) * w));
  const tallest = (w) => {
    const C = CAPTION_CSS;
    return px(C.earlier, w) * C.lineHeight + C.earlierGap + px(C.lead, w) * C.lineHeight + px(C.data, w) * C.dataLineHeight + C.dataGap;
  };
  for (const [w, h, mob] of SIZES) {
    it(`at ${w} by ${h} the caption's tallest case and the clock stay outside it`, () => {
      const b = storyBand({ width: w, height: h, mob });
      const capTop = (mob ? CAPTION_CSS.bottom.mobile : CAPTION_CSS.bottom.desktop) + tallest(w);
      expect(b.bottom * h).toBeGreaterThanOrEqual(capTop + 8);
      expect(b.top * h).toBeGreaterThanOrEqual(clockBlockPx(mob) + 8);
      expect(b.yFrac).toBeCloseTo((b.top + 1 - b.bottom) / 2, 9);
      // No clock: the frame's own margin only.
      const n = storyBand({ width: w, height: h, mob, clock: false });
      expect(n.top).toBeLessThan(b.top);
      expect(n.bottom).toBe(b.bottom);
    });
  }

  it('a shorter window gives the caption and the clock a larger share', () => {
    const a = storyBand({ width: 1440, height: 900, mob: false });
    const b = storyBand({ width: 1280, height: 720, mob: false });
    expect(b.bottom).toBeGreaterThan(a.bottom);
    expect(b.top).toBeGreaterThan(a.top);
  });

  it('a caption line that wraps adds its rows; the shot\'s captions decide when taller', () => {
    const long = { lines: ['x'.repeat(70)], data: 'y' };
    expect(captionBlockPx(long, 1440, false)).toBeGreaterThan(captionBlockPx({ lines: ['x'], data: 'y' }, 1440, false));
    const caps = minuteCaptions(diseases, subjects, minuteCounts(flashSchedule(diseases), sparkSchedule(diseases)));
    const states = captionStates(caps.filter((c) => c.id === 'wide' || c.id === 'lit'));
    const b = storyBand({ width: 1440, height: 900, mob: false, captions: states });
    for (const st of states) expect(b.bottomPx).toBeGreaterThanOrEqual(CAPTION_CSS.bottom.desktop + captionBlockPx(st, 1440, false) + 8);
  });

  for (const [w, h, mob] of SIZES) {
    it(`the minute's finale at ${w} by ${h}: the band from the frame, and the plan says whether every lit sphere is clear of both blocks`, () => {
      const portrait = h > w;
      const aspect = w / h;
      const cd = portrait ? 1920 : 1120;
      const caps = minuteCaptions(diseases, subjects, minuteCounts(flashSchedule(diseases), sparkSchedule(diseases)));
      const rest = seatPos(cd, SEAT.rest);
      const plan = minutePlan({ from: rest, field, subjects, rest, portrait, aspect, camDist: cd, frame: { width: w, height: h, mob }, captions: caps });
      const band = plan.wide.band;
      expect(band).toEqual(storyBand({ width: w, height: h, mob, captions: captionStates(caps.filter((c) => c.id === 'wide' || c.id === 'lit')) }));
      expect(typeof plan.litClear).toBe('boolean');
      if (!plan.litClear) return;
      for (let t = MINUTE.LIT0; t <= MINUTE.PULL0; t += 0.5) {
        const p = minutePose(plan, t, mk());
        for (const i of subjects.lit) {
          const bx = screenBox(p.pos, p.target, field.spheres[i].pos, field.spheres[i].rShown * (1 + MINUTE_CAM.SWELL), aspect);
          expect(bx.box.y[0]).toBeGreaterThanOrEqual(-0.5 + band.bottom - 1e-9);
          // Room for its name above it, below the clock.
          expect(bx.box.y[1]).toBeLessThanOrEqual(0.5 - band.top - band.nameRoom + 1e-9);
        }
      }
    });
  }

  it('frameOf: the size given, or 1440 by 900 (390 by 844 in portrait) at the aspect', () => {
    expect(frameOf(false, 1.6)).toEqual({ width: 1440, height: 900, mob: false });
    expect(frameOf(true, 390 / 844)).toEqual({ width: 390, height: 844, mob: true });
    expect(frameOf(false, 1.6, { width: 1280, height: 720, mob: false })).toEqual({ width: 1280, height: 720, mob: false });
  });
});

// ─── "To the edge": the camera plan ──────────────────────────────────────────

const edgeFieldOf = () => minuteField(diseases, st0.catPos, MINUTE_CAM.DRIFT, 'papers');
const eField = edgeFieldOf();
const eStops = edgeStops(diseases);
const { captions: eCaps, T: ET } = edgeTimeline(diseases, eStops);
const eLook = lookCaptions(eCaps, ET);
function edgePlanFor(sh, extra = {}) {
  const rest = seatPos(sh.camDist, SEAT.rest);
  return edgePlan({ from: rest, field: eField, stops: eStops, T: ET, rest, portrait: sh.portrait, aspect: sh.aspect, camDist: sh.camDist, captions: eLook, ...extra });
}
const frac0 = (s) => s.rShown / Math.sin(Math.atan(MINUTE_CAM.HOLD_FRAC * TAN_HALF));

describe('To the edge: the look back\'s band', () => {
  it('holds every caption shown from the look back\'s seat to the pull back', () => {
    const want = eCaps.filter((c) => c.t >= ET.lookSeat && c.t < ET.pull0);
    expect(eLook).toEqual(want);
    expect(eLook.length).toBeGreaterThanOrEqual(2);
  });
  for (const [w, h, mob] of [[1440, 900, false], [1280, 720, false], [390, 844, true]]) {
    it(`at ${w} by ${h} the band covers the tallest of them`, () => {
      const b = storyBand({ width: w, height: h, mob, clock: false, captions: captionStates(eLook) });
      let tallest = 0;
      for (const st of captionStates(eLook)) tallest = Math.max(tallest, captionBlockPx(st, w, mob));
      const bottom = mob ? CAPTION_CSS.bottom.mobile : CAPTION_CSS.bottom.desktop;
      expect(b.bottomPx).toBeGreaterThanOrEqual(bottom + tallest);
    });
  }
});

describe('To the edge: the camera plan', () => {
  for (const sh of SHAPES) {
    describe(sh.name, () => {
      const plan = edgePlanFor(sh);

      it('frames every stop at the close hold share of its papers size, on the hero line, from a real seat', () => {
        expect(plan.stops.length).toBe(eStops.length);
        plan.stops.forEach((h, k) => {
          const s = eField.spheres[eStops[k].i];
          expect(h.fallback).toBe(false);
          expect(s.rShown).toBeCloseTo(nR(diseases[eStops[k].i].papers), 9);
          const p = minutePose(plan, ET.seats[k], mk());
          expect(fracAt(s.rShown, d3(p.pos, s.pos))).toBeCloseTo(sh.frac, 4);
          expect(project(p.pos, p.target, s.pos).y).toBeCloseTo(sh.yFrac, 3);
        });
        // The last stop, the least studied, is drawn small, and still framed as large as the others.
        const lastS = eField.spheres[eStops[eStops.length - 1].i];
        expect(lastS.rShown).toBeLessThan(eField.spheres[eStops[0].i].rShown);
      });

      it('the look back: from the last stop\'s side, the whole map in the band above the caption, no clock', () => {
        const p = minutePose(plan, ET.lookSeat, mk());
        const last = eField.spheres[eStops[eStops.length - 1].i].pos;
        const az = (v) => Math.atan2(v[0], v[2]);
        expect(Math.abs(az(p.pos) - az(last))).toBeLessThan(1e-6);
        const band = plan.look.band;
        expect(band).toEqual(storyBand({ ...frameOf(sh.portrait, sh.aspect), clock: false, captions: captionStates(eLook) }));
        expect(project(p.pos, p.target, [0, 0, 0]).y).toBeCloseTo(band.yFrac, 3);
        // The layout's sphere, seen from there, fits between the frame's top margin and the caption.
        for (let t = ET.lookSeat; t <= ET.pull0; t += 0.5) {
          const q = minutePose(plan, t, mk());
          const bx = screenBox(q.pos, q.target, [0, 0, 0], eField.R, sh.aspect);
          expect(bx.box.y[0]).toBeGreaterThanOrEqual(-0.5 + band.bottom - 1e-6);
          expect(bx.box.y[1]).toBeLessThanOrEqual(0.5 - band.top + 1e-6);
        }
      });

      it('keeps every other sphere CLEAR_MIN away; a stop too small for that is never entered', () => {
        const stopSet = new Set(eStops.map((s) => s.i));
        let worst = Infinity;
        const o = mk();
        for (let t = 0; t <= ET.end; t += 0.01) {
          minutePose(plan, t, o);
          eField.spheres.forEach((s, i) => {
            const dd = d3(o.pos, s.pos);
            if (stopSet.has(i)) {
              const k = eStops.findIndex((x) => x.i === i);
              const hd = d3(holdPose(plan.stops[k], 1, mk()).pos, s.pos);
              // CLEAR_MIN, or for a stop too small to frame from there, a
              // good part of its own hold distance (the flight out of it keeps
              // more when that costs no other sphere its CLEAR_MIN): never
              // inside or against its ball.
              expect(dd).toBeGreaterThan(Math.min(0.35 * hd, s.r + CLEAR_MIN));
              expect(dd).toBeGreaterThan(s.rShown * 2);
            } else worst = Math.min(worst, dd - s.r);
          });
        }
        expect(worst).toBeGreaterThanOrEqual(CLEAR_MIN);
      });

      it('never cuts and never stops dead across a seam', () => {
        const h = 1e-5;
        const o = mk(), q = mk();
        const speed = (t, dt = h) => d3(minutePose(plan, t, o).pos, minutePose(plan, t + dt, q).pos) / dt;
        const seams = [ET.open1, ...ET.seats, ...ET.outs, ET.lookSeat, ET.pull0];
        for (const T of seams) {
          const jump = d3(minutePose(plan, T - 1e-6, o).pos, minutePose(plan, T + 1e-6, q).pos);
          expect(jump).toBeLessThan(1e-2);
          const before = speed(T - 2 * h), after = speed(T + h);
          expect(Math.abs(before - after)).toBeLessThan(0.2 * Math.max(before, after) + 1);
        }
        for (let t = MINUTE_CAM.OPEN_EASE / 2; t < ET.pull1; t += 0.05) expect(speed(t, 1 / 240)).toBeGreaterThan(0.05);
      });

      it('lands on the home seat at the end of the flight home and hands over at a turn rate', () => {
        const p = minutePose(plan, ET.pull1, mk()).pos;
        expect(d3(p, seatPos(sh.camDist, SEAT.rest))).toBeLessThan(1e-6);
        expect(plan.handBase).toBeGreaterThan(0);
      });

      it('built in slices, the plan is the plan built at once, and playable as far as it is built', () => {
        const rest = seatPos(sh.camDist, SEAT.rest);
        const g = edgePlanSteps({ from: rest, field: eField, stops: eStops, T: ET, rest, portrait: sh.portrait, aspect: sh.aspect, camDist: sh.camDist, captions: eLook });
        const part = g.next().value;
        expect(part.readyUntil).toBe(ET.open1);
        expect(part.segs.length).toBe(1);
        let steps = 0, ready = part.readyUntil;
        for (let x = g.next(); !x.done; x = g.next()) { steps++; expect(part.readyUntil).toBeGreaterThanOrEqual(ready); ready = part.readyUntil; }
        expect(steps).toBeGreaterThan(20);
        expect(part.readyUntil).toBe(Infinity);
        const o1 = mk(), o2 = mk();
        for (let t = 0; t < ET.end; t += 0.5) expect(minutePose(part, t, o1)).toEqual(minutePose(plan, t, o2));
      });

      it('reduced motion: a held frame per shot (home, each stop, the look back, home) under dips', () => {
        const seq = [];
        for (let t = 0; t < ET.end; t += 0.05) { const k = heldPose(plan, t, mk()).pos.join(','); if (seq[seq.length - 1] !== k) seq.push(k); }
        expect(seq.length).toBe(eStops.length + 3);
        expect(plan.dips).toEqual([...ET.seats, ET.lookSeat, ET.pull1]);
        expect(heldPose(plan, ET.seats[1], mk()).pos).toEqual(holdPose(plan.stops[1], 0, mk()).pos);
      });
    });
  }

  it('follows the drift of the stop it is on, and blends between two on a flight', () => {
    const plan = edgePlanFor(SHAPES[0]);
    const cat = st0.catPos;
    const cur = cat.map((p, i) => [p[0] + 3 * Math.sin(i), p[1] - 2, p[2] + 1]);
    const k = 2, i = eStops[k].i;
    const t = (ET.seats[k] + ET.outs[k]) / 2;
    const a = minutePose(plan, t, mk());
    const b = followDrift(plan, t, minutePose(plan, t, mk()), cur, cat);
    for (let c = 0; c < 3; c++) expect(b.pos[c] - a.pos[c]).toBeCloseTo(cur[i][c] - cat[i][c], 9);
    // Continuous at both ends of the flight into it.
    const e = 1e-6;
    for (const T of [ET.legs[k], ET.seats[k]]) {
      const p = followDrift(plan, T - e, minutePose(plan, T - e, mk()), cur, cat).pos;
      const q = followDrift(plan, T + e, minutePose(plan, T + e, mk()), cur, cat).pos;
      expect(d3(p, q)).toBeLessThan(1e-2);
    }
    // No drift: no change. The minute's plan does not follow.
    expect(followDrift(planFor(SHAPES[0]), t, minutePose(plan, t, mk()), cur, cat)).toEqual(a);
  });
});

// ─── "To the edge": the engine ───────────────────────────────────────────────

describe('To the edge: the engine', () => {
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
  const EEND1 = ET.end + 1;

  it('plays the whole story and ends at rest: every line, the names of each stop, no flash, no clock', () => {
    expect(useMinute.getState().start('edge')).toBe(true);
    const lines = new Set();
    const unsub = useMinute.subscribe((s) => { if (s.caption) s.caption.lines.forEach((l) => lines.add(l)); });
    const subjectsSeen = [];
    let morphMax = 0, flashMax = 0, clockMoved = false;
    const n = Math.round(EEND1 * FPS);
    for (let k = 0; k <= n; k++) {
      engine.frame(k / FPS);
      const sl = sceneRefs.storyLabels;
      if (sl && subjectsSeen[subjectsSeen.length - 1] !== sl.subject) subjectsSeen.push(sl.subject);
      if (sceneRefs.fx.morphOverride != null) morphMax = Math.max(morphMax, sceneRefs.fx.morphOverride);
      for (const v of sceneRefs.story.flash) flashMax = Math.max(flashMax, v);
      if (useMinute.getState().clock !== 0 || useMinute.getState().tally.deaths) clockMoved = true;
    }
    unsub();
    for (const c of eCaps) for (const l of c.lines) expect(lines.has(l)).toBe(true);
    expect(subjectsSeen).toEqual([-1, ...eStops.map((s) => s.i), -1]);
    expect(morphMax).toBeGreaterThan(0.99);
    expect(flashMax).toBe(0);
    expect(clockMoved).toBe(false);
    for (const p of poses) for (const v of p) expect(Number.isFinite(v)).toBe(true);
    atRest();
    expect(sceneRefs.handover.speed).toBe(REST_ROTATE_SPEED);
    expect(sceneRefs.storyLabels).toBe(null);
    expect(useStore.getState().storyVisible).toBe(true);
  });

  it('in the deaths sizes the names pin only the stops with a sphere, one array, set once at the size change', () => {
    useMinute.getState().start('edge');
    const drawn = eStops.filter((s) => hasSphere(ringGroup(diseases[s.i]))).map((s) => s.i);
    const n = Math.round((ET.pull0 - 0.05) * FPS);
    let lookSl = null, deathsSl = null, changes = 0, prev;
    for (let k = 0; k <= n; k++) {
      const t = k / FPS;
      engine.frame(t);
      const sl = sceneRefs.storyLabels;
      if (sl !== prev) { changes++; prev = sl; }
      if (t >= (ET.look0 + ET.lookSeat) / 2 + 0.05 && t < ET.morph0 - 0.05) {
        if (lookSl) expect(sl).toBe(lookSl); else lookSl = sl;
      }
      if (t >= ET.morph0 + 0.05) {
        if (deathsSl) expect(sl).toBe(deathsSl); else { deathsSl = sl; var deathsArr = sl.pinned; }
        expect(sl.pinned).toBe(deathsArr);
      }
    }
    expect(lookSl.pinned).toEqual(eStops.map((s) => s.i));
    expect(deathsSl.pinned).toEqual(drawn);
    expect(deathsSl).not.toBe(lookSl);
    // The start, each stop, the look back and the deaths sizes: no other change.
    expect(changes).toBe(eStops.length + 3);
  });

  it('the press frame does no seat work; the seats are found in slices under the first caption', () => {
    // The slices' own clock, 0.1 ms per reading, so the count of slices does
    // not depend on how busy the machine running the suite is.
    let ms = 0;
    makeEngine({ now: () => (ms += 0.1) });
    useMinute.getState().start('edge');
    engine.frame(0);
    expect(engine.r.planStage).toBe(1);
    expect(engine.r.plan.segs.length).toBe(1);
    expect(useMinute.getState().kind).toBe('edge');
    let k = 1;
    while (engine.r.planStage && k < 10 * FPS) { engine.frame(k / FPS); k++; }
    expect(engine.r.planStage).toBe(0);
    // Done before the first stop's caption line, in many frames.
    expect(k / FPS).toBeLessThan(ET.seats[0]);
    expect(engine.r.slices).toBeGreaterThan(5);
    expect(engine.state().kind).toBe('edge');
    // The same plan as built at once from the same inputs.
    const b = engine.r.build;
    const pure = edgePlan({ ...b, portrait: false, aspect: 1.6 });
    const o1 = mk(), o2 = mk();
    for (let t = 0; t < ET.end; t += 0.5) expect(minutePose(engine.r.plan, t, o1)).toEqual(minutePose(pure, t, o2));
  });

  it('a held seek equals playback at the same time', () => {
    const T = (ET.seats[2] + ET.outs[2]) / 2;
    useMinute.getState().start('edge');
    run(0, 3);
    engine.frame(T);
    const played = poses[poses.length - 1];
    const playedCaption = useMinute.getState().caption;
    useMinute.getState().stop();
    run(T + 1 / FPS, T + 3);
    makeEngine();
    useMinute.getState().start('edge');
    engine.seek(T);
    engine.frame(200);
    engine.frame(201);
    const held = poses[poses.length - 1];
    for (let k = 0; k < 6; k++) expect(held[k]).toBeCloseTo(played[k], 6);
    expect(useMinute.getState().caption).toEqual(playedCaption);
    expect(engine.state().labels.subject).toBe(eStops[2].i);
  });

  const SHOTS = [['the opening', 1], ...ET.seats.map((t, k) => [`stop ${k + 1}`, t + 1]), ['the look back', ET.lookSeat + 2], ['the flight home', ET.pull0 + 1]];
  for (const [name, T] of SHOTS) {
    it(`Escape in ${name} glides home with no cut and leaves everything at rest`, () => {
      useMinute.getState().start('edge');
      const c = run(0, T);
      const before = poses[poses.length - 1];
      useMinute.getState().stop();
      engine.frame(c + 1 / FPS);
      const after = poses[poses.length - 1];
      expect(d3(before, after)).toBeLessThan(40);
      run(c + 2 / FPS, c + 4.5);
      atRest();
      expect(len(poses[poses.length - 1]) - 1120).toBeLessThan(1);
      expect(sceneRefs.storyLabels).toBe(null);
      expect(engine.r.mode).toBe('idle');
    });
  }

  it('Space goes to the next stop, the camera blending there without a cut; past the last act it ends', () => {
    useMinute.getState().start('edge');
    let c = run(0, ET.seats[0] + 1);
    const p0 = poses[poses.length - 1];
    useMinute.getState().next();
    engine.frame(c + 1 / FPS);
    expect(engine.r.lastT).toBeCloseTo(ET.legs[1], 6);
    expect(d3(p0, poses[poses.length - 1])).toBeLessThan(10);
    c = run(c + 2 / FPS, c + 6);
    expect(engine.state().labels.subject).toBe(eStops[1].i);
    const wall = engine.r.t0 + ET.pull0 + 0.5;
    run(c + 1 / FPS, wall);
    useMinute.getState().next();
    run(wall + 1 / FPS, wall + 3);
    atRest();
  });

  const TAKEOVERS = [
    ['a story chip', () => useStore.getState().setStoryActive('killers'), () => useStore.setState({ storyActive: null, storyCaption: '', storyStep: 0 })],
    ['the tour', () => useStore.getState().startTimeMachine(true), () => { useStore.getState().stopTimeMachine(); useStore.setState({ _tmSnapshot: null, tmPhase: 'idle' }); }],
  ];
  for (const [name, go, undo] of TAKEOVERS) {
    it(`${name} ends it at once`, () => {
      useMinute.getState().start('edge');
      run(0, ET.seats[1] + 1);
      go();
      try {
        atRest();
        expect(sceneRefs.storyLabels).toBe(null);
        expect(useMinute.getState().kind).toBe(null);
      } finally { undo(); }
    });
  }

  it('the other story cannot start over it, and it cannot start over the minute', () => {
    useMinute.getState().start('edge');
    run(0, 3);
    expect(useMinute.getState().start('minute')).toBe(false);
    expect(engine.state().kind).toBe('edge');
    useMinute.getState().stop();
    run(3 + 1 / FPS, 7);
    atRest();
    expect(useMinute.getState().start('minute')).toBe(true);
    expect(useMinute.getState().start('edge')).toBe(false);
    run(7 + 1 / FPS, 8);
    expect(engine.state().kind).toBe('minute');
    expect(engine.state().pre).toBe(MINUTE.PRE);
  });

  it('reduced motion: held frames only, under dips, and the end at rest', () => {
    makeEngine({ reduced: true });
    useMinute.getState().start('edge');
    let maxDip = 0;
    const n = Math.round(EEND1 * FPS);
    for (let k = 0; k <= n; k++) { engine.frame(k / FPS); maxDip = Math.max(maxDip, sceneRefs.filmDip ? sceneRefs.filmDip.a : 0); }
    const seq = [];
    for (const p of poses) { const k = p.join(','); if (seq[seq.length - 1] !== k) seq.push(k); }
    expect(seq.length).toBe(eStops.length + 3);
    expect(seq[0]).toBe(seq[seq.length - 1]);
    atRest();
  });

  it('reduced motion with the spheres drifted: each held stop rides its sphere, framed as planned', () => {
    makeEngine({ reduced: true });
    const cat = st0.catPos;
    const saved = useStore.getState().curPos;
    // A drift as large as the idle drift gets (about 19.7 units), different per sphere.
    const cur = cat.map((p, i) => [p[0] + 14 * Math.sin(i * 1.7), p[1] + 9 * Math.cos(i * 0.9), p[2] - 11 * Math.sin(i * 0.4)]);
    useStore.setState({ curPos: cur });
    try {
      useMinute.getState().start('edge');
      let c = 0;
      for (let k = 0; k < eStops.length; k++) {
        const t = (ET.seats[k] + ET.outs[k]) / 2;
        c = run(c, t);
        const p = poses[poses.length - 1];
        const planned = heldPose(engine.r.plan, t, mk());
        const i = eStops[k].i;
        // The camera to the sphere as planned: same distance, same direction,
        // so the stop is in frame at its planned size.
        for (let q = 0; q < 3; q++) {
          expect(cur[i][q] - p[q]).toBeCloseTo(cat[i][q] - planned.pos[q], 6);
          expect(p[3 + q] - p[q]).toBeCloseTo(planned.target[q] - planned.pos[q], 6);
        }
        c += 1 / FPS;
      }
      // The look back and home are not on a stop: no drift added.
      run(c, ET.lookSeat + 1);
      const lp = poses[poses.length - 1];
      const planned = heldPose(engine.r.plan, ET.lookSeat + 1, mk());
      for (let q = 0; q < 3; q++) expect(lp[q]).toBeCloseTo(planned.pos[q], 6);
    } finally {
      useStore.setState({ curPos: saved });
    }
  });

  it('reduced motion with the plan only partly built still dips at the first cut', () => {
    // A slices' clock that moves 5 ms per reading: each slice does one step,
    // so the plan stays only as far ahead as the clock needs.
    let ms = 0;
    makeEngine({ reduced: true, now: () => (ms += 5) });
    useMinute.getState().start('edge');
    engine.frame(0);
    expect(engine.r.plan.readyUntil).toBeLessThan(Infinity);
    expect(engine.r.plan.dips).toEqual([...ET.seats, ET.lookSeat, ET.pull1]);
    const c = run(1 / FPS, ET.seats[0]);
    expect(c).toBeCloseTo(ET.seats[0], 9);
    expect(engine.r.planStage).toBe(1);
    expect(engine.r.plan.readyUntil).toBeLessThan(Infinity);
    expect(sceneRefs.filmDip.a).toBeGreaterThan(0.99);
  });

  it('the frame turning portrait mid-story rebuilds the plan for it and the camera blends, no cut', () => {
    let sh = { portrait: false, aspect: 1.6 };
    makeEngine({ shape: () => sh });
    useMinute.getState().start('edge');
    const c = run(0, ET.seats[1] + 2);
    const before = poses[poses.length - 1];
    sh = { portrait: true, aspect: 390 / 844 };
    engine.frame(c + 1 / FPS);
    expect(engine.state().rebuilds).toBe(1);
    expect(d3(before, poses[poses.length - 1])).toBeLessThan(10);
    let prev = poses[poses.length - 1];
    for (let k = 2; k < 2 * FPS; k++) {
      engine.frame(c + k / FPS);
      const p = poses[poses.length - 1];
      expect(d3(prev, p)).toBeLessThan(15);
      prev = p;
    }
    run(c + 2, ET.end + 2);
    atRest();
  });

  it('a close seat nearer than the controls allow: the nearest distance is lowered while it plays and put back at rest', () => {
    const target = { x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; } };
    sceneRefs.controls = { target, autoRotate: false, autoRotateSpeed: 0, minDistance: 50 };
    sceneRefs.camera = { position: { x: 0, y: 0, z: 1120 }, lookAt() {} };
    useMinute.getState().start('edge');
    run(0, ET.seats[3] + 1);
    expect(sceneRefs.controls.minDistance).toBeLessThanOrEqual(1);
    useMinute.getState().stop();
    run(ET.seats[3] + 1 + 1 / FPS, ET.seats[3] + 6);
    expect(sceneRefs.controls.minDistance).toBe(50);
    sceneRefs.controls = null;
    sceneRefs.camera = null;
  });

  it('"One minute" keeps the controls\' nearest distance, its release included', () => {
    const target = { x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; } };
    sceneRefs.controls = { target, autoRotate: false, autoRotateSpeed: 0, minDistance: 50 };
    sceneRefs.camera = { position: { x: 0, y: 0, z: 1120 }, lookAt() {} };
    useMinute.getState().start('minute');
    let seen = Infinity;
    const n = Math.round((MINUTE.END + 3) * FPS);
    for (let k = 0; k <= n; k++) { engine.frame(k / FPS); seen = Math.min(seen, sceneRefs.controls.minDistance); }
    expect(seen).toBe(50);
    sceneRefs.controls = null;
    sceneRefs.camera = null;
  });

  it('unmount mid-story: the nearest distance back, the story settled', () => {
    const target = { x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; } };
    sceneRefs.controls = { target, autoRotate: false, autoRotateSpeed: 0, minDistance: 50 };
    sceneRefs.camera = { position: { x: 0, y: 0, z: 1120 }, lookAt() {} };
    useMinute.getState().start('edge');
    run(0, ET.seats[0] + 1);
    expect(sceneRefs.controls.minDistance).toBeLessThanOrEqual(1);
    engine.unmount();
    expect(sceneRefs.controls.minDistance).toBe(50);
    expect(sceneRefs.story.on).toBe(false);
    expect(useMinute.getState().active).toBe(false);
    // The component's cleanup calls it (read from the source).
    const src = readFileSync(new URL('../src/components/MinuteStory.jsx', import.meta.url), 'utf8');
    const cleanup = src.slice(src.indexOf('return () => {\n      unsubHover();'));
    expect(cleanup.slice(0, cleanup.indexOf('};'))).toMatch(/eng\.unmount\(\)/);
    sceneRefs.controls = null;
    sceneRefs.camera = null;
  });

  it('the seat memo keeps the two stories apart by the size drawn in the holds', () => {
    const fm = minuteField(diseases, st0.catPos, MINUTE_CAM.DRIFT);
    const fe = minuteField(diseases, st0.catPos, MINUTE_CAM.DRIFT, 'papers');
    expect(fm.drawn).toBe('deaths');
    expect(fe.drawn).toBe('papers');
    const i = eStops[1].i;
    expect(seatSearch(fm, i, false, 1120).drawn).toBe('deaths');
    expect(seatSearch(fe, i, false, 1120).drawn).toBe('papers');
    const src = readFileSync(new URL('../src/components/MinuteStory.jsx', import.meta.url), 'utf8');
    expect(src).toMatch(/const seatKey = \(a, idx\) => `\$\{idx\}\|\$\{a\.drawn/);
  });

  it('Space in the opening lands on the flight to stop 1', () => {
    useMinute.getState().start('edge');
    run(0, 1);
    useMinute.getState().next();
    engine.frame(1 + 1 / FPS);
    expect(engine.state().t).toBeCloseTo(ET.open1, 1);
  });
});

