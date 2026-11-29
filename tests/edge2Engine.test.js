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
import { screenBox } from '../src/utils/filmCamera';
import { barHeight } from '../src/utils/cineHud';
import { INTRO } from '../src/utils/edgeStory2';
import { edgeStops, edgeTimeline } from '../src/utils/edgeStory';
import { EDGE2, CINE_REST, edge2Timeline, edge2Cine, edge2Data, waveHandoffStep } from '../src/utils/edgeStory2';
import { computeLagFactors, sphereEase } from '../src/components/DiseaseNodes';
import { liveWave, waveShares } from '../src/utils/cineMap';
import { tanHalfFovOf } from '../src/components/NodeLabels';

const FPS = 60;
const st0 = useStore.getState();
const diseases = st0.diseases;
const stops = edgeStops(diseases);
const { T } = edge2Timeline(diseases, stops);
const data = edge2Data(diseases, stops, T);
const V1 = edgeTimeline(diseases, stops).T;
const mk = () => ({ pos: [0, 0, 0], target: [0, 0, 0] });
const DEG = Math.PI / 180;
const N = diseases.length;
const lag = computeLagFactors(diseases);
const shares = waveShares(st0.catPos);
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

  it('the glide home: the story clock runs on with the release, so the streaks move while they fade', () => {
    useMinute.getState().start('edge2');
    let c = run(0, (T.legs[1] + T.seats[1]) / 2);
    const t0 = sceneRefs.cine.t;
    useMinute.getState().stop();
    c += 1 / FPS; engine.frame(c);
    const c0 = engine.r.rel.c0;
    let frames = 0;
    while (engine.r.mode === 'release' && sceneRefs.cine.on && frames < 20 * FPS) {
      expect(sceneRefs.cine.t).toBeCloseTo(t0 + (c - c0), 9);
      c += 1 / FPS; engine.frame(c); frames++;
    }
    expect(frames).toBeGreaterThan(10);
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
          // Within 1e-3: the fake clock's last eased frame lands a hair short of the release's end.
          if (Math.abs(w - goal) < 1e-3) reached = true;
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

  // The spheres' papers to deaths progress as DiseaseNodes draws it, one
  // call a frame: its morph drift (morphTargetOf and the 0.06 step), the live
  // wave and the hand-off after a claim (sphereEase, waveHandoffStep).
  // `handoff` false: the drawing before the hand-off, to show a jump is seen.
  function drawer(handoff = true) {
    const h = { live: false, k: 0 };
    const hold = new Float64Array(N);
    const e = new Float64Array(N);
    let morph = 0;
    return () => {
      const fx = sceneRefs.fx, s = useStore.getState();
      const target = fx.morphOverride != null ? fx.morphOverride
        : s.storyView === 'deaths' ? 1 : s.storyView === 'papers' ? 0 : s.sizeMode === 'mortality' ? 1 : 0;
      morph += (target - morph) * (fx.morphOverride != null ? 1 : 0.06);
      const mT = fx.morphOverride ?? morph;
      const wave = liveWave(sceneRefs.cine);
      const w = handoff ? waveHandoffStep(h, wave, sceneRefs.cine.on, 1 / FPS) : 0;
      for (let i = 0; i < N; i++) {
        e[i] = sphereEase(mT, lag[i], wave, shares[i], hold[i], w);
        if (wave >= 0) hold[i] = e[i];
      }
      return e;
    };
  }
  // The largest change of any sphere's progress from one frame to the next.
  function stepOf(prev, cur) {
    let m = 0;
    for (let i = 0; i < N; i++) m = Math.max(m, Math.abs(cur[i] - prev[i]));
    return m;
  }
  // The largest per-frame step of the spheres over frames c0..c1 of the
  // clock, `at(c)` called before each frame (a press, a claim).
  function sizeSteps(draw, c0, c1, at) {
    let prev = null, worst = 0;
    const n = Math.round((c1 - c0) * FPS);
    for (let k = 0; k <= n; k++) {
      const c = c0 + k / FPS;
      if (at) at(c);
      engine.frame(c);
      const e = Float64Array.from(draw());
      if (prev) worst = Math.max(worst, stepOf(prev, e));
      prev = e;
    }
    return worst;
  }
  // The largest per-frame step of an unbroken play over the same stretch.
  function playSteps(c0, c1) {
    const draw = drawer();
    useMinute.getState().start('edge2');
    run(0, c0 - 1 / FPS);
    const w = sizeSteps(draw, c0, c1);
    useMinute.getState().stop();
    engine.claim();
    settleMinute();
    makeEngine();
    return w;
  }

  it('a claim during the size wave: the sizes go on from what was on screen, no one-frame jump', () => {
    const tc = (T.morph0 + T.morph1) / 2;
    const steady = playSteps(tc - 0.5, tc + 0.5);
    for (const handoff of [false, true]) {
      const draw = drawer(handoff);
      useMinute.getState().start('edge2');
      run(0, tc - 0.5 - 1 / FPS);
      let claimed = false;
      const worst = sizeSteps(draw, tc - 0.5, tc + 1.2, (c) => {
        if (!claimed && c >= tc) { claimed = true; engine.claim(); cineAtRest(); }
      });
      expect(claimed).toBe(true);
      if (handoff) expect(worst).toBeLessThan(Math.max(0.08, steady * 1.5));
      // Without the hand-off the same claim jumps: the check can see it.
      else expect(worst).toBeGreaterThan(0.3);
      engine.claim();
      settleMinute();
      makeEngine();
    }
  });

  it('Space during the size wave: the front and the sizes blend into the next act, no one-frame jump', () => {
    const tc = (T.morph0 + T.morph1) / 2;
    const steady = playSteps(T.pull0 - 0.2, T.pull0 + 2);
    const draw = drawer();
    useMinute.getState().start('edge2');
    run(0, tc - 0.3 - 1 / FPS);
    let pressed = false, prevWave = null, worstWave = 0;
    const worst = sizeSteps(draw, tc - 0.3, tc + 2.5, (c) => {
      if (!pressed && c >= tc) { pressed = true; useMinute.getState().next(); }
      const w = sceneRefs.cine.wave;
      if (prevWave != null && prevWave >= 0 && w >= 0) worstWave = Math.max(worstWave, Math.abs(w - prevWave));
      prevWave = w;
    });
    expect(pressed).toBe(true);
    // The jump landed on the flight home (the next act).
    expect(engine.state().t).toBeGreaterThan(T.pull0);
    expect(worstWave).toBeLessThan(0.05);
    // The front runs out what is left of it in the 0.6 s before the flight
    // home's sizes go back, faster than in a play, so a sphere's step may be
    // twice an unbroken play's; never the one-frame jump (1 before the blend).
    expect(worst).toBeLessThan(Math.max(0.25, steady * 2.5));
  });

  // The bank of the drawn camera: the angle between its up and the up of the
  // same camera aimed along its own view with no bank.
  function bankOf(c) {
    const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(c.quaternion);
    const t = c.position.clone().add(fwd);
    return upOf(c).angleTo(unbankedUp(c, [t.x, t.y, t.z]));
  }

  it('a second press during the glide home: the bank and the wider view ease into the new run, no snap', () => {
    useMinute.getState().start('edge2');
    const fov0 = cam.fov;
    let c = run(0, (T.legs[1] + T.seats[1]) / 2);
    useMinute.getState().stop();
    c = run(c + 1 / FPS, c + 0.3);
    expect(engine.r.mode).toBe('release');
    const fovGlide = cam.fov, bankGlide = bankOf(cam);
    expect(fovGlide - fov0).toBeGreaterThan(1);
    expect(bankGlide).toBeGreaterThan(1 * DEG);
    expect(useMinute.getState().start('edge2')).toBe(true);
    c += 1 / FPS;
    engine.frame(c);
    expect(engine.r.mode).toBe('run');
    // The first frame of the new run: within a frame's step of the glide.
    expect(Math.abs(cam.fov - fovGlide)).toBeLessThan(0.2);
    expect(Math.abs(bankOf(cam) - bankGlide)).toBeLessThan(0.2 * DEG);
    // And every frame after it moves by small steps (the launch's own rise
    // of the wider view, at its steepest, is about 0.71 degrees a frame).
    let pf = cam.fov, pb = bankOf(cam);
    for (let k = 1; k <= 1.5 * FPS; k++) {
      engine.frame(c + k / FPS);
      expect(Math.abs(cam.fov - pf)).toBeLessThan(0.75);
      expect(Math.abs(bankOf(cam) - pb)).toBeLessThan(0.5 * DEG);
      pf = cam.fov; pb = bankOf(cam);
    }
  });

  // The exits the tests above do not pin: each ends at rest, the camera's
  // field of view and bank as they were.
  function playToIdle(c) {
    for (let k = 0; k < 30 * FPS && (engine.r.mode !== 'idle' || useMinute.getState().active); k++) { c += 1 / FPS; engine.frame(c); }
    return c;
  }
  function exitAtRest(fov0) {
    expect(engine.r.mode).toBe('idle');
    expect(useMinute.getState().active).toBe(false);
    cineAtRest();
    expect(cam.fov).toBe(fov0);
    // The angle's own rounding near 0 is about 1.5e-8.
    expect(bankOf(cam)).toBeLessThan(1e-6);
  }

  it('a hand on the camera in mid flight: the channels ease out, then all at rest', () => {
    useMinute.getState().start('edge2');
    const fov0 = cam.fov;
    let c = run(0, (T.legs[2] + T.seats[2]) / 2);
    expect(sceneRefs.cine.roll).not.toBe(0);
    sceneRefs.handover.cancelled = true;
    c += 1 / FPS; engine.frame(c);
    expect(engine.r.mode).toBe('hand');
    expect(sceneRefs.cine.on).toBe(true);
    c = playToIdle(c);
    exitAtRest(fov0);
  });

  it('Space past the last act: the glide home, then all at rest', () => {
    useMinute.getState().start('edge2');
    const fov0 = cam.fov;
    let c = run(0, T.pull0 + 0.4);
    expect(sceneRefs.cine.fovAdd).toBeGreaterThan(0);
    useMinute.getState().next();
    c += 1 / FPS; engine.frame(c);
    expect(engine.r.mode).toBe('release');
    c = playToIdle(c);
    exitAtRest(fov0);
  });

  it('a restart during the glide home, played to its end: all at rest', () => {
    useMinute.getState().start('edge2');
    const fov0 = cam.fov;
    let c = run(0, (T.legs[1] + T.seats[1]) / 2);
    useMinute.getState().stop();
    c = run(c + 1 / FPS, c + 0.3);
    expect(engine.r.mode).toBe('release');
    useMinute.getState().start('edge2');
    const c0 = c + 1 / FPS;
    for (let k = 0; k <= (T.end + 1) * FPS; k++) {
      engine.frame(c0 + k / FPS);
      if (!useMinute.getState().active) { c = c0 + k / FPS; break; }
    }
    c = playToIdle(c);
    exitAtRest(fov0);
  });

  it('the names read the drawn field of view: exactly the old 60 degree value at rest, the wider view while v2 widens it', () => {
    expect(tanHalfFovOf(cam)).toBe(Math.tan(Math.PI / 6));
    expect(tanHalfFovOf(null)).toBe(Math.tan(Math.PI / 6));
    useMinute.getState().start('edge2');
    run(0, (T.open1 + T.seats[0]) / 2);
    expect(cam.fov).toBeGreaterThan(61);
    expect(tanHalfFovOf(cam)).toBeCloseTo(Math.tan((cam.fov * Math.PI) / 360), 12);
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

  it('v2\'s look back turns 32 degrees and ends up to 18 percent closer (as far as the frame allows), and flies home from where it ends', () => {
    const b = builtOf('edge2');
    expect(b.lookTurnDeg).toBe(EDGE2.LOOK_TURN_DEG);
    expect(b.lookPush).toBe(EDGE2.LOOK_PUSH);
    const plan = edgePlan({ ...b, portrait: false, aspect: 1.6 });
    const push = plan.segs.find((x) => x.kind === 'wide').lookPush;
    expect(push).toBeGreaterThan(0.05);
    expect(push).toBeLessThanOrEqual(EDGE2.LOOK_PUSH);
    expect(plan.look.push).toBe(push);
    const p0 = minutePose(plan, T.lookSeat, mk()).pos;
    const p1 = minutePose(plan, T.pull0 - 1e-9, mk()).pos;
    let turn = (azOf(p0) - azOf(p1)) / DEG;
    turn = ((turn % 360) + 540) % 360 - 180;
    expect(Math.abs(Math.abs(turn) - EDGE2.LOOK_TURN_DEG)).toBeLessThan(0.5);
    expect(Math.abs(Math.hypot(...p1) / Math.hypot(...p0) - (1 - push))).toBeLessThan(0.01);
    // Eased in and out: half the push by the middle of the hold, none at
    // either end's first instant.
    const mid = minutePose(plan, (T.lookSeat + T.pull0) / 2, mk()).pos;
    expect(Math.abs(Math.hypot(...mid) / Math.hypot(...p0) - (1 - push / 2))).toBeLessThan(0.01);
    // Continuous into the flight home, in place and in speed.
    const e = 1e-4;
    const a = minutePose(plan, T.pull0 - e, mk()), c = minutePose(plan, T.pull0 + e, mk());
    expect(d3(a.pos, c.pos)).toBeLessThan(Math.hypot(...p0) * 1e-3);
    expect(d3(a.target, c.target)).toBeLessThan(Math.hypot(...p0) * 1e-3);
  });

  // The look back's push in never overfills the frame: over its hold every
  // sphere (at its largest size, papers or deaths) inside the frame's sides,
  // above the caption band and under the top bar, for both kinds and the
  // frames the check script plays, portrait ones first.
  for (const [kind, turn] of [['edge2', EDGE2.LOOK_TURN_DEG], ['intro', INTRO.LOOK_TURN_DEG]]) {
    it(`${kind}: the look back's push in keeps every sphere inside the frame and above the caption (390 by 844, 768 by 1024, 1024 by 1366, 1440 by 900)`, () => {
      const b = builtOf(kind);
      expect(b.lookTurnDeg).toBe(turn);
      for (const [w, h] of [[390, 844], [768, 1024], [1024, 1366], [1440, 900]]) {
        const fr = { width: w, height: h, mob: w < 700 };
        const plan = edgePlan({ ...b, portrait: h > w, aspect: w / h, frame: fr });
        const look = plan.segs.find((x) => x.kind === 'wide');
        expect(look.lookPush).toBeGreaterThan(0);
        expect(look.lookPush).toBeLessThanOrEqual(0.18);
        const band = plan.look.band, A = w / h;
        const top = 0.5 - barHeight(h, fr.mob) / h, bottom = -0.5 + band.bottom;
        let worstX = 0, worstLow = Infinity;
        // Not the fit's own sample times: 37 of them, between its 16.
        for (let j = 0; j <= 37; j++) {
          const t = look.t0 + (j / 37) * (look.t1 - look.t0 - 1e-9);
          const p = minutePose(plan, t, mk());
          for (const sp of b.field.spheres) {
            const bx = screenBox(p.pos, p.target, sp.pos, sp.r, A).box;
            expect(bx).not.toBe(null);
            worstX = Math.max(worstX, -bx.x[0], bx.x[1]);
            worstLow = Math.min(worstLow, bx.y[0]);
            expect(bx.x[0]).toBeGreaterThanOrEqual(-A / 2 - 1e-9);
            expect(bx.x[1]).toBeLessThanOrEqual(A / 2 + 1e-9);
            expect(bx.y[0]).toBeGreaterThanOrEqual(bottom - 1e-9);
            expect(bx.y[1]).toBeLessThanOrEqual(top + 1e-9);
          }
        }
      }
    });
  }
});
