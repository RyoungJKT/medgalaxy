import { describe, it, expect } from 'vitest';
import nodes from '../src/components/DiseaseNodes.jsx?raw';
import drift from '../src/components/IdleDrift.jsx?raw';
import overlay from '../src/components/HtmlOverlay.jsx?raw';
import {
  storySubject, ringGateTarget, gateStep, RING_REST_FAINT, RING_GATE_S,
  RING_LABEL, LABEL_LEAD, LABEL_GAP, LABEL_SIDES, labelCandidate, ringLabelPlace, nameKeepOut,
} from '../src/utils/storyRings.js';
import { RING_ALPHA_DASHED, RING_LINE_MIN } from '../src/utils/lookState.js';

// In the six short stories only the disease the story is on keeps its white
// ring, with a label beside it.
describe('which disease a story is on', () => {
  it('is none outside a story', () => {
    expect(storySubject({ storyActive: null, supernovaTargetIdx: 4, selectedNode: { index: 4 } })).toBe(-1);
    expect(storySubject(null)).toBe(-1);
  });
  it('is the disease being revealed, else the one selected', () => {
    expect(storySubject({ storyActive: 'killers', supernovaTargetIdx: 7, selectedNode: { index: 3 } })).toBe(7);
    expect(storySubject({ storyActive: 'killers', supernovaTargetIdx: -1, selectedNode: { index: 3 } })).toBe(3);
  });
  it('is none while the story leaves', () => {
    expect(storySubject({ storyActive: 'killers', supernovaTargetIdx: -1, selectedNode: null })).toBe(-1);
  });
});

describe('which rings a story shows', () => {
  it('leaves every ring alone outside a story', () => {
    expect(ringGateTarget(false, false, true)).toBe(1);
    expect(ringGateTarget(false, false, false)).toBe(1);
  });
  it('keeps the ring of the disease the story is on', () => {
    expect(ringGateTarget(true, true, true)).toBe(1);
    expect(ringGateTarget(true, true, false)).toBe(1);
  });
  it('takes the ring off every other sphere', () => {
    expect(ringGateTarget(true, false, true)).toBe(0);
  });
  it('keeps a faint ring where there is no sphere, so the disease stays on the map', () => {
    expect(ringGateTarget(true, false, false)).toBe(RING_REST_FAINT);
    expect(RING_REST_FAINT).toBeLessThan(0.6);
    // Still a line the ring shader draws, dashed or solid.
    expect(RING_REST_FAINT * RING_ALPHA_DASHED).toBeGreaterThan(RING_LINE_MIN);
  });
  it('fades, never cuts', () => {
    expect(gateStep(1, 0, RING_GATE_S / 4)).toBeCloseTo(0.75, 5);
    expect(gateStep(0, 1, RING_GATE_S / 4)).toBeCloseTo(0.25, 5);
    expect(gateStep(0.1, 0, 1)).toBe(0);
    expect(gateStep(0.9, 1, 1)).toBe(1);
    expect(gateStep(0.4, 0.4, 0.016)).toBe(0.4);
  });
});

describe('the label beside the ring', () => {
  const frame = { width: 1280, height: 720 };
  const text = { w: 190, h: 16 };
  it('says what the ring is, with "research papers" in full', () => {
    expect(RING_LABEL).toBe('Ring = its research papers');
  });
  it('sits to the right of the ring, its leader starting on the ring line', () => {
    const g = { cx: 640, cy: 360, ringPx: 60, ballPx: 90, ...text };
    const p = ringLabelPlace(g, { frame });
    expect(p.side).toBe('right');
    expect(p.x1).toBe(640 + 60);
    expect(p.y1).toBe(360);
    // Past the sphere, which is the larger of the two here.
    expect(p.x2).toBe(640 + 90 + LABEL_LEAD);
    expect(p.left).toBe(p.x2 + LABEL_GAP);
  });
  it('never leaves the frame', () => {
    for (const ringPx of [20, 80, 200, 300, 340]) {
      for (const ballPx of [10, 60, 150, 320]) {
        const p = ringLabelPlace({ cx: 640, cy: 360, ringPx, ballPx, ...text }, { frame });
        if (!p) continue;
        expect(p.left).toBeGreaterThanOrEqual(12);
        expect(p.left + p.w).toBeLessThanOrEqual(frame.width - 12);
        expect(p.top).toBeGreaterThanOrEqual(12);
        expect(p.top + p.h).toBeLessThanOrEqual(frame.height - 12);
      }
    }
  });
  it('goes inside a ring too wide to stand beside, between the sphere and the ring', () => {
    const narrow = { width: 700, height: 720 };
    const g = { cx: 350, cy: 360, ringPx: 300, ballPx: 20, ...text };
    const p = ringLabelPlace(g, { frame: narrow, keepOut: [nameKeepOut(g)] });
    expect(p.side).toBe('inside');
    expect(p.left).toBeGreaterThan(g.cx + g.ballPx);
    expect(p.left + p.w).toBeLessThan(g.cx + g.ringPx);
  });
  it('on a phone, goes inside the foot of a ring as wide as the screen', () => {
    const phone = { width: 390, height: 844 };
    const g = { cx: 195, cy: 422, ringPx: 164, ballPx: 12, w: 172, h: 16 };
    const caption = { left: 8, top: 582, width: 374, height: 180 };
    const p = ringLabelPlace(g, { frame: phone, keepOut: [caption, nameKeepOut(g)], topLimit: 60 });
    expect(p.side).toBe('inside-foot');
    // Under the sphere, above the caption, and inside the ring at both ends.
    expect(p.top).toBeGreaterThan(g.cy + g.ballPx);
    expect(p.top + p.h).toBeLessThanOrEqual(caption.top);
    for (const x of [p.left, p.left + p.w]) {
      expect(Math.hypot(x - g.cx, p.top - g.cy)).toBeLessThan(g.ringPx);
    }
  });
  it('keeps clear of the caption and of the name', () => {
    const g = { cx: 640, cy: 360, ringPx: 60, ballPx: 90, ...text };
    const right = labelCandidate('right', g);
    const caption = { left: right.left - 10, top: right.top - 10, width: 400, height: 200 };
    const p = ringLabelPlace(g, { frame, keepOut: [caption, nameKeepOut(g)] });
    expect(p.side).not.toBe('right');
    const name = nameKeepOut(g);
    expect(p.top + p.h <= name.top || p.top >= name.top + name.height || p.left >= name.left + name.width || p.left + p.w <= name.left).toBe(true);
  });
  it('stays where it was while that place still fits', () => {
    const g = { cx: 640, cy: 360, ringPx: 60, ballPx: 90, ...text };
    expect(ringLabelPlace(g, { frame, prefer: 'left' }).side).toBe('left');
  });
  it('is not drawn where nothing fits', () => {
    const tiny = { width: 200, height: 120 };
    expect(ringLabelPlace({ cx: 100, cy: 60, ringPx: 50, ballPx: 55, ...text }, { frame: tiny })).toBe(null);
    expect(LABEL_SIDES.length).toBe(6);
  });
});

describe('the wiring', () => {
  it('the sphere pass multiplies each ring by its gate', () => {
    expect(nodes).toMatch(/ringGateTarget\(inStory, i === ringSubj, hasSphere\(groups\[i\]\)\)/);
    expect(nodes).toMatch(/\* fieldFade \* gate;/);
  });
  it('a story\'s disease holds still, so its ring and label stay put', () => {
    expect(drift).toMatch(/const held = storyActive \? storySubject\(store\)/);
  });
  it('the label is mounted with the scene\'s other names', () => {
    expect(overlay).toMatch(/<RingLabel \/>/);
  });
});
