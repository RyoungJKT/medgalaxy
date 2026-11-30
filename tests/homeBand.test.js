import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import diseases from '../data/diseases.json';
import { readFileSync } from 'node:fs';

const idMap = Object.fromEntries(diseases.map((d, i) => [d.id, i]));

let mockState;
let minuteState;
vi.mock('../src/store', () => {
  const useStore = (selector) => selector(mockState);
  useStore.getState = () => mockState;
  useStore.subscribe = () => () => {};
  return { default: useStore };
});
vi.mock('../src/minuteStore', () => {
  const useMinute = (selector) => selector(minuteState);
  useMinute.getState = () => minuteState;
  return { default: useMinute, useMinute };
});

const band = await import('../src/components/ui/HomeBand.jsx');
const { default: HomeBand, homeBandCopy, homeBandVisible, playMinute, bandBottom, BAND_FLOOR, BAND_GAP } = band;
const { default: HintChips } = await import('../src/components/ui/HintChips.jsx');
const { default: StoryClock } = await import('../src/components/ui/StoryClock.jsx');

const HOME = {
  diseases,
  idMap,
  overtureActive: false,
  uiRevealed: true,
  hintsShown: true,
  storyVisible: true,
  storyActive: null,
  selectedNode: null,
  tmPhase: 'idle',
  hintsDismissed: new Set(),
  tmExitAt: 0,
  tmExitMode: null,
};

beforeEach(() => {
  mockState = { ...HOME, startTimeMachine: vi.fn(), setStoryActive: vi.fn(), hintDismiss: vi.fn() };
  minuteState = { active: false, start: vi.fn(() => true) };
});

const buttons = (html) => [...html.matchAll(/<button[^>]*>([\s\S]*?)<\/button>/g)].map((m) => m[1].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim());
const source = (file) => readFileSync(new URL(`../src/components/ui/${file}`, import.meta.url), 'utf8');

describe('HomeBand copy', () => {
  it('names the "One minute" story and nothing else', () => {
    const c = homeBandCopy();
    expect(Object.keys(c)).toEqual(['minute']);
    expect(c.minute.label).toBe('Play one minute');
    expect(c.minute.line).toBe('Deaths and new research, as they happen');
  });

  it('carries no em dash or section sign', () => {
    const c = homeBandCopy();
    for (const s of [c.minute.label, c.minute.line]) {
      expect(s).not.toMatch(/[—§]/);
    }
  });
});

// A phone for one render: isMob() reads the pointer and the window's width.
function asPhone(fn) {
  const g = globalThis;
  const prevWindow = g.window;
  const prevMM = g.matchMedia;
  g.window = { innerWidth: 390 };
  g.matchMedia = () => ({ matches: true });
  try { return fn(); } finally {
    if (prevWindow === undefined) delete g.window; else g.window = prevWindow;
    if (prevMM === undefined) delete g.matchMedia; else g.matchMedia = prevMM;
  }
}

describe('HomeBand render', () => {
  it('renders the heading, then one row: the filled "One minute" button, the six story chips and "Reset view"', () => {
    const html = renderToStaticMarkup(React.createElement(HomeBand));
    const b = buttons(html);
    expect(b).toEqual([
      'Play one minute Deaths and new research, as they happen',
      'Most Researched', 'Biggest Killers', 'Forgotten Diseases', 'Silent Killers',
      'Rich vs Poor', 'See the Mismatch', 'Reset view',
    ]);
    const starts = [...html.matchAll(/data-mg-start="([a-z0-9]+)"/g)].map((m) => m[1]);
    expect(starts).toEqual(['minute']);
    const primaries = [...html.matchAll(/class="home-band-primary"[^>]*data-mg-start="([a-z0-9]+)"/g)].map((m) => m[1]);
    expect(primaries).toEqual(['minute']);
    // One heading over the whole row, and the button inside the row.
    expect(html.indexOf('Stories in the data')).toBeLessThan(html.indexOf('Play one minute'));
    expect(html.indexOf('class="home-band-chips"')).toBeLessThan(html.indexOf('Play one minute'));
    expect(html.indexOf('Play one minute')).toBeLessThan(html.indexOf('Most Researched'));
  });

  it('has no "Fly to the edge" button, of either version, and no Galaxy Roulette', () => {
    for (const html of [renderToStaticMarkup(React.createElement(HomeBand)), asPhone(() => renderToStaticMarkup(React.createElement(HomeBand)))]) {
      expect(html).not.toContain('Fly to the edge');
      expect(html).not.toContain('data-mg-start="edge');
      expect(html).not.toMatch(/roulette/i);
    }
    expect(band.playEdge).toBeUndefined();
    expect(band.playEdge2).toBeUndefined();
    for (const file of ['HomeBand.jsx', 'StoryChips.jsx']) {
      expect(source(file)).not.toMatch(/roulette/i);
      expect(source(file)).not.toMatch(/start\('edge/);
    }
  });

  it('the filled button says what the story shows: a second line, and the same words as its title', () => {
    const html = renderToStaticMarkup(React.createElement(HomeBand));
    const btn = html.match(/<button class="home-band-primary"[^>]*>/)[0];
    expect(btn).toContain('title="Deaths and new research, as they happen"');
    // A computer: the second line may be left out by width (index.css).
    expect(html).toContain('<span class="home-band-line"');
    expect(readFileSync(new URL('../src/index.css', import.meta.url), 'utf8')).toMatch(/@media \(max-width: 1279px\) \{\s*\.home-band-line \{ display: none; \}/);
  });

  it('on a phone the filled button takes the full width, keeps both lines, the six chips go three to a line, and "Reset view" has a line of its own', () => {
    const html = asPhone(() => renderToStaticMarkup(React.createElement(HomeBand)));
    expect(html).not.toContain('home-band-line');
    expect(html).toContain('Deaths and new research, as they happen</span>');
    expect(html).toContain('class="home-band-chips home-band-touch"');
    const css = readFileSync(new URL('../src/index.css', import.meta.url), 'utf8');
    expect(css).toMatch(/\.home-band-touch \{ grid-template-columns: repeat\(3, 1fr\); \}\s*\.home-band-touch \.home-band-primary \{ grid-column: 1 \/ -1; \}\s*\.home-band-touch \.home-band-reset \{ grid-column: 1 \/ -1; justify-self: center; \}/);
    // A phone held sideways or a small tablet: all six chips and "Reset view" on one line.
    expect(css).toMatch(/@media \(min-width: 600px\) \{\s*\.home-band-touch \{ grid-template-columns: repeat\(6, 1fr\) max-content; \}/);
    expect(css).toMatch(/@media \(min-width: 600px\) \{[^}]*\}[^}]*\}\s*\.home-band-touch \.home-band-reset \{ grid-column: auto; justify-self: stretch; \}/);
    // From 800 px: the button, the six chips and "Reset view" on one line.
    expect(css).toMatch(/@media \(min-width: 800px\) \{\s*\.home-band-touch \{ grid-template-columns: max-content repeat\(6, 1fr\) max-content; \}\s*\.home-band-touch \.home-band-primary \{ grid-column: auto;/);
    expect(buttons(html).length).toBe(8);
    // A phone's "Reset view" always shows its words: the rule that leaves
    // them out is for a computer's row only.
    expect(css).toMatch(/\.home-band-chips:not\(\.home-band-touch\) \.home-band-reset-word \{ display: none; \}/);
    expect(css).not.toMatch(/\{\s*\.home-band-reset-word \{ display: none/);
  });

  it("a computer's chips take their padding from width rules, so the row holds one line after a resize too", () => {
    const html = renderToStaticMarkup(React.createElement(HomeBand));
    const chipTags = [...html.matchAll(/<button class="home-band-chip"[^>]*>/g)].map((m) => m[0]);
    expect(chipTags.length).toBe(6);
    for (const t of chipTags) expect(t).not.toMatch(/padding/);
    const css = readFileSync(new URL('../src/index.css', import.meta.url), 'utf8');
    expect(css).toMatch(/\.home-band-chip \{ padding: 8px 16px; \}\s*@media \(max-width: 1389px\) \{ \.home-band-chip \{ padding: 8px 11px; \} \}\s*@media \(max-width: 1319px\) \{ \.home-band-chip \{ padding: 8px 8px; \} \}\s*@media \(max-width: 1149px\) \{ \.home-band-chips:not\(\.home-band-touch\) \.home-band-reset-word \{ display: none; \} \}\s*@media \(max-width: 1069px\) \{ \.home-band-chip \{ padding: 8px 6px; \} \}/);
    // "Reset view" takes the same padding rules: none of its own on a computer.
    const reset = html.match(/<button class="home-band-chip home-band-reset"[^>]*>/)[0];
    expect(reset).not.toMatch(/padding/);
    // A phone's chips set their own.
    const phone = asPhone(() => renderToStaticMarkup(React.createElement(HomeBand)));
    expect(phone.match(/<button class="home-band-chip"[^>]*>/)[0]).toContain('padding:6px 4px');
  });

  it('"Reset view" ends the row: a real button with its name, a title, a mark, and no story or number key of its own', () => {
    for (const html of [renderToStaticMarkup(React.createElement(HomeBand)), asPhone(() => renderToStaticMarkup(React.createElement(HomeBand)))]) {
      const tags = [...html.matchAll(/<button[^>]*>/g)].map((m) => m[0]);
      const last = tags[tags.length - 1];
      expect(last).toContain('class="home-band-chip home-band-reset"');
      expect(last).toContain('aria-label="Reset view"');
      expect(last).toContain('title="Back to the starting view"');
      expect(last).not.toContain('data-mg-start');
      expect(last).not.toContain('Press ');
      expect(html).toMatch(/<svg[^>]*aria-hidden="true"[^>]*>(?:(?!<\/svg>)[\s\S])*<\/svg><span class="home-band-reset-word">Reset view<\/span><\/button>/);
    }
    // A touch screen gets no hover glow on it: the button stays on screen
    // after a tap, so the glow would stay lit.
    expect(source('StoryChips.jsx')).toMatch(/onMouseEnter=\{mob \? undefined : hIn\}\s*onMouseLeave=\{mob \? undefined : hOut\}/);
    // The six number keys stay the six stories.
    expect(source('StoryChips.jsx')).toMatch(/if \(!\(n >= 1 && n <= CHIPS\.length\)\) return;/);
  });

  it('"Reset view" runs the reset with the live store, the story store and the scene (pickGate.resetView)', async () => {
    const { onResetView } = await import('../src/components/ui/StoryChips.jsx');
    const calls = [];
    mockState = {
      ...mockState, activeMode: 'explode', neglectMode: true, spotlightActive: false,
      setActiveMode: (v) => calls.push(['mode', v]), setNeglectMode: (v) => calls.push(['neglect', v]),
      setConnFocusIdx: (v) => calls.push(['conn', v]), homeView: () => calls.push(['home']), deselect: () => calls.push(['deselect']),
    };
    expect(onResetView()).toBe(true);
    expect(calls).toEqual([['mode', null], ['neglect', false], ['conn', -1], ['home']]);
  });

  it('the button starts the minute story, and nothing starts the Time Machine', () => {
    playMinute();
    expect(minuteState.start).toHaveBeenCalledTimes(1);
    expect(minuteState.start).toHaveBeenLastCalledWith('minute');
    expect(mockState.startTimeMachine).not.toHaveBeenCalled();
  });

  it('has no "Play 1990 to 2024" button: no tour button, copy or starter', () => {
    const html = renderToStaticMarkup(React.createElement(HomeBand));
    expect(html).not.toMatch(/Play \d{4} to \d{4}/);
    expect(html).not.toContain('data-mg-start="tour"');
    expect(band.playTour).toBeUndefined();
    expect(source('HomeBand.jsx')).not.toContain('startTimeMachine');
  });

  const hidden = {
    'a disease is selected': () => { mockState.selectedNode = { index: 0 }; },
    'a story runs': () => { mockState.storyActive = 'killers'; },
    'the tour runs': () => { mockState.tmPhase = 'tour'; },
    'the scrubber is up': () => { mockState.tmPhase = 'scrub'; },
    'the minute story runs': () => { minuteState.active = true; },
    'the opening is active': () => { mockState.overtureActive = true; },
    'the chrome has not arrived': () => { mockState.uiRevealed = false; },
    'the story row is handed to another owner': () => { mockState.storyVisible = false; },
    "the film's release caption still owns the band": () => { mockState.hintsShown = false; },
  };
  for (const [why, setUp] of Object.entries(hidden)) {
    it(`band and hint chips are not rendered while ${why}`, () => {
      setUp();
      expect(homeBandVisible(mockState, minuteState.active)).toBe(false);
      expect(renderToStaticMarkup(React.createElement(HomeBand))).toBe('');
      expect(renderToStaticMarkup(React.createElement(HintChips))).toBe('');
    });
  }

  it('home shows both', () => {
    expect(homeBandVisible(mockState, false)).toBe(true);
    expect(renderToStaticMarkup(React.createElement(HintChips))).toContain('Drag to orbit');
  });
});

describe('where the band sits', () => {
  it('is 7 px above the footer bar, and never lower than its place over a one line bar', () => {
    expect(BAND_GAP).toBe(7);
    expect(BAND_FLOOR).toBe(40);
    expect(bandBottom(32.5)).toBe(40);    // a computer: the bar's one line at 11 px type
    expect(bandBottom(29.5)).toBe(40);    // the bar at 9 px while the Time Machine rail is up: the floor
    expect(bandBottom(49)).toBe(56);      // a phone: two lines
    expect(bandBottom(65.5)).toBe(73);    // three lines: the band clears them
    expect(bandBottom(0)).toBe(40);
    expect(bandBottom(NaN)).toBe(40);
    expect(bandBottom(undefined)).toBe(40);
  });

  it('with no footer bar to measure (this render) the band sits at the floor', () => {
    const html = renderToStaticMarkup(React.createElement(HomeBand));
    expect(html).toMatch(/class="home-band" style="[^"]*bottom:40px/);
  });
});

describe('hint chips', () => {
  it('keep "Drag to orbit" and "Click any disease" only', () => {
    const html = renderToStaticMarkup(React.createElement(HintChips));
    expect(html).toContain('Drag to orbit');
    expect(html).toContain('Click any disease');
    expect(html).not.toContain('Time Machine');
  });
});

describe('StoryChips source', () => {
  it('has no unused desc strings', async () => {
    const { readFileSync } = await import('node:fs');
    const src = readFileSync(new URL('../src/components/ui/StoryChips.jsx', import.meta.url), 'utf8');
    expect(src).not.toMatch(/desc:/);
    expect(src).not.toContain('2,000:1');
  });
});

describe('the story clock', () => {
  it('draws for "One minute" and never for "To the edge" or its v2', () => {
    minuteState = { active: true, kind: 'minute', clock: 3, tally: { deaths: 1, papers: 0 }, paper: null };
    expect(renderToStaticMarkup(React.createElement(StoryClock))).toContain('data-mg-story-clock');
    minuteState = { ...minuteState, kind: 'edge' };
    expect(renderToStaticMarkup(React.createElement(StoryClock))).toBe('');
    minuteState = { ...minuteState, kind: 'edge2' };
    expect(renderToStaticMarkup(React.createElement(StoryClock))).toBe('');
  });
});


describe('the top bar', () => {
  it('has no Time Machine button, on a computer or in the phone menu, and no cue that points at one', () => {
    const src = source('Header.jsx');
    expect(src).not.toMatch(/>\s*(\{[^}]*)?['"`]?(\u2715 )?Time Machine/);
    for (const word of ['startTimeMachine', 'stopTimeMachine', 'tmPhase', 'tmExitAt', 'data-mg-tm-chip', 'the decades live here']) {
      expect(src.includes(word), `Header.jsx still contains ${word}`).toBe(false);
    }
    // The other tools stay.
    for (const label of ['Attention Map', 'Research Gap', 'Connections', 'Trends', 'Spotlight', 'Methodology']) {
      expect(src).toContain(label);
    }
  });
});
