// The local-storage record that a visitor has already seen the opening film,
// and the rule that decides whether this load plays it.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  FILM_SEEN_KEY, readFilmSeen, writeFilmSeen, shouldPlayFilm, PLAY_FILM,
} from '../src/utils/filmSeen';

function fakeStorage(initial = {}) {
  const data = { ...initial };
  return {
    data,
    getItem: (k) => (Object.prototype.hasOwnProperty.call(data, k) ? data[k] : null),
    setItem: (k, v) => { data[k] = String(v); },
  };
}

describe('readFilmSeen and writeFilmSeen', () => {
  it('reads false from an empty store', () => {
    expect(readFilmSeen(fakeStorage())).toBe(false);
  });

  it('reads true after writeFilmSeen on the same store', () => {
    const s = fakeStorage();
    expect(writeFilmSeen(s)).toBe(true);
    expect(s.data[FILM_SEEN_KEY]).toBe('1');
    expect(readFilmSeen(s)).toBe(true);
  });

  it('reads false for a stored value other than 1', () => {
    expect(readFilmSeen(fakeStorage({ [FILM_SEEN_KEY]: 'true' }))).toBe(false);
    expect(readFilmSeen(fakeStorage({ [FILM_SEEN_KEY]: '0' }))).toBe(false);
    expect(readFilmSeen(fakeStorage({ [FILM_SEEN_KEY]: '' }))).toBe(false);
  });

  it('reads false when getItem throws', () => {
    const s = { getItem: () => { throw new Error('blocked'); } };
    expect(readFilmSeen(s)).toBe(false);
  });

  it('reads false when reading the localStorage property itself throws', () => {
    const hadWindow = Object.prototype.hasOwnProperty.call(globalThis, 'window');
    const prev = globalThis.window;
    const win = {};
    Object.defineProperty(win, 'localStorage', { get() { throw new Error('SecurityError'); } });
    globalThis.window = win;
    try {
      expect(readFilmSeen()).toBe(false);
      expect(writeFilmSeen()).toBe(false);
    } finally {
      if (hadWindow) globalThis.window = prev; else delete globalThis.window;
    }
  });

  it('writeFilmSeen returns false and does not throw when setItem throws', () => {
    const s = { setItem: () => { throw new Error('QuotaExceeded'); } };
    expect(() => writeFilmSeen(s)).not.toThrow();
    expect(writeFilmSeen(s)).toBe(false);
  });
});

describe('shouldPlayFilm', () => {
  it('plays on a first visit, or when ?film=1 asks for it', () => {
    expect(shouldPlayFilm(false, false)).toBe(true);
    expect(shouldPlayFilm(true, false)).toBe(true);
    expect(shouldPlayFilm(true, true)).toBe(true);
    expect(shouldPlayFilm(false, true)).toBe(false);
  });

  it('PLAY_FILM is a boolean evaluated at load (true outside a browser)', () => {
    expect(typeof PLAY_FILM).toBe('boolean');
    expect(PLAY_FILM).toBe(true);
  });
});

describe('index.html returning-visitor class', () => {
  const html = readFileSync(resolve(__dirname, '../index.html'), 'utf8');

  it('carries the literal value of FILM_SEEN_KEY', () => {
    expect(html).toContain(`'${FILM_SEEN_KEY}'`);
  });

  it('has a rule that hides the pre-React shell under .mg-returning', () => {
    expect(html).toMatch(/\.mg-returning\s+\.mg-preshell\s*\{[^}]*display:\s*none/);
  });
});
