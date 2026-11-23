import { describe, it, expect } from 'vitest';
import {
  storyLabelPlan,
  storyKeepOut,
  rectsOverlap,
  labelWidth,
  labelHeight,
  STORY_KEEP_MARGIN,
} from '../src/utils/labelLayout';

// A label box (centre x, top) the size of a name of `chars` at `fs` px.
const B = (x, top, chars = 12, fs = 11) => ({ x, top, w: labelWidth(chars, fs), h: labelHeight(fs) });

// A field of n spheres; radii fall with the index unless given.
function field(n, radii) {
  return {
    radii: radii || Array.from({ length: n }, (_, i) => n - i),
    boxes: Array.from({ length: n }, () => null),
  };
}

describe('storyKeepOut', () => {
  it('grows the caption and the clock by 8 px each, centre-anchored like the labels', () => {
    const k = storyKeepOut({
      width: 1440, height: 900,
      captionRect: { left: 420, top: 640, width: 600, height: 150 },
      clockRect: { left: 640, top: 20, width: 160, height: 60 },
    });
    expect(STORY_KEEP_MARGIN).toBe(8);
    expect(k).toHaveLength(2);
    expect(k[0]).toEqual({ x: 720, top: 632, w: 616, h: 166 });
    expect(k[1]).toEqual({ x: 720, top: 12, w: 176, h: 76 });
  });

  it('a caption not yet measured stays clear of the shade: the bottom 38 percent', () => {
    const k = storyKeepOut({ width: 1000, height: 1000, captionRect: undefined, clockRect: null });
    expect(k).toHaveLength(1);
    expect(k[0].x).toBe(500);
    expect(k[0].w).toBeGreaterThanOrEqual(1000);
    expect(k[0].top).toBeCloseTo(1000 - 380 - 8, 6);
    expect(k[0].top + k[0].h).toBeGreaterThanOrEqual(1000);
  });

  it('no caption on screen and no clock: nothing to stay clear of', () => {
    expect(storyKeepOut({ width: 800, height: 600, captionRect: null, clockRect: null })).toEqual([]);
  });

  it('takes a DOMRect-like box with right and bottom', () => {
    const k = storyKeepOut({ width: 400, height: 800, captionRect: { left: 50, top: 600, right: 350, bottom: 700 }, clockRect: null });
    expect(k[0]).toEqual({ x: 200, top: 592, w: 316, h: 116 });
  });
});

describe('storyLabelPlan', () => {
  it('puts the subject first, however small it is', () => {
    const f = field(6);
    for (let i = 0; i < 6; i++) f.boxes[i] = B(100 + i * 200, 100);
    const out = storyLabelPlan({ subject: 5, pinned: [], cap: 3, live: [], ...f, keepOut: [] });
    expect(out[0]).toBe(5);
    expect(out).toEqual([5, 0, 1, 2]);
  });

  it('a pinned index beats a larger unpinned sphere, and a pinned name is not counted in the cap', () => {
    const f = field(4);
    // 0 is the largest sphere; 3 the smallest. 0 and 3 overlap.
    f.boxes[0] = B(300, 100);
    f.boxes[3] = B(310, 102);
    f.boxes[1] = B(800, 100);
    f.boxes[2] = B(1200, 100);
    const out = storyLabelPlan({ subject: -1, pinned: [3], cap: 1, live: [], ...f, keepOut: [] });
    expect(out[0]).toBe(3);
    expect(out).not.toContain(0);
    expect(out).toEqual([3, 1]);
  });

  it('a live index is added beyond the cap', () => {
    const f = field(5);
    for (let i = 0; i < 5; i++) f.boxes[i] = B(100 + i * 250, 100);
    const out = storyLabelPlan({ subject: -1, pinned: [], cap: 2, live: [4], ...f, keepOut: [] });
    expect(out).toEqual([4, 0, 1]);
  });

  it('a cap of 0 still names the subject, the pinned and the live', () => {
    const f = field(5);
    for (let i = 0; i < 5; i++) f.boxes[i] = B(100 + i * 250, 100);
    expect(storyLabelPlan({ subject: 2, pinned: [4], cap: 0, live: [3], ...f, keepOut: [] })).toEqual([2, 4, 3]);
  });

  it('drops a box inside the caption rectangle', () => {
    const f = field(3);
    const keepOut = storyKeepOut({ width: 1440, height: 900, captionRect: { left: 400, top: 650, width: 640, height: 140 }, clockRect: null });
    f.boxes[0] = B(720, 700);  // inside the caption
    f.boxes[1] = B(200, 300);
    f.boxes[2] = B(1200, 300);
    const out = storyLabelPlan({ subject: -1, pinned: [0], cap: 5, live: [], ...f, keepOut });
    expect(out).toEqual([1, 2]);
  });

  it("moves the subject's box above the caption first, and keeps it", () => {
    const f = field(2);
    const keepOut = storyKeepOut({ width: 1440, height: 900, captionRect: { left: 400, top: 650, width: 640, height: 140 }, clockRect: null });
    f.boxes[0] = B(720, 700, 20, 16);
    f.boxes[1] = B(200, 300);
    const out = storyLabelPlan({ subject: 0, pinned: [], cap: 5, live: [], ...f, keepOut });
    expect(out[0]).toBe(0);
    expect(f.boxes[0].top).toBeCloseTo(keepOut[0].top - f.boxes[0].h, 6);
    expect(rectsOverlap(f.boxes[0], keepOut[0])).toBe(false);
  });

  it("moves the subject's box below the clock when that is nearer", () => {
    const f = field(1);
    const keepOut = storyKeepOut({ width: 1440, height: 900, captionRect: null, clockRect: { left: 640, top: 20, width: 160, height: 60 } });
    f.boxes[0] = B(720, 40, 20, 16);
    const out = storyLabelPlan({ subject: 0, pinned: [], cap: 0, live: [], ...f, keepOut });
    expect(out).toEqual([0]);
    expect(f.boxes[0].top).toBeCloseTo(keepOut[0].top + keepOut[0].h, 6);
  });

  it('drops the subject when no clear place is left inside the limits', () => {
    const f = field(1);
    const keepOut = storyKeepOut({ width: 1440, height: 900, captionRect: { left: 0, top: 100, width: 1440, height: 800 }, clockRect: null });
    f.boxes[0] = B(720, 500, 20, 16);
    const out = storyLabelPlan({ subject: 0, pinned: [], cap: 0, live: [], ...f, keepOut, limits: { top: 90, bottom: 900 } });
    expect(out).toEqual([]);
  });

  it('a moved subject still never lands on another keep-out rectangle', () => {
    const f = field(1);
    // The clock sits just above the caption: above the caption is the clock.
    const keepOut = storyKeepOut({
      width: 1440, height: 900,
      captionRect: { left: 400, top: 120, width: 640, height: 700 },
      clockRect: { left: 640, top: 20, width: 160, height: 90 },
    });
    f.boxes[0] = B(720, 400, 20, 16);
    const out = storyLabelPlan({ subject: 0, pinned: [], cap: 0, live: [], ...f, keepOut, limits: { top: 0, bottom: 900 } });
    if (out.length) for (const k of keepOut) expect(rectsOverlap(f.boxes[0], k)).toBe(false);
  });

  it('skips indices with no box (off screen) and does not count them', () => {
    const f = field(4);
    f.boxes[1] = B(100, 100);
    f.boxes[3] = B(600, 100);
    expect(storyLabelPlan({ subject: 0, pinned: [2], cap: 5, live: [], ...f, keepOut: [] })).toEqual([1, 3]);
  });

  it('names each index once, also when it is subject, pinned and live at once', () => {
    const f = field(3);
    for (let i = 0; i < 3; i++) f.boxes[i] = B(100 + i * 300, 100);
    const out = storyLabelPlan({ subject: 1, pinned: [1, 2], cap: 3, live: [1, 2], ...f, keepOut: [] });
    expect(out).toEqual([1, 2, 0]);
  });

  it('on a crowded field: nothing overlaps another name or a keep-out rectangle', () => {
    // A deterministic scatter of 153 names over a phone frame.
    const n = 153;
    const f = field(n);
    let s = 7;
    const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
    for (let i = 0; i < n; i++) f.boxes[i] = B(20 + rnd() * 350, 20 + rnd() * 800, 6 + Math.floor(rnd() * 20), 10);
    f.boxes[40] = B(195, 700, 24, 14); // the subject, under the caption
    const keepOut = storyKeepOut({
      width: 390, height: 844,
      captionRect: { left: 30, top: 620, width: 330, height: 130 },
      clockRect: { left: 140, top: 16, width: 110, height: 50 },
    });
    const out = storyLabelPlan({ subject: 40, pinned: [3, 77, 120], cap: 8, live: [9, 60], ...f, keepOut, limits: { top: 0, bottom: 844 } });
    expect(out[0]).toBe(40);
    expect(new Set(out).size).toBe(out.length);
    for (let a = 0; a < out.length; a++) {
      for (const k of keepOut) expect(rectsOverlap(f.boxes[out[a]], k)).toBe(false);
      for (let b = a + 1; b < out.length; b++) expect(rectsOverlap(f.boxes[out[a]], f.boxes[out[b]])).toBe(false);
    }
    // At most the subject, three pinned, two live and eight more.
    expect(out.length).toBeLessThanOrEqual(1 + 3 + 2 + 8);
  });

  it("drops a name that lies on another sphere's disc, but never the subject's", () => {
    const f = field(3);
    // Sphere 0 is drawn large at (400, 400); 1's name falls on it, 2's is clear.
    f.boxes[0] = B(400, 300, 12, 16);
    f.boxes[1] = B(420, 380);
    f.boxes[2] = B(900, 380);
    const discs = [{ i: 0, x: 400, y: 400, r: 80 }, { i: 2, x: 900, y: 480, r: 60 }];
    expect(storyLabelPlan({ subject: -1, pinned: [1], cap: 5, live: [], ...f, keepOut: [], discs })).toEqual([0, 2]);
    // The subject keeps its name even on another disc.
    const g = field(2);
    g.boxes[0] = B(400, 300);
    g.boxes[1] = B(420, 380);
    expect(storyLabelPlan({ subject: 1, pinned: [], cap: 5, live: [], ...g, keepOut: [], discs: [{ i: 0, x: 400, y: 400, r: 80 }] })).toEqual([1, 0]);
  });

  it('fills a given out array in place and returns it', () => {
    const f = field(3);
    for (let i = 0; i < 3; i++) f.boxes[i] = B(100 + i * 300, 100);
    const out = [99, 98, 97, 96];
    const res = storyLabelPlan({ subject: -1, pinned: [], cap: 2, live: [], ...f, keepOut: [], out });
    expect(res).toBe(out);
    expect(out).toEqual([0, 1]);
  });
});
