import { describe, it, expect } from 'vitest';
import { BASE_PHASES, classify, cutPhases, verdict, runFlags, tableText, tableMarkdown } from '../tools/lib/perf-phases.mjs';

const ALL = [...BASE_PHASES, 'selected', 'deaths', 'minute'];

// A hand-built raw result: state changes at known times and one frame every
// `step` ms from `from` to `to`.
const frames = (from, to, step, extra = {}) => {
  const F = { t: [], dt: [], js: [], draws: [], vp: [], cb: [], mn: [] };
  for (let t = from; t + step <= to + 1e-9; t += step) {
    F.t.push(t); F.dt.push(step); F.js.push(1); F.draws.push(5); F.vp.push([100, 50]); F.cb.push(null);
    F.mn.push(extra.mn ? extra.mn(t) : false);
    if (extra.sk) (F.sk || (F.sk = [])).push(extra.sk(t));
  }
  return F;
};
const base = (over = {}) => ({
  frames: frames(0, 10000, 10),
  log: [],
  levels: [],
  programs: [],
  tClick: 0,
  end: 10000,
  ...over,
});
const row = (res, name) => res.rows.find((r) => r.phase === name);

describe('classify', () => {
  const idle = { introStarted: true, introPhase: 5, filmStarted: true, overtureActive: false, overtureBeat: 0, heroUp: false, overtureDone: true, tmPhase: 'idle', selectedNode: null, sizeMode: 'papers' };
  it('names every phase from the state that defines it', () => {
    expect(classify({ introStarted: true, introPhase: 2 })).toBe('assembly');
    expect(classify({ introStarted: true, introPhase: 5, filmStarted: false, overtureDone: false })).toBe('title');
    expect(classify({ introPhase: 5, filmStarted: true, overtureActive: true, overtureBeat: 1 })).toBe('beat1');
    expect(classify({ introPhase: 5, filmStarted: true, overtureActive: true, overtureBeat: 2, heroUp: false })).toBe('beat2');
    expect(classify({ introPhase: 5, filmStarted: true, overtureActive: true, overtureBeat: 2, heroUp: true })).toBe('hold');
    expect(classify({ introPhase: 5, filmStarted: true, overtureActive: true, overtureBeat: 3 })).toBe('beat3');
    expect(classify({ ...idle, tmPhase: 'tour' })).toBe('tour');
    expect(classify(idle)).toBe('rest');
    expect(classify({ ...idle, selectedNode: 4 })).toBe('selected');
    expect(classify({ ...idle, sizeMode: 'mortality' })).toBe('deaths');
  });
  it('returns null during a tour exit', () => {
    expect(classify({ ...idle, tmPhase: 'exiting' })).toBe(null);
  });
  it('lists the eight base phases', () => {
    expect(BASE_PHASES).toEqual(['assembly', 'title', 'beat1', 'beat2', 'hold', 'beat3', 'tour', 'rest']);
  });
});

describe('cutPhases', () => {
  // title 0..1000, beat1 1000..3000, then rest from 3000 (counted from 5000).
  const log = [
    [0, 'introStarted', true], [0, 'introPhase', 5], [0, 'filmStarted', false], [0, 'overtureDone', false], [0, 'tmPhase', 'idle'],
    [1000, 'filmStarted', true], [1000, 'overtureActive', true], [1000, 'overtureBeat', 1],
    [3000, 'overtureActive', false], [3000, 'overtureDone', true], [3000, 'overtureBeat', 0],
  ];
  it('puts a frame in the phase in force at its start time, rest from 2 s after the change', () => {
    const res = cutPhases(base({ log }), { phases: ALL });
    expect(row(res, 'title').frames).toBe(100);
    expect(row(res, 'beat1').frames).toBe(200);
    expect(row(res, 'rest').frames).toBe(500);
    expect(row(res, 'rest').seconds).toBeCloseTo(5, 6);
    expect(res.segs).toEqual([[0, 1000, 'title'], [1000, 3000, 'beat1'], [5000, 10000, 'rest']]);
    expect(res.unclassified).toBe(200); // 3000..5000, the settling
  });
  it('starts selected and deaths 2 s after the change', () => {
    const l2 = [...log, [6000, 'selectedNode', 3], [9000, 'selectedNode', null], [9000, 'sizeMode', 'mortality']];
    const res = cutPhases(base({ log: l2, end: 13000, frames: frames(0, 13000, 10) }), { phases: ALL });
    expect(res.segs.slice(2)).toEqual([[5000, 6000, 'rest'], [8000, 9000, 'selected'], [11000, 13000, 'deaths']]);
    expect(row(res, 'selected').frames).toBe(100);
    expect(row(res, 'deaths').frames).toBe(200);
  });
  it('takes frames with mn true out of their phase and into minute', () => {
    const res = cutPhases(base({ log, frames: frames(0, 10000, 10, { mn: (t) => t >= 6000 && t < 8000 }) }), { phases: ALL });
    expect(row(res, 'minute').frames).toBe(200);
    expect(row(res, 'minute').seconds).toBeCloseTo(2, 6);
    expect(row(res, 'rest').frames).toBe(300);
    expect(row(res, 'rest').seconds).toBeCloseTo(3, 6);
  });
  // The probe marks each frame with whether a cinematic story plays (mn) and
  // which one (sk: 'minute' or 'edge'); an older probe wrote mn alone, which
  // was always the minute.
  const on = (t) => (t >= 5000 && t < 6000) || (t >= 7000 && t < 9500);
  const kind = (t) => (t >= 5000 && t < 6000 ? 'minute' : t >= 7000 && t < 9500 ? 'edge' : null);
  it('takes frames marked edge out of their phase and into edge, apart from minute', () => {
    const res = cutPhases(base({ log, frames: frames(0, 10000, 10, { mn: on, sk: kind }) }), { phases: [...ALL, 'edge'] });
    expect(row(res, 'minute').frames).toBe(100);
    expect(row(res, 'minute').seconds).toBeCloseTo(1, 6);
    expect(row(res, 'edge').frames).toBe(250);
    expect(row(res, 'edge').seconds).toBeCloseTo(2.5, 6);
    expect(row(res, 'rest').frames).toBe(150);
    expect(row(res, 'rest').seconds).toBeCloseTo(1.5, 6);
    expect(res.unclassified).toBe(200);
  });
  it('reads the kind written into mn itself the same way', () => {
    const res = cutPhases(base({ log, frames: frames(0, 10000, 10, { mn: (t) => kind(t) || false }) }), { phases: [...ALL, 'edge'] });
    expect(row(res, 'minute').frames).toBe(100);
    expect(row(res, 'edge').frames).toBe(250);
  });
  it('a frame with no story on is never a story frame, whatever its kind reads', () => {
    const res = cutPhases(base({ log, frames: frames(0, 10000, 10, { mn: () => false, sk: () => 'edge' }) }), { phases: [...ALL, 'edge'] });
    expect(row(res, 'edge').frames).toBe(0);
  });
  it('reads a frame marked true (an older probe) as the minute', () => {
    const res = cutPhases(base({ log, frames: frames(0, 10000, 10, { mn: (t) => t >= 6000 && t < 8000 }) }), { phases: [...ALL, 'edge'] });
    expect(row(res, 'minute').frames).toBe(200);
    expect(row(res, 'edge').frames).toBe(0);
  });
  it('reports only the phases asked for, BASE_PHASES by default', () => {
    expect(cutPhases(base({ log })).rows.map((r) => r.phase)).toEqual(BASE_PHASES);
  });
  it('reads fps, median, worst and frames over 25 ms', () => {
    const titleLog = [[0, 'introStarted', true], [0, 'introPhase', 5], [0, 'filmStarted', false], [0, 'overtureDone', false]];
    const r1 = row(cutPhases(base({ log: titleLog, frames: frames(0, 1200, 10), end: 1200 })), 'title');
    expect(r1.frames).toBe(120);
    expect(r1.fps).toBeCloseTo(100, 9);
    expect(r1.medMs).toBe(10);
    expect(r1.worstMs).toBe(10);
    expect(r1.over25).toBe(0);
    const F = frames(0, 1200, 10);
    F.dt[60] = 40;
    const r2 = row(cutPhases(base({ log: titleLog, frames: F, end: 1200 })), 'title');
    expect(r2.worstMs).toBe(40);
    expect(r2.over25).toBe(1);
    expect(r2.medMs).toBe(10);
  });
  it('returns the level log with times since the click', () => {
    const res = cutPhases(base({ log, levels: [[500, 0], [2500, 1]], tClick: 500 }));
    expect(res.levelSteps).toEqual([{ sinceClickSec: 0, level: 0 }, { sinceClickSec: 2, level: 1 }]);
  });
});

describe('verdict', () => {
  const rows = [{ phase: 'beat1', frames: 100, fps: 60 }, { phase: 'beat2', frames: 100, fps: 58 }, { phase: 'tour', frames: 0, fps: NaN }];
  it('passes when every phase is above the floor', () => {
    expect(verdict(rows, { must: ['beat1', 'beat2'] })).toEqual({ pass: true, failed: [], missing: [] });
  });
  it('fails and names a phase at 54.9', () => {
    const v = verdict([...rows.slice(0, 1), { phase: 'beat2', frames: 100, fps: 54.9 }], { must: ['beat1', 'beat2'] });
    expect(v.pass).toBe(false);
    expect(v.failed).toEqual([{ phase: 'beat2', fps: 54.9 }]);
    expect(v.missing).toEqual([]);
  });
  it('lists a must phase with no frame as missing', () => {
    const v = verdict(rows, { must: ['beat1', 'tour', 'minute'] });
    expect(v.pass).toBe(false);
    expect(v.missing).toEqual(['tour', 'minute']);
    expect(v.failed).toEqual([]);
  });
  it('takes the floor given', () => {
    expect(verdict(rows, { floor: 59, must: ['beat1', 'beat2'] }).failed).toEqual([{ phase: 'beat2', fps: 58 }]);
  });
});

describe('runFlags', () => {
  const titleLog = [[0, 'introStarted', true], [0, 'introPhase', 5], [0, 'filmStarted', false], [0, 'overtureDone', false], [5000, 'filmStarted', true]];
  const raw = (over) => ({ ...base({ log: titleLog, tClick: 5000, end: 20000, frames: frames(0, 20000, 16.7) }), ...over });
  it('measures the time hidden after the click', () => {
    const r = raw({ vis: [[0, 'visible'], [6000, 'hidden'], [9000, 'visible']] });
    expect(runFlags(r, cutPhases(r).rows).hiddenMs).toBe(3000);
  });
  it('counts only hidden time between the click and the end', () => {
    const r = raw({ vis: [[0, 'hidden'], [6000, 'visible'], [18000, 'hidden']] });
    expect(runFlags(r, cutPhases(r).rows).hiddenMs).toBe(1000 + 2000);
  });
  it('counts inputs later than half a second after the click', () => {
    const r = raw({ input: [[5010, 'pointerdown'], [15000, 'keydown']] });
    expect(runFlags(r, cutPhases(r).rows).inputs).toBe(1);
    const r0 = raw({ input: [[5010, 'pointerdown']] });
    expect(runFlags(r0, cutPhases(r0).rows).inputs).toBe(0);
  });
  it('reads the refresh rate from the title frames', () => {
    const r60 = raw({});
    expect(runFlags(r60, cutPhases(r60).rows)).toMatchObject({ refreshHz: 60, capped: false });
    const r30 = raw({ frames: frames(0, 20000, 33.3) });
    expect(runFlags(r30, cutPhases(r30).rows)).toMatchObject({ refreshHz: 30, capped: true });
  });
  // Title frames 0..5000 drawn from `vals` in rotation.
  const rotating = (vals) => {
    const F = frames(0, 20000, 10);
    F.t = []; F.dt = [];
    let t = 0, i = 0;
    while (t < 20000) { const d = vals[i++ % vals.length]; F.t.push(t); F.dt.push(d); t += d; }
    for (const k of ['js', 'draws', 'vp', 'cb', 'mn']) F[k] = F.t.map((_, j) => F[k][0]);
    return F;
  };
  const flagsOf = (vals) => { const r = raw({ frames: rotating(vals) }); return runFlags(r, cutPhases(r).rows); };
  it('reads about 144 from a jittered 144 Hz display', () => {
    const f = flagsOf([6.6, 6.9, 7.3]);
    expect(f.refreshHz).toBeGreaterThanOrEqual(140);
    expect(f.refreshHz).toBeLessThanOrEqual(148);
    expect(f.capped).toBe(false);
  });
  it('reads 60 from a jittered 60 Hz display', () => {
    expect(flagsOf([15.6, 16.7, 17.8])).toMatchObject({ refreshHz: 60, capped: false });
  });
  it('reads 30 from a jittered display capped at 30', () => {
    expect(flagsOf([31.5, 33.3, 35.1])).toMatchObject({ refreshHz: 30, capped: true });
  });
  it('reads 60 from a 60 Hz machine that misses every third frame', () => {
    expect(flagsOf([16.7, 16.7, 33.3])).toMatchObject({ refreshHz: 60, capped: false });
  });
  it('uses all frames when the title phase is empty', () => {
    const r = raw({ log: [], frames: frames(0, 20000, 33.3) });
    expect(runFlags(r, cutPhases(r).rows).refreshHz).toBe(30);
  });
  it('copes with an old raw file that has no vis or input', () => {
    const r = raw({});
    expect(runFlags(r, cutPhases(r).rows)).toEqual({ hiddenMs: 0, inputs: 0, refreshHz: 60, capped: false });
  });
});

describe('tables', () => {
  const titleLog = [[0, 'introStarted', true], [0, 'introPhase', 5], [0, 'filmStarted', false], [0, 'overtureDone', false]];
  const F = frames(0, 1200, 10);
  F.dt[60] = 40;
  const rows = cutPhases(base({ log: titleLog, frames: F, end: 1200 })).rows;
  it('prints the console table with worst ms and over 25 at the end', () => {
    const lines = tableText(rows).split('\n');
    expect(lines[0].startsWith('phase      frames    secs   fps  med ms  p95 ms  js ms  draws  progs  largest viewport  composer buffer')).toBe(true);
    expect(lines[0].trimEnd().endsWith('worst ms  over 25')).toBe(true);
    expect(lines).toHaveLength(1 + rows.length);
    expect(lines[2]).toMatch(/^title\s+120\s/);
    expect(lines[2].trimEnd()).toMatch(/40\.00\s+1$/);
  });
  it('prints a markdown table', () => {
    const lines = tableMarkdown(rows).split('\n');
    expect(lines[0]).toBe('| phase | fps | median ms | 95th percentile ms | worst ms | frames |');
    expect(lines[1]).toMatch(/^\|( ?-+:? ?\|)+$/);
    expect(lines.find((l) => l.startsWith('| title '))).toMatch(/\| 40\.00 \| 120 \|$/);
  });
});
