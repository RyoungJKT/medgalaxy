// The cinematic stories ("One minute", "To the edge", its v2 and the opening
// built on v2, kind 'intro'): the small
// store the visitor's buttons, the caption and the clock read, and the engine
// writes.
// The numbers and the schedules live in src/utils/minuteStory.js,
// src/utils/edgeStory.js and src/utils/edgeStory2.js; this file only says
// whether a story is playing, which one (`kind`), and what it shows right
// now. One plays at a time.
import { create } from 'zustand';
import useStore from './store';

const REST = {
  active: false,
  kind: null,                  // 'minute' | 'edge' | 'edge2' | 'intro' while active
  caption: null,               // { lines: string[], data?: string }
  clock: 0,                    // whole seconds 0..60, shown as m:ss
  act: 0,
  tally: { deaths: 0, papers: 0 },
  paper: null,                 // { k, label, since, held }: the newest paper, for 2.6 s
  _nextReq: 0,                 // bumped by next(); the engine jumps to the next act
};

// Anything else that owns the scene: the opening film, the Time Machine, a
// story, the roulette or a live supernova.
export function minuteBlocked(s) {
  if (s.overtureActive) return true;
  if (s.tmPhase !== 'idle') return true;
  if (s.storyActive) return true;
  if (s.roulettePhase !== 'idle') return true;
  if (s.supernovaPhase !== 'idle' && s.supernovaPhase !== 'complete') return true;
  return false;
}

// The story row's visibility before start(), put back by stop().
let rowWas = null;

export const useMinute = create((set, get) => ({
  ...REST,
  tally: { ...REST.tally },

  start: (kind = 'minute') => {
    if (kind !== 'minute' && kind !== 'edge' && kind !== 'edge2' && kind !== 'intro') return false;
    if (get().active) return false;
    const main = useStore.getState();
    if (minuteBlocked(main)) return false;
    rowWas = main.storyVisible;
    if (main.selectedNode != null) main.deselect();
    if (main.activeMode != null) main.setActiveMode(null);
    if (main.spotlightActive || main.spotlightCaption) {
      main.setSpotlightActive(false);
      main.setSpotlightCaption('');
    }
    main.setStoryVisible(false);
    set({ ...REST, tally: { deaths: 0, papers: 0 }, _nextReq: get()._nextReq, active: true, kind });
    return true;
  },

  // The visitor's stop and the engine's end both come here.
  stop: () => {
    if (!get().active) return;
    useStore.getState().setStoryVisible(rowWas == null ? true : rowWas);
    rowWas = null;
    set({ ...REST, tally: { deaths: 0, papers: 0 }, _nextReq: get()._nextReq });
  },

  next: () => {
    if (!get().active) return;
    set({ _nextReq: get()._nextReq + 1 });
  },

  _set: (patch) => set(patch),
}));

export default useMinute;
