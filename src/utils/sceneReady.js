// When the scene counts as ready to be watched: a run of `frames` consecutive
// frames of at most `frameMs` each, or `timeoutMs` since the first frame on a
// machine that never gets there. The first frame (shader compile) is never
// counted toward the run.
//
// `state` is `{ run, elapsed }` and is updated in place; the step also marks
// `state.started` after the first frame.
export const READY = { frames: 10, frameMs: 50, timeoutMs: 3000 };

export function readyStep(state, dtMs) {
  state.elapsed += dtMs;
  if (!state.started) {
    state.started = true;
  } else if (dtMs <= READY.frameMs) {
    state.run += 1;
  } else {
    state.run = 0;
  }
  return state.run >= READY.frames || state.elapsed >= READY.timeoutMs;
}
