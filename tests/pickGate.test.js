// Review M2: clicks and double clicks on spheres are ignored while a story is
// playing, as they are during the opening film and the roulette.
import { describe, it, expect, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pickBlocked, doubleClickReset, introFadeUp } from '../src/utils/pickGate';

const here = path.dirname(fileURLToPath(import.meta.url));
const read = (p) => fs.readFileSync(path.join(here, '..', p), 'utf8');

const HOME = { overtureActive: false, roulettePhase: 'idle', storyActive: null };

describe('pickBlocked', () => {
  it('lets a pick through at home', () => {
    expect(pickBlocked(HOME)).toBe(false);
  });
  it('blocks it during the film, the roulette and a story', () => {
    expect(pickBlocked({ ...HOME, overtureActive: true })).toBe(true);
    expect(pickBlocked({ ...HOME, roulettePhase: 'spinup' })).toBe(true);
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
    deselect: vi.fn(), setActiveMode: vi.fn(), setSpotlightActive: vi.fn(), setSpotlightCaption: vi.fn(),
    setStoryActive: vi.fn(), setStoryCaption: vi.fn(), setStoryStep: vi.fn(), setStoryVisible: vi.fn(),
    setNeglectMode: vi.fn(), setConnFocusIdx: vi.fn(), stopRoulette: vi.fn(),
    ...patch,
  };
  return s;
}

describe('doubleClickReset', () => {
  it('does nothing in the middle of a story: no deselect, no story stop, nothing selected after', () => {
    const s = state({ storyActive: 'killers', selectedNode: { index: 3 } });
    doubleClickReset(s);
    for (const k of ['deselect', 'setActiveMode', 'setStoryActive', 'setConnFocusIdx', 'stopRoulette']) {
      expect(s[k]).not.toHaveBeenCalled();
    }
  });
  it('does nothing during the film', () => {
    const s = state({ overtureActive: true });
    doubleClickReset(s);
    expect(s.deselect).not.toHaveBeenCalled();
  });
  it('cancels the roulette', () => {
    const s = state({ roulettePhase: 'spinup' });
    doubleClickReset(s);
    expect(s.stopRoulette).toHaveBeenCalled();
    expect(s.deselect).toHaveBeenCalled();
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
