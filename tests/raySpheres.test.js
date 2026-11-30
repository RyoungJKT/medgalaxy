import { describe, it, expect } from 'vitest';
import { raySpheres } from '../src/utils/raySpheres';

const C = (...xs) => new Float32Array(xs);

describe('raySpheres', () => {
  it('hits a sphere in front of the ray at the near surface', () => {
    const hits = raySpheres([0, 0, 0], [0, 0, -1], C(0, 0, -10), C(2), 1);
    expect(hits).toHaveLength(1);
    expect(hits[0].index).toBe(0);
    expect(hits[0].distance).toBeCloseTo(8, 5);
  });

  it('misses a sphere off to the side and a sphere behind the ray', () => {
    const hits = raySpheres([0, 0, 0], [0, 0, -1], C(5, 0, -10, 0, 0, 10), C(2, 2), 2);
    expect(hits).toEqual([]);
  });

  it('sorts two spheres on the same line nearest first', () => {
    // Listed far one first so the order has to come from the sort.
    const hits = raySpheres([0, 0, 0], [1, 0, 0], C(30, 0, 0, 10, 0, 0), C(3, 1), 2);
    expect(hits.map((h) => h.index)).toEqual([1, 0]);
    expect(hits[0].distance).toBeCloseTo(9, 5);
    expect(hits[1].distance).toBeCloseTo(27, 5);
  });

  it('reports a sphere the ray starts inside at distance 0', () => {
    const hits = raySpheres([0, 0, 0], [0, 1, 0], C(0, 0.5, 0, 0, 20, 0), C(4, 1), 2);
    expect(hits.map((h) => h.index)).toEqual([0, 1]);
    expect(hits[0].distance).toBe(0);
    expect(hits[1].distance).toBeCloseTo(19, 5);
  });

  it('never hits a zero-radius sphere, even straight through its centre', () => {
    const hits = raySpheres([0, 0, 0], [0, 0, -1], C(0, 0, -10, 0, 0, 0), C(0, 0), 2);
    expect(hits).toEqual([]);
  });

  it('reads only the first `count` spheres', () => {
    const hits = raySpheres([0, 0, 0], [0, 0, -1], C(0, 0, -50, 0, 0, -10), C(1, 1), 1);
    expect(hits.map((h) => h.index)).toEqual([0]);
  });
});
