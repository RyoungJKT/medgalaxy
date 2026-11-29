// "Fly to the edge v2" on the story engine, driven on a fake clock as the
// minute's and version 1's engine tests are (tests/minuteEngine.test.js):
// its channels from begin to every exit, reduced motion, version 1 left as it
// was, and the camera's own moves (the push in, the bank, the wider view).
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as THREE from 'three';
import useStore from '../src/store';
import { useMinute } from '../src/minuteStore';
import { sceneRefs } from '../src/sceneRefs';
import { createMinuteEngine, settleMinute, minutePose, followDrift, edgePlan, EDGE_CAM } from '../src/components/MinuteStory';
import { edgeStops, edgeTimeline } from '../src/utils/edgeStory';
import { EDGE2, CINE_REST, edge2Timeline, edge2Cine, edge2Data } from '../src/utils/edgeStory2';

const FPS = 60;
const st0 = useStore.getState();
const diseases = st0.diseases;
const stops = edgeStops(diseases);
const { T } = edge2Timeline(diseases, stops);
const data = edge2Data(diseases, stops, T);
const V1 = edgeTimeline(diseases, stops).T;
const mk = () => ({ pos: [0, 0, 0], target: [0, 0, 0] });
const DEG = Math.PI / 180;
const d3 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

let poses;
let engine;
let cam;

function makeEngine(extra = {}) {
  engine = createMinuteEngine({ camDist: 1120, reduced: false, low: false, shape: () => ({ portrait: false, aspect: 1.6 }), ...extra });
  sceneRefs.minuteEnd = (why) => engine.claim(why);
  return engine;
}
function run(c0, c1) {
  const n = Math.round((c1 - c0) * FPS);
  for (let k = 0; k <= n; k++) engine.frame(c0 + k / FPS);
  return c0 + n / FPS;
}
function cineAtRest() {
  expect({ ...sceneRefs.cine }).toEqual({ ...CINE_REST });
  expect(sceneRefs.cineData).toBe(null);
}
// The camera's world up, and the up of the same camera aimed with no bank.
const upOf = (c) => new THREE.Vector3(0, 1, 0).applyQuaternion(c.quaternion);
function unbankedUp(c, target) {
  const k = c.clone();
  k.up.copy(c.up);
  k.lookAt(target[0], target[1], target[2]);
  return upOf(k);
}

beforeEach(() => {
  poses = [];
  cam = new THREE.PerspectiveCamera(60, 1.6, 1, 1e5);
  cam.position.set(0, 0, 1120);
  sceneRefs.camera = cam;
  sceneRefs.controls = null;
  sceneRefs.cameraPose = (px, py, pz, tx, ty, tz) => {
    poses.push([px, py, pz, tx, ty, tz]);
    cam.position.set(px, py, pz);
    cam.lookAt(tx, ty, tz);
  };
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
  sceneRefs.camera = null;
});

describe('Fly to the edge v2: the engine', () => {
  it('a whole play: the channels on while it runs, at rest at the end, the camera as it was', () => {
    expect(useMinute.getState().start('edge2')).toBe(true);
    expect(useMinute.getState().kind).toBe('edge2');
    const fov0 = cam.fov;
    const up0 = cam.up.clone();
    let off = 0, sawFov = 0, sawRoll = 0, k = 0;
    const n = Math.round((T.end + 1) * FPS);
    for (; k <= n; k++) {
      const t = k / FPS;
      engine.frame(t);
      if (!useMinute.getState().active) break;
      if (!sceneRefs.cine.on) off++;
      sawFov = Math.max(sawFov, cam.fov - fov0);
      sawRoll = Math.max(sawRoll, Math.abs(sceneRefs.cine.roll));
      expect(cam.up.equals(up0)).toBe(true);
    }
    expect(off).toBe(0);
    expect(Math.abs(k / FPS - T.end)).toBeLessThan(0.05);
    expect(sawFov).toBeGreaterThan(EDGE2.FOV_LEG * 0.9);
    expect(sawRoll).toBeGreaterThan(EDGE2.ROLL_DEG * (Math.PI / 180) * 0.9);
    cineAtRest();
    expect(useMinute.getState().active).toBe(false);
    expect(cam.fov).toBe(fov0);
    expect(cam.up.equals(up0)).toBe(true);
    const p = poses[poses.length - 1];
    expect(upOf(cam).distanceTo(unbankedUp(cam, [p[3], p[4], p[5]]))).toBeLessThan(1e-9);
  });

  it('the state carries its kind, its times, its stops and the channels', () => {
    useMinute.getState().start('edge2');
    run(0, 1);
    engine.frame((T.legs[1] + T.seats[1]) / 2);
    const s = engine.state();
    expect(s.kind).toBe('edge2');
    expect(s.times).toEqual(JSON.parse(JSON.stringify(T)));
    expect(s.end).toBe(T.end);
    expect(s.stops).toEqual(stops);
    expect(s.cine).toEqual({ ...sceneRefs.cine });
    expect(s.cine).not.toBe(sceneRefs.cine);
    expect(s.cine.on).toBe(true);
    expect(sceneRefs.cineData.stops.map((x) => x.i)).toEqual(stops.map((x) => x.i));
  });

  it('a stop in the middle of the second leg: the glide home, then all at rest', () => {
    useMinute.getState().start('edge2');
    const fov0 = cam.fov;
    const tStop = (T.legs[1] + T.seats[1]) / 2;
    let c = run(0, tStop);
    expect(sceneRefs.cine.warp).toBeGreaterThan(0);
    expect(cam.fov).toBeGreaterThan(fov0);
    useMinute.getState().stop();
    let k = 0;
    const roll0 = Math.abs(sceneRefs.cine.roll);
    let prevRoll = Infinity;
    while (engine.r.mode !== 'idle' && k < 20 * FPS) {
      c += 1 / FPS;
      engine.frame(c);
      if (sceneRefs.cine.on) {
        // The bank eases out with the grade, never more than it was.
        expect(Math.abs(sceneRefs.cine.roll)).toBeLessThanOrEqual(Math.min(prevRoll, roll0) + 1e-9);
        prevRoll = Math.abs(sceneRefs.cine.roll);
      }
      k++;
    }
    expect(engine.r.mode).toBe('idle');
    cineAtRest();
    expect(cam.fov).toBe(fov0);
    expect(useMinute.getState().active).toBe(false);
  });

  for (const [view, goal] of [['papers', 0], ['deaths', 1]]) {
    it(`a stop during the size wave, the ${view} view: the front eases to ${goal} on every frame and gets there before the settle`, () => {
      useStore.setState({ storyView: view });
      try {
        useMinute.getState().start('edge2');
        let c = run(0, (T.morph0 + T.morph1) / 2);
        const w0 = sceneRefs.cine.wave;
        expect(w0).toBeGreaterThan(0);
        expect(w0).toBeLessThan(1);
        useMinute.getState().stop();
        let prev = w0, frames = 0, reached = false;
        for (let k = 0; k < 20 * FPS && engine.r.mode !== 'idle'; k++) {
          c += 1 / FPS; engine.frame(c);
          if (!sceneRefs.cine.on) break;
          const w = sceneRefs.cine.wave;
          frames++;
          expect(w).toBeGreaterThanOrEqual(0);
          expect(w).toBeLessThanOrEqual(1);
          // Never away from its goal.
          if (goal === 0) expect(w).toBeLessThanOrEqual(prev + 1e-12);
          else expect(w).toBeGreaterThanOrEqual(prev - 1e-12);
          if (Math.abs(w - goal) < 1e-6) reached = true;
          prev = w;
        }
        expect(frames).toBeGreaterThan(1);
        expect(reached).toBe(true);
        for (let k = 0; k < 20 * FPS && engine.r.mode !== 'idle'; k++) { c += 1 / FPS; engine.frame(c); }
        cineAtRest();
      } finally {
        useStore.setState({ storyView: null });
      }
    });
  }

  it('a claim in mid flight: at rest on that very call', () => {
    useMinute.getState().start('edge2');
    const fov0 = cam.fov;
    run(0, (T.legs[2] + T.seats[2]) / 2);
    expect(sceneRefs.cine.on).toBe(true);
    expect(sceneRefs.cine.roll).not.toBe(0);
    engine.claim();
    cineAtRest();
    expect(cam.fov).toBe(fov0);
    const p = poses[poses.length - 1];
    expect(upOf(cam).distanceTo(unbankedUp(cam, [p[3], p[4], p[5]]))).toBeLessThan(1e-9);
  });

  it('unmount in mid flight: at rest', () => {
    useMinute.getState().start('edge2');
    run(0, (T.open1 + T.seats[0]) / 2);
    expect(sceneRefs.cine.on).toBe(true);
    engine.unmount();
    cineAtRest();
    expect(cam.fov).toBe(60);
  });

  it('reduced motion: no streaks, bank, wider view or push in on any frame of a whole play', () => {
    makeEngine({ reduced: true });
    useMinute.getState().start('edge2');
    const n = Math.round((T.end + 1) * FPS);
    for (let k = 0; k <= n && (k === 0 || useMinute.getState().active); k++) {
      engine.frame(k / FPS);
      const c = sceneRefs.cine;
      expect(c.warp).toBe(0); expect(c.roll).toBe(0); expect(c.fovAdd).toBe(0); expect(c.push).toBe(0);
      expect(cam.fov).toBe(60);
    }
    cineAtRest();
  });

  it('version 1 is untouched: it never sets the channels on, and its times are its own', () => {
    useMinute.getState().start('edge');
    const n = Math.round((V1.end + 1) * FPS);
    let k = 0;
    for (; k <= n; k++) {
      engine.frame(k / FPS);
      expect(sceneRefs.cine.on).toBe(false);
      expect(cam.fov).toBe(60);
      if (k === 3 * FPS) {
        const s = engine.state();
        expect(s.kind).toBe('edge');
        expect(s.times).toEqual(JSON.parse(JSON.stringify(V1)));
        expect(s.cine).toEqual({ ...CINE_REST });
      }
      if (!useMinute.getState().active) break;
    }
    cineAtRest();
    // Its look back frames under no clock, as before.
    expect(engine.r.build.clock).toBeUndefined();
  });

  it('the push in: closer to the target by PUSH_FRAC * push of the distance in a close hold, the plan\'s pose at each seat and from PUSH_OUT after', () => {
    useMinute.getState().start('edge2');
    run(0, 0.5);
    // Plays to the end of the plan's slices before sampling.
    while (engine.r.planStage) engine.frame(0.5);
    const st = useStore.getState();
    const o = {};
    const check = (t) => {
      engine.frame(t);
      const p = poses[poses.length - 1];
      const plan = followDrift(engine.r.plan, t, minutePose(engine.r.plan, t, mk()), st.curPos, st.catPos);
      const push = edge2Cine(t, o, T, data, false).push;
      const dPlan = d3(plan.pos, plan.target);
      const dWritten = d3([p[0], p[1], p[2]], [p[3], p[4], p[5]]);
      expect(dPlan - dWritten).toBeCloseTo(EDGE2.PUSH_FRAC * push * dPlan, 6);
      for (let q = 0; q < 3; q++) expect(p[3 + q]).toBeCloseTo(plan.target[q], 6);
      return push;
    };
    const seen = [];
    for (let k = 0; k < stops.length; k++) {
      // Seat instant: the plan's own pose.
      expect(check(T.seats[k])).toBe(0);
      const p = poses[poses.length - 1];
      const plan = followDrift(engine.r.plan, T.seats[k], minutePose(engine.r.plan, T.seats[k], mk()), st.curPos, st.catPos);
      for (let q = 0; q < 3; q++) expect(p[q]).toBeCloseTo(plan.pos[q], 6);
      for (let j = 1; j <= 8; j++) seen.push(check(T.seats[k] + (j / 8) * (T.outs[k] - T.seats[k])));
      check(T.outs[k] + 0.25);
      expect(check(T.outs[k] + EDGE2.PUSH_OUT)).toBe(0);
      expect(check(T.outs[k] + EDGE2.PUSH_OUT + 0.3)).toBe(0);
    }
    expect(Math.max(...seen)).toBeCloseTo(1, 6);
  });

  it('the bank turns the camera about its view axis only, and never touches its up vector', () => {
    useMinute.getState().start('edge2');
    run(0, 0.5);
    while (engine.r.planStage) engine.frame(0.5);
    const up0 = cam.up.clone();
    for (const t of [(T.open1 + T.seats[0]) / 2, (T.legs[1] + T.seats[1]) / 2, (T.look0 + T.lookSeat) / 2]) {
      engine.frame(t);
      const p = poses[poses.length - 1];
      const roll = sceneRefs.cine.roll;
      expect(roll).not.toBe(0);
      // The view axis is the aim's.
      const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion);
      const want = new THREE.Vector3(p[3] - p[0], p[4] - p[1], p[5] - p[2]).normalize();
      expect(fwd.distanceTo(want)).toBeLessThan(1e-9);
      // Turned from the unbanked up by the bank.
      const a = upOf(cam).angleTo(unbankedUp(cam, [p[3], p[4], p[5]]));
      expect(a).toBeCloseTo(Math.abs(roll), 6);
      expect(cam.up.equals(up0)).toBe(true);
      expect(cam.fov).toBeCloseTo(60 + sceneRefs.cine.fovAdd, 9);
    }
  });

  // The look back of v2: a wider turn and a slow push in over its hold.
  function builtOf(kind) {
    useMinute.getState().start(kind);
    run(0, 0.5);
    while (engine.r.planStage) engine.frame(0.5);
    return engine.r.build;
  }
  const azOf = (p) => Math.atan2(p[0], p[2]);

  it('version 1\'s look back keeps its own turn and no push in', () => {
    const b = builtOf('edge');
    expect(b.lookTurnDeg).toBeUndefined();
    expect(b.lookPush).toBeUndefined();
    const plan = edgePlan({ ...b, portrait: false, aspect: 1.6 });
    const look = plan.segs.find((x) => x.kind === 'wide');
    expect(look.t0).toBe(V1.lookSeat);
    expect(look.t1).toBe(V1.pull0);
    expect(look.lookPush).toBe(0);
    expect(EDGE_CAM.LOOK_TURN_DEG).toBe(8);
    expect(look.omega).toBeCloseTo((EDGE_CAM.LOOK_TURN_DEG * DEG) / (V1.pull0 - V1.lookSeat), 12);
    const d0 = Math.hypot(...minutePose(plan, V1.lookSeat, mk()).pos);
    for (let k = 0; k <= 20; k++) {
      const t = V1.lookSeat + (k / 20) * (V1.pull0 - V1.lookSeat - 1e-9);
      const p = minutePose(plan, t, mk()).pos;
      expect(look.h.push).toBe(0);
      // No push in: the distance from the map's centre moves only with the
      // hold's own fill, which version 1 keeps fixed.
      expect(Math.abs(Math.hypot(...p) / d0 - 1)).toBeLessThan(1e-9);
    }
    const p0 = minutePose(plan, V1.lookSeat, mk()).pos;
    const p1 = minutePose(plan, V1.pull0 - 1e-9, mk()).pos;
    let turn = (azOf(p0) - azOf(p1)) / DEG;
    turn = ((turn % 360) + 540) % 360 - 180;
    expect(Math.abs(Math.abs(turn) - 8)).toBeLessThan(0.05);
  });

  it('v2\'s look back turns 32 degrees and ends 18 percent closer, and flies home from where it ends', () => {
    const b = builtOf('edge2');
    expect(b.lookTurnDeg).toBe(EDGE2.LOOK_TURN_DEG);
    expect(b.lookPush).toBe(EDGE2.LOOK_PUSH);
    const plan = edgePlan({ ...b, portrait: false, aspect: 1.6 });
    const p0 = minutePose(plan, T.lookSeat, mk()).pos;
    const p1 = minutePose(plan, T.pull0 - 1e-9, mk()).pos;
    let turn = (azOf(p0) - azOf(p1)) / DEG;
    turn = ((turn % 360) + 540) % 360 - 180;
    expect(Math.abs(Math.abs(turn) - EDGE2.LOOK_TURN_DEG)).toBeLessThan(0.5);
    expect(Math.abs(Math.hypot(...p1) / Math.hypot(...p0) - (1 - EDGE2.LOOK_PUSH))).toBeLessThan(0.01);
    // Eased in and out: half the push by the middle of the hold, none at
    // either end's first instant.
    const mid = minutePose(plan, (T.lookSeat + T.pull0) / 2, mk()).pos;
    expect(Math.abs(Math.hypot(...mid) / Math.hypot(...p0) - (1 - EDGE2.LOOK_PUSH / 2))).toBeLessThan(0.01);
    // Continuous into the flight home, in place and in speed.
    const e = 1e-4;
    const a = minutePose(plan, T.pull0 - e, mk()), c = minutePose(plan, T.pull0 + e, mk());
    expect(d3(a.pos, c.pos)).toBeLessThan(Math.hypot(...p0) * 1e-3);
    expect(d3(a.target, c.target)).toBeLessThan(Math.hypot(...p0) * 1e-3);
  });
});

