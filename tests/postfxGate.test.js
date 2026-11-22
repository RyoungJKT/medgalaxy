import { describe, it, expect } from 'vitest';
import { bloomWanted, dofWanted, createBloomLatch, BLOOM_HOLD, makeRestable, WARM_FRAMES } from '../src/utils/postfxGate';

// ─── Bloom and depth of field rest when they have nothing to show ───────────
// Bloom (threshold 1.0) only has pixels to spread in a few moments: the film's
// ignition, the supernova, a story hero, a selection, the connections mode,
// the roulette and the spotlight. Depth of field only has something to show
// while its bokeh is above zero. Outside those moments both effects stay in
// the pass (no recompile) but skip their own rendering.

// The store at home rest with nothing going on.
const quiet = () => ({
  supernovaPhase: 'idle',
  storyActive: null,
  selectedNode: null,
  activeMode: null,
  roulettePhase: 'idle',
  spotlightActive: false,
  overtureActive: false,
  _overtureSkip: false,
});
const dark = () => ({ ignite: 0, flash: false });

describe('bloomWanted', () => {
  it('is false when nothing is going on', () => {
    expect(bloomWanted(quiet(), dark())).toBe(false);
  });

  it('is false for an ignite at or under 0.001', () => {
    expect(bloomWanted(quiet(), { ignite: 0.001 })).toBe(false);
    expect(bloomWanted(quiet(), { ignite: 0.0005 })).toBe(false);
  });

  it('is true for an ignite above 0.001', () => {
    expect(bloomWanted(quiet(), { ignite: 0.0011 })).toBe(true);
  });

  it('is true for the Time Machine 2020 flash alone', () => {
    expect(bloomWanted(quiet(), { ignite: 0, flash: true })).toBe(true);
  });

  it('is false in a Time Machine tour outside the flash', () => {
    expect(bloomWanted({ ...quiet(), tmPhase: 'tour' }, dark())).toBe(false);
  });

  const cases = [
    ['a supernova phase', { supernovaPhase: 'burst' }],
    ['a supernova prefocus', { supernovaPhase: 'prefocus' }],
    ['a running story', { storyActive: 'mismatch' }],
    ['a selection', { selectedNode: { index: 3, disease: {} } }],
    ['the connections mode', { activeMode: 'connections' }],
    ['a roulette phase', { roulettePhase: 'spinup' }],
    ['the spotlight', { spotlightActive: true }],
  ];
  for (const [name, patch] of cases) {
    it(`is true for ${name} alone`, () => {
      expect(bloomWanted({ ...quiet(), ...patch }, dark())).toBe(true);
    });
  }

  it("is false for a supernova left at 'complete' (a cancel leaves it there with no timer back to idle)", () => {
    expect(bloomWanted({ ...quiet(), supernovaPhase: 'complete' }, dark())).toBe(false);
  });

  it('is false for the other modes', () => {
    for (const m of ['explode', 'velocity', 'attention']) {
      expect(bloomWanted({ ...quiet(), activeMode: m }, dark())).toBe(false);
    }
  });

  it('is true for the ignite of a skipped (compressed) film', () => {
    // Skipping at beat 1 rebuilds the film compressed; the flag is spent the
    // same frame, so the state reads a live film with the skip consumed.
    const s = { ...quiet(), overtureActive: true, overtureBeat: 2, _overtureSkip: false };
    expect(bloomWanted(s, { ignite: 0.5 })).toBe(true);
    expect(bloomWanted({ ...s, _overtureSkip: true }, { ignite: 0.5 })).toBe(true);
  });

  it('is false in the film before the burn', () => {
    const s = { ...quiet(), overtureActive: true, overtureBeat: 1 };
    expect(bloomWanted(s, dark())).toBe(false);
  });

  it('tolerates a missing fx object', () => {
    expect(bloomWanted(quiet(), undefined)).toBe(false);
    expect(bloomWanted({ ...quiet(), spotlightActive: true }, null)).toBe(true);
  });
});

describe('dofWanted', () => {
  it('is false at bokeh 0', () => {
    expect(dofWanted(0)).toBe(false);
  });

  it('is true above 0', () => {
    expect(dofWanted(0.02)).toBe(true);
    expect(dofWanted(3)).toBe(true);
  });
});

describe('bloom latch (keeps running 0.5 s after it is no longer wanted)', () => {
  it('holds for exactly BLOOM_HOLD = 0.5 s', () => {
    expect(BLOOM_HOLD).toBe(0.5);
  });

  it('starts off when never wanted', () => {
    const l = createBloomLatch();
    expect(l.step(false, 0)).toBe(false);
    expect(l.step(false, 10)).toBe(false);
  });

  it('turns on the frame it is wanted', () => {
    const l = createBloomLatch();
    expect(l.step(false, 1)).toBe(false);
    expect(l.step(true, 1.016)).toBe(true);
  });

  it('stays on for 0.5 s after the last wanted frame, then rests', () => {
    const l = createBloomLatch();
    l.step(true, 2.0);
    expect(l.step(false, 2.1)).toBe(true);
    expect(l.step(false, 2.5)).toBe(true);
    expect(l.step(false, 2.501)).toBe(false);
    expect(l.step(false, 3)).toBe(false);
  });

  it('restarts the hold every wanted frame', () => {
    const l = createBloomLatch();
    l.step(true, 0);
    l.step(false, 0.4);
    l.step(true, 0.45);
    expect(l.step(false, 0.9)).toBe(true);
    expect(l.step(false, 0.96)).toBe(false);
  });
});

describe('makeRestable', () => {
  const fakeEffect = () => {
    const calls = { update: 0, setSize: [] };
    const e = {
      update(renderer, input, dt) { calls.update++; this.lastArgs = [renderer, input, dt]; },
      setSize(w, h) { calls.setSize.push([w, h]); },
    };
    return { e, calls };
  };

  it('runs update while awake, with the original arguments and this', () => {
    const { e, calls } = fakeEffect();
    const ctl = makeRestable(e);
    expect(ctl.awake).toBe(true);
    e.update('r', 'in', 0.016);
    expect(calls.update).toBe(1);
    expect(e.lastArgs).toEqual(['r', 'in', 0.016]);
  });

  it('skips update while resting', () => {
    const { e, calls } = fakeEffect();
    const ctl = makeRestable(e);
    ctl.awake = false;
    e.update('r', 'in', 0.016);
    e.update('r', 'in', 0.016);
    expect(calls.update).toBe(0);
    ctl.awake = true;
    e.update('r', 'in', 0.016);
    expect(calls.update).toBe(1);
  });

  it('never skips setSize, so a resting effect follows a resize', () => {
    const { e, calls } = fakeEffect();
    const ctl = makeRestable(e);
    ctl.awake = false;
    e.setSize(800, 600);
    expect(calls.setSize).toEqual([[800, 600]]);
  });

  it('is idempotent: a second call returns the same control and does not wrap twice', () => {
    const { e, calls } = fakeEffect();
    const a = makeRestable(e);
    const wrapped = e.update;
    const b = makeRestable(e);
    expect(b).toBe(a);
    expect(e.update).toBe(wrapped);
    a.awake = false;
    e.update();
    expect(calls.update).toBe(0);
  });

  it('runs its first WARM_FRAMES updates even when told to rest, so its programs compile at load', () => {
    // A resting effect never renders, so its internal passes would compile
    // their shaders on the first wake (the ignition, a first click): a stall
    // at the worst moment. The first frames run regardless.
    expect(WARM_FRAMES).toBeGreaterThanOrEqual(1);
    const { e, calls } = fakeEffect();
    const ctl = makeRestable(e);
    for (let i = 0; i < WARM_FRAMES + 3; i++) { ctl.set(false); e.update(); }
    expect(calls.update).toBe(WARM_FRAMES);
  });

  it('set(true) wakes it and set(false) rests it once warm', () => {
    const { e, calls } = fakeEffect();
    const ctl = makeRestable(e);
    for (let i = 0; i < WARM_FRAMES; i++) ctl.set(false);
    expect(ctl.set(true)).toBe(true);
    e.update();
    expect(ctl.set(false)).toBe(false);
    e.update();
    expect(calls.update).toBe(1);
  });

  it('returns null for a missing effect', () => {
    expect(makeRestable(null)).toBe(null);
    expect(makeRestable(undefined)).toBe(null);
  });
});
