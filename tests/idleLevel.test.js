import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  IDLE_LEVEL, elevationDeg, levelNeeded, levelSeconds, levelElevation, setElevation, levelAllowed,
} from '../src/utils/idleLevel';
import { SEAT, seatPos } from '../src/components/OvertureSequence';

const here = path.dirname(fileURLToPath(import.meta.url));
const read = (p) => fs.readFileSync(path.join(here, '..', p), 'utf8');

const DEG = Math.PI / 180;
const REST = SEAT.rest.el;
// A camera offset from what it looks at: `az` round the vertical axis, `el`
// above the level plane, `r` away.
const at = (az, el, r) => ({
  x: r * Math.cos(el * DEG) * Math.sin(az * DEG),
  y: r * Math.sin(el * DEG),
  z: r * Math.cos(el * DEG) * Math.cos(az * DEG),
});
const azDeg = (v) => Math.atan2(v.x, v.z) / DEG;

// The idle turn goes round the vertical axis, so it reads as a level, sideways
// movement only from near the home viewing height. A hand can leave the camera
// at any height; when the turn comes back on, the camera glides back to home's.
describe('the height the camera views from', () => {
  it('is 0 level with what it looks at, 90 straight above, -90 straight below', () => {
    expect(elevationDeg(0, 0, 1)).toBeCloseTo(0, 9);
    expect(elevationDeg(3, 0, -4)).toBeCloseTo(0, 9);
    expect(elevationDeg(0, 1, 0)).toBeCloseTo(90, 9);
    expect(elevationDeg(0, -7, 0)).toBeCloseTo(-90, 9);
  });

  it('reads the rest seat as the rest seat\'s own height', () => {
    const p = seatPos(620, SEAT.rest);
    expect(elevationDeg(p[0], p[1], p[2])).toBeCloseTo(REST, 9);
  });

  it('is 0 for a camera standing on what it looks at', () => {
    expect(elevationDeg(0, 0, 0)).toBe(0);
  });
});

describe('whether the camera needs to come back to level', () => {
  it('does not for a height within the tolerance of home\'s, above or below', () => {
    expect(levelNeeded(REST, REST)).toBe(false);
    expect(levelNeeded(REST + IDLE_LEVEL.tolDeg * 0.9, REST)).toBe(false);
    expect(levelNeeded(REST - IDLE_LEVEL.tolDeg * 0.9, REST)).toBe(false);
  });

  it('does for anything further, above or below', () => {
    expect(levelNeeded(REST + IDLE_LEVEL.tolDeg * 1.1, REST)).toBe(true);
    expect(levelNeeded(REST - IDLE_LEVEL.tolDeg * 1.1, REST)).toBe(true);
    expect(levelNeeded(89, REST)).toBe(true);
    expect(levelNeeded(-60, REST)).toBe(true);
  });
});

describe('how long the glide back takes', () => {
  it('is the angle at the stated rate', () => {
    expect(levelSeconds(REST + 36, REST)).toBeCloseTo(36 / IDLE_LEVEL.degPerSec, 9);
    expect(levelSeconds(REST - 36, REST)).toBeCloseTo(36 / IDLE_LEVEL.degPerSec, 9);
  });

  it('is never shorter than the least or longer than the most', () => {
    expect(levelSeconds(REST + 2, REST)).toBe(IDLE_LEVEL.minSec);
    expect(levelSeconds(-90, REST)).toBe(IDLE_LEVEL.maxSec);
    expect(IDLE_LEVEL.minSec).toBeLessThan(IDLE_LEVEL.maxSec);
  });

  it('from straight above is a slow move, not a snap', () => {
    const D = levelSeconds(90, REST);
    expect(D).toBeGreaterThanOrEqual(5);
    // The fastest instant of a sine ease is pi/2 times the mean.
    expect(((90 - REST) / D) * (Math.PI / 2)).toBeLessThan(25);
  });
});

describe('the glide itself', () => {
  it('starts where the camera is and lands exactly on home\'s height', () => {
    expect(levelElevation(70, REST, 0, 5)).toBe(70);
    expect(levelElevation(70, REST, 5, 5)).toBe(REST);
    expect(levelElevation(70, REST, 9, 5)).toBe(REST);
    expect(levelElevation(-40, REST, 3, 3)).toBe(REST);
  });

  it('is half way at half time', () => {
    expect(levelElevation(70, REST, 2.5, 5)).toBeCloseTo((70 + REST) / 2, 9);
  });

  it('only ever moves toward home\'s height', () => {
    let prev = 70;
    for (let i = 1; i <= 300; i++) {
      const el = levelElevation(70, REST, (i / 300) * 5, 5);
      expect(el).toBeLessThanOrEqual(prev);
      prev = el;
    }
    prev = -40;
    for (let i = 1; i <= 300; i++) {
      const el = levelElevation(-40, REST, (i / 300) * 5, 5);
      expect(el).toBeGreaterThanOrEqual(prev);
      prev = el;
    }
  });

  it('starts and ends slowly', () => {
    const span = 70 - REST;
    expect(70 - levelElevation(70, REST, 0.5, 5)).toBeLessThan(span * 0.03);
    expect(levelElevation(70, REST, 4.5, 5) - REST).toBeLessThan(span * 0.03);
  });

  it('with no time to take is already there', () => {
    expect(levelElevation(70, REST, 0, 0)).toBe(REST);
  });
});

describe('putting the camera at a height', () => {
  it('keeps its distance and its side-to-side angle', () => {
    const v = at(40, 70, 500);
    setElevation(v, REST);
    expect(Math.hypot(v.x, v.y, v.z)).toBeCloseTo(500, 9);
    expect(azDeg(v)).toBeCloseTo(40, 9);
    expect(elevationDeg(v.x, v.y, v.z)).toBeCloseTo(REST, 9);
  });

  it('works from below the level plane and from behind', () => {
    const v = at(-150, -55, 320);
    setElevation(v, REST);
    expect(Math.hypot(v.x, v.y, v.z)).toBeCloseTo(320, 9);
    expect(azDeg(v)).toBeCloseTo(-150, 9);
    expect(elevationDeg(v.x, v.y, v.z)).toBeCloseTo(REST, 9);
  });

  it('from a hair off straight above keeps the side the controls left it on', () => {
    // OrbitControls never lets the camera stand exactly on the pole: 1e-6 rad.
    const v = at(115, 90 - 1e-6 / DEG, 600);
    setElevation(v, 45);
    expect(azDeg(v)).toBeCloseTo(115, 3);
    expect(Math.hypot(v.x, v.y, v.z)).toBeCloseTo(600, 6);
  });
});

describe('where the glide back runs', () => {
  const plain = { storyActive: null, tmPhase: 'idle', spotlightActive: false, selectedNode: null };
  const refs = { tmExitLive: false };

  it('at home and with a disease selected', () => {
    expect(levelAllowed(plain, refs)).toBe(true);
    expect(levelAllowed({ ...plain, selectedNode: { index: 3 } }, refs)).toBe(true);
  });

  it('while the visitor scrubs the Time Machine by hand', () => {
    expect(levelAllowed({ ...plain, tmPhase: 'scrub' }, refs)).toBe(true);
  });

  it('not where the camera is directed: a story, the Time Machine\'s tour or its way out, the Spotlight', () => {
    expect(levelAllowed({ ...plain, storyActive: 'mismatch' }, refs)).toBe(false);
    expect(levelAllowed({ ...plain, tmPhase: 'tour' }, refs)).toBe(false);
    expect(levelAllowed(plain, { tmExitLive: true })).toBe(false);
    expect(levelAllowed({ ...plain, spotlightActive: true }, refs)).toBe(false);
  });
});

// The rig's own loop, with the controls' turn standing in: every frame the
// controls turn the camera a little round the vertical axis, then the rig
// writes the height the glide asks for.
describe('a camera left looking straight down', () => {
  it('is level again when the glide ends, having turned only as far as the idle turn took it', () => {
    const v = at(20, 88, 600);
    const el0 = elevationDeg(v.x, v.y, v.z);
    const D = levelSeconds(el0, REST);
    const stepDeg = (360 / 60 / 60) * 0.3; // OrbitControls, autoRotateSpeed 0.3
    const dt = 1 / 60;
    let t = 0;
    let frames = 0;
    while (t < D) {
      // The controls' turn lowers the azimuth.
      const a = (azDeg(v) - stepDeg) * DEG;
      const flat = Math.hypot(v.x, v.z);
      v.x = flat * Math.sin(a);
      v.z = flat * Math.cos(a);
      t += dt;
      frames++;
      setElevation(v, levelElevation(el0, REST, t, D));
    }
    expect(elevationDeg(v.x, v.y, v.z)).toBeCloseTo(REST, 9);
    expect(Math.hypot(v.x, v.y, v.z)).toBeCloseTo(600, 6);
    expect(azDeg(v)).toBeCloseTo(20 - frames * stepDeg, 6);
  });
});

describe('the wiring', () => {
  const src = read('src/components/CameraRig.jsx');

  it('home\'s height is the rest seat\'s, not a second number', () => {
    expect(src).toContain('const REST_EL = SEAT.rest.el;');
  });

  it('the glide runs only while the idle rule has the galaxy turning', () => {
    expect(src).toContain('idleTurn = idleFrames.current > 300;');
    expect(src).toContain('controlsRef.current.autoRotate = idleTurn;');
    expect(src).toContain('const can = idleTurn && !drag.current.active && !!controls && levelAllowed(s, sceneRefs) && !gsap.isTweening(camera.position);');
  });

  it('the idle clock starts when the hand lets go, so nothing starts under a held press', () => {
    const i = src.indexOf('const onEnd = () => {');
    expect(i).toBeGreaterThan(-1);
    const end = src.slice(i, src.indexOf('};', i));
    expect(end).toContain('drag.current.active = false;');
    expect(end).toContain('idleFrames.current = 0;');
  });

  it('a hand on the controls stops it at once', () => {
    const i = src.indexOf('const onStart = () => {');
    const j = src.indexOf('const onEnd = () => {');
    expect(i).toBeGreaterThan(-1);
    expect(src.slice(i, j)).toContain('level.current.on = false;');
  });

  it('it is written under the breathing, so the two never fight', () => {
    const i = src.indexOf('// ── Idle levelling');
    const j = src.indexOf('// ── Camera breathing');
    expect(i).toBeGreaterThan(-1);
    expect(j).toBeGreaterThan(i);
    expect(src.slice(i, j)).toContain('camera.position.sub(b.applied);');
  });

  it('says so on the shared refs, for the checks', () => {
    expect(src).toContain('sceneRefs.idleLevelling = lv.on;');
    expect(read('src/sceneRefs.js')).toContain('idleLevelling: false,');
  });
});
