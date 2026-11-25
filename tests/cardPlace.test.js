import { describe, it, expect } from 'vitest';
import card from '../src/components/ui/CompareCards.jsx?raw';
import drift from '../src/components/IdleDrift.jsx?raw';
import { CARD_W, CARD_MIN, CARD_EDGE, CARD_STEP, TOP_CLEAR, BOTTOM_CLEAR, cardWidth, cardPlace, widthAim, steadyWidth } from '../src/utils/cardPlace';
import { IDLE_AMP, IDLE_REACH, withinIdle } from '../src/utils/idle';

// The card beside a selected disease follows its sphere, and a sphere at rest
// never stops moving (it idles a few pixels a second). A place snapped to
// whole pixels stands still for several frames and then jumps one: the card
// stutters beside a sphere that glides. So the place keeps its fractions.

const VW = 1440;
const VH = 900;
const W = 380;
const H = 460;

describe('where the card stands', () => {
  it('keeps the fractions of a pixel: its right edge at the aim, its middle at the aim', () => {
    const p = cardPlace(700.25, 400.6, W, H, VW, VH);
    expect(p.left).toBeCloseTo(700.25 - W, 6);
    expect(p.top).toBeCloseTo(400.6 - H / 2, 6);
  });

  it('moves on every frame of a slow glide, by as much as the sphere moved', () => {
    // 6 px a second at 60 frames a second, across and down.
    let last = cardPlace(700, 400, W, H, VW, VH);
    for (let f = 1; f <= 120; f++) {
      const p = cardPlace(700 + f * 0.1, 400 + f * 0.07, W, H, VW, VH);
      expect(p.left - last.left).toBeCloseTo(0.1, 6);
      expect(p.top - last.top).toBeCloseTo(0.07, 6);
      last = p;
    }
  });

  it('stays on screen: never past the left or right edge, never over the top rows or the story row', () => {
    const farLeft = cardPlace(40.4, 400, W, H, VW, VH);
    expect(farLeft.left).toBe(CARD_EDGE);
    const farRight = cardPlace(VW + 300, 400, W, H, VW, VH);
    expect(farRight.left + W).toBe(VW - CARD_EDGE);
    const high = cardPlace(700, -50, W, H, VW, VH);
    expect(high.top).toBe(TOP_CLEAR);
    const low = cardPlace(700, VH + 50, W, H, VW, VH);
    expect(low.top + H).toBe(VH - BOTTOM_CLEAR);
  });

  it('in a window too short for the card, stands in the middle of the room there is', () => {
    const p = cardPlace(700, 123.4, W, 700, VW, 600);
    expect(p.top + 350).toBe((TOP_CLEAR + 600 - BOTTOM_CLEAR) / 2);
  });
});

describe("the card's width", () => {
  it('is a whole number of pixels, the full width wherever there is room', () => {
    for (const ax of [700, 700.25, 700.5, 700.75, 1200.9]) {
      expect(cardWidth(ax, VW)).toBe(CARD_W);
    }
  });

  it('gives way in a narrow place, in whole pixels, down to its least width', () => {
    expect(cardWidth(350.4, 1024)).toBe(350 - CARD_EDGE);
    expect(cardWidth(350.6, 1024)).toBe(351 - CARD_EDGE);
    expect(cardWidth(120, 1024)).toBe(CARD_MIN);
    expect(Number.isInteger(cardWidth(333.33, 1024))).toBe(true);
    expect(cardWidth(700, 320)).toBe(CARD_MIN);
  });
});

describe('CompareCards.jsx follows the sphere without React', () => {
  it('writes the place to the element as a transform, from a fixed left 0 and top 0', () => {
    expect(card).toMatch(/el\.style\.transform = /);
    expect(card).toMatch(/translate3d\(/);
    expect(card).toMatch(/left: 0, top: 0/);
    expect(card).toMatch(/willChange: 'transform'/);
    expect(card).toMatch(/from '\.\.\/\.\.\/utils\/cardPlace';/);
  });

  it('never rounds the place to whole pixels and holds no position in React state', () => {
    expect(card).not.toMatch(/Math\.round\(s[xy]/);
    expect(card).not.toMatch(/setPos\(/);
    expect(card).not.toMatch(/translateY\(-50%\)/);
  });
});

// In a narrow window the card gives way to the sphere and narrows. A width
// worked out from where the sphere is this frame changes a pixel at a time as
// the sphere idles, and the words are laid out again each time: lines wrap
// and unwrap and the card jumps. So while the sphere idles, the width is
// taken from the furthest left the idle can carry it, which holds still.
describe("the card's width beside an idling sphere", () => {
  it('holds one width for the whole idle, and that width never puts the card over the window edge', () => {
    const vw = 1100;
    const restAx = 372;      // the aim with the sphere at its resting place
    const reachPx = 46;      // how far the idle carries it on screen
    const w = cardWidth(widthAim(restAx, restAx, reachPx, true), vw);
    expect(w).toBe(Math.round(restAx - reachPx) - CARD_EDGE);
    for (let k = -100; k <= 100; k++) {
      const ax = restAx + (reachPx * k) / 100;
      expect(cardWidth(widthAim(ax, restAx, reachPx, true), vw)).toBe(w);
      const p = cardPlace(ax, 400, w, H, vw, 800);
      // Free to follow the whole way: its right edge at the aim, never held at the edge.
      expect(p.left + w).toBeCloseTo(ax, 6);
      expect(p.left).toBeGreaterThanOrEqual(CARD_EDGE - 1e-9);
    }
  });

  it('follows the sphere itself when it is not idling (another layout, a flight between two)', () => {
    expect(widthAim(350.4, 900, 46, false)).toBe(350.4);
  });

  it('knows an idling sphere by its distance from its resting place', () => {
    const rest = [100, -40, 7];
    expect(withinIdle([100 + IDLE_AMP[0], -40 - IDLE_AMP[1], 7 + IDLE_AMP[2]], rest)).toBe(true);
    expect(withinIdle(rest, rest)).toBe(true);
    expect(withinIdle([100 + IDLE_REACH + 5, -40, 7], rest)).toBe(false);
    expect(withinIdle([100, -40, 7], null)).toBe(false);
    expect(IDLE_REACH).toBeCloseTo(Math.hypot(12, 12, 10), 9);
  });

  it('the idle itself and the card read the same reach', () => {
    expect(drift).toMatch(/from '\.\.\/utils\/idle';/);
    expect(drift).toMatch(/IDLE_AMP\[0\] \* a/);
    expect(drift).toMatch(/IDLE_AMP\[1\] \* a/);
    expect(drift).toMatch(/IDLE_AMP\[2\] \* a/);
    expect(card).toMatch(/withinIdle\(/);
    expect(card).toMatch(/IDLE_REACH/);
  });
});

// The camera itself breathes while a disease is selected, so the room for the
// card changes by a pixel or two all the time. A width that tracked it would
// lay the words out again at every pixel. The width moves in steps, at once
// when the card must give way and only with room to spare when it may grow.
describe("the card's width holds while the camera breathes", () => {
  it('stands on a step, never wider than the room', () => {
    expect(steadyWidth(null, CARD_W)).toBe(CARD_W);
    expect(steadyWidth(null, 364)).toBe(360);
    expect(steadyWidth(null, 359)).toBe(340);
    expect(steadyWidth(null, CARD_MIN)).toBe(CARD_MIN);
    for (let room = CARD_MIN; room <= CARD_W; room++) {
      const w = steadyWidth(null, room);
      expect(w).toBeLessThanOrEqual(room);
      expect((w - CARD_MIN) % CARD_STEP).toBe(0);
    }
  });

  it('does not change while the room wanders a few pixels', () => {
    let w = steadyWidth(null, 364);
    for (const room of [363, 364, 365, 366, 362, 361, 360, 367, 370, 375, 379, 380, 372, 364]) {
      w = steadyWidth(w, room);
      expect(w).toBe(360);
    }
  });

  it('gives way at once, and grows only with half a step to spare', () => {
    expect(steadyWidth(360, 359)).toBe(340);
    expect(steadyWidth(360, 301)).toBe(CARD_MIN);
    expect(steadyWidth(340, 360)).toBe(340);
    expect(steadyWidth(340, 340 + CARD_STEP + CARD_STEP / 2 - 1)).toBe(340);
    expect(steadyWidth(340, 340 + CARD_STEP + CARD_STEP / 2)).toBe(360);
    expect(steadyWidth(CARD_MIN, CARD_W)).toBe(CARD_W);
  });

  it('CompareCards.jsx takes its width through it', () => {
    expect(card).toMatch(/steadyWidth\(/);
  });
});
