// Load level governor (replaces the resting DPR governor, dprGovernor.js).
//
// One pixel ratio is applied in every phase: the film, the tour and rest all
// draw at dprForLevel(start, level). The level starts at 0 and is raised by
// measured frame time, so a machine that cannot hold the budget gives up
// resolution wherever it is struggling, not only at rest.
//
// Three properties keep it honest:
//   - it only raises the level, with one exception, so a viewer never
//     watches the buffer hunt between two resolutions. The exception is a
//     display capped below the budget (a browser held to 30 frames a second
//     by Low Power Mode or Energy Saver, a 50 Hz panel): there every frame is
//     over budget whatever the site draws, so giving up quality buys nothing.
//     The governor keeps the mean frame time that caused each step
//     (`meanAt[L]`), and once it reaches `maxLevel` it measures `strikes`
//     more windows there. If that mean is over budget and more than `gain`
//     times `meanAt[0]`, the level returns to 0 and `capped` turns true;
//     otherwise the level stays at `maxLevel` for good. The return is checked
//     once: `strikes` more windows at level 0 give `meanBack`, and if
//     `meanBack * gain` is more than `meanAt[maxLevel]` (full quality is now
//     clearly slower than the lowest level was, as when level 0 was first
//     measured on a lighter scene), the level goes back to `maxLevel`,
//     `capped` turns false, and the governor stops for good. Otherwise it
//     stops for good at level 0 with `capped` true. So a session sees at most
//     four changes of level, the fourth only when the return was misjudged,
//     and after that nothing is counted, so the picture cannot hunt;
//   - it only counts frames the caller marks valid (page visible, story
//     begun, not just after a change, see countsAsEvidence), so the landing
//     card, a hidden tab and the frame that reallocated the buffer are
//     invisible to it;
//   - it needs sustained evidence, `strikes` consecutive windows of
//     `windowSec` over budget, so one slow second costs nobody anything.
//
// A hitch (a tab switch, a long GC, a stalled main thread) is not evidence
// about the cost of a frame, so a frame longer than `hitchSec` throws the
// window it lands in away rather than counting it.
//
// The frame loop reads it through level(), capped() and publishInto(out),
// which allocate nothing; state() builds a fresh record for tests and the
// harness.
export function createLoadGovernor({
  maxLevel = 2,
  budgetMs = 1000 / 55,
  windowSec = 1,
  strikes = 3,
  hitchSec = 0.25,
  gain = 0.9,
} = {}) {
  const strikeLimit = strikes;
  let level = 0;
  let strikeCount = 0;
  let strikeSumMs = 0;   // the sum of the window means in the current run
  let accSec = 0;
  let frames = 0;
  let lastMeanMs = null;
  // The mean frame time measured at each level: for L < maxLevel, the strike
  // windows that stepped it up; for maxLevel, the confirming windows.
  const meanAt = new Array(maxLevel + 1).fill(null);
  let meanBack = null;   // level 0 again, measured after the return
  let capped = false;
  // 'climb' (raising on evidence), 'confirm' (measuring maxLevel), 'recheck'
  // (measuring level 0 after the return), 'done' (nothing is counted again).
  // With maxLevel 0 there is nothing to give up, so it is done from the start.
  let phase = maxLevel <= 0 ? 'done' : 'climb';

  const discard = () => { accSec = 0; frames = 0; };
  const clearRun = () => { strikeCount = 0; strikeSumMs = 0; };

  return {
    // One frame. Returns the new level on the frame it changes (0 when a
    // capped display gives its quality back, maxLevel when the re-check
    // undoes a misjudged return), null otherwise.
    sample(deltaSec, valid) {
      // Decided: one comparison per frame from here on.
      if (phase === 'done') return null;
      if (!valid || !(deltaSec > 0) || deltaSec > hitchSec) { discard(); return null; }

      accSec += deltaSec;
      frames += 1;
      if (accSec < windowSec) return null;

      lastMeanMs = (accSec * 1000) / frames;
      discard();

      if (phase === 'confirm' || phase === 'recheck') {
        // `strikes` valid windows, over budget or not.
        strikeCount += 1;
        strikeSumMs += lastMeanMs;
        if (strikeCount < strikeLimit) return null;
        const mean = strikeSumMs / strikeCount;
        clearRun();
        if (phase === 'confirm') {
          meanAt[maxLevel] = mean;
          if (mean > budgetMs && meanAt[0] != null && mean > gain * meanAt[0]) {
            // Giving up quality did not shorten the frame: the display is capped.
            capped = true;
            level = 0;
            phase = 'recheck';
            return level;
          }
          phase = 'done';
          return null;
        }
        meanBack = mean;
        phase = 'done';
        if (meanBack * gain > meanAt[maxLevel]) {
          // Full quality is clearly slower than the lowest level was: the
          // return was misjudged, and giving up quality had helped after all.
          capped = false;
          level = maxLevel;
          return level;
        }
        return null;
      }

      if (lastMeanMs > budgetMs) {
        strikeCount += 1;
        strikeSumMs += lastMeanMs;
        if (strikeCount >= strikeLimit) {
          meanAt[level] = strikeSumMs / strikeCount;
          clearRun();
          level = Math.min(maxLevel, level + 1);
          if (level >= maxLevel) phase = 'confirm';
          return level;
        }
        return null;
      }
      // Inside budget: the run is broken, not merely paused.
      clearRun();
      return null;
    },

    // Throws away the half-built window and the strikes (or the confirming or
    // re-check windows), never the level, `meanAt`, `meanBack` or `capped`.
    // AdaptiveDpr calls this on every change of the applied ratio, so the
    // switch frame (a buffer reallocation) never counts against the machine.
    reset() { discard(); clearRun(); },

    // Frame-loop reads: scalars, no allocation.
    level() { return level; },
    capped() { return capped; },
    // Writes the governor's record into a caller-owned object. `out.meanAt`
    // is allocated once (when it is not yet an array of the right length) and
    // copied into in place after that.
    publishInto(out) {
      out.strikes = strikeCount;
      out.lastMeanMs = lastMeanMs;
      out.capped = capped;
      out.meanBack = meanBack;
      if (!Array.isArray(out.meanAt) || out.meanAt.length !== meanAt.length) out.meanAt = meanAt.slice();
      else for (let i = 0; i < meanAt.length; i++) out.meanAt[i] = meanAt[i];
    },

    // A fresh record, for tests and the harness (allocates).
    state() { return { level, strikes: strikeCount, lastMeanMs, capped, meanAt: meanAt.slice(), meanBack }; },
  };
}

// The settle times after mount and after a change of the applied ratio.
export const MOUNT_SETTLE_SEC = 1;   // no evidence in the first second after mount
export const CHANGE_SETTLE_SEC = 0.5; // nor in the half second after a change

// Whether a frame counts as evidence about the machine: the page is visible,
// the intro has started, the component has been mounted a second, the last
// change of the applied ratio is half a second old, and the frame is not a
// hitch.
export function countsAsEvidence({ visible, introStarted, sinceMountSec, sinceChangeSec, deltaSec, hitchSec }) {
  return !!visible
    && !!introStarted
    && sinceMountSec >= MOUNT_SETTLE_SEC
    && sinceChangeSec >= CHANGE_SETTLE_SEC
    && deltaSec <= hitchSec;
}

// The pixel ratio for a level: a quarter less per level, never below 1.
export function dprForLevel(startDpr, level) {
  return Math.max(1, startDpr - 0.25 * level);
}
