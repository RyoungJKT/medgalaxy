// The opening story (kind 'intro') on the story engine, driven on a fake
// clock as v2's engine test is (tests/edge2Engine.test.js): a whole play, a
// stop during the fade up, the start's guard, the dark sheet (filmDip) that
// only the opening joins, and the layers that name the kind.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { readFileSync } from 'fs';
import * as THREE from 'three';
import useStore from '../src/store';
import { useMinute } from '../src/minuteStore';
import { sceneRefs } from '../src/sceneRefs';
import { createMinuteEngine, settleMinute } from '../src/components/MinuteStory';
import { filmHero } from '../src/utils/edgeStory';
import { pickBlocked, introFadeUp } from '../src/utils/pickGate';
import { CINE_REST, INTRO, introStops, edge2Timeline } from '../src/utils/edgeStory2';

const FPS = 60;
const diseases = useStore.getState().diseases;
const hero = filmHero(diseases);
const { T } = edge2Timeline(diseases, introStops(diseases), { intro: { hero, touch: false } });

let engine;
let cam;

function makeEngine(extra = {}) {
  engine = createMinuteEngine({ camDist: 1120, reduced: false, low: false, shape: () => ({ portrait: false, aspect: 1.6 }), ...extra });
  sceneRefs.minuteEnd = (why) => engine.claim(why);
  return engine;
}
function run(c0, c1, each) {
  const n = Math.round((c1 - c0) * FPS);
  for (let k = 0; k <= n; k++) {
    engine.frame(c0 + k / FPS);
    if (each) each(c0 + k / FPS);
  }
  return c0 + n / FPS;
}
function allAtRest() {
  expect({ ...sceneRefs.cine }).toEqual({ ...CINE_REST });
  expect(sceneRefs.cineData).toBe(null);
  expect(sceneRefs.filmDip.a).toBe(0);
}

beforeEach(() => {
  cam = new THREE.PerspectiveCamera(60, 1.6, 1, 1e5);
  cam.position.set(0, 0, 1120);
  sceneRefs.camera = cam;
  sceneRefs.controls = null;
  sceneRefs.cameraPose = (px, py, pz, tx, ty, tz) => { cam.position.set(px, py, pz); cam.lookAt(tx, ty, tz); };
  sceneRefs.handover.speed = null;
  sceneRefs.handover.cancelled = false;
  sceneRefs.filmDip.a = 0;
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

describe('the opening on the engine', () => {
  it('a whole play: on, the hero in the play data, the fade up on the dark sheet, all at rest at its end', () => {
    expect(useMinute.getState().start('intro')).toBe(true);
    expect(useMinute.getState().kind).toBe('intro');
    let off = 0, k = 0, sawHeroData = false, sawHeroName = false, sawMark = 0;
    const n = Math.round((T.end + 1) * FPS);
    for (; k <= n; k++) {
      const t = k / FPS;
      engine.frame(t);
      if (!useMinute.getState().active) break;
      if (!sceneRefs.cine.on) off++;
      if (sceneRefs.cineData && sceneRefs.cineData.hero === hero) sawHeroData = true;
      // The dark sheet is the fade up exactly (no reduced motion dips here).
      expect(sceneRefs.filmDip.a).toBe(sceneRefs.cine.dip);
      if (t > 0.05 && t < 0.3) expect(sceneRefs.filmDip.a).toBeGreaterThan(0.5);
      if (t >= INTRO.DIP_UP) expect(sceneRefs.filmDip.a).toBe(0);
      sawMark = Math.max(sawMark, sceneRefs.cine.mark);
      // The hero's name is on screen while its caption is up.
      if (t > T.hero0 && t < T.hero1) {
        const sl = sceneRefs.storyLabels;
        expect(sl && sl.pinned.includes(hero), `hero pinned at ${t}`).toBe(true);
        sawHeroName = true;
      }
    }
    expect(off).toBe(0);
    expect(sawHeroData).toBe(true);
    expect(sawHeroName).toBe(true);
    expect(sawMark).toBe(1);
    expect(Math.abs(k / FPS - T.end)).toBeLessThan(0.05);
    expect(useMinute.getState().active).toBe(false);
    allAtRest();
  });

  it('the state carries the kind and the opening times', () => {
    useMinute.getState().start('intro');
    run(0, 1);
    const s = engine.state();
    expect(s.kind).toBe('intro');
    expect(s.end).toBe(T.end);
    expect(s.times).toEqual(JSON.parse(JSON.stringify(T)));
    expect(s.stops.map((x) => x.role)).toEqual(['centre', 'outer', 'edge']);
  });

  it('a stop during the fade up: the sheet eases out with the glide and is 0 after the settle', () => {
    useMinute.getState().start('intro');
    let c = run(0, 0.3);
    expect(sceneRefs.filmDip.a).toBeGreaterThan(0.3);
    useMinute.getState().stop();
    let prev = sceneRefs.filmDip.a, k = 0;
    while (engine.r.mode !== 'idle' && k < 20 * FPS) {
      c += 1 / FPS;
      engine.frame(c);
      expect(sceneRefs.filmDip.a).toBeLessThanOrEqual(prev + 1e-9);
      prev = sceneRefs.filmDip.a;
      k++;
    }
    expect(engine.r.mode).toBe('idle');
    allAtRest();
  });

  it('reduced motion: the sheet is the larger of the fade up and the engine own dips, 0 at the end', () => {
    makeEngine({ reduced: true });
    useMinute.getState().start('intro');
    run(0, T.end + 0.5, () => {
      if (sceneRefs.cine.on) expect(sceneRefs.filmDip.a).toBeGreaterThanOrEqual(sceneRefs.cine.dip);
    });
    expect(useMinute.getState().active).toBe(false);
    allAtRest();
  });

  // A sphere pick as DiseaseNodes makes it (its onClick), and a wheel as the
  // camera rig takes it (takeHand), at a story time.
  function tryPick(i) {
    if (!pickBlocked(useStore.getState(), useMinute.getState(), sceneRefs.cine)) useStore.getState().selectDisease(i);
  }
  function tryHand() {
    if (!introFadeUp(useMinute.getState(), sceneRefs.cine)) sceneRefs.handover.cancelled = true;
  }

  it('a pick or a wheel at story time 0.1 s in the fade up leaves the story running', () => {
    useMinute.getState().start('intro');
    // The story asked for, its first frame not yet run: blocked too.
    tryPick(hero);
    expect(useStore.getState().selectedNode).toBe(null);
    let c = run(0, 0.1);
    expect(sceneRefs.cine.dip).toBeGreaterThan(0.9);
    tryPick(hero);
    tryHand();
    c = run(c + 1 / FPS, c + 2);
    expect(useMinute.getState().active).toBe(true);
    expect(useStore.getState().selectedNode).toBe(null);
    expect(engine.r.mode).toBe('run');
    // After the fade up a pick is a pick again: it ends the story.
    expect(sceneRefs.cine.dip).toBe(0);
    tryPick(hero);
    run(c + 1 / FPS, c + 0.2);
    expect(useMinute.getState().active).toBe(false);
    useStore.getState().deselect();
  });

  it('a wheel after the fade up is a hand on the camera, as in any story', () => {
    useMinute.getState().start('intro');
    const c = run(0, 1.2);
    tryHand();
    run(c + 1 / FPS, c + 0.1);
    expect(engine.r.mode).toBe('hand');
  });

  it('the fade up rule never applies to v2', () => {
    useMinute.getState().start('edge2');
    const c = run(0, 0.1);
    tryPick(hero);
    run(c + 1 / FPS, c + 0.2);
    expect(useMinute.getState().active).toBe(false);
    useStore.getState().deselect();
  });

  it('a claim during the fade up puts the sheet at 0 at once', () => {
    useMinute.getState().start('intro');
    run(0, 0.2);
    expect(sceneRefs.filmDip.a).toBeGreaterThan(0);
    engine.claim();
    allAtRest();
  });

  it('starts from home and not while something else holds the scene', () => {
    expect(useMinute.getState().start('intro')).toBe(true);
    useMinute.getState().stop();
    useStore.setState({ tmPhase: 'tour' });
    expect(useMinute.getState().start('intro')).toBe(false);
    useStore.setState({ tmPhase: 'idle' });
  });

  it('the harness seek holds the opening', () => {
    expect(engine.harnessSeek(T.hero0 + 0.6, 'intro')).toBe(true);
    run(0, 0.2);
    const s = engine.state();
    expect(s.kind).toBe('intro');
    expect(s.held).toBe(true);
    expect(sceneRefs.cine.markI).toBe(hero);
    expect(sceneRefs.cine.mark).toBe(1);
  });

  for (const reduced of [false, true]) {
    it(`v2 never puts the fade up on the dark sheet (reduced motion ${reduced})`, () => {
      makeEngine({ reduced });
      useMinute.getState().start('edge2');
      run(0, 2.5, () => {
        expect(sceneRefs.cine.dip).toBe(0);
        // No reduced motion dip falls this early in v2: the sheet stays 0.
        expect(sceneRefs.filmDip.a).toBe(0);
      });
    });
  }
});

describe('the layers that name the kind', () => {
  // Comments stripped first, so a comment naming the kind does not pass.
  const src = (p) => readFileSync(`${process.cwd()}/src/components/ui/${p}`, 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  it("StoryClock, CineBars and SkipPill name 'intro'", () => {
    expect(src('StoryClock.jsx')).toMatch(/'intro'/);
    expect(src('CineBars.jsx')).toMatch(/'intro'/);
    expect(src('SkipPill.jsx')).toMatch(/'intro'/);
    expect(src('SkipPill.jsx')).toMatch(/skip intro/);
  });
});
