// Load level governor (replaces the resting DPR governor, dprGovernor.js).
//
// One pixel ratio is applied in every phase: the film, the tour and rest all
// draw at dprForLevel(start, level). The level starts at 0 and is raised by
// measured frame time, so a machine that cannot hold the budget gives up
// resolution wherever it is struggling, not only at rest.
//
// Three properties keep it honest:
//   - it only ever raises the level, and never lowers it within a session, so
//     a viewer never watches the buffer hunt between two resolutions;
//   - it only counts frames the caller marks valid (page visible, story
//     begun, not just after a change), so the landing card, a hidden tab and
//     the frame that reallocated the buffer are invisible to it;
//   - it needs sustained evidence, `strikes` consecutive windows of
//     `windowSec` over budget, so one slow second costs nobody anything.
//
// A hitch (a tab switch, a long GC, a stalled main thread) is not evidence
// about the cost of a frame, so a frame longer than `hitchSec` throws the
// window it lands in away rather than counting it.
export function createLoadGovernor({
  maxLevel = 2,
  budgetMs = 1000 / 55,
  windowSec = 1,
  strikes = 3,
  hitchSec = 0.25,
} = {}) {
  const strikeLimit = strikes;
  let level = 0;
  let strikeCount = 0;
  let accSec = 0;
  let frames = 0;
  let lastMeanMs = null;

  const discard = () => { accSec = 0; frames = 0; };

  return {
    // One frame. Returns the new level on the frame it steps, null otherwise.
    sample(deltaSec, valid) {
      // On the top level there is nothing left to give up: one comparison.
      if (level >= maxLevel) return null;
      if (!valid || !(deltaSec > 0) || deltaSec > hitchSec) { discard(); return null; }

      accSec += deltaSec;
      frames += 1;
      if (accSec < windowSec) return null;

      lastMeanMs = (accSec * 1000) / frames;
      discard();

      if (lastMeanMs > budgetMs) {
        strikeCount += 1;
        if (strikeCount >= strikeLimit) {
          strikeCount = 0;
          level = Math.min(maxLevel, level + 1);
          return level;
        }
        return null;
      }
      // Inside budget: the run is broken, not merely paused.
      strikeCount = 0;
      return null;
    },

    // Throws away the half-built window and the strikes, never the level.
    // AdaptiveDpr calls this on every change of the applied ratio, so the
    // switch frame (a buffer reallocation) never counts against the machine.
    reset() { discard(); strikeCount = 0; },

    state() { return { level, strikes: strikeCount, lastMeanMs }; },
  };
}

// The pixel ratio for a level: a quarter less per level, never below 1.
export function dprForLevel(startDpr, level) {
  return Math.max(1, startDpr - 0.25 * level);
}
