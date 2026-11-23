import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import diseases from '../data/diseases.json';
import { buildTimeMachineData } from '../src/utils/timeMachineData';
import { buildTourTimeline } from '../src/components/TimeMachine';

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

const { default: HomeBand, homeBandCopy, homeBandVisible, playTour, playMinute } =
  await import('../src/components/ui/HomeBand.jsx');
const { default: HintChips } = await import('../src/components/ui/HintChips.jsx');

const HOME = {
  diseases,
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

// The expected copy, computed from the same modules by the same rule.
function expected() {
  const data = buildTimeMachineData(diseases);
  const first = data.yearStart;
  const last = data.yearStart + data.nYears - 1;
  const tl = buildTourTimeline(data, data.nYears - 1);
  const secs = Math.round(tl.end / 5) * 5;
  return {
    tour: `Play ${first} to ${last}`,
    tourLine: `${data.nYears} years of papers in ${secs} seconds`,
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
    expect(c.minute.line).toBe('Deaths and new papers at their real rate');
  });

  it('carries no em dash or section sign', () => {
    const c = homeBandCopy(diseases);
    for (const s of [c.tour.label, c.tour.line, c.minute.label, c.minute.line]) {
      expect(s).not.toMatch(/[—§]/);
    }
  });
});

describe('HomeBand render', () => {
  it('renders the two primary buttons, then the heading and the seven story chips', () => {
    const html = renderToStaticMarkup(React.createElement(HomeBand));
    const b = buttons(html);
    const e = expected();
    expect(b[0]).toBe(`${e.tour} ${e.tourLine}`);
    expect(b[1]).toBe('Play one minute Deaths and new papers at their real rate');
    expect(html).toContain('Stories in the data');
    const chips = b.slice(2);
    expect(chips).toEqual([
      'Most Researched', 'Biggest Killers', 'Forgotten Diseases', 'Silent Killers',
      'Rich vs Poor', 'See the Mismatch', 'Galaxy Roulette',
    ]);
    expect(html.indexOf('Play one minute')).toBeLessThan(html.indexOf('Stories in the data'));
  });

  it('the first button starts the self-playing tour, the second the minute story', () => {
    playTour();
    expect(mockState.startTimeMachine).toHaveBeenCalledWith(true);
    playMinute();
    expect(minuteState.start).toHaveBeenCalledTimes(1);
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
