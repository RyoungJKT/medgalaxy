import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, it, expect, vi } from 'vitest';
import { perParticle } from '../src/utils/lookState';

// The legend root is a single non-wrapping flex row, and its trailing credit
// span is over 100 characters, so it shrinks and wraps its own text before the
// row runs out of space. Legend.jsx already records twice (the comments above
// the counts span and above the credit span) that this is why earlier work was
// scoped out of the narrow widths: at 768-820px an extra item plus its 16px gap
// takes the row 43px to 57px, which is 8px into the gutter the TimeRail's own
// bottom offset is tuned against. The Methodology link is therefore gated on
// the rail being down rather than measured and accepted: while the rail owns
// the bottom of the frame, the legend must stay the height the rail was tuned
// against. There is no resize listener here, so a width read would be stale the
// moment the window changed; the rail's own store phase cannot go stale.
let mockState;
vi.mock('../src/store', () => ({
  default: (selector) => selector(mockState),
}));

const { default: Legend, fitLegend, LEGEND_DROPS } = await import('../src/components/ui/Legend.jsx');
const { readFileSync } = await import('node:fs');
const { default: meta } = await import('../data/meta.json');

// The bar's words, without its tags.
const words = (h) => h.replace(/<[^>]+>/g, '');

const NBSP = '\u00a0';
// The key's items carry no-break spaces; read the copy with plain spaces.
const plain = (h) => h.split(NBSP).join(' ');
const n = (v) => v.toLocaleString('en-US');

function stateWith(state) {
  return {
    sizeMode: 'papers',
    uiRevealed: true,
    diseases: [{ id: 'a' }, { id: 'b' }],
    displayEdges: [{}, {}, {}],
    setMethodologyOpen: () => {},
    tmPhase: 'idle',
    tmExitAt: 0,
    storyView: null,
    loadLevel: 0,
    ...state,
  };
}

function renderWith(state, Component = Legend) {
  mockState = stateWith(state);
  return plain(renderToStaticMarkup(React.createElement(Component)));
}

// The text of each key item as rendered (the first item, then each
// legend-key-more span without its leading separator).
function keyItemsOf(raw) {
  const first = raw.match(/<span>([^<]*)(?:<span class="legend-key-more">|<\/span>)/);
  const more = [...raw.matchAll(/<span class="legend-key-more"> · ([^<]*)<\/span>/g)].map((x) => x[1]);
  return [first ? first[1] : '', ...more];
}

describe('Legend Methodology link (gated on the Time Machine rail)', () => {
  it('offers the desktop route into the panel while the rail is down', () => {
    const html = renderWith({ tmPhase: 'idle' });
    expect(html).toContain('Methodology');
  });

  it('stands down while the rail is up on the tour', () => {
    expect(renderWith({ tmPhase: 'tour' })).not.toContain('Methodology');
  });

  it('stands down while the rail is up on a manual scrub', () => {
    expect(renderWith({ tmPhase: 'scrub' })).not.toContain('Methodology');
  });

  it('is a real button, reachable by Tab, styled as a text link', () => {
    const html = renderWith({ tmPhase: 'idle' });
    const tag = html.match(/<(\w+)[^>]*>Methodology<\/\1>/);
    expect(tag).not.toBeNull();
    expect(tag[1]).toBe('button');
    expect(tag[0]).toContain('type="button"');
    expect(tag[0]).toContain('mg-textlink');
    expect(tag[0]).not.toContain('tabindex="-1"');
  });

  it('never drops the credit line, whichever way the gate falls', () => {
    for (const tmPhase of ['idle', 'tour', 'scrub']) {
      const html = renderWith({ tmPhase });
      const text = words(html);
      expect(text, tmPhase).toMatch(/Data: PubMed, refreshed weekly \(latest: \d{4}-\d{2}-\d{2}\) · deaths: per-disease sources/);
      expect(text, tmPhase).toContain('Created by Russell James Young');
      // The author credit comes first, to the left of the data line.
      expect(text.indexOf('Created by Russell James Young'), tmPhase).toBeLessThan(text.indexOf('Data: PubMed, refreshed weekly'));
    }
  });

  it('adds exactly two items while the rail is down: the Methodology button and the Replay the opening button, both gated on the rail', () => {
    // The two states that matter: with the rail up the row is exactly what it
    // was before either link existed, and the two links (Methodology, then
    // Replay the opening) are the only difference when it is down.
    const up = renderWith({ tmPhase: 'tour' });
    const down = renderWith({ tmPhase: 'idle' });
    // The key's inner legend-key-more spans depend on the view (the rail's own
    // key has one item, the others two or three), so they are left out of the
    // count; they are not row items.
    // Both links are <button>s, so buttons count as row items too.
    const items = (h) => (h.replace(/<span class="legend-key-more"/g, '').match(/<span|<button/g) || []).length;
    expect(items(down) - items(up)).toBe(2);
    expect(down).toContain('Replay the opening');
    expect(up).not.toContain('Replay the opening');
  });
});

describe('Legend key (changes with the view)', () => {
  it('keeps each item whole: no-break spaces inside an item, breakable separators', () => {
    mockState = stateWith({ sizeMode: 'mortality' });
    const raw = renderToStaticMarkup(React.createElement(Legend));
    const items = keyItemsOf(raw);
    expect(items.length).toBe(3);
    for (const it2 of items) {
      expect(it2, it2).not.toContain(' ');
      expect(it2, it2).toContain(NBSP);
    }
    // The separator before each later item keeps its ordinary spaces.
    expect(raw).toContain('<span class="legend-key-more"> · ');
  });

  it('states the level 1 counts, computed from perParticle(1)', () => {
    const p = perParticle(1);
    expect(renderWith({ sizeMode: 'papers', loadLevel: 1 })).toContain(`1 mote = ${n(p.papers)} papers`);
    expect(renderWith({ sizeMode: 'mortality', loadLevel: 1 })).toContain(`1 ember = ${n(p.deaths)} deaths a year`);
  });

  it('drops the mote and ember items at level 2', () => {
    for (const sizeMode of ['papers', 'mortality']) {
      const html = renderWith({ sizeMode, loadLevel: 2 });
      expect(html, sizeMode).toContain('Sphere = ');
      expect(html, sizeMode).not.toContain('1 mote =');
      expect(html, sizeMode).not.toContain('1 ember =');
    }
  });

  it('drops the mote and ember items on the phone tier, even in a wide window', async () => {
    vi.resetModules();
    vi.doMock('../src/utils/tiers', async (orig) => ({ ...(await orig()), TIER: 'LOW' }));
    try {
      const { default: LowLegend } = await import('../src/components/ui/Legend.jsx');
      for (const sizeMode of ['papers', 'mortality']) {
        const html = renderWith({ sizeMode, loadLevel: 0 }, LowLegend);
        expect(html, sizeMode).toContain('Sphere = ');
        expect(html, sizeMode).not.toContain('1 mote =');
        expect(html, sizeMode).not.toContain('1 ember =');
      }
    } finally {
      vi.doUnmock('../src/utils/tiers');
      vi.resetModules();
    }
  });


  const papersKey = 'Sphere = papers on record';
  const deathsKey = 'Sphere = deaths a year';

  it('shows the papers key in the Papers view', () => {
    const html = renderWith({ sizeMode: 'papers' });
    expect(html).toContain(papersKey);
    expect(html).toContain('1 mote = 1,000 papers');
  });

  it('shows the deaths key in the Mortality view', () => {
    const html = renderWith({ sizeMode: 'mortality' });
    expect(html).toContain(deathsKey);
    expect(html).toContain('Ring = papers on record');
    expect(html).toContain('1 ember = 10,000 deaths a year');
  });

  it('shows the deaths key when the story view is deaths', () => {
    const html = renderWith({ sizeMode: 'papers', storyView: 'deaths' });
    expect(html).toContain(deathsKey);
  });

  it('shows the Time Machine key while the rail is up', () => {
    expect(renderWith({ tmPhase: 'scrub' })).toContain('Sphere = papers that year');
  });

  it('never says Node size', () => {
    for (const sizeMode of ['papers', 'mortality']) {
      expect(renderWith({ sizeMode })).not.toContain('Node size');
    }
  });

  it('leaves the phone legend unchanged', () => {
    const g = globalThis;
    const prevWindow = g.window;
    const prevMM = g.matchMedia;
    g.window = { innerWidth: 390 };
    g.matchMedia = () => ({ matches: true });
    try {
      const html = renderWith({ sizeMode: 'mortality' });
      expect(html).toContain('Tap to explore');
      expect(html).not.toContain('Sphere =');
      expect(html).not.toContain('legend-key-more');
    } finally {
      if (prevWindow === undefined) delete g.window; else g.window = prevWindow;
      if (prevMM === undefined) delete g.matchMedia; else g.matchMedia = prevMM;
    }
  });
});

describe('Legend type size', () => {
  const size = (html) => (html.match(/data-legend[^>]*font-size:([\d.]+)px/) || [])[1];

  it('is 11 px on a computer', () => {
    expect(size(renderWith({ tmPhase: 'idle' }))).toBe('11');
  });

  it('stays at the 9 px the rail was tuned against while the Time Machine rail is up', () => {
    expect(size(renderWith({ tmPhase: 'tour' }))).toBe('9');
    expect(size(renderWith({ tmPhase: 'scrub' }))).toBe('9');
  });

  it('is 11 px on a phone too, with each of its lines kept whole', () => {
    const g = globalThis;
    const prevWindow = g.window;
    const prevMM = g.matchMedia;
    g.window = { innerWidth: 390 };
    g.matchMedia = () => ({ matches: true });
    try {
      const html = renderWith({ tmPhase: 'idle' });
      expect(size(html)).toBe('11');
      expect(html).toContain('<span style="white-space:nowrap">Tap to explore<br/>Pinch to zoom</span>');
      expect(html).toMatch(/<span style="margin-left:auto;white-space:nowrap">Created by <a /);
      // A phone's bar keeps its two lines: it is not fitted to one.
      expect(html.match(/<div data-legend[^>]*>/)[0]).not.toContain('overflow:hidden');
    } finally {
      if (prevWindow === undefined) delete g.window; else g.window = prevWindow;
      if (prevMM === undefined) delete g.matchMedia; else g.matchMedia = prevMM;
    }
  });
});

describe('the author credit', () => {
  it('underlines the name, which is the link', () => {
    for (const html of [renderWith({ tmPhase: 'idle' }), renderWith({ tmPhase: 'tour' })]) {
      const m = html.match(/Created by <a href="https:\/\/www\.russellyoung\.id\/"[^>]*style="([^"]*)"[^>]*>Russell James Young<\/a>/);
      expect(m).not.toBeNull();
      expect(m[1]).toContain('text-decoration:underline');
    }
  });
});

describe('the bar on a computer is one line', () => {
  it('never wraps: its words stay on one line and what does not fit is cut off until the fit leaves it out', () => {
    const bar = renderWith({ tmPhase: 'idle' }).match(/<div data-legend[^>]*>/)[0];
    expect(bar).toContain('white-space:nowrap');
    expect(bar).toContain('overflow:hidden');
  });

  it('names what is left out, least needed first, and every step has a piece in the bar and a rule in the style sheet', () => {
    expect(LEGEND_DROPS).toEqual([
      'legend-ctl-more', 'legend-src-more', 'legend-counts', 'legend-date-word',
      'legend-date', 'legend-key-more', 'legend-replay', 'legend-ctl',
    ]);
    const html = renderWith({ tmPhase: 'idle' });
    const css = readFileSync(new URL('../src/index.css', import.meta.url), 'utf8');
    LEGEND_DROPS.forEach((cls, i) => {
      expect(html, cls).toMatch(new RegExp(`class="(?:[\\w-]+ )*${cls}"`));
      expect(css, cls).toMatch(new RegExp(`\\.legend-d${i + 1} \\.${cls}[,\\s]`));
    });
    // No width rule decides any of them any more: the fit does.
    expect(css).not.toMatch(/@media[^{]*\{\s*\.legend-(key-more|ctl-more|replay)/);
  });

  it('what always stays has no step: the first key item, Methodology, the credit and "Data: PubMed, weekly"', () => {
    let html = renderWith({ tmPhase: 'idle' });
    // Take out every piece a step can hide, innermost first.
    for (let pass = 0; pass < 3; pass++) {
      for (const cls of LEGEND_DROPS) {
        html = html.replace(new RegExp(`<(span|button)[^>]*class="(?:[\\w-]+ )*${cls}"[^>]*>(?:(?!<\\1)[\\s\\S])*?<\\/\\1>`, 'g'), '');
      }
    }
    const text = words(html);
    expect(text).toContain('Sphere = papers on record');
    expect(text).toContain('Methodology');
    expect(text).toContain('Created by Russell James Young · Data: PubMed, weekly');
    expect(text).not.toContain('Drag to rotate');
    expect(text).not.toContain('Replay the opening');
    expect(text).not.toContain('connections');
    expect(text).not.toContain('latest');
    expect(text).not.toContain(meta.pubmedLastRefresh);
  });

  it('the refresh date outlasts the counts, and its words go before the date itself', () => {
    const at = (cls) => LEGEND_DROPS.indexOf(cls);
    expect(at('legend-counts')).toBeLessThan(at('legend-date-word'));
    expect(at('legend-date-word')).toBeLessThan(at('legend-date'));
    expect(at('legend-date')).toBeLessThan(at('legend-key-more'));
    const html = renderWith({ tmPhase: 'idle' });
    const line = (hidden) => {
      let h = html;
      for (let pass = 0; pass < 3; pass++) {
        for (const cls of hidden) {
          h = h.replace(new RegExp(`<(span|button)[^>]*class="(?:[\\w-]+ )*${cls}"[^>]*>(?:(?!<\\1)[\\s\\S])*?<\\/\\1>`, 'g'), '');
        }
      }
      return words(h).match(/Data: PubMed.*$/)[0];
    };
    const date = meta.pubmedLastRefresh;
    expect(date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(line([])).toBe(`Data: PubMed, refreshed weekly (latest: ${date}) · deaths: per-disease sources`);
    expect(line(LEGEND_DROPS.slice(0, 3))).toBe(`Data: PubMed, refreshed weekly (latest: ${date})`);
    expect(line(LEGEND_DROPS.slice(0, 4))).toBe(`Data: PubMed, weekly (${date})`);
    expect(line(LEGEND_DROPS.slice(0, 5))).toBe('Data: PubMed, weekly');
  });

  // A bar whose content is as wide as the pieces still shown.
  function fakeBar(clientWidth, widths, base) {
    const on = new Set();
    return {
      on,
      classList: { toggle: (c, want) => { if (want) on.add(c); else on.delete(c); } },
      clientWidth,
      get scrollWidth() {
        return base + LEGEND_DROPS.reduce((sum, cls, i) => sum + (on.has(`legend-d${i + 1}`) ? 0 : widths[i]), 0);
      },
    };
  }
  const W = [317, 191, 214, 119, 85, 158, 135, 221];   // each step's width in px at 11 px type, the papers view
  const BASE = 652;

  it('leaves nothing out when everything fits', () => {
    const el = fakeBar(2560, W, BASE);
    expect(fitLegend(el)).toBe(0);
    expect([...el.on]).toEqual([]);
  });

  it('leaves out as few steps as make it fit, in order', () => {
    // 1440: the counts are out and the whole date line is in. 1280: the date
    // without its words. 1200: no date.
    const cases = [[1920, 1], [1600, 2], [1440, 3], [1280, 4], [1200, 5], [1040, 6], [900, 7], [700, 8]];
    for (const [width, steps] of cases) {
      const el = fakeBar(width, W, BASE);
      expect(fitLegend(el), `at ${width}px`).toBe(steps);
      expect([...el.on].sort(), `at ${width}px`).toEqual(LEGEND_DROPS.slice(0, steps).map((_, i) => `legend-d${i + 1}`));
      expect(el.scrollWidth).toBeLessThanOrEqual(width);
    }
  });

  it('puts pieces back when the bar widens again', () => {
    const el = fakeBar(1040, W, BASE);
    expect(fitLegend(el)).toBe(6);
    el.clientWidth = 2560;
    expect(fitLegend(el)).toBe(0);
    expect([...el.on]).toEqual([]);
  });

  it('with every step taken and still no fit, stops there; with no bar, does nothing', () => {
    const el = fakeBar(300, W, BASE);
    expect(fitLegend(el)).toBe(LEGEND_DROPS.length);
    expect(el.on.size).toBe(LEGEND_DROPS.length);
    expect(fitLegend(null)).toBe(0);
    // A node with no class list (a test renderer's): left alone.
    expect(fitLegend({ scrollWidth: 900, clientWidth: 100 })).toBe(0);
  });
});

// After "Replay the opening": the replay is marked in session storage, and when
// the film it started ends the address loses film=1. A hand-typed ?film=1 has
// no mark and keeps its parameter.
describe('the address after Replay the opening', async () => {
  const { replayOpening, watchReplayEnd, withoutFilm, REPLAY_KEY } = await import('../src/utils/replay');

  function fakeStorage(init = {}) {
    const m = new Map(Object.entries(init));
    return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), map: m };
  }
  function fakeStore(state) {
    let s = state;
    const subs = new Set();
    return {
      getState: () => s,
      subscribe: (fn) => { subs.add(fn); return () => subs.delete(fn); },
      set: (patch) => { s = { ...s, ...patch }; subs.forEach((fn) => fn(s)); },
      subs,
    };
  }
  function fakeWin(href, storage) {
    const history = { state: null, replaceState: vi.fn((st, _t, url) => { win.location.href = url; }) };
    const win = { location: { href, assign: vi.fn(), reload: vi.fn() }, sessionStorage: storage, history };
    return win;
  }

  it('withoutFilm drops every film entry and keeps the rest as spelled', () => {
    expect(withoutFilm('https://x.org/?film=1')).toBe('https://x.org/');
    expect(withoutFilm('https://x.org/?a=%20b&film=1&c=2#home')).toBe('https://x.org/?a=%20b&c=2#home');
    expect(withoutFilm('https://x.org/?film=1&film=0')).toBe('https://x.org/');
    expect(withoutFilm('https://x.org/a')).toBe('https://x.org/a');
  });

  it('replayOpening marks the replay in session storage', () => {
    const prev = globalThis.window;
    const storage = fakeStorage();
    globalThis.window = fakeWin('https://x.org/?level=1#home', storage);
    try {
      replayOpening();
      expect(storage.getItem(REPLAY_KEY)).toBe('https://x.org/?level=1&film=1');
      expect(globalThis.window.location.assign).toHaveBeenCalledWith('https://x.org/?level=1&film=1#home');
    } finally {
      if (prev === undefined) delete globalThis.window; else globalThis.window = prev;
    }
  });

  it('replayOpening still loads when session storage throws', () => {
    const prev = globalThis.window;
    const storage = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); } };
    globalThis.window = fakeWin('https://x.org/', storage);
    try {
      expect(() => replayOpening()).not.toThrow();
      expect(globalThis.window.location.assign).toHaveBeenCalledWith('https://x.org/?film=1');
    } finally {
      if (prev === undefined) delete globalThis.window; else globalThis.window = prev;
    }
  });

  it('a replayed load loses film=1 through replaceState when the film ends, and the mark is cleared', () => {
    const storage = fakeStorage({ [REPLAY_KEY]: 'https://x.org/?level=1&film=1' });
    const win = fakeWin('https://x.org/?level=1&film=1#home', storage);
    const store = fakeStore({ overtureDone: false });
    const off = watchReplayEnd(store, win);
    expect(typeof off).toBe('function');
    store.set({ overtureActive: true });
    expect(win.history.replaceState).not.toHaveBeenCalled();
    store.set({ overtureDone: true });
    expect(win.history.replaceState).toHaveBeenCalledTimes(1);
    expect(win.location.href).toBe('https://x.org/?level=1#home');
    expect(storage.getItem(REPLAY_KEY)).toBeNull();
    expect(store.subs.size).toBe(0);
  });

  it('a hand-typed ?film=1 (no mark) keeps its parameter', () => {
    const storage = fakeStorage();
    const win = fakeWin('https://x.org/?film=1', storage);
    const store = fakeStore({ overtureDone: false });
    expect(watchReplayEnd(store, win)).toBeNull();
    store.set({ overtureDone: true });
    expect(win.history.replaceState).not.toHaveBeenCalled();
    expect(win.location.href).toBe('https://x.org/?film=1');
  });

  it('a mark for another address does not touch this one', () => {
    const storage = fakeStorage({ [REPLAY_KEY]: 'https://x.org/other?film=1' });
    const win = fakeWin('https://x.org/?film=1', storage);
    const store = fakeStore({ overtureDone: false });
    expect(watchReplayEnd(store, win)).toBeNull();
    store.set({ overtureDone: true });
    expect(win.history.replaceState).not.toHaveBeenCalled();
  });

  it('session storage that throws leaves the address alone', () => {
    const storage = { getItem() { throw new Error('blocked'); } };
    const win = fakeWin('https://x.org/?film=1', storage);
    expect(watchReplayEnd(fakeStore({ overtureDone: false }), win)).toBeNull();
    expect(win.history.replaceState).not.toHaveBeenCalled();
  });
});
