import { describe, it, expect } from 'vitest';
import { createLoadGovernor, dprForLevel, countsAsEvidence } from '../src/utils/loadLevel';

// ─── The load level is measured, not assumed ────────────────────────────────
// One pixel ratio is applied in every phase (film, tour, rest), and the load
// level is what lowers it. The governor watches real frame time on every
// valid frame and raises the level when the machine cannot hold the budget.
// It only raises, on sustained evidence, with one exception: a display capped
// below the budget, where it gives the quality back once (see the capped
// cases below) and re-checks that return once. These cases carry over
// every property the old resting governor (dprGovernor) pinned, now in terms
// of a level instead of a resting ratio.

// One window's worth of frames at a fixed frame time, plus a little, so a
// window always closes inside the call whatever the float sum does. Returns
// the last level sample() reported, or null if it never stepped.
const feedWindow = (g, ms, valid = true) => {
  const n = Math.ceil(1020 / ms);
  let stepped = null;
  for (let i = 0; i < n; i++) {
    const r = g.sample(ms / 1000, valid);
    if (r != null) stepped = r;
  }
  return stepped;
};

const OVER = 20; // 50 fps, over the 1000/55 ms budget
const UNDER = 10; // 100 fps, comfortably under it

describe('load governor', () => {
  it('starts at level 0 with a clean slate', () => {
    const g = createLoadGovernor();
    expect(g.state()).toEqual({ level: 0, strikes: 0, lastMeanMs: null, capped: false, meanAt: [null, null, null], meanBack: null });
  });

  it('raises the level by one after three consecutive over-budget windows, not after two', () => {
    const g = createLoadGovernor();
    expect(feedWindow(g, OVER)).toBe(null);
    expect(g.state().strikes).toBe(1);
    expect(g.state().level).toBe(0);
    expect(feedWindow(g, OVER)).toBe(null);
    expect(g.state().strikes).toBe(2);
    expect(g.state().level).toBe(0);
    expect(feedWindow(g, OVER)).toBe(1);
    expect(g.state().level).toBe(1);
    expect(g.state().strikes).toBe(0);
  });

  it('records the window it measured', () => {
    const g = createLoadGovernor();
    feedWindow(g, OVER);
    expect(g.state().lastMeanMs).toBeGreaterThan(1000 / 55);
    expect(g.state().lastMeanMs).toBeCloseTo(OVER, 1);
  });

  it('clears the strikes on an in-budget window', () => {
    const g = createLoadGovernor();
    feedWindow(g, OVER);
    feedWindow(g, OVER);
    expect(g.state().strikes).toBe(2);
    feedWindow(g, UNDER);
    expect(g.state().strikes).toBe(0);
    expect(g.state().level).toBe(0);
    // Two more over-budget windows are still only two: the run was broken.
    feedWindow(g, OVER);
    feedWindow(g, OVER);
    expect(g.state().level).toBe(0);
  });

  it('counts nothing on frames marked invalid', () => {
    const g = createLoadGovernor();
    for (let i = 0; i < 5; i++) feedWindow(g, OVER, false);
    expect(g.state()).toEqual({ level: 0, strikes: 0, lastMeanMs: null, capped: false, meanAt: [null, null, null], meanBack: null });
  });

  it('counts nothing on hitch frames, and a hitch discards the window it lands in', () => {
    const g = createLoadGovernor();
    for (let i = 0; i < 20; i++) g.sample(0.3, true); // 0.3 s: a tab switch, not a frame
    expect(g.state()).toEqual({ level: 0, strikes: 0, lastMeanMs: null, capped: false, meanAt: [null, null, null], meanBack: null });
    // Half a window over budget, one hitch, then the other half: no window closes.
    for (let i = 0; i < 25; i++) g.sample(OVER / 1000, true);
    g.sample(0.4, true);
    for (let i = 0; i < 25; i++) g.sample(OVER / 1000, true);
    expect(g.state().strikes).toBe(0);
    expect(g.state().lastMeanMs).toBe(null);
  });

  it('a frame exactly at hitchSec still counts; one just above it does not', () => {
    const g = createLoadGovernor({ hitchSec: 0.25, windowSec: 1, strikes: 1, budgetMs: 100 });
    // Four 0.25 s frames close a 1 s window at 250 ms mean, over a 100 ms budget.
    let r = null;
    for (let i = 0; i < 4; i++) r = g.sample(0.25, true) ?? r;
    expect(r).toBe(1);
    const h = createLoadGovernor({ hitchSec: 0.25, windowSec: 1, strikes: 1, budgetMs: 100 });
    for (let i = 0; i < 8; i++) h.sample(0.2500001, true);
    expect(h.state()).toEqual({ level: 0, strikes: 0, lastMeanMs: null, capped: false, meanAt: [null, null, null], meanBack: null });
  });

  it('a frame with valid = false discards the window it lands in', () => {
    const g = createLoadGovernor();
    for (let i = 0; i < 25; i++) g.sample(OVER / 1000, true);
    g.sample(OVER / 1000, false);
    for (let i = 0; i < 25; i++) g.sample(OVER / 1000, true);
    expect(g.state().strikes).toBe(0);
    expect(g.state().lastMeanMs).toBe(null);
  });

  it('never passes maxLevel', () => {
    // The same frame time at every level is the capped case (it returns to 0
    // after the confirming windows), so the bound is read on every window.
    const g = createLoadGovernor();
    let top = 0;
    for (let i = 0; i < 12; i++) { feedWindow(g, OVER); top = Math.max(top, g.state().level); }
    expect(top).toBe(2);
    const one = createLoadGovernor({ maxLevel: 1 });
    top = 0;
    for (let i = 0; i < 12; i++) { feedWindow(one, OVER); top = Math.max(top, one.state().level); }
    expect(top).toBe(1);
  });

  it('steps one level at a time, three windows apart', () => {
    const g = createLoadGovernor();
    const levels = [];
    for (let i = 0; i < 6; i++) levels.push(feedWindow(g, OVER));
    expect(levels).toEqual([null, null, 1, null, null, 2]);
  });

  it('never falls once the budget recovers', () => {
    const g = createLoadGovernor();
    feedWindow(g, OVER);
    feedWindow(g, OVER);
    feedWindow(g, OVER);
    expect(g.state().level).toBe(1);
    for (let i = 0; i < 20; i++) feedWindow(g, UNDER);
    expect(g.state().level).toBe(1);
  });

  it('is inert once it sits on maxLevel', () => {
    // With maxLevel 0 there is no step to measure and nothing to give back.
    const g = createLoadGovernor({ maxLevel: 0 });
    for (let i = 0; i < 6; i++) feedWindow(g, OVER);
    expect(g.state()).toEqual({ level: 0, strikes: 0, lastMeanMs: null, capped: false, meanAt: [null], meanBack: null });
  });

  it('reset() discards a half-built window and the strikes with it, but never the level', () => {
    const g = createLoadGovernor();
    for (let i = 0; i < 25; i++) g.sample(OVER / 1000, true);
    g.reset();
    for (let i = 0; i < 25; i++) g.sample(OVER / 1000, true);
    expect(g.state().strikes).toBe(0);
    expect(g.state().lastMeanMs).toBe(null);

    feedWindow(g, OVER);
    feedWindow(g, OVER);
    expect(g.state().strikes).toBe(2);
    g.reset();
    expect(g.state().strikes).toBe(0);
    feedWindow(g, OVER);
    feedWindow(g, OVER);
    expect(g.state().level).toBe(0);
    feedWindow(g, OVER);
    expect(g.state().level).toBe(1);
    g.reset();
    expect(g.state().level).toBe(1);
  });

  it('honours its own thresholds', () => {
    const g = createLoadGovernor({ maxLevel: 1, budgetMs: 8, strikes: 1, windowSec: 0.5 });
    // 10 ms is over an 8 ms budget, and one half-second window is enough.
    let r = null;
    for (let i = 0; i < 52; i++) r = g.sample(UNDER / 1000, true) ?? r;
    expect(r).toBe(1);
    // maxLevel, and the frame did not shorten (10 ms at both levels, over 8):
    // one confirming window returns the level to 0, for good.
    for (let i = 0; i < 4; i++) feedWindow(g, UNDER);
    expect(g.state().level).toBe(0);
    expect(g.state().capped).toBe(true);
  });

  // Review Focus 3: the start of the visit (the landing card, a hidden tab,
  // the settle after a change) is marked invalid frame by frame. A long run of
  // such frames, however slow, must leave no trace once real frames are fast.
  it('60 s of invalid frames followed by fast frames leaves the level at 0', () => {
    const g = createLoadGovernor();
    for (let i = 0; i < 60 * 30; i++) g.sample(1 / 30, false); // 60 s at 30 fps, all invalid
    for (let i = 0; i < 10; i++) feedWindow(g, UNDER);
    expect(g.state().level).toBe(0);
    expect(g.state().strikes).toBe(0);
  });
});

describe('dprForLevel', () => {
  it('lowers the ratio by a quarter per level', () => {
    expect(dprForLevel(1.5, 0)).toBe(1.5);
    expect(dprForLevel(1.5, 1)).toBe(1.25);
    expect(dprForLevel(1.5, 2)).toBe(1);
  });

  it('never goes below 1', () => {
    expect(dprForLevel(1, 0)).toBe(1);
    expect(dprForLevel(1, 1)).toBe(1);
    expect(dprForLevel(1.25, 2)).toBe(1);
  });

  // Review Focus 1: on a 1x display the ratio has nothing to give, but the
  // level still records the machine's state for the later stages that act on
  // it, so the governor must keep climbing.
  it('stays at 1 on a 1x display while the governor still reaches level 2', () => {
    const g = createLoadGovernor();
    for (let i = 0; i < 6; i++) feedWindow(g, OVER);
    expect(g.state().level).toBe(2);
    expect(dprForLevel(1, g.state().level)).toBe(1);
  });
});

// ─── A capped display must not cost quality ─────────────────────────────────
// A browser capped at 30 frames a second, or a 50 Hz panel, is over the
// 1000/55 ms budget whatever the site draws. The governor keeps the mean frame
// time that caused each step, measures the top level, and when giving up
// quality did not shorten the frame it returns to level 0 once. It then
// re-checks that return once: if full quality is clearly slower than the
// lowest level was, it goes back to the lowest level for good.

// Feeds `seconds` of frames. The frame length at each frame follows the
// governor's own level: `ms` is an array indexed by level, one number, or a
// function (level, returned) where `returned` is true once the governor has
// given the quality back (it reported 0 after a step).
// Returns every non-null value sample() reported, in order.
const feed = (g, ms, seconds, { valid = true } = {}) => {
  const at = (lv) => {
    if (typeof ms === 'function') return ms(lv, g.state().capped || g.state().meanBack != null);
    return Array.isArray(ms) ? ms[Math.min(lv, ms.length - 1)] : ms;
  };
  const out = [];
  let t = 0;
  while (t < seconds) {
    const d = at(g.state().level);
    const r = g.sample(d / 1000, valid);
    if (r != null) out.push(r);
    t += d / 1000;
  }
  return out;
};

describe('load governor on a capped display', () => {
  it('capped at 30: steps to 1, to 2, then back to 0 once, and never counts again', () => {
    const g = createLoadGovernor();
    const steps = feed(g, 33.3, 10);
    expect(steps).toEqual([1, 2, 0]);
    expect(g.state().level).toBe(0);
    expect(g.state().capped).toBe(true);
    expect(g.state().meanAt[0]).toBeCloseTo(33.3, 1);
    expect(g.state().meanAt[2]).toBeCloseTo(33.3, 1);
    // The re-check: three more windows at level 0, still 33.3 ms.
    expect(g.state().meanBack).toBe(null);
    expect(feed(g, 33.3, 3.2)).toEqual([]);
    expect(g.state().meanBack).toBeCloseTo(33.3, 1);
    expect(g.state().level).toBe(0);
    expect(g.state().capped).toBe(true);
    const later = feed(g, 33.3, 60);
    expect(later).toEqual([]);
    expect(g.state().level).toBe(0);
    expect(g.state().capped).toBe(true);
    expect([...steps, ...later].filter((r) => r === 0)).toHaveLength(1);
    expect(steps.length + later.length).toBe(3);
  });

  it('a misjudged slow machine: the return is re-checked and goes back to level 2 for good', () => {
    // 20 ms at level 0 on the light scene, 20 at 1, 19 at 2 (so the return
    // happens: 19 is over budget and over 0.9 times 20), then 30 ms at full
    // quality once the heavier scene is drawn after the return.
    const ms = (lv, returned) => (returned ? [30, 30, 19][lv] : [20, 20, 19][lv]);
    const g = createLoadGovernor();
    const steps = feed(g, ms, 20);
    expect(steps).toEqual([1, 2, 0, 2]);
    expect(g.state().level).toBe(2);
    expect(g.state().capped).toBe(false);
    expect(g.state().meanBack).toBeCloseTo(30, 1);
    expect(feed(g, ms, 60)).toEqual([]);
    expect(g.state().level).toBe(2);
    expect(g.state().capped).toBe(false);
  });

  it('a hitch or an invalid frame inside the re-check throws that window away, same outcome', () => {
    const ms = (lv, returned) => (returned ? [30, 30, 19][lv] : [20, 20, 19][lv]);
    for (const spoil of ['hitch', 'invalid']) {
      const g = createLoadGovernor();
      expect(feed(g, ms, 9.5)).toEqual([1, 2, 0]);
      feed(g, ms, 0.5);
      if (spoil === 'hitch') expect(g.sample(0.3, true)).toBe(null);
      else expect(g.sample(0.03, false)).toBe(null);
      expect(feed(g, ms, 2.05)).toEqual([]);
      expect(g.state().level).toBe(0);
      expect(g.state().meanBack).toBe(null);
      expect(feed(g, ms, 2)).toEqual([2]);
      expect(g.state().capped).toBe(false);
    }
  });

  it('reset() during the re-check keeps meanAt and the outcome', () => {
    const ms = (lv, returned) => (returned ? [30, 30, 19][lv] : [20, 20, 19][lv]);
    const g = createLoadGovernor();
    expect(feed(g, ms, 9.5)).toEqual([1, 2, 0]);
    feed(g, ms, 1.5);
    const before = g.state().meanAt;
    g.reset();
    expect(g.state().meanAt).toEqual(before);
    expect(g.state().capped).toBe(true);
    expect(g.state().meanBack).toBe(null);
    expect(feed(g, ms, 4)).toEqual([2]);
    expect(g.state().capped).toBe(false);
    // The capped case through a reset in the re-check stays at 0.
    const c = createLoadGovernor();
    expect(feed(c, 33.3, 10)).toEqual([1, 2, 0]);
    feed(c, 33.3, 1.5);
    c.reset();
    expect(feed(c, 33.3, 64)).toEqual([]);
    expect(c.state().level).toBe(0);
    expect(c.state().capped).toBe(true);
    expect(c.state().meanBack).toBeCloseTo(33.3, 1);
  });

  it('frame-loop getters read the state without building it', () => {
    const g = createLoadGovernor();
    feed(g, 33.3, 15);
    expect(g.level()).toBe(g.state().level);
    expect(g.capped()).toBe(true);
    const out = { rest: 1, strikes: 9, lastMeanMs: null, capped: false, meanAt: null, meanBack: null };
    g.publishInto(out);
    const arr = out.meanAt;
    expect(arr).toEqual(g.state().meanAt);
    expect(out.capped).toBe(true);
    expect(out.strikes).toBe(g.state().strikes);
    expect(out.lastMeanMs).toBe(g.state().lastMeanMs);
    expect(out.meanBack).toBe(g.state().meanBack);
    g.publishInto(out);
    expect(out.meanAt).toBe(arr); // the same array, copied into in place
  });

  it('a 50 Hz panel: 20 ms throughout comes back to 0, capped', () => {
    const g = createLoadGovernor();
    const steps = feed(g, 20, 15);
    expect(steps).toEqual([1, 2, 0]);
    expect(g.state().capped).toBe(true);
    expect(feed(g, 20, 60)).toEqual([]);
    expect(g.state().level).toBe(0);
  });

  it('a slow machine (25, 21, 17 ms) ends at level 2, not capped', () => {
    const g = createLoadGovernor();
    expect(feed(g, [25, 21, 17], 15)).toEqual([1, 2]);
    expect(g.state().level).toBe(2);
    expect(g.state().capped).toBe(false);
    expect(g.state().meanAt[0]).toBeCloseTo(25, 1);
    expect(g.state().meanAt[1]).toBeCloseTo(21, 1);
    expect(g.state().meanAt[2]).toBeCloseTo(17, 1);
    expect(feed(g, [25, 21, 17], 60)).toEqual([]);
    expect(g.state().level).toBe(2);
  });

  it('slow and still over budget but shorter (40, 37, 34 ms) ends at level 2, not capped', () => {
    const g = createLoadGovernor();
    expect(feed(g, [40, 37, 34], 20)).toEqual([1, 2]);
    expect(g.state().level).toBe(2);
    expect(g.state().capped).toBe(false);
    // 34 is over the budget but under 0.9 times 40.
    expect(g.state().meanAt[2]).toBeCloseTo(34, 1);
    expect(feed(g, [40, 37, 34], 60)).toEqual([]);
    expect(g.state().level).toBe(2);
  });

  it('locked to every second refresh (33.3, 33.3, then 16.7 ms) ends at level 2, not capped', () => {
    const g = createLoadGovernor();
    expect(feed(g, [33.3, 33.3, 16.7], 20)).toEqual([1, 2]);
    expect(g.state().level).toBe(2);
    expect(g.state().capped).toBe(false);
    expect(feed(g, [33.3, 33.3, 16.7], 60)).toEqual([]);
  });

  it('settles at level 1 (19, then 17 ms): stays at 1 and never measures level 2', () => {
    const g = createLoadGovernor();
    expect(feed(g, [19, 17], 30)).toEqual([1]);
    expect(g.state().level).toBe(1);
    expect(g.state().capped).toBe(false);
    expect(g.state().meanAt[2]).toBe(null);
  });

  it('a hitch or an invalid frame inside the confirming windows throws that window away, same outcome', () => {
    for (const spoil of ['hitch', 'invalid']) {
      const g = createLoadGovernor();
      expect(feed(g, 33.3, 6.5)).toEqual([1, 2]);
      // Half a confirming window, then the spoiled frame: that window is gone.
      feed(g, 33.3, 0.5);
      if (spoil === 'hitch') expect(g.sample(0.3, true)).toBe(null);
      else expect(g.sample(0.0333, false)).toBe(null);
      // Two full windows are not yet three confirming windows.
      expect(feed(g, 33.3, 2.05)).toEqual([]);
      expect(g.state().level).toBe(2);
      expect(g.state().meanAt[2]).toBe(null);
      expect(feed(g, 33.3, 2)).toEqual([0]);
      expect(g.state().capped).toBe(true);
    }
  });

  it('reset() between the second step and the confirmation keeps meanAt[0]; the capped case still returns to 0', () => {
    const g = createLoadGovernor();
    expect(feed(g, 33.3, 6.5)).toEqual([1, 2]);
    const m0 = g.state().meanAt[0];
    expect(m0).toBeCloseTo(33.3, 1);
    g.reset();
    expect(g.state().meanAt[0]).toBe(m0);
    expect(g.state().capped).toBe(false);
    expect(feed(g, 33.3, 5)).toEqual([0]);
    expect(g.state().capped).toBe(true);
    // reset() after the return drops neither capped nor meanAt.
    g.reset();
    expect(g.state().capped).toBe(true);
    expect(g.state().meanAt[0]).toBe(m0);
    expect(feed(g, 33.3, 10)).toEqual([]);
  });
});

describe('countsAsEvidence', () => {
  const ok = { visible: true, introStarted: true, sinceMountSec: 1, sinceChangeSec: 0.5, deltaSec: 1 / 60, hitchSec: 0.25 };
  it('is true with all five conditions met', () => {
    expect(countsAsEvidence(ok)).toBe(true);
    expect(countsAsEvidence({ ...ok, deltaSec: 0.25 })).toBe(true);
  });
  it('is false with each one broken in turn', () => {
    expect(countsAsEvidence({ ...ok, visible: false })).toBe(false);
    expect(countsAsEvidence({ ...ok, introStarted: false })).toBe(false);
    expect(countsAsEvidence({ ...ok, sinceMountSec: 0.99 })).toBe(false);
    expect(countsAsEvidence({ ...ok, sinceChangeSec: 0.49 })).toBe(false);
    expect(countsAsEvidence({ ...ok, deltaSec: 0.26 })).toBe(false);
  });
});
