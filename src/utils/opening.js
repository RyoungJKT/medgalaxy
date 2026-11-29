// What plays after the title page on a first visit: the opening story (the
// engine's story kind 'intro', src/components/MinuteStory.jsx) or the 25
// second film (src/components/OvertureSequence.jsx). `?opening=film` in the
// address plays the film; setting OPENING_DEFAULT to 'film' makes the film
// the default again. Decided once per page load.
//
// The seam between the title click and the story is the pure reducer
// openingStep below, run by OvertureSequence.jsx on the frame where the film
// would build its timeline:
//   idle -> darkening   the click: the sheet (sceneRefs.filmDip.a) rises to 1
//                       over DIP_DOWN_MS
//        -> starting    asks once for `settle` (store.settleForOpeningStory)
//                       and `start` (useMinute.start(OPENING_STORY)), in the
//                       same tick; the sheet holds at 1
//        -> playing     the story is active; its engine owns the sheet
//        -> done        the story ended or was left: asks once for `finish`
//                       (store.finishOverture)
// A start that returned false, or no story START_WAIT_MS after the start,
// asks once for `fallback` (finishOverture and the sheet to 0): no path
// leaves the screen dark. A second click is ignored.
import { FLAGS } from './urlFlags';

export const OPENING_DEFAULT = 'story';
export const OPENING_STORY = 'intro';
export const DIP_DOWN_MS = 250;
export const START_WAIT_MS = 1500;

export function openingKind(flag, dflt = OPENING_DEFAULT) {
  if (flag === 'film') return 'film';
  return dflt === 'film' ? 'film' : 'story';
}

export const OPENING = openingKind(FLAGS.opening);

const NO_ASKS = { settle: false, start: false, fallback: false, finish: false };

export const OPENING_IDLE = Object.freeze({ phase: 'idle', at: 0, ...NO_ASKS });

// One event in, the next state out. The asks are true only on the step that
// makes them. Events: { type: 'click', now }, { type: 'frame', now,
// storyActive }, { type: 'started', ok } (what useMinute.start returned).
// Times in milliseconds. A step that changes nothing returns the state it was
// given, so the frame loop allocates only on the four transitions.
export function openingStep(state, ev) {
  const s = state || OPENING_IDLE;
  const quiet = s.settle || s.start || s.fallback || s.finish ? { ...s, ...NO_ASKS } : s;
  if (!ev) return quiet;
  if (ev.type === 'click') {
    return s.phase === 'idle' ? { ...quiet, phase: 'darkening', at: ev.now } : quiet;
  }
  if (ev.type === 'started') {
    if (s.phase === 'starting' && !ev.ok) return { ...quiet, phase: 'done', fallback: true };
    return quiet;
  }
  if (ev.type !== 'frame') return quiet;
  switch (s.phase) {
    case 'darkening':
      if (ev.now - s.at >= DIP_DOWN_MS) return { ...quiet, phase: 'starting', at: ev.now, settle: true, start: true };
      return quiet;
    case 'starting':
      if (ev.storyActive) return { ...quiet, phase: 'playing', at: ev.now };
      if (ev.now - s.at > START_WAIT_MS) return { ...quiet, phase: 'done', fallback: true };
      return quiet;
    case 'playing':
      if (!ev.storyActive) return { ...quiet, phase: 'done', at: ev.now, finish: true };
      return quiet;
    default:
      return quiet;
  }
}

// The sheet the seam writes at `now`: rising while darkening, 1 while
// starting, null (not the seam's to write) in every other phase.
export function openingDip(state, now) {
  if (!state) return null;
  if (state.phase === 'darkening') {
    const k = (now - state.at) / DIP_DOWN_MS;
    return k <= 0 ? 0 : k >= 1 ? 1 : k;
  }
  if (state.phase === 'starting') return 1;
  return null;
}
