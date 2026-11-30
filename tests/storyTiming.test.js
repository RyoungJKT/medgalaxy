import { describe, it, expect } from 'vitest';
import { readMs, stepMs, REVEAL_MS } from '../src/utils/storyTiming';

describe('readMs (reading time for a caption)', () => {
  it('never holds less than 3.5 s', () => {
    expect(readMs('')).toBe(3500);
    expect(readMs('short')).toBe(3500);
  });
  it('is 1200 + 55 ms per character once that passes the floor', () => {
    const s = 'x'.repeat(60);
    expect(readMs(s)).toBe(1200 + 55 * 60);
  });
  it('does not count line breaks as characters', () => {
    const a = 'a'.repeat(30) + '\n' + 'b'.repeat(30);
    expect(readMs(a)).toBe(1200 + 55 * 60);
  });
  it('sits exactly on the floor at the crossover', () => {
    // 1200 + 55 * n >= 3500 from n = 42 (3510)
    expect(readMs('x'.repeat(41))).toBe(3500);
    expect(readMs('x'.repeat(42))).toBe(3510);
  });
});

describe('stepMs (how long a step holds)', () => {
  it('adds the reveal for a subject step', () => {
    const caption = 'Sepsis\n11 million deaths every year';
    expect(REVEAL_MS).toBe(2450);
    expect(stepMs({ id: 3, supernova: true, kind: 'deaths', caption })).toBe(2450 + readMs(caption));
  });
  it('treats index 0 as a subject', () => {
    expect(stepMs({ id: 0, caption: 'a' })).toBe(2450 + 3500);
  });
  it('adds no reveal for a closing line', () => {
    const caption = 'Science is paying attention here.';
    expect(stepMs({ kind: 'none', caption })).toBe(readMs(caption));
  });
});
