import { describe, it, expect } from 'vitest';
import { glowOpacity } from '../src/utils/glowOpacity';

describe('glowOpacity (one halo instance)', () => {
  it('is the group fade times the film suppression at rest', () => {
    expect(glowOpacity({ group: 0.35, suppress: 0, flying: false, bright: 0.2, boost: 0 })).toBeCloseTo(0.35);
    expect(glowOpacity({ group: 0.35, suppress: 0.55, flying: false, bright: 1, boost: 0 })).toBeCloseTo(0.35 * 0.45);
  });

  it('takes the flight brightness, capped at 1, while flying', () => {
    expect(glowOpacity({ group: 0.35, suppress: 0, flying: true, bright: 0.5, boost: 0 })).toBeCloseTo(0.175);
    expect(glowOpacity({ group: 0.35, suppress: 0, flying: true, bright: 1.6, boost: 0 })).toBeCloseTo(0.35);
  });

  it('lets the supernova boost raise the target above the fade', () => {
    expect(glowOpacity({ group: 0.35, suppress: 0, flying: false, bright: 1, boost: 0.8 })).toBeCloseTo(0.8);
    expect(glowOpacity({ group: 0.35, suppress: 0.5, flying: true, bright: 0.4, boost: 1.0 })).toBeCloseTo(1.0);
  });

  it('never lowers the fade with a boost and ignores a zero boost', () => {
    expect(glowOpacity({ group: 0.9, suppress: 0, flying: false, bright: 1, boost: 0.5 })).toBeCloseTo(0.9);
    expect(glowOpacity({ group: 0, suppress: 0, flying: false, bright: 1, boost: 0 })).toBe(0);
  });
});
