// Review M2: clicks and double clicks on spheres are ignored while a story is
// playing, as they are during the opening film and the roulette.
import { describe, it, expect, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pickBlocked, doubleClickReset } from '../src/utils/pickGate';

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
    expect(read('src/components/DiseaseNodes.jsx')).toMatch(/pickBlocked\(useStore\.getState\(\)\)/);
    expect(read('src/App.jsx')).toMatch(/pickBlocked\(s\)/);
    expect(read('src/App.jsx')).toMatch(/doubleClickReset\(useStore\.getState\(\)\)/);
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
