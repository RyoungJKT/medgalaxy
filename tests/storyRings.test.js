import { describe, it, expect } from 'vitest';
import nodes from '../src/components/DiseaseNodes.jsx?raw';
import drift from '../src/components/IdleDrift.jsx?raw';
import overlay from '../src/components/HtmlOverlay.jsx?raw';
import reveal from '../src/components/SupernovaReveal.jsx?raw';
import framing from '../src/utils/framing.js?raw';
import { storySubject, ringGateTarget, gateStep, RING_REST_FAINT, RING_GATE_S } from '../src/utils/storyRings.js';
import { RING_ALPHA_DASHED, RING_LINE_MIN } from '../src/utils/lookState.js';

// The six short stories draw no white ring on any sphere: where a story
// compares research papers with deaths, its caption draws them as symbols
// (tests/storyPicture.test.js).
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

describe('the rings in a story', () => {
  it('are left alone outside a story', () => {
    expect(ringGateTarget(false, true)).toBe(1);
    expect(ringGateTarget(false, false)).toBe(1);
  });
  it('come off every sphere, the story\'s own disease included', () => {
    expect(ringGateTarget(true, true)).toBe(0);
  });
  it('stay, faint, where there is no sphere, so the disease stays on the map', () => {
    expect(ringGateTarget(true, false)).toBe(RING_REST_FAINT);
    expect(RING_REST_FAINT).toBeLessThan(0.6);
    // Still a line the ring shader draws, dashed or solid.
    expect(RING_REST_FAINT * RING_ALPHA_DASHED).toBeGreaterThan(RING_LINE_MIN);
  });
  it('fade, never cut', () => {
    expect(gateStep(1, 0, RING_GATE_S / 4)).toBeCloseTo(0.75, 5);
    expect(gateStep(0, 1, RING_GATE_S / 4)).toBeCloseTo(0.25, 5);
    expect(gateStep(0.1, 0, 1)).toBe(0);
    expect(gateStep(0.9, 1, 1)).toBe(1);
    expect(gateStep(0.4, 0.4, 0.016)).toBe(0.4);
  });
});

describe('the wiring', () => {
  it('the sphere pass multiplies each ring by its gate', () => {
    expect(nodes).toMatch(/ringGateTarget\(inStory, hasSphere\(groups\[i\]\)\)/);
    expect(nodes).toMatch(/\* fieldFade \* gate;/);
  });
  it('a story\'s disease holds still, where the camera looks', () => {
    expect(drift).toMatch(/const held = storyActive \? storySubject\(store\)/);
  });
  it('the story\'s camera frames the sphere alone, so no ring makes the sphere small', () => {
    expect(reveal).toMatch(/selectionDistance\(idx, diseases\[idx\], isMob\(\), \{ ring: false \}\)/);
    expect(framing).toMatch(/ringR: ring && ringOn \? ringFull : 0/);
  });
  it('no label for a ring is left on the page', () => {
    expect(overlay).not.toMatch(/RingLabel/);
  });
});
