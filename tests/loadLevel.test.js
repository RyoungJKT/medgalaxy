import { describe, it, expect } from 'vitest';
import { createLoadGovernor, dprForLevel } from '../src/utils/loadLevel';

// ─── The load level is measured, not assumed ────────────────────────────────
// One pixel ratio is applied in every phase (film, tour, rest), and the load
// level is what lowers it. The governor watches real frame time on every
// valid frame and raises the level when the machine cannot hold the budget.
// It only ever raises, and only on sustained evidence. These cases carry over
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
    expect(g.state()).toEqual({ level: 0, strikes: 0, lastMeanMs: null });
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
    expect(g.state()).toEqual({ level: 0, strikes: 0, lastMeanMs: null });
  });

  it('counts nothing on hitch frames, and a hitch discards the window it lands in', () => {
    const g = createLoadGovernor();
    for (let i = 0; i < 20; i++) g.sample(0.3, true); // 0.3 s: a tab switch, not a frame
    expect(g.state()).toEqual({ level: 0, strikes: 0, lastMeanMs: null });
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
    expect(h.state()).toEqual({ level: 0, strikes: 0, lastMeanMs: null });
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
    const g = createLoadGovernor();
    for (let i = 0; i < 12; i++) feedWindow(g, OVER);
    expect(g.state().level).toBe(2);
    const one = createLoadGovernor({ maxLevel: 1 });
    for (let i = 0; i < 12; i++) feedWindow(one, OVER);
    expect(one.state().level).toBe(1);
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
    const g = createLoadGovernor({ maxLevel: 0 });
    for (let i = 0; i < 6; i++) feedWindow(g, OVER);
    expect(g.state()).toEqual({ level: 0, strikes: 0, lastMeanMs: null });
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
    for (let i = 0; i < 4; i++) feedWindow(g, UNDER);
    expect(g.state().level).toBe(1); // maxLevel, and inert from here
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
