import { describe, it, expect } from 'vitest';
import { createFrameStats } from '../src/utils/frameStats';

describe('frame stats', () => {
  it('reads zeros before any frame', () => {
    expect(createFrameStats().read()).toEqual({ fps: 0, ms: 0, worstMs: 0 });
  });

  it('60 pushes of 1/60 read as 60 fps and about 16.7 ms', () => {
    const s = createFrameStats();
    for (let i = 0; i < 60; i++) s.push(1 / 60);
    const r = s.read();
    expect(r.fps).toBeCloseTo(60, 5);
    expect(r.ms).toBeCloseTo(16.667, 2);
    expect(r.worstMs).toBeCloseTo(16.667, 2);
  });

  it('reports the worst frame of the window', () => {
    const s = createFrameStats();
    for (let i = 0; i < 30; i++) s.push(1 / 60);
    s.push(0.05);
    for (let i = 0; i < 30; i++) s.push(1 / 60);
    expect(s.read().worstMs).toBeCloseTo(50, 5);
  });

  it('forgets frames older than the window', () => {
    const s = createFrameStats(1);
    s.push(0.1); // a slow frame
    for (let i = 0; i < 240; i++) s.push(1 / 120); // two seconds of fast ones
    const r = s.read();
    expect(r.worstMs).toBeCloseTo(8.333, 2);
    expect(r.fps).toBeCloseTo(120, 5);
  });

  it('ignores non-positive deltas', () => {
    const s = createFrameStats();
    s.push(0);
    s.push(-1);
    s.push(NaN);
    expect(s.read()).toEqual({ fps: 0, ms: 0, worstMs: 0 });
  });
});
