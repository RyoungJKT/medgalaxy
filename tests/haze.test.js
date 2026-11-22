import { describe, it, expect } from 'vitest';
import { hazeRange, hazeAt, fieldRadiusOf } from '../src/utils/haze';

const R = 800;

describe('haze: depth fog that follows the camera', () => {
  it('from 1.4 R: clear at the near edge, light at the centre, strong at the far edge', () => {
    const [near, far] = hazeRange(1.4 * R, R, [0, 0]);
    expect(hazeAt(0.4 * R, near, far)).toBe(0);
    const mid = hazeAt(1.4 * R, near, far);
    expect(mid).toBeGreaterThanOrEqual(0.10);
    expect(mid).toBeLessThanOrEqual(0.30);
    const back = hazeAt(2.4 * R, near, far);
    expect(back).toBeGreaterThanOrEqual(0.55);
    // Nearly full: the back edge of the field is meant to reach the stage
    // colour (HAZE_NEAR 0.5, HAZE_FAR 1.2 give 0.96 here). The band fails if
    // HAZE_FAR moves by 0.3 either way: 1.5 gives 0.84, 0.9 gives 1.00.
    expect(back).toBeGreaterThanOrEqual(0.90);
    expect(back).toBeLessThanOrEqual(0.99);
  });

  it('never decreases with depth', () => {
    const [near, far] = hazeRange(1.4 * R, R, [0, 0]);
    let prev = -1;
    for (let z = 0; z <= 4 * R; z += R / 50) {
      const h = hazeAt(z, near, far);
      expect(h).toBeGreaterThanOrEqual(prev);
      expect(h).toBeGreaterThanOrEqual(0);
      expect(h).toBeLessThanOrEqual(1);
      prev = h;
    }
  });

  it('from inside the field (0.3 R) the range stays positive and ordered', () => {
    const out = [0, 0];
    expect(hazeRange(0.3 * R, R, out)).toBe(out);
    expect(out[0]).toBeGreaterThan(0);
    expect(out[1]).toBeGreaterThan(out[0]);
  });

  it('the field radius is the farthest centre from the origin', () => {
    expect(fieldRadiusOf([[0, 0, 0], [3, 4, 0], [0, -2, 0]])).toBe(5);
    expect(fieldRadiusOf([])).toBe(0);
  });
});
