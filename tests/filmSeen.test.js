// Every page load opens on the intro: nothing is remembered between loads.
// The one switch left lands the test harness straight on home.
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { resolve, join } from 'node:path';
import * as filmSeen from '../src/utils/filmSeen';

const { FILM_SEEN_KEY, RETIRED_SEEN_KEY, readFilmSeen, shouldPlayFilm, PLAY_FILM } = filmSeen;

function fakeStorage(initial = {}) {
  const data = { ...initial };
  return {
    data,
    getItem: (k) => (Object.prototype.hasOwnProperty.call(data, k) ? data[k] : null),
    setItem: (k, v) => { data[k] = String(v); },
  };
}

// Every source file of the site, as text.
function sources(dir = resolve(__dirname, '../src')) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) out.push(...sources(full));
    else if (/\.(js|jsx)$/.test(name)) out.push([full, readFileSync(full, 'utf8')]);
  }
  return out;
}

describe('a refresh always goes back to the intro', () => {
  it('plays the opening on every load: an empty store reads as not seen', () => {
    expect(readFilmSeen(fakeStorage())).toBe(false);
    expect(shouldPlayFilm(false, readFilmSeen(fakeStorage()))).toBe(true);
  });

  it('a browser that still holds the mark the site wrote until 2026-12-01 gets the intro too', () => {
    expect(RETIRED_SEEN_KEY).toBe('medgalaxy.opening.seen');
    expect(FILM_SEEN_KEY).not.toBe(RETIRED_SEEN_KEY);
    const old = fakeStorage({ [RETIRED_SEEN_KEY]: '1' });
    expect(readFilmSeen(old)).toBe(false);
    expect(shouldPlayFilm(false, readFilmSeen(old))).toBe(true);
  });

  it('the site has no way to write a mark: no writer is exported, and no source file sets either key', () => {
    expect(filmSeen.writeFilmSeen).toBeUndefined();
    expect(Object.keys(filmSeen).sort()).toEqual(['FILM_SEEN_KEY', 'PLAY_FILM', 'RETIRED_SEEN_KEY', 'readFilmSeen', 'shouldPlayFilm']);
    for (const [file, text] of sources()) {
      expect(text.includes('writeFilmSeen'), file).toBe(false);
      // Local storage is written nowhere in the site.
      expect(/localStorage\s*\.\s*setItem|localStorage\s*\[/.test(text), file).toBe(false);
      if (!file.endsWith('filmSeen.js')) {
        expect(text.includes(FILM_SEEN_KEY), file).toBe(false);
        expect(text.includes(RETIRED_SEEN_KEY), file).toBe(false);
      }
    }
  });
});

describe('the test harness switch (straight to home)', () => {
  it('reads true only for the value 1 under the switch key', () => {
    expect(readFilmSeen(fakeStorage({ [FILM_SEEN_KEY]: '1' }))).toBe(true);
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
    } finally {
      if (hadWindow) globalThis.window = prev; else delete globalThis.window;
    }
  });

  it('the tools find the key by the constant\'s name: the first match in the file is the key itself', () => {
    // The pattern every tool uses (tools/verify-opening.mjs and the rest).
    const text = readFileSync(resolve(__dirname, '../src/utils/filmSeen.js'), 'utf8');
    const m = /FILM_SEEN_KEY\s*=\s*'([^']+)'/.exec(text);
    expect(m && m[1]).toBe(FILM_SEEN_KEY);
  });
});

describe('shouldPlayFilm', () => {
  it('plays unless the switch asks for home, and ?film=1 plays even then', () => {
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

describe('index.html: the loading shell', () => {
  const html = readFileSync(resolve(__dirname, '../index.html'), 'utf8');

  it('carries the literal value of FILM_SEEN_KEY, and not the retired key', () => {
    expect(html).toContain(`'${FILM_SEEN_KEY}'`);
    expect(html).not.toContain(RETIRED_SEEN_KEY);
  });

  it('has a rule that hides the pre-React shell under .mg-returning', () => {
    expect(html).toMatch(/\.mg-returning\s+\.mg-preshell\s*\{[^}]*display:\s*none/);
  });
});
