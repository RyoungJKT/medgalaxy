// "Fly to the edge v2": the star streaks of a flight and the shockwave ring of
// an arrival (src/utils/cineFlight.js). Pure sizes and strengths only; the
// components draw what these give from sceneRefs.cine.
import { describe, it, expect } from 'vitest';
import {
  STREAKS, SHOCK, streakCount, streakSpread, streakAlpha, streakLength, streakSeeds, streakDepth,
  shockRadius, shockAlpha, shockWidth, lightenInto,
} from '../src/utils/cineFlight';

const WARPS = Array.from({ length: 101 }, (_, k) => k / 100);
const KS = Array.from({ length: 101 }, (_, k) => k / 100);

describe('streak count', () => {
  it('is at most 1,400 on a computer and at most 450 on the phone tier', () => {
    expect(streakCount('HIGH')).toBeGreaterThan(0);
    expect(streakCount('HIGH')).toBeLessThanOrEqual(1400);
    expect(streakCount('MEDIUM')).toBeGreaterThan(0);
    expect(streakCount('MEDIUM')).toBeLessThanOrEqual(1400);
    expect(streakCount('LOW')).toBeGreaterThan(0);
    expect(streakCount('LOW')).toBeLessThanOrEqual(450);
    expect(streakCount('LOW')).toBeLessThan(streakCount('HIGH'));
  });
});

describe('streak strength', () => {
  it('is 0 at warp 0, rises with warp and never exceeds its peak, set under 0.6', () => {
    expect(STREAKS.PEAK).toBeLessThan(0.6);
    expect(streakAlpha(0)).toBe(0);
    let prev = -1;
    for (const w of WARPS) {
      const a = streakAlpha(w);
      expect(a).toBeGreaterThanOrEqual(prev);
      expect(a).toBeLessThanOrEqual(STREAKS.PEAK);
      prev = a;
    }
    expect(streakAlpha(1)).toBeCloseTo(STREAKS.PEAK, 9);
    expect(streakAlpha(0.5)).toBeGreaterThan(0);
    // Out of range or not a number reads as no warp or full warp, never more.
    expect(streakAlpha(-1)).toBe(0);
    expect(streakAlpha(NaN)).toBe(0);
    expect(streakAlpha(4)).toBeCloseTo(STREAKS.PEAK, 9);
  });

  it('stays under the bloom threshold on every channel of the coolest and the warmest white', () => {
    const out = [0, 0, 0];
    for (const hex of STREAKS.COLORS) {
      lightenInto(hex, 0, out);
      for (const c of out) expect(c * STREAKS.PEAK * STREAKS.BRIGHT_MAX).toBeLessThan(1);
    }
  });
});

describe('streak length', () => {
  it('is 0 at warp 0, grows with warp and is capped', () => {
    expect(streakLength(0)).toBe(0);
    let prev = -1;
    for (const w of WARPS) {
      const l = streakLength(w);
      expect(l).toBeGreaterThanOrEqual(prev);
      expect(l).toBeLessThanOrEqual(STREAKS.LEN_MAX);
      prev = l;
    }
    expect(streakLength(1)).toBeCloseTo(STREAKS.LEN_MAX, 9);
    expect(streakLength(10)).toBeCloseTo(STREAKS.LEN_MAX, 9);
    expect(streakLength(NaN)).toBe(0);
    // Shorter than the volume, so a streak never wraps into itself.
    expect(STREAKS.LEN_MAX).toBeLessThan(STREAKS.FAR - STREAKS.NEAR);
  });
});

describe('streak seeds', () => {
  const n = streakCount('HIGH');
  const a = streakSeeds(n);
  const b = streakSeeds(n);

  it('are the same every time (a fixed seed, never random)', () => {
    expect(a.length).toBe(n * 4);
    expect(Array.from(a)).toEqual(Array.from(b));
  });

  it('keep the middle of the frame clear: none nearer the view axis than the clear radius at the far end', () => {
    const tanHalf = Math.tan((STREAKS.FOV_DEG / 2) * Math.PI / 180);
    const minLateral = STREAKS.CLEAR * tanHalf * STREAKS.FAR;
    let spreadX = 0, spreadY = 0;
    for (let s = 0; s < n; s++) {
      const x = a[s * 4], y = a[s * 4 + 1], z0 = a[s * 4 + 2], bright = a[s * 4 + 3];
      expect(Math.hypot(x, y)).toBeGreaterThanOrEqual(minLateral - 1e-6);
      expect(z0).toBeGreaterThanOrEqual(0);
      expect(z0).toBeLessThan(STREAKS.FAR - STREAKS.NEAR);
      expect(bright).toBeGreaterThan(0);
      expect(bright).toBeLessThanOrEqual(STREAKS.BRIGHT_MAX);
      spreadX += x > 0 ? 1 : -1; spreadY += y > 0 ? 1 : -1;
    }
    // Spread round the axis, not bunched to one side.
    expect(Math.abs(spreadX) / n).toBeLessThan(0.15);
    expect(Math.abs(spreadY) / n).toBeLessThan(0.15);
  });

  it('on the phone tier sit tighter, still clear of the middle', () => {
    expect(streakSpread('LOW')).toBeLessThan(streakSpread('HIGH'));
    const m = streakCount('LOW');
    const p = streakSeeds(m, STREAKS.SEED, streakSpread('LOW'));
    const tanHalf = Math.tan((STREAKS.FOV_DEG / 2) * Math.PI / 180);
    for (let s = 0; s < m; s++) {
      const r = Math.hypot(p[s * 4], p[s * 4 + 1]);
      expect(r).toBeGreaterThanOrEqual(STREAKS.CLEAR * tanHalf * STREAKS.FAR - 1e-6);
      expect(r).toBeLessThanOrEqual(STREAKS.SPREAD_PHONE * tanHalf * STREAKS.FAR + 1e-6);
    }
  });
});

describe('streak depth', () => {
  it('stays inside the volume and comes toward the viewer as the clock runs', () => {
    for (const z0 of [0, 17, 100, STREAKS.FAR - STREAKS.NEAR - 1]) {
      for (let t = 0; t < 30; t += 0.37) {
        const d = streakDepth(z0, t);
        expect(d).toBeGreaterThan(STREAKS.NEAR - 1e-9);
        expect(d).toBeLessThanOrEqual(STREAKS.FAR + 1e-9);
      }
    }
    const d0 = streakDepth(50, 0.1), d1 = streakDepth(50, 0.2);
    expect(d1).toBeLessThan(d0);
    expect(d0 - d1).toBeCloseTo(STREAKS.SPEED * 0.1, 6);
  });

  it('is a function of the clock alone: the depth at a time is the sum worked out by hand', () => {
    // FAR less (z0 + SPEED t) wrapped into the volume's depth, computed here
    // without the module's helpers, at times that wrap and times that do not.
    const depth = STREAKS.FAR - STREAKS.NEAR;
    for (const [z0, t] of [[33, 7.25], [0, 0.5], [200, 3], [17, 29.9]]) {
      const u = (z0 + STREAKS.SPEED * t) - Math.floor((z0 + STREAKS.SPEED * t) / depth) * depth;
      expect(streakDepth(z0, t)).toBeCloseTo(STREAKS.FAR - u, 9);
    }
    expect(streakDepth(33, 0)).toBeCloseTo(STREAKS.FAR - 33, 9);
  });
});

describe('shockwave', () => {
  it('grows from the sphere\'s radius to about 3.2 radii', () => {
    for (const r of [1.47, 8, 54.7]) {
      expect(shockRadius(0, r)).toBeCloseTo(r, 9);
      expect(shockRadius(1, r) / r).toBeGreaterThan(3.0);
      expect(shockRadius(1, r) / r).toBeLessThan(3.4);
      let prev = 0;
      for (const k of KS) {
        const R = shockRadius(k, r);
        expect(R).toBeGreaterThanOrEqual(prev);
        prev = R;
      }
    }
    expect(shockRadius(-1, 5)).toBeCloseTo(5, 9);
    expect(shockRadius(2, 5)).toBeCloseTo(shockRadius(1, 5), 9);
  });

  it('is at its peak at the start, gone at the end, and fades without rising', () => {
    expect(shockAlpha(0)).toBeCloseTo(SHOCK.PEAK, 9);
    expect(shockAlpha(1)).toBe(0);
    let prev = Infinity;
    for (const k of KS) {
      const a = shockAlpha(k);
      expect(a).toBeLessThanOrEqual(prev);
      expect(a).toBeGreaterThanOrEqual(0);
      prev = a;
    }
    expect(shockAlpha(NaN)).toBe(0);
  });

  it('is one thin ring: its width a small share of its radius', () => {
    for (const r of [1.47, 54.7]) {
      for (const k of KS) {
        expect(shockWidth(k, r)).toBeGreaterThan(0);
        expect(shockWidth(k, r) / shockRadius(k, r)).toBeLessThan(0.1);
      }
    }
  });

  it('stays under the bloom threshold in every category colour, lightened', () => {
    const out = [0, 0, 0];
    for (const hex of ['#ff0000', '#ffffff', '#3399ff', '#22c55e', '#000000']) {
      lightenInto(hex, SHOCK.LIGHTEN, out);
      for (const c of out) {
        expect(c).toBeGreaterThanOrEqual(0);
        expect(c).toBeLessThanOrEqual(1);
        expect(c * SHOCK.PEAK).toBeLessThan(1);
      }
    }
    lightenInto('#000000', 0.5, out);
    expect(out).toEqual([0.5, 0.5, 0.5]);
    lightenInto('#ff0000', 0, out);
    expect(out).toEqual([1, 0, 0]);
  });
});

// The frame loop of both components: no randomness and no allocation.
describe('the components\' frame loops', () => {
  const frameBody = (src) => {
    const at = src.indexOf('useFrame(');
    expect(at).toBeGreaterThan(-1);
    // From useFrame( to its matching close paren.
    let depth = 0;
    for (let i = at + 'useFrame'.length; i < src.length; i++) {
      if (src[i] === '(') depth++;
      else if (src[i] === ')') { depth--; if (depth === 0) return src.slice(at, i + 1); }
    }
    throw new Error('unclosed useFrame');
  };
  const files = import.meta.glob(['../src/components/cine/WarpStreaks.jsx', '../src/components/cine/ArrivalShock.jsx'], { query: '?raw', import: 'default', eager: true });

  it('reads both files', () => { expect(Object.keys(files).length).toBe(2); });

  for (const [name, src] of Object.entries(files)) {
    it(`${name.split('/').pop()}: no Math.random and no new inside useFrame`, () => {
      const body = frameBody(src);
      expect(body).not.toMatch(/Math\.random/);
      expect(body).not.toMatch(/\bnew /);
    });
  }
});
