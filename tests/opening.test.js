// What plays after the title page: the opening story (kind 'intro') by
// default, the 25 second film behind one switch (?opening=film or the
// constant in src/utils/opening.js). The seam in OvertureSequence.jsx runs
// the pure reducer openingStep; the store's settleForOpeningStory hands the
// scene to the story with home's chrome still hidden.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { readFlags } from '../src/utils/urlFlags';
import {
  OPENING_DEFAULT, OPENING_STORY, OPENING, openingKind, openingStep, openingDip,
  OPENING_IDLE, DIP_DOWN_MS, START_WAIT_MS, LAND_WAIT_MS, sheetAtLoad, holdSheet, flyInOnCanvas,
} from '../src/utils/opening';

const src = (p) => readFileSync(new URL(`../src/${p}`, import.meta.url), 'utf8');

describe('openingKind and the flag', () => {
  it('defaults to the story; the flag or the constant gives the film', () => {
    expect(OPENING_DEFAULT).toBe('story');
    expect(OPENING_STORY).toBe('intro');
    expect(openingKind(null)).toBe('story');
    expect(openingKind('film')).toBe('film');
    expect(openingKind(null, 'film')).toBe('film');
    expect(openingKind(undefined)).toBe('story');
    expect(OPENING).toBe('story');
  });

  it('readFlags reads opening=film and nothing else', () => {
    expect(readFlags('?opening=film').opening).toBe('film');
    for (const q of ['', '?opening=', '?opening=story', '?opening=Film', '?opening=1', '?film=1']) {
      expect(readFlags(q).opening).toBe(null);
    }
  });
});

// Runs frames every 16 ms from `from` to `to`, returning the last state and
// how often each ask was made.
function frames(s, from, to, storyActive) {
  const asks = { settle: 0, start: 0, fallback: 0, finish: 0 };
  for (let now = from; now <= to; now += 16) {
    s = openingStep(s, { type: 'frame', now, storyActive });
    for (const k of Object.keys(asks)) if (s[k]) asks[k]++;
  }
  return { s, asks };
}

describe('openingStep', () => {
  it('idle ignores frames', () => {
    const s = openingStep(OPENING_IDLE, { type: 'frame', now: 500, storyActive: false });
    expect(s.phase).toBe('idle');
    expect(openingStep(undefined, { type: 'frame', now: 0, storyActive: false }).phase).toBe('idle');
  });

  it('a click darkens for DIP_DOWN_MS, then asks once for settle and start', () => {
    expect(DIP_DOWN_MS).toBe(250);
    let s = openingStep(OPENING_IDLE, { type: 'click', now: 1000 });
    expect(s.phase).toBe('darkening');
    expect(openingDip(s, 1000)).toBe(0);
    expect(openingDip(s, 1125)).toBeCloseTo(0.5, 5);
    let r = frames(s, 1016, 1240, false);
    expect(r.s.phase).toBe('darkening');
    expect(r.asks.settle).toBe(0);
    s = openingStep(r.s, { type: 'frame', now: 1250, storyActive: false });
    expect(s.phase).toBe('starting');
    expect(s.settle).toBe(true);
    expect(s.start).toBe(true);
    expect(openingDip(s, 1250)).toBe(1);
    r = frames(s, 1266, 1400, false);
    expect(r.asks).toEqual({ settle: 0, start: 0, fallback: 0, finish: 0 });
    expect(r.s.phase).toBe('starting');
  });

  it('the story active gives playing; its end gives done and one finish', () => {
    let s = openingStep(OPENING_IDLE, { type: 'click', now: 0 });
    s = openingStep(s, { type: 'frame', now: 250, storyActive: false });
    s = openingStep(s, { type: 'started', ok: true });
    expect(s.phase).toBe('starting');
    s = openingStep(s, { type: 'frame', now: 266, storyActive: true });
    expect(s.phase).toBe('playing');
    expect(openingDip(s, 266)).toBe(null);
    let r = frames(s, 282, 40000, true);
    expect(r.s.phase).toBe('playing');
    expect(r.asks).toEqual({ settle: 0, start: 0, fallback: 0, finish: 0 });
    r = frames(r.s, 40016, 41000, false);
    expect(r.s.phase).toBe('done');
    expect(r.asks).toEqual({ settle: 0, start: 0, fallback: 0, finish: 1 });
    expect(openingDip(r.s, 41000)).toBe(null);
  });

  it('a start that returned false asks for the fallback', () => {
    let s = openingStep(OPENING_IDLE, { type: 'click', now: 0 });
    s = openingStep(s, { type: 'frame', now: 260, storyActive: false });
    s = openingStep(s, { type: 'started', ok: false });
    expect(s.phase).toBe('done');
    expect(s.fallback).toBe(true);
    expect(s.finish).toBe(false);
    const r = frames(s, 276, 3000, false);
    expect(r.asks).toEqual({ settle: 0, start: 0, fallback: 0, finish: 0 });
  });

  it('START_WAIT_MS in starting with no story asks for the fallback once', () => {
    expect(START_WAIT_MS).toBe(1500);
    let s = openingStep(OPENING_IDLE, { type: 'click', now: 0 });
    s = openingStep(s, { type: 'frame', now: 250, storyActive: false });
    let r = frames(s, 266, 1750, false);
    expect(r.s.phase).toBe('starting');
    expect(r.asks.fallback).toBe(0);
    r = frames(r.s, 1766, 3000, false);
    expect(r.s.phase).toBe('done');
    expect(r.asks).toEqual({ settle: 0, start: 0, fallback: 1, finish: 0 });
  });

  it('a second click changes nothing, in every phase', () => {
    let s = openingStep(OPENING_IDLE, { type: 'click', now: 0 });
    const again = (st) => openingStep(st, { type: 'click', now: 100 });
    expect(again(s)).toEqual(s);
    s = openingStep(s, { type: 'frame', now: 250, storyActive: false });
    const a = again(s);
    expect(a.phase).toBe('starting');
    expect(a.at).toBe(s.at);
    expect(a.settle || a.start).toBe(false);
    s = openingStep(s, { type: 'frame', now: 266, storyActive: true });
    expect(again(s).phase).toBe('playing');
    s = openingStep(s, { type: 'frame', now: 282, storyActive: false });
    expect(again(s).phase).toBe('done');
    expect(again(s).finish).toBe(false);
  });

  it('a story seen active at its start and gone by the next frame finishes at once, clearing the sheet', () => {
    let s = openingStep(OPENING_IDLE, { type: 'click', now: 0 });
    s = openingStep(s, { type: 'frame', now: 250, storyActive: false });
    s = openingStep(s, { type: 'started', ok: true, active: true });
    expect(s.phase).toBe('starting');
    s = openingStep(s, { type: 'frame', now: 266, storyActive: false });
    expect(s.phase).toBe('done');
    expect(s.finish).toBe(true);
    expect(s.clear).toBe(true);
    expect(s.fallback).toBe(false);
  });

  it('a story never seen active keeps the 1.5 s wait, then falls back', () => {
    let s = openingStep(OPENING_IDLE, { type: 'click', now: 0 });
    s = openingStep(s, { type: 'frame', now: 250, storyActive: false });
    s = openingStep(s, { type: 'started', ok: true, active: false });
    const r = frames(s, 266, 1740, false);
    expect(r.s.phase).toBe('starting');
    expect(r.asks.finish + r.asks.fallback).toBe(0);
    const e = frames(r.s, 1756, 1800, false);
    expect(e.s.phase).toBe('done');
    expect(e.asks.fallback).toBe(1);
  });

  it('the end of a playing story finishes without clearing (the engine owns the sheet then)', () => {
    let s = openingStep(OPENING_IDLE, { type: 'click', now: 0 });
    s = openingStep(s, { type: 'frame', now: 250, storyActive: false });
    s = openingStep(s, { type: 'frame', now: 266, storyActive: true });
    s = openingStep(s, { type: 'frame', now: 282, storyActive: false });
    expect(s.finish).toBe(true);
    expect(s.clear).toBe(false);
  });

  it('a story active then inactive never leaves the sheet held at 1', () => {
    for (const seq of [[true, false], [true, true, false], [false, true, false]]) {
      let s = openingStep(OPENING_IDLE, { type: 'click', now: 0 });
      s = openingStep(s, { type: 'frame', now: 250, storyActive: false });
      s = openingStep(s, { type: 'started', ok: true, active: seq[0] });
      let now = 250;
      for (const a of seq.slice(1)) { now += 16; s = openingStep(s, { type: 'frame', now, storyActive: a }); }
      expect(s.phase).toBe('done');
      expect(openingDip(s, now)).toBe(null);
    }
  });

  it('reduced motion: the click goes straight to starting, the sheet at 1 for that tick', () => {
    const s = openingStep(OPENING_IDLE, { type: 'click', now: 500, reduced: true });
    expect(s.phase).toBe('starting');
    expect(s.settle).toBe(true);
    expect(s.start).toBe(true);
    expect(openingDip(s, 500)).toBe(1);
  });

  it('the dark holds while the fly-in is still landing, up to LAND_WAIT_MS', () => {
    expect(LAND_WAIT_MS).toBe(1000);
    let s = openingStep(OPENING_IDLE, { type: 'click', now: 0 });
    let r = frames(s, 16, 480, false);
    // frames() feeds no `landed`: read as landed.
    expect(r.s.phase).toBe('starting');
    s = openingStep(OPENING_IDLE, { type: 'click', now: 0 });
    for (let now = 16; now <= 480; now += 16) s = openingStep(s, { type: 'frame', now, storyActive: false, landed: false });
    expect(s.phase).toBe('darkening');
    expect(openingDip(s, 480)).toBe(1);
    s = openingStep(s, { type: 'frame', now: 496, storyActive: false, landed: true });
    expect(s.phase).toBe('starting');
    s = openingStep(OPENING_IDLE, { type: 'click', now: 0 });
    for (let now = 16; now < 1000; now += 16) s = openingStep(s, { type: 'frame', now, storyActive: false, landed: false });
    expect(s.phase).toBe('darkening');
    s = openingStep(s, { type: 'frame', now: 1000, storyActive: false, landed: false });
    expect(s.phase).toBe('starting');
  });

  it('a click while the sheet is still full (the fly-in never showed) stays dark: straight to starting', () => {
    const s = openingStep(OPENING_IDLE, { type: 'click', now: 700, dark: true });
    expect(s.phase).toBe('starting');
    expect(s.settle).toBe(true);
    expect(s.start).toBe(true);
    expect(openingDip(s, 700)).toBe(1);
    // A click over the fly-in still darkens over DIP_DOWN_MS.
    expect(openingStep(OPENING_IDLE, { type: 'click', now: 700, dark: false }).phase).toBe('darkening');
  });

  it('playing needs the engine own word (cine.on) as well as the store', () => {
    let s = openingStep(OPENING_IDLE, { type: 'click', now: 0 });
    s = openingStep(s, { type: 'frame', now: 250, storyActive: false });
    s = openingStep(s, { type: 'started', ok: true, active: true });
    s = openingStep(s, { type: 'frame', now: 266, storyActive: true, engineOn: false });
    expect(s.phase).toBe('starting');
    expect(openingDip(s, 266)).toBe(1);
    s = openingStep(s, { type: 'frame', now: 282, storyActive: true, engineOn: true });
    expect(s.phase).toBe('playing');
  });

  it('the store active but the engine never on: after START_WAIT_MS one fallback that stops the story', () => {
    let s = openingStep(OPENING_IDLE, { type: 'click', now: 0 });
    s = openingStep(s, { type: 'frame', now: 250, storyActive: false });
    s = openingStep(s, { type: 'started', ok: true, active: true });
    let asks = 0;
    for (let now = 266; now <= 1740; now += 16) {
      s = openingStep(s, { type: 'frame', now, storyActive: true, engineOn: false });
      if (s.fallback || s.stop) asks++;
    }
    expect(s.phase).toBe('starting');
    expect(asks).toBe(0);
    s = openingStep(s, { type: 'frame', now: 1756, storyActive: true, engineOn: false });
    expect(s.phase).toBe('done');
    expect(s.fallback).toBe(true);
    expect(s.stop).toBe(true);
    s = openingStep(s, { type: 'frame', now: 1772, storyActive: false, engineOn: false });
    expect(s.fallback || s.stop || s.finish).toBe(false);
  });

  it('is pure: the state passed in is not changed', () => {
    const s0 = Object.freeze({ ...OPENING_IDLE });
    const s1 = Object.freeze(openingStep(s0, { type: 'click', now: 0 }));
    expect(() => openingStep(s1, { type: 'frame', now: 300, storyActive: false })).not.toThrow();
  });
});

// A fresh store per case with the page flags mocked.
async function loadStore() {
  vi.resetModules();
  const mod = await import('../src/store');
  return mod.default;
}

describe('the store hands over to the story', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.doUnmock('../src/utils/filmSeen');
  });

  it('settleForOpeningStory: the film settled, home hidden; finishOverture brings home; nothing is written to storage at either', async () => {
    const hadWindow = Object.prototype.hasOwnProperty.call(globalThis, 'window');
    const prev = globalThis.window;
    const write = vi.fn();
    globalThis.window = { localStorage: { getItem: () => null, setItem: write }, location: { search: '' } };
    let useStore;
    try { useStore = await loadStore(); } finally {
      if (hadWindow) globalThis.window = prev; else delete globalThis.window;
    }
    const g = () => useStore.getState();
    g().markSceneReady();
    g().startOverture();
    g().startFilm();
    expect(g().overtureActive).toBe(true);
    g().settleForOpeningStory();
    expect(g().overtureActive).toBe(false);
    expect(g().overtureDone).toBe(true);
    expect(g().uiRevealed).toBe(false);
    expect(g().hintsShown).toBe(false);
    expect(write).not.toHaveBeenCalled();
    // The story may now start: nothing of the film blocks it.
    const { minuteBlocked } = await import('../src/minuteStore');
    expect(minuteBlocked(g())).toBe(false);
    g().finishOverture();
    expect(g().uiRevealed).toBe(true);
    expect(g().hintsShown).toBe(true);
    expect(write).not.toHaveBeenCalled();
  });

  it('finishOverture does not throw when storage refuses to write', async () => {
    const hadWindow = Object.prototype.hasOwnProperty.call(globalThis, 'window');
    const prev = globalThis.window;
    globalThis.window = {
      localStorage: { getItem: () => null, setItem: () => { throw new Error('QuotaExceededError'); } },
      location: { search: '' },
    };
    try {
      const useStore = await loadStore();
      const g = () => useStore.getState();
      g().settleForOpeningStory();
      expect(() => g().finishOverture()).not.toThrow();
      expect(g().hintsShown).toBe(true);
      expect(g().overtureDone).toBe(true);
    } finally {
      if (hadWindow) globalThis.window = prev; else delete globalThis.window;
    }
  });
});

// The seam's wiring in OvertureSequence.jsx, driven frame by frame with the
// real store and a stand-in for the story store and the scene's refs.
describe('the seam in OvertureSequence (openingFrame)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.doUnmock('../src/utils/filmSeen');
  });

  async function rig({ startReturns = true, becomesActive = true, engineOn = true } = {}) {
    const useStore = await loadStore();
    const os = await import('../src/components/OvertureSequence.jsx');
    const g = () => useStore.getState();
    // Counts the hand overs to home: finishOverture, wrapped. (It once wrote
    // a mark to storage and the count was read off that; it writes nothing
    // now.)
    const realFinish = g().finishOverture;
    const finish = vi.fn(() => realFinish());
    useStore.setState({ finishOverture: finish });
    g().markSceneReady();
    g().startOverture();
    g().startFilm();
    const minute = { active: false, kind: null };
    // The engine stand-in: its own word (cine.on) follows the store's.
    const cine = { on: false, dip: 0 };
    minute.start = vi.fn((kind) => {
      if (!startReturns) return false;
      if (becomesActive) { minute.active = true; minute.kind = kind; if (engineOn) cine.on = true; }
      return true;
    });
    minute.stop = vi.fn(() => { minute.active = false; minute.kind = null; cine.on = false; });
    const refs = {
      cine,
      filmDip: { a: 0 },
      assembly: null,
      introScales: new Float32Array([0.3, 1, 0.6]),
      cameraPose: vi.fn(),
      controls: { target: { set: vi.fn() }, autoRotateSpeed: 2 },
    };
    const env = { getStore: g, getMinute: () => minute, refs, camDist: 1000 };
    const r = os.newOpeningRef();
    const run = (from, to) => { for (let now = from; now <= to; now += 16) os.openingFrame(r, now, env); };
    return { os, g, minute, refs, env, r, run, finish };
  }

  it('(a) a start that returns false: the sheet 0, home whole, finishOverture once', async () => {
    const t = await rig({ startReturns: false });
    t.run(0, 600);
    expect(t.minute.start).toHaveBeenCalledTimes(1);
    expect(t.minute.start).toHaveBeenCalledWith('intro');
    expect(t.refs.filmDip.a).toBe(0);
    expect(t.g().uiRevealed).toBe(true);
    expect(t.g().hintsShown).toBe(true);
    expect(t.g().overtureDone).toBe(true);
    expect(t.finish).toHaveBeenCalledTimes(1);
    t.run(616, 3000);
    expect(t.finish).toHaveBeenCalledTimes(1);
    expect(t.refs.filmDip.a).toBe(0);
  });

  it('(b) a start that returns true but no story ever active: the same after START_WAIT_MS', async () => {
    const t = await rig({ becomesActive: false });
    t.run(0, 1700);
    expect(t.refs.filmDip.a).toBe(1);
    expect(t.g().uiRevealed).toBe(false);
    expect(t.finish).not.toHaveBeenCalled();
    t.run(1716, 1900);
    expect(t.refs.filmDip.a).toBe(0);
    expect(t.g().uiRevealed).toBe(true);
    expect(t.g().hintsShown).toBe(true);
    expect(t.finish).toHaveBeenCalledTimes(1);
  });

  it('(c) success: the camera at home seat in the dark, the sheet left to the story, one finish at its end', async () => {
    const t = await rig();
    t.run(0, 240);
    expect(t.refs.filmDip.a).toBeGreaterThan(0.85);
    expect(t.refs.cameraPose).not.toHaveBeenCalled();
    t.run(256, 256);
    // The settle: home's resting seat, the spheres whole, the dark full.
    expect(t.refs.filmDip.a).toBe(1);
    expect(t.refs.cameraPose).toHaveBeenCalledTimes(1);
    const p = t.os.seatPos(1000, t.os.SEAT.rest);
    expect(t.refs.cameraPose).toHaveBeenCalledWith(p[0], p[1], p[2], 0, 0, 0);
    expect(t.refs.controls.target.set).toHaveBeenCalledWith(0, 0, 0);
    expect(t.refs.controls.autoRotateSpeed).toBe(t.os.REST_ROTATE_SPEED);
    expect([...t.refs.introScales]).toEqual([1, 1, 1]);
    expect(t.g().overtureActive).toBe(false);
    expect(t.minute.start).toHaveBeenCalledTimes(1);
    // The story's engine writes the sheet from here; the seam never does.
    t.refs.filmDip.a = 0.42;
    t.run(272, 20000);
    expect(t.refs.filmDip.a).toBe(0.42);
    expect(t.finish).not.toHaveBeenCalled();
    expect(t.g().uiRevealed).toBe(false);
    t.minute.active = false;
    t.run(20016, 21000);
    expect(t.finish).toHaveBeenCalledTimes(1);
    expect(t.g().uiRevealed).toBe(true);
    expect(t.g().hintsShown).toBe(true);
    expect(t.refs.filmDip.a).toBe(0.42);
    expect(t.refs.cameraPose).toHaveBeenCalledTimes(1);
  });

  it('(d) a click with the sheet still full (pressed before the scene was ready): it never drops, the settle on the click frame', async () => {
    const t = await rig();
    t.refs.filmDip.a = 1;
    let least = 1;
    for (let now = 0; now <= 400; now += 16) {
      t.os.openingFrame(t.r, now, t.env);
      if (!t.minute.active) least = Math.min(least, t.refs.filmDip.a);
      if (now === 0) {
        expect(t.minute.start).toHaveBeenCalledTimes(1);
        expect(t.refs.cameraPose).toHaveBeenCalledTimes(1);
      }
    }
    expect(least).toBe(1);
    expect(t.r.op.phase).toBe('playing');
  });

  it('(e) the store says active but the engine never says on: the story stopped, home, the sheet 0, one finish', async () => {
    const t = await rig({ engineOn: false });
    t.run(0, 1700);
    expect(t.minute.active).toBe(true);
    expect(t.refs.filmDip.a).toBe(1);
    expect(t.finish).not.toHaveBeenCalled();
    t.run(1716, 1900);
    expect(t.minute.stop).toHaveBeenCalledTimes(1);
    expect(t.minute.active).toBe(false);
    expect(t.refs.filmDip.a).toBe(0);
    expect(t.g().uiRevealed).toBe(true);
    expect(t.g().hintsShown).toBe(true);
    expect(t.finish).toHaveBeenCalledTimes(1);
    t.run(1916, 3000);
    expect(t.finish).toHaveBeenCalledTimes(1);
    expect(t.minute.stop).toHaveBeenCalledTimes(1);
  });

  it('holds the dark while the fly-in still lands, then settles', async () => {
    const t = await rig();
    t.refs.assembly = { active: true };
    t.run(0, 700);
    expect(t.minute.start).not.toHaveBeenCalled();
    expect(t.refs.filmDip.a).toBe(1);
    t.refs.assembly.active = false;
    t.run(716, 716);
    expect(t.minute.start).toHaveBeenCalledTimes(1);
  });

  it('does nothing before the click, and leaves a harness seek to the film', async () => {
    const t = await rig();
    t.g().settleForOpeningStory();
    expect(t.os.openingFrame(t.r, 0, t.env)).toBe(false);
    expect(t.r.op.phase).toBe('idle');
    const u = await rig();
    u.r.pendingSeek = 3;
    expect(u.os.openingFrame(u.r, 0, u.env)).toBe(false);
    expect(u.r.op.phase).toBe('idle');
  });
});

describe('the dark a first visit opens under (sheetAtLoad, holdSheet)', () => {
  it('a first visit opens under the sheet; reduced motion too with the story, not with the film', () => {
    expect(sheetAtLoad(true, false, 'story')).toBe(1);
    expect(sheetAtLoad(true, true, 'story')).toBe(1);
    expect(sheetAtLoad(true, false, 'film')).toBe(1);
    expect(sheetAtLoad(true, true, 'film')).toBe(0);
    expect(sheetAtLoad(false, false, 'story')).toBe(0);
    expect(sheetAtLoad(false, true, 'story')).toBe(0);
  });

  it('the fly-in starting keeps the sheet up only for the story, when no fly-in will show', () => {
    expect(holdSheet('story', true, false)).toBe(true);
    expect(holdSheet('story', false, true)).toBe(true);
    expect(holdSheet('story', false, false)).toBe(false);
    expect(holdSheet('film', true, true)).toBe(false);
    expect(holdSheet('film', false, true)).toBe(false);
  });

  it('the store and the film component read them', () => {
    const st = src('store.js');
    expect(st).toMatch(/sceneRefs\.filmDip\.a = sheetAtLoad\(PLAY_FILM, /);
    const os = src('components/OvertureSequence.jsx');
    expect((os.match(/holdSheet\(OPENING, /g) || []).length).toBe(4);
  });

  // The flash at page load (2026-12-01): the sheet came down on the word that
  // starts the fly-in, one frame before the flight had moved the spheres out
  // of their seats, so the whole formed galaxy and its labels showed for a
  // frame and then vanished.
  it('the sheet comes down only once the fly-in is on the canvas: the flight active, not just told to start', () => {
    const flight = (active) => ({ active });
    // Told to start, the flight has not run its first frame: the sheet stays.
    expect(flyInOnCanvas(true, 0, flight(false))).toBe(false);
    // The flight's first frame has moved the spheres to their starts.
    expect(flyInOnCanvas(true, 0, flight(true))).toBe(true);
    expect(flyInOnCanvas(true, 3, flight(true))).toBe(true);
    // Not told to start: never, whatever the flight says.
    expect(flyInOnCanvas(false, 0, flight(true))).toBe(false);
    expect(flyInOnCanvas(false, 0, null)).toBe(false);
  });

  it('with no flight to wait for, the word is enough: the sheet cannot be left up', () => {
    // No flight was built.
    expect(flyInOnCanvas(true, 0, null)).toBe(true);
    expect(flyInOnCanvas(true, 0, undefined)).toBe(true);
    // The fly-in was declared over (a skip, reduced motion): the flight never
    // becomes active again.
    expect(flyInOnCanvas(true, 5, { active: true })).toBe(true);
    expect(flyInOnCanvas(true, 5, { active: false })).toBe(true);
  });

  it('both places that drop the sheet at the fly-in\'s start wait for it, and a waiting drop is settled on the next frame', () => {
    const os = src('components/OvertureSequence.jsx');
    // No drop on the word alone.
    expect(os).not.toMatch(/holdSheet\(OPENING, [^)]*\)\) sceneRefs\.filmDip\.a = 0;/);
    expect((os.match(/if \(flyInOnCanvas\(true, [a-z]+\.introPhase, sceneRefs\.assembly\)\) sceneRefs\.filmDip\.a = 0;\s*else (?:ref\.current|r)\.sheetDue = true;/g) || []).length).toBe(2);
    // The frame loop settles it: dropped when the flight is active, given up
    // when another owner has the sheet (the story's seam after a press, home).
    expect(os).toMatch(/if \(r\.sheetDue\) \{\s*if \(store\.overtureDone \|\| holdSheet\(OPENING, r\.reduced, store\.filmStarted\)\) r\.sheetDue = false;\s*else if \(flyInOnCanvas\(store\.introStarted, store\.introPhase, sceneRefs\.assembly\)\) \{ sceneRefs\.filmDip\.a = 0; r\.sheetDue = false; \}\s*\}/);
    // The flight runs before the film's frame callback, so the drop and the
    // flight's first frame are the same frame.
    expect(src('components/AssemblyFlight.jsx')).toMatch(/\}, -1\);/);
  });
});

describe('sources', () => {
  it('OvertureSequence reads OPENING; the film path stays behind it', () => {
    const s = src('components/OvertureSequence.jsx');
    expect(s).toMatch(/import\s*\{[^}]*\bOPENING\b[^}]*\}\s*from\s*'\.\.\/utils\/opening'/);
    expect(s).toContain("OPENING === 'story'");
    expect(s).toContain('openingStep');
    expect(s).toContain('settleForOpeningStory');
  });

  it('HomeBand no longer names edge2', () => {
    expect(src('components/ui/HomeBand.jsx')).not.toContain('edge2');
  });
});
