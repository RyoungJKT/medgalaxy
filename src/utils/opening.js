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
//                       over DIP_DOWN_MS, and holds there while the fly-in's
//                       spheres are still landing (at most LAND_WAIT_MS from
//                       the click). Reduced motion skips this phase, and so
//                       does a click that came while the sheet was still full
//                       (the fly-in never showed: a press before the scene
//                       was ready, or ?hold=1): the dark simply stays.
//        -> starting    asks once for `settle` (store.settleForOpeningStory,
//                       the camera at home's seat, the spheres whole) and
//                       `start` (useMinute.start(OPENING_STORY)), in the same
//                       tick; the sheet holds at 1
//        -> playing     the story is active and its engine has said so
//                       (sceneRefs.cine.on); the engine owns the sheet
//        -> done        the story ended or was left: asks once for `finish`
//                       (store.finishOverture)
// A start that returned false, or no story seen START_WAIT_MS after the
// start, asks once for `fallback` (finishOverture and the sheet to 0); when
// the store said active but the engine never said on (its begin threw), the
// fallback also asks for `stop` (useMinute.stop). A
// story seen active that is gone before the seam saw it play finishes at once
// with `clear` (the sheet to 0): no path leaves the screen dark. A second
// click is ignored.
import { FLAGS } from './urlFlags';

export const OPENING_DEFAULT = 'story';
export const OPENING_STORY = 'intro';
export const DIP_DOWN_MS = 250;
export const START_WAIT_MS = 1500;
export const LAND_WAIT_MS = 1000;

export function openingKind(flag, dflt = OPENING_DEFAULT) {
  if (flag === 'film') return 'film';
  return dflt === 'film' ? 'film' : 'story';
}

export const OPENING = openingKind(FLAGS.opening);

const NO_ASKS = { settle: false, start: false, fallback: false, finish: false, clear: false, stop: false };

export const OPENING_IDLE = Object.freeze({ phase: 'idle', at: 0, seen: false, ...NO_ASKS });

// One event in, the next state out. The asks are true only on the step that
// makes them. Events: { type: 'click', now, reduced, dark } (`dark`: the
// sheet was still full at the click), { type: 'frame', now, storyActive,
// engineOn, landed } (`engineOn` false until the engine's own cine.on;
// `landed` false while the fly-in's spheres are still in flight; either left
// out reads as true), { type: 'started', ok, active }
// (what useMinute.start returned, and whether the story was active right
// after). Times in milliseconds. A step that changes nothing returns the state it was
// given, so the frame loop allocates only on the four transitions.
export function openingStep(state, ev) {
  const s = state || OPENING_IDLE;
  const quiet = s.settle || s.start || s.fallback || s.finish || s.clear || s.stop ? { ...s, ...NO_ASKS } : s;
  if (!ev) return quiet;
  if (ev.type === 'click') {
    if (s.phase !== 'idle') return quiet;
    if (ev.reduced || ev.dark) return { ...quiet, phase: 'starting', at: ev.now, settle: true, start: true };
    return { ...quiet, phase: 'darkening', at: ev.now };
  }
  if (ev.type === 'started') {
    if (s.phase !== 'starting') return quiet;
    if (!ev.ok) return { ...quiet, phase: 'done', fallback: true };
    return ev.active && !s.seen ? { ...quiet, seen: true } : quiet;
  }
  if (ev.type !== 'frame') return quiet;
  switch (s.phase) {
    case 'darkening': {
      const since = ev.now - s.at;
      if (since >= DIP_DOWN_MS && (ev.landed !== false || since >= LAND_WAIT_MS)) {
        return { ...quiet, phase: 'starting', at: ev.now, settle: true, start: true };
      }
      return quiet;
    }
    case 'starting':
      if (ev.storyActive && ev.engineOn !== false) return { ...quiet, phase: 'playing', at: ev.now, seen: true };
      // Started and already gone: home now, and the sheet the seam held cleared.
      if (s.seen && !ev.storyActive) return { ...quiet, phase: 'done', at: ev.now, finish: true, clear: true };
      if (ev.now - s.at > START_WAIT_MS) return { ...quiet, phase: 'done', fallback: true, stop: !!ev.storyActive };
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

// The sheet a page opens under, before anything mounts (store.js): a first
// visit (`playFilm`) is covered until the fly-in's first frame. Reduced
// motion has no fly-in: the film then opens undimmed as it always has, while
// the opening story opens under the sheet and fades up from it, so nothing is
// drawn undimmed before the story's first frame.
export function sheetAtLoad(playFilm, reduced, kind = OPENING) {
  if (!playFilm) return 0;
  return !reduced || kind === 'story' ? 1 : 0;
}

// Whether the fly-in is on the canvas this frame, so the sheet a load opens
// under may come down. The store's word that the fly-in starts
// (`introStarted`) is not enough: it is said in the middle of a frame
// (SceneReady.jsx), after the flight's own frame callback (AssemblyFlight.jsx,
// priority -1) has already run and left every sphere in its seat. A sheet
// dropped on that word showed the whole formed galaxy and its labels for one
// frame, and the flight emptied the stage on the next: a flash at every page
// load. The flight's `active` is true from the frame it has moved the spheres
// to their starts.
// With no flight to wait for (none built, or the fly-in already declared over
// by a skip or by reduced motion) the word is enough, so the sheet is never
// left up.
export function flyInOnCanvas(introStarted, introPhase, asm) {
  if (!introStarted) return false;
  if (!asm || introPhase >= 5) return true;
  return !!asm.active;
}

// Whether the fly-in "starting" (introStarted) leaves the sheet up rather
// than dropping it: only for the opening story, and only when no fly-in will
// show (reduced motion, or the title already pressed: startFilm lands a
// fly-in that never began). The seam then starts the story in the dark.
export function holdSheet(kind, reduced, filmStarted) {
  return kind === 'story' && (!!reduced || !!filmStarted);
}
