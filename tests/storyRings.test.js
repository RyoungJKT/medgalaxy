import { describe, it, expect } from 'vitest';
import nodes from '../src/components/DiseaseNodes.jsx?raw';
import drift from '../src/components/IdleDrift.jsx?raw';
import overlay from '../src/components/HtmlOverlay.jsx?raw';
import reveal from '../src/components/SupernovaReveal.jsx?raw';
import framing from '../src/utils/framing.js?raw';
import { storySubject, storyPlaying, ringGateTarget, gateStep, RING_GATE_S } from '../src/utils/storyRings.js';
import * as storyRings from '../src/utils/storyRings.js';
import { ringGroup, hasSphere } from '../src/utils/lookState.js';
import { buildSequences } from '../src/utils/storyTiming.js';
import { minuteSubjects, exampleOrder } from '../src/utils/minuteStory.js';
import { processData } from '../src/utils/helpers.js';
import raw from '../data/diseases.json';
import connections from '../data/connections.json';

// No story draws a white ring on any sphere. Where a short story compares
// research papers with deaths, its caption draws them as symbols
// (tests/storyPicture.test.js); in "One minute" and "To the edge" research is
// the white spark on the sphere (tests/sparkMark.test.js).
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
  it('come off a disease with no sphere too: no white circle of any kind in a story', () => {
    // One answer for every disease: the rule takes no "has a sphere" input.
    expect(ringGateTarget(true)).toBe(0);
    expect(ringGateTarget(true, false)).toBe(0);
    expect(ringGateTarget.length).toBe(1);
    expect(storyRings.RING_REST_FAINT).toBeUndefined();
  });
  it('fade, never cut', () => {
    expect(gateStep(1, 0, RING_GATE_S / 4)).toBeCloseTo(0.75, 5);
    expect(gateStep(0, 1, RING_GATE_S / 4)).toBeCloseTo(0.25, 5);
    expect(gateStep(0.1, 0, 1)).toBe(0);
    expect(gateStep(0.9, 1, 1)).toBe(1);
    expect(gateStep(0.4, 0.4, 0.016)).toBe(0.4);
  });
});

describe('which stories close the gate', () => {
  it('a short story, and either of the two longer ones', () => {
    expect(storyPlaying(null, false)).toBe(false);
    expect(storyPlaying(undefined, undefined)).toBe(false);
    expect(storyPlaying('killers', false)).toBe(true);
    expect(storyPlaying(null, true)).toBe(true);
    expect(storyPlaying('silent', true)).toBe(true);
  });
});

describe('the wiring', () => {
  it('the sphere pass multiplies each ring by its gate', () => {
    // The gate closes for a short story (the store) and for "One minute" and
    // "To the edge" (the engine's `on`, read the same frame).
    expect(nodes).toMatch(/const storyOn = !!story\.on;/);
    expect(nodes).toMatch(/const inStory = storyPlaying\(store\.storyActive, storyOn\);/);
    expect(nodes.indexOf('const storyOn = !!story.on;')).toBeLessThan(nodes.indexOf('const inStory = storyPlaying('));
    expect(nodes).toMatch(/gateStep\(ringGate\[i\], ringGateTarget\(inStory\), dt\)/);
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

// A disease with no sphere in the deaths sizes has no mark at all while a
// story plays. So no story may show such a disease in those sizes: the camera
// would be looking at nothing.
describe('every disease a story shows in the deaths sizes keeps its sphere there', () => {
  const { diseases } = processData(raw, connections);
  const idMap = Object.fromEntries(diseases.map((d, i) => [d.id, i]));
  const ball = (i) => hasSphere(ringGroup(diseases[i]));

  it('the data has diseases with no sphere, so the rule matters', () => {
    const none = diseases.filter((d) => !hasSphere(ringGroup(d))).length;
    expect(none).toBeGreaterThan(0);
    expect(none).toBeLessThan(diseases.length);
  });
  it('the six short stories', () => {
    const stories = buildSequences(idMap, diseases);
    let checked = 0;
    for (const [name, steps] of Object.entries(stories)) {
      for (const s of steps) {
        if (s.id == null || (s.kind !== 'deaths' && s.kind !== 'ratio')) continue;
        expect(ball(s.id), `${name}: ${diseases[s.id].label}`).toBe(true);
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(10);
  });
  it('"One minute": both close passes, the lit group, and every disease the prologue may show', () => {
    const subj = minuteSubjects(diseases);
    for (const i of [subj.a, subj.b, subj.hero, ...subj.lit]) expect(ball(i), diseases[i].label).toBe(true);
    for (const i of exampleOrder(diseases, subj)) expect(ball(i), diseases[i].label).toBe(true);
  });
});
