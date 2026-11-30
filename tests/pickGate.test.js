// Review M2: clicks and double clicks on spheres are ignored while a story is
// playing, as they are during the opening film.
import { describe, it, expect, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pickBlocked, doubleClickReset, resetView, introFadeUp, pressWasDrag, PRESS_SLOP } from '../src/utils/pickGate';
import { HAND_SLOP, handMoved } from '../src/components/CameraRig';

const here = path.dirname(fileURLToPath(import.meta.url));
const read = (p) => fs.readFileSync(path.join(here, '..', p), 'utf8');

const HOME = { overtureActive: false, storyActive: null };

describe('pickBlocked', () => {
  it('lets a pick through at home', () => {
    expect(pickBlocked(HOME)).toBe(false);
  });
  it('blocks it during the film and a story', () => {
    expect(pickBlocked({ ...HOME, overtureActive: true })).toBe(true);
    expect(pickBlocked({ ...HOME, storyActive: 'killers' })).toBe(true);
  });
  it('is the gate of the sphere click and of the blank click', () => {
    expect(read('src/components/DiseaseNodes.jsx')).toMatch(/pickBlocked\(useStore\.getState\(\), useMinute\.getState\(\), sceneRefs\.cine\)/);
    expect(read('src/App.jsx')).toMatch(/pickBlocked\(s, useMinute\.getState\(\), sceneRefs\.cine\)/);
    expect(read('src/App.jsx')).toMatch(/doubleClickReset\(useStore\.getState\(\), useMinute\.getState\(\), sceneRefs\.cine\)/);
  });
});

// The opening story's fade up (kind 'intro', sceneRefs.cine.dip above 0): a
// second click or tap in the dark must not pick a sphere, and a wheel or a
// drag must not count as a hand on the camera.
describe('the fade up of the opening story', () => {
  const PLAYING = { active: true, kind: 'intro' };
  const cine = (on, dip) => ({ on, dip });
  it('blocks picks during the fade up of intro', () => {
    expect(introFadeUp(PLAYING, cine(true, 1))).toBe(true);
    expect(introFadeUp(PLAYING, cine(true, 0.02))).toBe(true);
    expect(pickBlocked(HOME, PLAYING, cine(true, 0.5))).toBe(true);
  });
  it('blocks them before the engine has said on (the story asked for, not yet begun)', () => {
    expect(introFadeUp(PLAYING, cine(false, 0))).toBe(true);
    expect(pickBlocked(HOME, PLAYING, cine(false, 0))).toBe(true);
  });
  it('does not block them after the fade up', () => {
    expect(introFadeUp(PLAYING, cine(true, 0))).toBe(false);
    expect(pickBlocked(HOME, PLAYING, cine(true, 0))).toBe(false);
  });
  it('never blocks by this rule for other kinds, or with no story', () => {
    for (const kind of ['minute', 'edge', 'edge2']) {
      expect(introFadeUp({ active: true, kind }, cine(true, 1))).toBe(false);
      expect(pickBlocked(HOME, { active: true, kind }, cine(true, 1))).toBe(false);
      expect(introFadeUp({ active: true, kind }, cine(false, 0))).toBe(false);
    }
    expect(introFadeUp({ active: false, kind: null }, cine(true, 1))).toBe(false);
    expect(introFadeUp(null, null)).toBe(false);
    expect(pickBlocked(HOME)).toBe(false);
  });
  it('a double click in the fade up does nothing', () => {
    const s = state({ selectedNode: { index: 3 } });
    doubleClickReset(s, PLAYING, cine(true, 0.4));
    expect(s.deselect).not.toHaveBeenCalled();
    const u = state({ selectedNode: { index: 3 } });
    doubleClickReset(u, PLAYING, cine(true, 0));
    expect(u.deselect).toHaveBeenCalled();
  });
  it('the camera rig asks it before a wheel or a drag takes the hand', () => {
    const rig = read('src/components/CameraRig.jsx').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    expect(rig).toMatch(/const takeHand = \(\) => \{\s*if \(introFadeUp\(useMinute\.getState\(\), sceneRefs\.cine\)\) return;/);
    // A press that starts in the fade up is not armed, so its later moves are not a hand either.
    expect(rig).toMatch(/if \(introFadeUp\(useMinute\.getState\(\), sceneRefs\.cine\)\) press\.current\.armed = false;\s*else if \(handStartsAt\(/);
  });
});

function state(patch) {
  const s = {
    ...HOME, activeMode: null, selectedNode: null, spotlightActive: false, neglectMode: false,
    deselect: vi.fn(), homeView: vi.fn(), setActiveMode: vi.fn(), setSpotlightActive: vi.fn(), setSpotlightCaption: vi.fn(),
    setStoryActive: vi.fn(), setStoryCaption: vi.fn(), setStoryStep: vi.fn(), setStoryVisible: vi.fn(),
    setNeglectMode: vi.fn(), setConnFocusIdx: vi.fn(),
    ...patch,
  };
  return s;
}

describe('doubleClickReset', () => {
  it('does nothing in the middle of a story: no deselect, no story stop, nothing selected after', () => {
    const s = state({ storyActive: 'killers', selectedNode: { index: 3 } });
    doubleClickReset(s);
    for (const k of ['deselect', 'setActiveMode', 'setStoryActive', 'setConnFocusIdx']) {
      expect(s[k]).not.toHaveBeenCalled();
    }
  });
  it('does nothing during the film', () => {
    const s = state({ overtureActive: true });
    doubleClickReset(s);
    expect(s.deselect).not.toHaveBeenCalled();
  });
  it('at home: closes what is open and flies back', () => {
    const s = state({ activeMode: 'explode', spotlightActive: true, neglectMode: true });
    doubleClickReset(s);
    expect(s.setActiveMode).toHaveBeenCalledWith(null);
    expect(s.setSpotlightActive).toHaveBeenCalledWith(false);
    expect(s.setNeglectMode).toHaveBeenCalledWith(false);
    expect(s.deselect).toHaveBeenCalled();
  });
});

// A drag that starts over one sphere and ends over a sphere used to select the
// sphere under the release: the 3D library calls a click a click whatever the
// distance, as long as the press and the release both land on spheres.
describe('a press that moved is a drag of the camera, not a pick', () => {
  it('a still press, or one with the few px a click or a tap carries, is a pick', () => {
    expect(pressWasDrag(0, 'mouse')).toBe(false);
    expect(pressWasDrag(PRESS_SLOP.mouse, 'mouse')).toBe(false);
    expect(pressWasDrag(0, 'touch')).toBe(false);
    expect(pressWasDrag(PRESS_SLOP.touch, 'touch')).toBe(false);
  });

  it('past the slop it is a drag: 4 px for a mouse or a pen, 10 px for a finger', () => {
    expect(PRESS_SLOP).toEqual({ touch: 10, mouse: 4 });
    expect(pressWasDrag(5, 'mouse')).toBe(true);
    expect(pressWasDrag(5, 'pen')).toBe(true);
    expect(pressWasDrag(5, 'touch')).toBe(false);
    expect(pressWasDrag(11, 'touch')).toBe(true);
    expect(pressWasDrag(60, 'mouse')).toBe(true);
  });

  it('a press of no known kind is held to the mouse\'s slop', () => {
    expect(pressWasDrag(4, undefined)).toBe(false);
    expect(pressWasDrag(5, undefined)).toBe(true);
  });

  it('an unknown distance never blocks a pick', () => {
    expect(pressWasDrag(undefined, 'mouse')).toBe(false);
    expect(pressWasDrag(NaN, 'touch')).toBe(false);
    expect(pressWasDrag(null, 'mouse')).toBe(false);
  });

  it('is the same rule that says a hand took the camera', () => {
    expect(HAND_SLOP).toBe(PRESS_SLOP);
    for (const type of ['mouse', 'touch', 'pen']) {
      for (const d of [0, 3, 4, 5, 9, 10, 11, 40]) {
        expect(pressWasDrag(d, type)).toBe(handMoved(d, 0, type));
      }
    }
  });

  it('the sphere click asks it first, with the kind of press that went down on the spheres', () => {
    const src = read('src/components/DiseaseNodes.jsx');
    const i = src.indexOf('const onClick = (e) => {');
    expect(i).toBeGreaterThan(-1);
    const body = src.slice(i, src.indexOf('};', i));
    const drag = body.indexOf('if (pressWasDrag(e.delta, pressType.current)) return;');
    expect(drag).toBeGreaterThan(-1);
    expect(drag).toBeLessThan(body.indexOf('selectDisease'));
    expect(src).toContain("pressType.current = e.pointerType || 'mouse';");
    expect(src).toContain('onPointerDown={onPointerDown}');
  });
});

// The "Reset view" button at the end of home's story row.
describe('resetView', () => {
  const PLAYING = { active: true, kind: 'intro' };
  it('at home: closes what is open and sends the camera to home\'s own view, not a plain fly back', () => {
    const s = state({ activeMode: 'explode', spotlightActive: true, neglectMode: true });
    expect(resetView(s)).toBe(true);
    expect(s.setActiveMode).toHaveBeenCalledWith(null);
    expect(s.setSpotlightActive).toHaveBeenCalledWith(false);
    expect(s.setSpotlightCaption).toHaveBeenCalledWith('');
    expect(s.setNeglectMode).toHaveBeenCalledWith(false);
    expect(s.setConnFocusIdx).toHaveBeenCalledWith(-1);
    expect(s.homeView).toHaveBeenCalledTimes(1);
    expect(s.deselect).not.toHaveBeenCalled();
  });
  it('with nothing open: only the camera moves', () => {
    const s = state();
    expect(resetView(s)).toBe(true);
    expect(s.setActiveMode).not.toHaveBeenCalled();
    expect(s.setSpotlightActive).not.toHaveBeenCalled();
    expect(s.setNeglectMode).not.toHaveBeenCalled();
    expect(s.homeView).toHaveBeenCalledTimes(1);
  });
  it('is ignored where a double click is: the film, a story, the opening story\'s fade up', () => {
    for (const [s, m, c] of [
      [state({ overtureActive: true })],
      [state({ storyActive: 'killers' })],
      [state(), PLAYING, { on: true, dip: 0.4 }],
    ]) {
      expect(resetView(s, m, c)).toBe(false);
      expect(s.homeView).not.toHaveBeenCalled();
      expect(s.setConnFocusIdx).not.toHaveBeenCalled();
    }
  });
  it('the store\'s homeView: nothing selected, and a fly back to the centre that lands level', async () => {
    const { default: useStore } = await import('../src/store');
    const g = () => useStore.getState();
    g().selectDisease(3);
    expect(g().selectedNode).not.toBeNull();
    g().homeView();
    expect(g().selectedNode).toBeNull();
    expect(g().flyTarget).toEqual({ position: [0, 0, 0], radius: null, level: true });
    // A plain fly back keeps the height the camera has.
    g().deselect();
    expect(g().flyTarget).toEqual({ position: [0, 0, 0], radius: null });
  });
  it('the camera rig lands a level fly back at home\'s viewing height, at home\'s distance, from the side it is on', async () => {
    const rig = read('src/components/CameraRig.jsx');
    expect(rig).toMatch(/const targetPos = dir\.multiplyScalar\(camDist\);[\s\S]{0,400}if \(flyTarget\.level\) setElevation\(targetPos, REST_EL\);/);
    // The arithmetic the rig uses: height set, distance and side kept.
    const { setElevation, elevationDeg } = await import('../src/utils/idleLevel');
    const v = setElevation({ x: 300, y: 900, z: -400 }, 12);
    expect(elevationDeg(v.x, v.y, v.z)).toBeCloseTo(12, 6);
    expect(Math.hypot(v.x, v.y, v.z)).toBeCloseTo(Math.hypot(300, 900, -400), 6);
    expect(Math.atan2(v.x, v.z)).toBeCloseTo(Math.atan2(300, -400), 6);
  });
});
