import { describe, it, expect } from 'vitest';
import { hudRank, hudPapers, barHeight, hudTop, HUD } from '../src/utils/cineHud';

// clockBlockPx(true) in src/components/MinuteStory.jsx: the phone clock
// block's bottom edge (16 + 22 x 1.1 + 4 + 12 x 1.3 + 4 + 12 x 1.35).
const clockBlockPx = () => 80;

describe('hudRank', () => {
  it('names the rank and the count it is out of', () => {
    expect(hudRank(7, 153)).toEqual({ big: '7th', small: 'most studied of 153' });
  });
  it('rounds a spinning rank to the nearest place', () => {
    expect(hudRank(1.2, 153).big).toBe('1st');
    expect(hudRank(1.6, 153).big).toBe('2nd');
    expect(hudRank(12.4, 153).big).toBe('12th');
    expect(hudRank(152.7, 153).big).toBe('153rd');
  });
  it('never shows a place outside 1 to n', () => {
    expect(hudRank(0.2, 153).big).toBe('1st');
    expect(hudRank(160, 153).big).toBe('153rd');
  });
  it('writes the count through fmtFull', () => {
    expect(hudRank(3, 1530).small).toBe('most studied of 1,530');
  });
});

describe('hudPapers', () => {
  it('counts research papers in the plural', () => {
    expect(hudPapers(803)).toBe('803 research papers');
    expect(hudPapers(0)).toBe('0 research papers');
  });
  it('uses the singular for one', () => {
    expect(hudPapers(1)).toBe('1 research paper');
  });
  it('groups thousands', () => {
    expect(hudPapers(1234567)).toBe('1,234,567 research papers');
  });
});

describe('barHeight', () => {
  it('is about 7 percent of the height on a computer, whole pixels', () => {
    expect(barHeight(900, false)).toBe(63);
    expect(barHeight(720, false)).toBe(50);
    expect(Number.isInteger(barHeight(777, false))).toBe(true);
    expect(barHeight(777, false) / 777).toBeCloseTo(0.07, 2);
  });
  it('is about 4.5 percent of the height on a phone, whole pixels', () => {
    expect(barHeight(844, true)).toBe(38);
    expect(barHeight(640, true)).toBe(29);
    expect(Number.isInteger(barHeight(701, true))).toBe(true);
    expect(barHeight(701, true) / 701).toBeCloseTo(0.045, 2);
  });
});

describe('the counter block on a phone fits the band the camera keeps clear', () => {
  // The camera frames its map below clockBlockPx(true) plus a margin, so the
  // block (a single row on a phone: the rank, the two lines beside it) must
  // end above that line at every phone height.
  for (const vh of [640, 700, 844, 932]) {
    it(`at ${vh} px tall`, () => {
      const bottom = hudTop(vh, true) + HUD.mobile.rowPx;
      expect(bottom).toBeLessThanOrEqual(clockBlockPx(true) + 8);
    });
  }
  it('sits below the top bar', () => {
    expect(hudTop(844, true)).toBeGreaterThan(barHeight(844, true));
    expect(hudTop(900, false)).toBeGreaterThan(barHeight(900, false));
  });
});
