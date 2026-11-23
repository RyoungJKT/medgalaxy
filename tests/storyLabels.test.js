import { describe, it, expect } from 'vitest';
import {
  storyLabelPlan,
  storyKeepOut,
  rectsOverlap,
  labelWidth,
  labelHeight,
  STORY_KEEP_MARGIN,
  subjectGate,
  captionNextRect,
} from '../src/utils/labelLayout';
import { labelTopLimit, labelEdgeR } from '../src/components/NodeLabels';
import { GROUP, ringDrawn, RING_ALPHA_SOLID, RING_LINE_MIN } from '../src/utils/lookState';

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

  it('keeps the next caption\'s predicted place clear too, beside the last one measured', () => {
    const last = { left: 420, top: 640, width: 600, height: 150 };
    const next = { left: 300, top: 600, width: 840, height: 190 };
    const k = storyKeepOut({ width: 1440, height: 900, captionRect: last, captionNext: next, clockRect: null });
    expect(k).toHaveLength(2);
    expect(k[0]).toEqual({ x: 720, top: 632, w: 616, h: 166 });
    expect(k[1]).toEqual({ x: 720, top: 592, w: 856, h: 206 });
    // With nothing measured yet, the shade band and the prediction.
    expect(storyKeepOut({ width: 1440, height: 900, captionRect: undefined, captionNext: next, clockRect: null })).toHaveLength(2);
  });

  it('the next caption\'s place: its block above the fixed bottom edge, centred, the line width wide', () => {
    const r = captionNextRect({ width: 1440, height: 900, bottom: 110, blockH: 120, maxW: 0.92 * 1440 });
    expect(r.left + r.width / 2).toBeCloseTo(720, 9);
    expect(r.top + r.height).toBeCloseTo(900 - 110, 9);
    expect(r.height).toBe(120);
    expect(r.width).toBeCloseTo(0.92 * 1440, 9);
    expect(captionNextRect({ width: 1440, height: 900, bottom: 110, blockH: 0, maxW: 100 })).toBe(null);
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

  it("the film's names (subject only, cap 0, caption not measured): the hero alone, clear of the shade band", () => {
    const f = field(6);
    for (let i = 0; i < 6; i++) f.boxes[i] = B(150 + i * 200, 250);
    const keepOut = storyKeepOut({ width: 1440, height: 900, captionRect: undefined, clockRect: null });
    const out = storyLabelPlan({ subject: 4, pinned: [], cap: 0, live: [], ...f, keepOut });
    expect(out).toEqual([4]);
    const b = f.boxes[4];
    expect(keepOut.some((k) => rectsOverlap(b, k))).toBe(false);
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
    // Above the caption is the clock and above the clock is off the frame, so
    // the only clear place is under the caption.
    expect(out).toEqual([0]);
    expect(f.boxes[0].top).toBeCloseTo(keepOut[0].top + keepOut[0].h, 6);
    for (const k of keepOut) expect(rectsOverlap(f.boxes[0], k)).toBe(false);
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

  it("drops a further or live name that lies on another sphere's disc, but never the subject's", () => {
    const f = field(3);
    // Sphere 0 is drawn large at (400, 400); 1's name falls on it, 2's is clear.
    f.boxes[0] = B(400, 300, 12, 16);
    f.boxes[1] = B(420, 380);
    f.boxes[2] = B(900, 380);
    const discs = [{ i: 0, x: 400, y: 400, r: 80 }, { i: 2, x: 900, y: 480, r: 60 }];
    expect(storyLabelPlan({ subject: -1, pinned: [], cap: 5, live: [], ...f, keepOut: [], discs })).toEqual([0, 2]);
    expect(storyLabelPlan({ subject: -1, pinned: [], cap: 5, live: [1], ...f, keepOut: [], discs })).toEqual([0, 2]);
    // The subject keeps its name even on another disc.
    const g = field(2);
    g.boxes[0] = B(400, 300);
    g.boxes[1] = B(420, 380);
    expect(storyLabelPlan({ subject: 1, pinned: [], cap: 5, live: [], ...g, keepOut: [], discs: [{ i: 0, x: 400, y: 400, r: 80 }] })).toEqual([1, 0]);
  });

  describe('a pinned name on another sphere', () => {
    // Sphere 0 drawn large at (400, 400), r 80. Pinned 1's usual place
    // (top 380) is on it; its own sphere is small, and below it is top 520.
    const setup = () => {
      const f = field(3);
      f.boxes[0] = B(400, 300, 12, 16);
      f.boxes[1] = { ...B(440, 380), below: 520 };
      const discs = [{ i: 0, x: 400, y: 400, r: 80 }];
      return { f, discs };
    };

    it('is moved below its own sphere when that place is clear', () => {
      const { f, discs } = setup();
      const out = storyLabelPlan({ subject: -1, pinned: [1], cap: 5, live: [], ...f, keepOut: [], discs });
      expect(out).toEqual([1, 0]);
      expect(f.boxes[1].top).toBe(520);
    });

    it('keeps its usual place on the disc when below is not free', () => {
      const { f, discs } = setup();
      // Below is taken by the subject's name (2), placed first.
      f.boxes[2] = B(440, 515, 20, 16);
      const out = storyLabelPlan({ subject: 2, pinned: [1], cap: 5, live: [], ...f, keepOut: [], discs });
      expect(out).toEqual([2, 1, 0]);
      expect(f.boxes[1].top).toBe(380);
      // Below is the caption.
      const g = setup();
      const keepOut = storyKeepOut({ width: 1440, height: 900, captionRect: { left: 300, top: 510, width: 400, height: 100 }, clockRect: null });
      expect(storyLabelPlan({ subject: -1, pinned: [1], cap: 0, live: [], ...g.f, keepOut, discs: g.discs })).toEqual([1]);
      expect(g.f.boxes[1].top).toBe(380);
      // Below is outside the limits.
      const h = setup();
      expect(storyLabelPlan({ subject: -1, pinned: [1], cap: 0, live: [], ...h.f, keepOut: [], discs: h.discs, limits: { top: 0, bottom: 530 } })).toEqual([1]);
      expect(h.f.boxes[1].top).toBe(380);
    });

    it('on a name already placed, moves below its own sphere when that is clear', () => {
      const f = field(3);
      f.boxes[2] = B(440, 382, 20, 16);            // the subject's name, on 1's usual place
      f.boxes[1] = { ...B(440, 380), below: 520 };
      const out = storyLabelPlan({ subject: 2, pinned: [1], cap: 0, live: [], ...f, keepOut: [] });
      expect(out).toEqual([2, 1]);
      expect(f.boxes[1].top).toBe(520);
    });

    it('on a name already placed, takes the place below even when that lies on another sphere', () => {
      const f = field(3);
      f.boxes[2] = B(440, 382, 20, 16);            // the subject's name, on 1's usual place
      f.boxes[1] = { ...B(440, 380), below: 520 };
      const discs = [{ i: 0, x: 440, y: 560, r: 50 }];
      const out = storyLabelPlan({ subject: 2, pinned: [1], cap: 0, live: [], ...f, keepOut: [], discs });
      expect(out).toEqual([2, 1]);
      expect(f.boxes[1].top).toBe(520);
    });

    it('is still dropped on the caption, on a name already placed, or with its sphere out of the frame', () => {
      const { f, discs } = setup();
      const keepOut = storyKeepOut({ width: 1440, height: 900, captionRect: { left: 300, top: 370, width: 400, height: 60 }, clockRect: null });
      expect(storyLabelPlan({ subject: -1, pinned: [1], cap: 0, live: [], ...f, keepOut, discs })).toEqual([]);
      const g = setup();
      g.f.boxes[2] = B(440, 382, 20, 16);
      // On the subject's name, and below its sphere is out of the limits.
      expect(storyLabelPlan({ subject: 2, pinned: [1], cap: 0, live: [], ...g.f, keepOut: [], discs: g.discs, limits: { top: 0, bottom: 530 } })).toEqual([2]);
      const h = setup();
      h.f.boxes[1].ax = 1500; h.f.boxes[1].ay = 420;
      expect(storyLabelPlan({ subject: -1, pinned: [1], cap: 0, live: [], ...h.f, keepOut: [], discs: h.discs, frame: { width: 1440, height: 900 } })).toEqual([]);
    });
  });

  it('drops any name but the subject\'s whose own sphere is outside the frame', () => {
    const f = field(4);
    const frame = { width: 390, height: 844 };
    f.boxes[0] = { ...B(60, 100), ax: -30, ay: 140 };   // left of the frame
    f.boxes[1] = { ...B(200, 300), ax: 200, ay: 340 };  // inside
    f.boxes[2] = { ...B(330, 800), ax: 330, ay: 900 };  // below the frame
    f.boxes[3] = { ...B(300, 500), ax: 420, ay: 540 };  // the subject, right of the frame
    expect(storyLabelPlan({ subject: 3, pinned: [2], cap: 5, live: [0], ...f, keepOut: [], frame })).toEqual([3, 1]);
    // Without a frame, or without a sphere centre, nothing is dropped for it.
    expect(storyLabelPlan({ subject: 3, pinned: [2], cap: 5, live: [0], ...f, keepOut: [] })).toEqual([3, 2, 0, 1]);
  });

  it('a held subject is not drawn, and not named as one of the rest', () => {
    const f = field(3);
    for (let i = 0; i < 3; i++) f.boxes[i] = B(100 + i * 300, 100);
    expect(storyLabelPlan({ subject: 0, pinned: [], cap: 5, live: [], ...f, keepOut: [], holdSubject: true })).toEqual([1, 2]);
    expect(storyLabelPlan({ subject: 0, pinned: [], cap: 5, live: [], ...f, keepOut: [], holdSubject: false })).toEqual([0, 1, 2]);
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

describe('the top of the frame a name may use (round 2)', () => {
  it('a story keeps only the bezel: the header band is not kept, revealed or not', () => {
    expect(labelTopLimit(true, true)).toBe(labelTopLimit(true, false));
    expect(labelTopLimit(true, true)).toBeLessThan(labelTopLimit(false, true));
  });
  it('home and the Time Machine keep the header band once the header is revealed', () => {
    expect(labelTopLimit(false, true)).toBe(90);
    expect(labelTopLimit(false, false)).toBe(labelTopLimit(true, true));
  });
});

describe('the edge a two-line name sits above (round 2)', () => {
  const G = GROUP.GLOBAL;
  it('the papers ring when it is drawn and larger than the ball', () => {
    expect(labelEdgeR(10, 25, 1, 1, 1, 0, G)).toBe(25);
  });
  it('the ball when it is the larger', () => {
    expect(labelEdgeR(30, 25, 1, 1, 1, 0, G)).toBe(30);
  });
  it('the ball when no ring is drawn: hidden, absent, dimmed below the line the shader draws', () => {
    expect(labelEdgeR(10, 25, 0, 1, 1, 0, G)).toBe(10);
    expect(labelEdgeR(10, 25, 1, 0, 1, 0, G)).toBe(10);
    const faint = (RING_LINE_MIN / RING_ALPHA_SOLID) * 0.9;
    expect(ringDrawn(faint, G)).toBe(false);
    expect(labelEdgeR(10, 25, 1, 1, faint, 0, G)).toBe(10);
  });
  it('a spark swells the ring as the shader does (up to 60 percent)', () => {
    expect(labelEdgeR(10, 25, 1, 1, 1, 1, G)).toBeCloseTo(40, 9);
    expect(labelEdgeR(10, 25, 1, 1, 1, 0.5, G)).toBeCloseTo(32.5, 9);
    expect(labelEdgeR(10, 25, 1, 1, 1, 3, G)).toBeCloseTo(40, 9);
  });
});

describe('the subject waits for its sphere to enter the frame (whole review M3)', () => {
  const frame = { width: 390, height: 844 };
  it('held while its sphere is out of the frame, shown from the first frame it is in, and kept after', () => {
    const gate = {};
    const sl = { subject: 4 };
    const out = { ...B(200, 100), ax: 420, ay: 300 };
    const inF = { ...B(200, 100), ax: 380, ay: 300 };
    expect(subjectGate(gate, sl, 4, out, frame)).toBe(false);
    expect(subjectGate(gate, sl, 4, null, frame)).toBe(false);
    expect(subjectGate(gate, sl, 4, inF, frame)).toBe(true);
    // Once shown it stays, as today, when the sphere leaves again.
    expect(subjectGate(gate, sl, 4, out, frame)).toBe(true);
  });
  it('a new names object or a new subject waits again', () => {
    const gate = {};
    const a = { subject: 4 }, b = { subject: 4 };
    const inF = { ...B(200, 100), ax: 200, ay: 300 };
    const out = { ...B(200, 100), ax: -20, ay: 300 };
    expect(subjectGate(gate, a, 4, inF, frame)).toBe(true);
    expect(subjectGate(gate, b, 4, out, frame)).toBe(false);
    expect(subjectGate(gate, b, 5, inF, frame)).toBe(true);
    expect(subjectGate(gate, b, 6, out, frame)).toBe(false);
  });
  it('no subject: nothing to hold', () => {
    expect(subjectGate({}, { subject: -1 }, -1, null, frame)).toBe(true);
  });
});
