import { describe, it, expect } from 'vitest';
import { frameDistance, FRAME_RADII, RING_FRAC } from '../src/utils/framing';
import { fracAt } from '../src/utils/filmCamera';
import { readFileSync } from 'node:fs';

const read = (f) => readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8');

describe('frameDistance', () => {
  it('desktop, no larger ring: the sphere spans 0.21 to 0.23 of the frame height', () => {
    for (const r of [0.5, 5, 20, 54.7]) {
      const d = frameDistance({ rDrawn: r, ringR: 0, mobile: false, fovDeg: 60 });
      const f = fracAt(r, d, 60);
      expect(f).toBeGreaterThanOrEqual(0.21);
      expect(f).toBeLessThanOrEqual(0.23);
    }
  });

  it('desktop, a ring the size of its sphere changes nothing', () => {
    const r = 12;
    expect(frameDistance({ rDrawn: r, ringR: r, fovDeg: 60 })).toBe(r * FRAME_RADII);
  });

  it('a ring 3 times the sphere stays inside the frame', () => {
    for (const mobile of [false, true]) {
      const r = 10;
      const d = frameDistance({ rDrawn: r, ringR: 3 * r, mobile, fovDeg: 60 });
      expect(fracAt(3 * r, d, 60)).toBeLessThanOrEqual(RING_FRAC + 1e-9);
      expect(fracAt(r, d, 60)).toBeGreaterThan(0);
    }
  });

  it('a ring many times the sphere sets the distance: the ring spans 84 percent', () => {
    const r = 0.06;
    const ring = 40;
    const d = frameDistance({ rDrawn: r, ringR: ring, fovDeg: 60 });
    expect(fracAt(ring, d, 60)).toBeCloseTo(RING_FRAC, 6);
    const dm = frameDistance({ rDrawn: r, ringR: ring, mobile: true, fovDeg: 60 });
    expect(fracAt(ring, dm, 60)).toBeCloseTo(RING_FRAC, 6);
  });

  it('phone keeps 12 times the drawn radius', () => {
    expect(frameDistance({ rDrawn: 7, ringR: 0, mobile: true, fovDeg: 60 })).toBe(84);
  });
});

describe('callers', () => {
  it('selectDisease and the story prefocus both use frameDistance', () => {
    const store = read('store.js');
    const sel = store.slice(store.indexOf('selectDisease:'), store.indexOf('deselect:'));
    expect(sel).toContain('frameDistance(');
    expect(sel).not.toMatch(/12\.0 : 5\.0/);
    const sn = read('components/SupernovaReveal.jsx');
    expect(sn).toContain('frameDistance(');
    expect(sn).not.toMatch(/nodeRadius \* 8\.0/);
  });

  it('link ribbons: MAX_W 0.5, MIN_W 0.1', () => {
    const e = read('components/EdgeNetwork.jsx');
    expect(e).toMatch(/const MIN_W = 0\.1;/);
    expect(e).toMatch(/const MAX_W = 0\.5;/);
  });
});
