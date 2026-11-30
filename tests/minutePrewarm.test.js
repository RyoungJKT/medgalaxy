// The seat work ahead of "One minute" (review I2): small slices, only while
// home is at rest, starting PREWARM_REST_MS after rest, woken by changes.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  createPrewarmScheduler, PREWARM_SLICE_MS, PREWARM_GAP_MS, PREWARM_REST_MS,
} from '../src/components/MinuteStory';

function rig({ idle = true, left = 5 } = {}) {
  const st = { rest: true, waiting: false, left, budgets: [], idleRemain: 10 };
  const ricQ = new Map();
  let nextId = 1;
  const timers = {
    setTimeout: (f, ms) => setTimeout(f, ms),
    clearTimeout: (id) => clearTimeout(id),
    ric: idle ? (cb) => { const id = nextId++; ricQ.set(id, cb); return id; } : null,
    cic: idle ? (id) => { ricQ.delete(id); } : null,
  };
  // The browser grants one idle period: run what is queued now.
  const idlePeriod = () => {
    const cbs = [...ricQ.values()];
    ricQ.clear();
    for (const cb of cbs) cb({ timeRemaining: () => st.idleRemain, didTimeout: false });
  };
  const sch = createPrewarmScheduler({
    work: (b) => { st.budgets.push(b); st.left = Math.max(0, st.left - 1); return st.left; },
    atRest: () => st.rest,
    waiting: () => st.waiting,
    timers,
  });
  return { st, sch, idlePeriod, ricQ };
}

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

describe('createPrewarmScheduler', () => {
  it('does nothing until home has been at rest for PREWARM_REST_MS', () => {
    const { st, sch, idlePeriod } = rig();
    sch.wake();
    vi.advanceTimersByTime(PREWARM_REST_MS - 1);
    idlePeriod();
    expect(st.budgets.length).toBe(0);
    vi.advanceTimersByTime(1);
    idlePeriod();
    expect(st.budgets.length).toBe(1);
  });

  it('one slice per idle callback, never past its time remaining, at most PREWARM_SLICE_MS', () => {
    const { st, sch, idlePeriod } = rig({ left: 4 });
    sch.wake();
    vi.advanceTimersByTime(PREWARM_REST_MS);
    st.idleRemain = 2.5;
    idlePeriod();
    st.idleRemain = 49;
    idlePeriod();
    expect(st.budgets).toEqual([2.5, PREWARM_SLICE_MS]);
    // Too little idle time: no work, just the next callback.
    st.idleRemain = 0.3;
    idlePeriod();
    expect(st.budgets.length).toBe(2);
    st.idleRemain = 10;
    idlePeriod(); idlePeriod();
    expect(st.left).toBe(0);
    // Done: nothing more is asked for.
    idlePeriod();
    expect(st.budgets.length).toBe(4);
  });

  it('without requestIdleCallback: one slice per PREWARM_GAP_MS timer', () => {
    const { st, sch } = rig({ idle: false, left: 3 });
    sch.wake();
    vi.advanceTimersByTime(PREWARM_REST_MS);
    expect(st.budgets.length).toBe(0);
    vi.advanceTimersByTime(PREWARM_GAP_MS);
    expect(st.budgets).toEqual([PREWARM_SLICE_MS]);
    vi.advanceTimersByTime(PREWARM_GAP_MS - 1);
    expect(st.budgets.length).toBe(1);
    vi.advanceTimersByTime(1);
    expect(st.left).toBe(1);
  });

  it('pauses while home is busy, keeps what it has, resumes PREWARM_REST_MS after rest returns', () => {
    const { st, sch, idlePeriod } = rig({ left: 5 });
    sch.wake();
    vi.advanceTimersByTime(PREWARM_REST_MS);
    idlePeriod(); idlePeriod();
    expect(st.left).toBe(3);
    st.rest = false; sch.wake();              // a story starts
    idlePeriod();
    vi.advanceTimersByTime(10000);
    idlePeriod();
    expect(st.left).toBe(3);
    st.rest = true; sch.wake();               // home again
    vi.advanceTimersByTime(PREWARM_REST_MS - 1);
    idlePeriod();
    expect(st.left).toBe(3);
    vi.advanceTimersByTime(1);
    idlePeriod();
    expect(st.left).toBe(2);
  });

  it('a slice that finds home busy does no work', () => {
    const { st, sch, idlePeriod } = rig();
    sch.wake();
    vi.advanceTimersByTime(PREWARM_REST_MS);
    st.rest = false;                          // changed with no wake yet
    idlePeriod();
    expect(st.budgets.length).toBe(0);
  });

  it('no standing poll: at rest and done, or busy, no timer is left running', () => {
    const { st, sch, idlePeriod } = rig({ left: 1 });
    sch.wake();
    vi.advanceTimersByTime(PREWARM_REST_MS);
    idlePeriod();
    expect(st.left).toBe(0);
    expect(vi.getTimerCount()).toBe(0);
    sch.wake();
    expect(vi.getTimerCount()).toBe(0);
    st.rest = false;
    sch.restart();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('waits out the minute\'s own glide home by looking again until it ends', () => {
    const { st, sch, idlePeriod } = rig();
    st.rest = false; st.waiting = true;
    sch.wake();
    expect(vi.getTimerCount()).toBe(1);
    vi.advanceTimersByTime(PREWARM_GAP_MS * 16);
    st.rest = true; st.waiting = false;       // the glide landed
    vi.advanceTimersByTime(PREWARM_GAP_MS * 16 + PREWARM_REST_MS);
    idlePeriod();
    expect(st.budgets.length).toBe(1);
  });

  it('restart() after done starts the work again under the same rules', () => {
    const { st, sch, idlePeriod } = rig({ left: 1 });
    sch.wake();
    vi.advanceTimersByTime(PREWARM_REST_MS);
    idlePeriod();
    expect(st.left).toBe(0);
    st.left = 2;                              // a resize emptied the cache
    sch.restart();
    idlePeriod();
    expect(st.budgets.length).toBe(1);
    vi.advanceTimersByTime(PREWARM_REST_MS);
    idlePeriod();
    expect(st.budgets.length).toBe(2);
  });
});
