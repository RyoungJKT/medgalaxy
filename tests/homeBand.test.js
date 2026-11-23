import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import diseases from '../data/diseases.json';
import { readFileSync } from 'node:fs';
import { buildTimeMachineData } from '../src/utils/timeMachineData';
import { buildTourTimeline, buildTourCaptions, tourExtraHolds } from '../src/components/TimeMachine';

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

const { default: HomeBand, homeBandCopy, homeBandVisible, playTour, playMinute, playEdge } =
  await import('../src/components/ui/HomeBand.jsx');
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
  roulettePhase: 'idle',
  hintsDismissed: new Set(),
  tmExitAt: 0,
  tmExitMode: null,
};

beforeEach(() => {
  mockState = { ...HOME, startTimeMachine: vi.fn(), setStoryActive: vi.fn(), startRoulette: vi.fn(), hintDismiss: vi.fn() };
  minuteState = { active: false, start: vi.fn(() => true) };
});

// The expected copy, computed from the same modules by the same rule: the
// tour's length as it plays, with the extra holds its captions ask for (the
// way TimeMachine.jsx builds the running tour).
function expected(reduced = false) {
  const data = buildTimeMachineData(diseases);
  const first = data.yearStart;
  const last = data.yearStart + data.nYears - 1;
  const caps = buildTourCaptions(diseases, idMap, data);
  const tl = buildTourTimeline(data, data.nYears - 1, reduced, tourExtraHolds(caps));
  const secs = Math.round(tl.end / 5) * 5;
  return {
    tour: `Play ${first} to ${last}`,
    tourLine: `${data.nYears} years of research in ${secs} seconds`,
  };
}

const buttons = (html) => [...html.matchAll(/<button[^>]*>([\s\S]*?)<\/button>/g)].map((m) => m[1].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim());

describe('HomeBand copy', () => {
  it('computes the tour button from the year table and the tour timeline', () => {
    const c = homeBandCopy(diseases);
    const e = expected();
    expect(c.tour.label).toBe(e.tour);
    expect(c.tour.line).toBe(e.tourLine);
    expect(c.minute.label).toBe('Play one minute');
    expect(c.minute.line).toBe('Deaths and new research, as they happen');
    expect(c.edge.label).toBe('Fly to the edge');
    expect(c.edge.line).toBe('From the most studied disease to the least');
  });

  it('counts the tour as it plays: the extra holds are in the seconds', () => {
    const data = buildTimeMachineData(diseases);
    const extra = tourExtraHolds(buildTourCaptions(diseases, idMap, data));
    const played = buildTourTimeline(data, data.nYears - 1, false, extra).end;
    const bare = buildTourTimeline(data, data.nYears - 1).end;
    expect(played).toBeGreaterThanOrEqual(bare);
    expect(homeBandCopy(diseases, idMap).tour.line).toContain(`in ${Math.round(played / 5) * 5} seconds`);
    expect(homeBandCopy(diseases).tour.line).toBe(homeBandCopy(diseases, idMap).tour.line);
  });

  it('counts the tour as reduced motion plays it when the visitor asks for less motion', () => {
    const e = expected(true);
    expect(homeBandCopy(diseases, idMap, true).tour.line).toBe(e.tourLine);
    expect(homeBandCopy(diseases, idMap, false).tour.line).toBe(expected(false).tourLine);
  });

  it('renders the reduced-motion seconds when the media query says reduce, read on render and on its change event', () => {
    const listeners = [];
    const mq = (q) => ({
      matches: q === '(prefers-reduced-motion: reduce)',
      media: q,
      addEventListener: (type, fn) => listeners.push([q, type, fn]),
      removeEventListener: () => {},
    });
    globalThis.window = { matchMedia: mq, innerWidth: 1440 };
    globalThis.matchMedia = mq;
    try {
      const html = renderToStaticMarkup(React.createElement(HomeBand));
      expect(buttons(html)[0]).toBe(`${expected(true).tour} ${expected(true).tourLine}`);
    } finally {
      delete globalThis.window;
      delete globalThis.matchMedia;
    }
    // The change event is how a later preference reaches the button: never per frame.
    const src = readFileSync(new URL('../src/components/ui/HomeBand.jsx', import.meta.url), 'utf8');
    expect(src).toContain("'(prefers-reduced-motion: reduce)'");
    expect(src).toMatch(/addEventListener\(\s*'change'/);
  });

  it('carries no em dash or section sign', () => {
    const c = homeBandCopy(diseases);
    for (const s of [c.tour.label, c.tour.line, c.minute.label, c.minute.line, c.edge.label, c.edge.line]) {
      expect(s).not.toMatch(/[—§]/);
    }
  });
});

describe('HomeBand render', () => {
  it('renders the three primary buttons in order, then the heading and the seven story chips', () => {
    const html = renderToStaticMarkup(React.createElement(HomeBand));
    const b = buttons(html);
    const e = expected();
    expect(b[0]).toBe(`${e.tour} ${e.tourLine}`);
    expect(b[1]).toBe('Play one minute Deaths and new research, as they happen');
    expect(b[2]).toBe('Fly to the edge From the most studied disease to the least');
    const starts = [...html.matchAll(/data-mg-start="([a-z]+)"/g)].map((m) => m[1]);
    expect(starts).toEqual(['tour', 'minute', 'edge']);
    expect(html).toContain('Stories in the data');
    const chips = b.slice(3);
    expect(chips).toEqual([
      'Most Researched', 'Biggest Killers', 'Forgotten Diseases', 'Silent Killers',
      'Rich vs Poor', 'See the Mismatch', 'Galaxy Roulette',
    ]);
    expect(html.indexOf('Fly to the edge')).toBeLessThan(html.indexOf('Stories in the data'));
  });

  it('the first button starts the self-playing tour, the second the minute story, the third the edge', () => {
    playTour();
    expect(mockState.startTimeMachine).toHaveBeenCalledWith(true);
    playMinute();
    expect(minuteState.start).toHaveBeenCalledTimes(1);
    expect(minuteState.start).toHaveBeenLastCalledWith('minute');
    playEdge();
    expect(minuteState.start).toHaveBeenLastCalledWith('edge');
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
  it('draws for "One minute" and never for "To the edge"', () => {
    minuteState = { active: true, kind: 'minute', clock: 3, tally: { deaths: 1, papers: 0 }, paper: null };
    expect(renderToStaticMarkup(React.createElement(StoryClock))).toContain('data-mg-story-clock');
    minuteState = { ...minuteState, kind: 'edge' };
    expect(renderToStaticMarkup(React.createElement(StoryClock))).toBe('');
  });
});

