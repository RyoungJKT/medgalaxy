// The "One minute" store: when start() refuses, what it clears in the main
// store, and what stop() puts back.
import { describe, it, expect, beforeEach } from 'vitest';
import useStore from '../src/store';
import { useMinute } from '../src/minuteStore';

const main = () => useStore.getState();
const m = () => useMinute.getState();

const IDLE = {
  overtureActive: false, tmPhase: 'idle', storyActive: null,
  roulettePhase: 'idle', supernovaPhase: 'idle',
  selectedNode: null, activeMode: null, spotlightActive: false, spotlightCaption: '',
  storyVisible: true,
};

beforeEach(() => {
  m().stop();
  useStore.setState(IDLE);
});

describe('useMinute', () => {
  it('starts at rest', () => {
    expect(m()).toMatchObject({ active: false, kind: null, caption: null, clock: 0, act: 0, tally: { deaths: 0, papers: 0 }, paper: null });
    for (const k of ['start', 'stop', 'next', '_set']) expect(typeof m()[k]).toBe('function');
  });

  const refusals = [
    ['the opening film is playing', { overtureActive: true }],
    ['the Time Machine is touring', { tmPhase: 'tour' }],
    ['the Time Machine is scrubbing', { tmPhase: 'scrub' }],
    ['a story is playing', { storyActive: 'mismatch' }],
    ['the roulette is running', { roulettePhase: 'spinup' }],
    ['a supernova is live', { supernovaPhase: 'burst' }],
  ];
  for (const [why, patch] of refusals) {
    it(`refuses while ${why}`, () => {
      useStore.setState(patch);
      expect(m().start()).toBe(false);
      expect(m().active).toBe(false);
      expect(main().storyVisible).toBe(true);
    });
  }

  it("start() plays the minute, start('edge') the edge; each says its kind and stop clears it", () => {
    expect(m().start()).toBe(true);
    expect(m().kind).toBe('minute');
    m().stop();
    expect(m().kind).toBe(null);
    expect(m().start('edge')).toBe(true);
    expect(m()).toMatchObject({ active: true, kind: 'edge' });
    m().stop();
    expect(m()).toMatchObject({ active: false, kind: null });
  });

  it("start('edge') and start('minute') refuse each other while one plays", () => {
    expect(m().start('edge')).toBe(true);
    expect(m().start('minute')).toBe(false);
    expect(m().start()).toBe(false);
    expect(m().kind).toBe('edge');
    m().stop();
    expect(m().start('minute')).toBe(true);
    expect(m().start('edge')).toBe(false);
    expect(m().kind).toBe('minute');
  });

  it('refuses a kind it does not know', () => {
    expect(m().start('tour')).toBe(false);
    expect(m().active).toBe(false);
    expect(main().storyVisible).toBe(true);
  });

  for (const [why, patch] of refusals) {
    it(`start('edge') refuses while ${why}`, () => {
      useStore.setState(patch);
      expect(m().start('edge')).toBe(false);
      expect(m().active).toBe(false);
    });
  }

  it('starts after a supernova has completed', () => {
    useStore.setState({ supernovaPhase: 'complete' });
    expect(m().start()).toBe(true);
  });

  it('start clears the selection, the mode and the spotlight and hides the story row', () => {
    useStore.setState({
      selectedNode: { index: 0, disease: main().diseases[0] },
      activeMode: 'attention', spotlightActive: true, spotlightCaption: 'x',
    });
    expect(m().start()).toBe(true);
    expect(m().active).toBe(true);
    expect(main().selectedNode).toBe(null);
    expect(main().activeMode).toBe(null);
    expect(main().spotlightActive).toBe(false);
    expect(main().spotlightCaption).toBe('');
    expect(main().storyVisible).toBe(false);
  });

  it('a second start while active returns false and changes nothing', () => {
    expect(m().start()).toBe(true);
    m()._set({ clock: 12, tally: { deaths: 3, papers: 1 } });
    expect(m().start()).toBe(false);
    expect(m().clock).toBe(12);
    expect(m().tally).toEqual({ deaths: 3, papers: 1 });
  });

  it('stop restores the story row and the rest state', () => {
    m().start();
    m()._set({ clock: 30, act: 3, caption: { lines: ['a'] }, tally: { deaths: 9, papers: 2 }, paper: { k: 2, label: 'x', since: 0.4, held: false } });
    m().stop();
    expect(main().storyVisible).toBe(true);
    expect(m()).toMatchObject({ active: false, caption: null, clock: 0, act: 0, tally: { deaths: 0, papers: 0 }, paper: null });
  });

  it('stop puts back a story row that was hidden before', () => {
    useStore.setState({ storyVisible: false });
    m().start();
    m().stop();
    expect(main().storyVisible).toBe(false);
  });

  it('stop while not active does nothing to the story row', () => {
    useStore.setState({ storyVisible: false });
    m().stop();
    expect(main().storyVisible).toBe(false);
  });

  it('next asks the engine for the next act only while active', () => {
    const n0 = m()._nextReq;
    m().next();
    expect(m()._nextReq).toBe(n0);
    m().start();
    m().next();
    expect(m()._nextReq).toBe(n0 + 1);
  });
});
