import { describe, it, expect } from 'vitest';
import card from '../src/components/ui/CompareCards.jsx?raw';
import { CARD_W, CARD_MIN, CARD_EDGE, TOP_CLEAR, BOTTOM_CLEAR, cardWidth, cardPlace } from '../src/utils/cardPlace';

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
