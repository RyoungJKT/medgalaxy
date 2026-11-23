import { describe, it, expect, vi, beforeEach } from 'vitest';
import diseases from '../data/diseases.json';

// A stub store: plain state, setState with selector subscriptions left out
// (the engine's module functions are driven directly, no component mounted).
const st = vi.hoisted(() => ({ state: {} }));
vi.mock('../src/store', () => {
  const useStore = () => null;
  useStore.getState = () => st.state;
  useStore.setState = (p) => { st.state = { ...st.state, ...p }; };
  useStore.subscribe = () => () => {};
  return { default: useStore };
});
const { beginStory, storyNext, leaveStory, storySnapshot, revealPhase } = await import('../src/components/StoryEngine');

const set = (p) => { st.state = { ...st.state, ...p }; };
beforeEach(() => {
  vi.useFakeTimers();
  st.state = {
    diseases, idMap: Object.fromEntries(diseases.map((d, i) => [d.id, i])),
    storyActive: 'killers', storyStep: 0, storyView: null, supernovaPhase: 'idle', selectedNode: null,
    setStoryView: (v) => set({ storyView: v }), setStoryCaption: (v) => set({ storyCaption: v }),
    setStoryProvenance: (v) => set({ storyProvenance: v }), setFlyTarget: (v) => set({ flyTarget: v }),
    triggerSupernova: (idx) => set({ supernovaPhase: 'prefocus', supernovaTargetIdx: idx }),
  };
});

describe('the story player', () => {
  it('holds a next asked for during a reveal until the reveal completes', () => {
    beginStory('killers');
    expect(storySnapshot().step).toBe(0);
    storyNext();                       // mid-reveal: remembered, not applied
    expect(storySnapshot().step).toBe(0);
    expect(st.state.supernovaPhase).toBe('prefocus');
    set({ supernovaPhase: 'complete' });
    revealPhase('complete');           // the reveal completes: next applies
    expect(storySnapshot().step).toBe(1);
    leaveStory();
    vi.runAllTimers();
  });

  it('leaves mid-reveal with nothing selected and the camera flying home', () => {
    beginStory('killers');
    set({ selectedNode: { index: 3 } });
    leaveStory();
    expect(st.state.supernovaPhase).toBe('complete');
    expect(st.state.selectedNode).toBe(null);
    expect(st.state.supernovaTargetIdx).toBe(-1);
    expect(st.state.storyCaption).toBe('');
    expect(st.state.flyTarget.position).toEqual([0, 0, 0]);
    vi.runAllTimers();
    expect(st.state.storyActive).toBe(null);
    expect(st.state.storyVisible).toBe(true);
  });
});
