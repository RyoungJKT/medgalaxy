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
const { default: HomeBand, homeBandCopy, homeBandVisible, playMinute, playEdge, playEdge2 } = band;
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

const buttons = (html) => [...html.matchAll(/<button[^>]*>([\s\S]*?)<\/button>/g)].map((m) => m[1].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim());
const source = (file) => readFileSync(new URL(`../src/components/ui/${file}`, import.meta.url), 'utf8');

describe('HomeBand copy', () => {
  it('names the three stories and nothing else', () => {
    const c = homeBandCopy();
    expect(Object.keys(c)).toEqual(['minute', 'edge', 'edge2']);
    expect(c.minute.label).toBe('Play one minute');
    expect(c.minute.line).toBe('Deaths and new research, as they happen');
    expect(c.edge.label).toBe('Fly to the edge');
    expect(c.edge.line).toBe('From the most studied disease to the least');
    expect(c.edge2.label).toBe('Fly to the edge v2');
    expect(c.edge2.line).toBe('The same flight, faster, with effects');
  });

  it('carries no em dash or section sign', () => {
    const c = homeBandCopy();
    for (const s of [c.minute.label, c.minute.line, c.edge.label, c.edge.line, c.edge2.label, c.edge2.line]) {
      expect(s).not.toMatch(/[—§]/);
    }
  });
});

describe('HomeBand render', () => {
  it('renders the three primary buttons in order, then the heading and the seven story chips', () => {
    const html = renderToStaticMarkup(React.createElement(HomeBand));
    const b = buttons(html);
    expect(b[0]).toBe('Play one minute Deaths and new research, as they happen');
    expect(b[1]).toBe('Fly to the edge From the most studied disease to the least');
    expect(b[2]).toBe('Fly to the edge v2 The same flight, faster, with effects');
    const starts = [...html.matchAll(/data-mg-start="([a-z0-9]+)"/g)].map((m) => m[1]);
    expect(starts).toEqual(['minute', 'edge', 'edge2']);
    const primaries = [...html.matchAll(/class="home-band-primary"[^>]*data-mg-start="([a-z0-9]+)"/g)].map((m) => m[1]);
    expect(primaries).toEqual(['minute', 'edge', 'edge2']);
    expect(html).toContain('Stories in the data');
    const chips = b.slice(3);
    expect(chips).toEqual([
      'Most Researched', 'Biggest Killers', 'Forgotten Diseases', 'Silent Killers',
      'Rich vs Poor', 'See the Mismatch', 'Galaxy Roulette',
    ]);
    expect(html.indexOf('Fly to the edge v2')).toBeLessThan(html.indexOf('Stories in the data'));
  });

  it('the first button starts the minute story, the second the edge, the third its v2, and none the Time Machine', () => {
    playMinute();
    expect(minuteState.start).toHaveBeenCalledTimes(1);
    expect(minuteState.start).toHaveBeenLastCalledWith('minute');
    playEdge();
    expect(minuteState.start).toHaveBeenLastCalledWith('edge');
    playEdge2();
    expect(minuteState.start).toHaveBeenLastCalledWith('edge2');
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
