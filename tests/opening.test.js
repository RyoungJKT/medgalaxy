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
  OPENING_IDLE, DIP_DOWN_MS, START_WAIT_MS,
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

  it('is pure: the state passed in is not changed', () => {
    const s0 = Object.freeze({ ...OPENING_IDLE });
    const s1 = Object.freeze(openingStep(s0, { type: 'click', now: 0 }));
    expect(() => openingStep(s1, { type: 'frame', now: 300, storyActive: false })).not.toThrow();
  });
});

// A fresh store per case with the page flags mocked.
async function loadStore(writeFilmSeen) {
  vi.resetModules();
  if (writeFilmSeen) {
    vi.doMock('../src/utils/filmSeen', () => ({
      FILM_SEEN_KEY: 'medgalaxy.opening.seen',
      readFilmSeen: () => false,
      writeFilmSeen,
      shouldPlayFilm: (f, seen) => f || !seen,
      PLAY_FILM: true,
    }));
  }
  const mod = await import('../src/store');
  return mod.default;
}

describe('the store hands over to the story', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.doUnmock('../src/utils/filmSeen');
  });

  it('settleForOpeningStory: the film settled, home hidden, nothing written; finishOverture brings home', async () => {
    const write = vi.fn(() => true);
    const useStore = await loadStore(write);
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
    expect(write).toHaveBeenCalledTimes(1);
  });

  it('finishOverture does not throw when storage refuses to write', async () => {
    const hadWindow = Object.prototype.hasOwnProperty.call(globalThis, 'window');
    const prev = globalThis.window;
    globalThis.window = {
      localStorage: { getItem: () => null, setItem: () => { throw new Error('QuotaExceededError'); } },
      location: { search: '' },
    };
    try {
      const useStore = await loadStore(null);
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
