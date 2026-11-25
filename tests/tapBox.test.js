import { describe, it, expect } from 'vitest';
import source from '../src/components/ui/Tooltip.jsx?raw';
import drift from '../src/components/IdleDrift.jsx?raw';
import { phoneCardPlace, PHONE_MAX_W, PHONE_SIDE_W, PHONE_GUTTER, PHONE_FOOT, PHONE_HEAD } from '../src/components/ui/Tooltip.jsx';

// The box a tap opens on a phone. It used to sit in the strip between the
// sphere and the edge of the screen, squeezed to a few words a line. It is
// now a card with one place of its own, wide enough for the same plain
// wording the box on a computer has.
describe('the phone card\'s place', () => {
  it('is across the foot of the screen, above the key, centred', () => {
    const p = phoneCardPlace();
    expect(p.position).toBe('fixed');
    expect(p.bottom).toBe(`calc(${PHONE_FOOT}px + env(safe-area-inset-bottom, 0px))`);
    expect(p.top).toBeUndefined();
    expect(p.left).toBe('50%');
    expect(p.transform).toBe('translateX(-50%)');
  });
  it('is never wider than the screen less a gutter each side, nor than its cap', () => {
    expect(phoneCardPlace().width).toBe(`min(${PHONE_MAX_W}px, calc(100vw - ${2 * PHONE_GUTTER}px))`);
    // A 390 px and a 430 px wide phone both get the whole width less the gutters.
    expect(PHONE_MAX_W).toBeGreaterThanOrEqual(430 - 2 * PHONE_GUTTER);
    expect(PHONE_GUTTER).toBeGreaterThanOrEqual(8);
    // The key at the foot of a 390 px wide phone screen is 43 px tall.
    expect(PHONE_FOOT).toBeGreaterThanOrEqual(50);
  });
  it('sits at the foot\'s left on a phone turned on its side, clear of the sphere in the middle', () => {
    const p = phoneCardPlace({ landscape: true });
    expect(p.left).toBe(`calc(${PHONE_GUTTER}px + env(safe-area-inset-left, 0px))`);
    expect(p.transform).toBeUndefined();
    expect(p.bottom).toBeDefined();
    expect(p.width).toBe(`min(${PHONE_SIDE_W}px, calc(100vw - ${2 * PHONE_GUTTER}px))`);
    // Half of an 844 px wide screen, less the sphere's own half-width at rest.
    expect(PHONE_GUTTER + PHONE_SIDE_W).toBeLessThan(844 / 2 - 60);
  });
  it('moves under the header while something else has the foot of the screen', () => {
    for (const landscape of [false, true]) {
      const p = phoneCardPlace({ landscape, footBusy: true });
      expect(p.top).toBe(`calc(${PHONE_HEAD}px + env(safe-area-inset-top, 0px))`);
      expect(p.bottom).toBeUndefined();
    }
    // Under the header (about 60 px) and the Time Machine's own button (ends 100 px down).
    expect(PHONE_HEAD).toBeGreaterThanOrEqual(104);
    expect(source).toMatch(/footBusy = \(tmPhase \?\? 'idle'\) !== 'idle' \|\| !!spotlightActive \|\| \(roulettePhase \?\? 'idle'\) !== 'idle'/);
  });
});

describe('the box\'s wording', () => {
  it('is the same on a phone and on a computer: no short form is left', () => {
    expect(source.match(/research papers/g).length).toBeGreaterThanOrEqual(1);
    expect(source.match(/\{fmtFull\(disease\.papers\)\}/g)).toHaveLength(1);
    expect(source.match(/studiedWith\(connCount\)/g)).toHaveLength(1);
    expect(source).not.toMatch(/connections<|\{fmt\(|trend\.short/);
  });
  it('the phone card is no longer re-placed every frame', () => {
    expect(source).not.toMatch(/requestAnimationFrame|setAnchorPos|project\(/);
  });
});

describe('the tapped sphere on a phone', () => {
  // Every sphere idles up to 12 units around its resting place. A small one,
  // seen from close, crosses a good part of a phone screen that way, and the
  // card no longer follows it: measured before the hold, it sat up to 53 px
  // inside the card.
  // Outside a story, only on a phone. (A short story holds its own disease
  // still on every screen: tests/storyRings.test.js.)
  it('holds still at its resting place', () => {
    expect(drift).toMatch(/: mobRef\.current && selectedNode \? selectedNode\.index : -1;/);
    expect(drift).toMatch(/const a = i === held \? 0 : bl;/);
    expect(drift.match(/\* IDLE_AMP\[[012]\] \* a;/g)).toHaveLength(3);
  });
});
