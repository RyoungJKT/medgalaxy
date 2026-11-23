import { describe, it, expect } from 'vitest';
import {
  labelCap,
  restCap,
  labelWidth,
  rectsOverlap,
  cullOverlaps,
  LABEL_CAP_MIN,
  LABEL_CAP_MAX,
  REST_CAP_MIN,
  REST_CAP_MAX,
  ROW_H,
  TOUR_LABEL_CAP,
  rectHitsDisc,
  tourCaptionRect,
  cullTourLabels,
  labelHeight,
  labelBlockHeight,
  captionHasGloss,
} from '../src/utils/labelLayout';

// A label rect at a given center-x/top, sized like a real disease name.
const L = (i, x, top, chars = 10, fs = 9, pinned = false) => ({
  i,
  x,
  top,
  w: labelWidth(chars, fs),
  h: ROW_H,
  pri: 0,
  pinned,
});

describe('labelCap', () => {
  it('leaves the desktop budget exactly where it was', () => {
    // 1440 / 36 = 40, the number the Time Machine has always used.
    expect(labelCap(1440)).toBe(40);
  });

  it('falls to the floor on a phone', () => {
    expect(labelCap(375)).toBe(LABEL_CAP_MIN);
    expect(labelCap(414)).toBe(LABEL_CAP_MIN);
  });

  it('scales in between and never exceeds the ceiling', () => {
    expect(labelCap(768)).toBe(21);
    expect(labelCap(1024)).toBe(28);
    expect(labelCap(2560)).toBe(LABEL_CAP_MAX);
    expect(labelCap(0)).toBe(LABEL_CAP_MIN);
  });
});

describe('restCap', () => {
  it('lands inside the 60-80 band at desktop widths', () => {
    expect(restCap(1440)).toBe(72);
    expect(restCap(1280)).toBeGreaterThanOrEqual(REST_CAP_MIN);
    expect(restCap(1280)).toBeLessThanOrEqual(REST_CAP_MAX);
  });

  it('never exceeds the ceiling on an ultrawide frame', () => {
    expect(restCap(2560)).toBe(REST_CAP_MAX);
  });

  it('never falls under the floor near the narrow boundary', () => {
    expect(restCap(768)).toBe(REST_CAP_MIN);
    expect(restCap(0)).toBe(REST_CAP_MIN);
  });

  it('is roomier than the tour cap at every desktop width', () => {
    for (const w of [768, 1024, 1280, 1440, 1920, 2560]) {
      expect(restCap(w)).toBeGreaterThanOrEqual(labelCap(w));
    }
  });
});

describe('rectsOverlap', () => {
  it('sees a horizontal collision on the same row', () => {
    // Two 10-character 9px labels are 54px wide; centers 30px apart collide.
    expect(rectsOverlap(L(0, 100, 200), L(1, 130, 200))).toBe(true);
  });

  it('clears labels far enough apart horizontally', () => {
    expect(rectsOverlap(L(0, 100, 200), L(1, 200, 200))).toBe(false);
  });

  it('clears labels on different rows at the same x', () => {
    expect(rectsOverlap(L(0, 100, 200), L(1, 100, 200 + ROW_H))).toBe(false);
    expect(rectsOverlap(L(0, 100, 200), L(1, 100, 200 + ROW_H - 1))).toBe(true);
  });

  it('is symmetric', () => {
    const a = L(0, 100, 200);
    const b = L(1, 120, 205);
    expect(rectsOverlap(a, b)).toBe(rectsOverlap(b, a));
  });
});

describe('cullOverlaps', () => {
  it('keeps the first of a colliding pair and drops the second', () => {
    const kept = cullOverlaps([L(0, 100, 200), L(1, 120, 200)]);
    expect(kept).toEqual([0]);
  });

  it('keeps everything that does not collide', () => {
    const kept = cullOverlaps([L(0, 100, 200), L(1, 300, 200), L(2, 100, 400)]);
    expect(kept).toEqual([0, 1, 2]);
  });

  it('respects call order as priority', () => {
    // Same two rects, opposite order: whichever comes first survives.
    expect(cullOverlaps([L(7, 100, 200), L(3, 118, 200)])).toEqual([7]);
    expect(cullOverlaps([L(3, 118, 200), L(7, 100, 200)])).toEqual([3]);
  });

  it('places pinned candidates regardless of collisions or budget', () => {
    const kept = cullOverlaps(
      [L(0, 100, 200), L(1, 105, 200), L(2, 110, 200, 10, 9, true)],
      1
    );
    expect(kept).toContain(2); // the frame's subject is never culled
    expect(kept).toContain(0);
    expect(kept).not.toContain(1);
  });

  it('spends the budget on non-pinned labels only', () => {
    const cands = [
      L(0, 50, 100, 10, 9, true),
      L(1, 250, 100),
      L(2, 450, 100),
      L(3, 650, 100),
    ];
    const kept = cullOverlaps(cands, 2);
    expect(kept).toEqual([0, 1, 2]);
  });

  it('applies the budget without culling when collide is false', () => {
    // The wide frame's path: overlaps are allowed, the cap is the discipline.
    const cands = [L(0, 100, 200), L(1, 105, 200), L(2, 110, 200)];
    expect(cullOverlaps(cands, 40, false)).toEqual([0, 1, 2]);
    expect(cullOverlaps(cands, 2, false)).toEqual([0, 1]);
  });

  it('culls a 153-name phone field down to a non-overlapping set', () => {
    // 153 labels stacked into a 375x812 frame, the round-2 measurement's shape.
    const cands = [];
    for (let i = 0; i < 153; i++) {
      cands.push(L(i, 40 + ((i * 37) % 300), 100 + ((i * 53) % 600), 12, 9));
    }
    const kept = cullOverlaps(cands, labelCap(375));
    expect(kept.length).toBeLessThanOrEqual(labelCap(375));
    const rects = kept.map((i) => cands.find((c) => c.i === i));
    for (let a = 0; a < rects.length; a++) {
      for (let b = a + 1; b < rects.length; b++) {
        expect(rectsOverlap(rects[a], rects[b])).toBe(false);
      }
    }
  });
});

describe('the tour labels', () => {
  // A crowded tour frame: 60 names scattered over a 1440 x 900 view, biggest
  // first, the pause subject among the smallest so only the pin can save it.
  const W = 1440, H = 900;
  const field = () => {
    const c = [];
    for (let i = 0; i < 60; i++) {
      const x = 60 + ((i * 197) % (W - 120));
      const top = 100 + ((i * 131) % (H - 300));
      c.push({ i, x, top, w: labelWidth(12, 9), h: ROW_H, pri: 100 - i, pinned: false });
    }
    return c;
  };
  const subject = 57;
  // Placeholder copy the length of a real tour card (no data figures typed in).
  const caption = { lines: ['x'.repeat(29), 'y'.repeat(45)] };
  const band = tourCaptionRect(caption, W, H, false, true);
  const disc = { x: 700, y: 420, r: 90 };

  it('caps the tour at 12', () => {
    expect(TOUR_LABEL_CAP).toBe(12);
    const kept = cullTourLabels(field(), TOUR_LABEL_CAP, -1, null, null);
    expect(kept.length).toBe(TOUR_LABEL_CAP);
  });

  it('keeps the pause subject among the 12, however small it is', () => {
    const kept = cullTourLabels(field(), TOUR_LABEL_CAP, subject, disc, band);
    expect(kept).toContain(subject);
    expect(kept.length).toBeLessThanOrEqual(TOUR_LABEL_CAP);
  });

  it('counts hover and selection inside the 12', () => {
    const c = field();
    c[3].pinned = true; c[40].pinned = true;
    const kept = cullTourLabels(c, TOUR_LABEL_CAP, subject, disc, band);
    expect(kept.length).toBeLessThanOrEqual(TOUR_LABEL_CAP);
    expect(kept).toContain(subject);
    expect(kept).toContain(3);
    expect(kept).toContain(40);
  });

  it("none overlaps the subject's disc or the caption band, or each other", () => {
    const c = field();
    const byI = new Map(c.map((r) => [r.i, { ...r }]));
    const kept = cullTourLabels(c, TOUR_LABEL_CAP, subject, disc, band);
    for (const i of kept) {
      if (i === subject) continue;
      expect(rectHitsDisc(byI.get(i), disc)).toBe(false);
      expect(rectsOverlap(byI.get(i), band)).toBe(false);
    }
    for (let a = 0; a < kept.length; a++) {
      for (let b = a + 1; b < kept.length; b++) {
        expect(rectsOverlap(byI.get(kept[a]), byI.get(kept[b]))).toBe(false);
      }
    }
  });

  it('the caption band sits where the card is: above the rail, centred', () => {
    expect(band).not.toBeNull();
    expect(band.x).toBe(W / 2);
    expect(band.top + band.h).toBeCloseTo(H - 178, 6);
    expect(band.h).toBeGreaterThan(60);
    expect(band.w).toBeGreaterThan(labelWidth(caption.lines[1].length, 13));
    expect(band.w).toBeLessThanOrEqual(W * 0.76 + 16);
    expect(tourCaptionRect(null, W, H, false, true)).toBeNull();
    const phone = tourCaptionRect(caption, 375, 812, true, true);
    expect(phone.top + phone.h).toBeCloseTo(812 - 150, 6);
    expect(phone.w).toBeLessThanOrEqual(375 * 0.9 + 16);
  });

  it('a disc test that is a disc, not a box', () => {
    const d = { x: 0, y: 0, r: 10 };
    expect(rectHitsDisc({ x: 0, top: -2, w: 4, h: 4 }, d)).toBe(true);
    // The box's corner region near (10, 10) is outside the circle.
    expect(rectHitsDisc({ x: 11, top: 8, w: 4, h: 4 }, d)).toBe(false);
    expect(rectHitsDisc({ x: 30, top: 0, w: 4, h: 4 }, d)).toBe(false);
  });
});

describe('a name with its plain description under it', () => {
  it('is one line box tall without a gloss', () => {
    expect(labelBlockHeight(15, 0)).toBe(labelHeight(15));
    expect(labelBlockHeight(9)).toBe(labelHeight(9));
  });

  it('stacks the gloss line box under the name line box', () => {
    expect(labelBlockHeight(16, 12)).toBe(labelHeight(16) + labelHeight(12));
    expect(labelBlockHeight(15, 11)).toBe(labelHeight(15) + labelHeight(11));
  });
});

describe('does a tour card already hold the subject\'s plain description (whole review I1)', () => {
  const g = 'a virus that weakens the body\'s defences';
  it('in any of its lines, its small line or its micro line, whatever the first letter\'s case', () => {
    expect(captionHasGloss({ lines: ['x'], micro: 'HIV/AIDS: a virus that weakens the body\'s defences.' }, g)).toBe(true);
    expect(captionHasGloss({ lines: ['x'], data: 'A virus that weakens the body\'s defences.' }, g)).toBe(true);
    expect(captionHasGloss({ lines: ['x', `It is ${g}.`] }, g)).toBe(true);
  });
  it('not when no line has it, nor with no card or no description', () => {
    expect(captionHasGloss({ lines: ['Rheumatic heart disease never surged at all.'], data: 'Its best year: 3 papers.' }, g)).toBe(false);
    expect(captionHasGloss(null, g)).toBe(false);
    expect(captionHasGloss({ lines: ['x'] }, '')).toBe(false);
  });
});
