// The opening story (kind 'intro'): v2's flight with three stops and four
// additions (what a sphere is and where its size comes from, where the
// deaths come from, one named fact, the hand over line). Its clock, words and
// the three channels it adds. Expectations are built from the data by the
// same rules as the code, and the hero's lines are also checked against
// today's literal words, so a data change is seen.
import { describe, it, expect } from 'vitest';
import useStore from '../src/store';
import { edgeStops, edgeRanking, filmHero, ordinal } from '../src/utils/edgeStory';
import {
  EDGE2, EDGE2_WORDS, INTRO, INTRO_WORDS, introStops, edge2Timeline, edge2Cine, edge2Data, edge2Release, CINE_REST, restInto,
} from '../src/utils/edgeStory2';
import { readMs } from '../src/utils/storyTiming';
import { plainName, plainSource } from '../src/content/plainWords';
import { fmtFull, fmtWord } from '../src/utils/captions';

const diseases = useStore.getState().diseases;
const N = diseases.length;
const readS = (s) => readMs(s) / 1000;
const noStop = (s) => String(s).replace(/\.+$/, '');
const hero = filmHero(diseases);
const stops = introStops(diseases);
const { captions, T } = edge2Timeline(diseases, stops, { intro: { hero, touch: false } });
const data = edge2Data(diseases, stops, T);
const byId = Object.fromEntries(captions.map((c) => [c.id, c]));
const FIELDS = Object.keys(CINE_REST).filter((k) => k !== 'on');
const rest = () => { const o = { ...CINE_REST }; delete o.on; return o; };
const pick = (o) => Object.fromEntries(FIELDS.map((k) => [k, o[k]]));
const TIMES = Array.from({ length: 500 }, (_, k) => (k / 499) * T.end);

describe('the opening: its stops and its words', () => {
  it("introStops is v2's stops without the inner half's", () => {
    expect(stops.map((s) => s.role)).toEqual(['centre', 'outer', 'edge']);
    expect(stops).toEqual(edgeStops(diseases).filter((s) => s.role !== 'inner'));
  });

  it('has its captions in order, and keeps the reading rule', () => {
    expect(captions.map((c) => c.id)).toEqual(['what', 'centre', 'outer', 'edge', 'deaths', 'hero', 'distance', 'explore']);
    for (let k = 1; k < captions.length; k++) expect(captions[k].t).toBeGreaterThanOrEqual(captions[k - 1].end);
    for (const c of captions) {
      for (let k = 0; k < c.lines.length; k++) {
        const until = k + 1 < c.lines.length ? c.lineTimes[k + 1] : c.end;
        expect(until - c.lineTimes[k] + 1e-9, `${c.id} line ${k}`).toBeGreaterThanOrEqual(readS(c.lines[k]));
      }
      if (c.data) expect(c.end - c.lineTimes[c.dataFrom || 0] + 1e-9, `${c.id} small`).toBeGreaterThanOrEqual(readS(c.data));
      if (c.swap) expect(c.end - c.swap.t + 1e-9).toBeGreaterThanOrEqual(readS(c.swap.data));
    }
  });

  it('says what a sphere is, where the deaths come from and what distance means', () => {
    expect(byId.what.t).toBe(INTRO.LINE0);
    expect(byId.what.lines).toEqual([INTRO_WORDS.what1, INTRO_WORDS.what2]);
    expect(byId.what.data).toBe(INTRO_WORDS.whatData);
    expect(byId.what.dataFrom).toBe(1);
    expect(INTRO_WORDS).toMatchObject({
      what1: 'Each sphere is a disease.',
      what2: 'Its size is its research papers on PubMed.',
      whatData: 'PubMed is the public index of medical research.',
      deathsData: 'Deaths: World Health Organization and other worldwide health studies.',
      explore: 'Click any sphere to explore.',
      exploreTouch: 'Tap any sphere to explore.',
    });
    expect(byId.centre.t).toBeCloseTo(byId.what.end + EDGE2.GAP, 9);
    expect(byId.centre.lines).toEqual([EDGE2_WORDS.centre, EDGE2_WORDS.edge]);
    expect(byId.deaths.lines).toEqual([EDGE2_WORDS.deaths]);
    expect(byId.deaths.data).toBe(INTRO_WORDS.deathsData);
    expect(byId.deaths.swap).toBeUndefined();
    expect(byId.distance.lines).toEqual([EDGE2_WORDS.distance]);
    expect(byId.distance.data).toBe(EDGE2_WORDS.noSphere);
    expect(byId.explore.lines).toEqual([INTRO_WORDS.explore]);
    const touch = edge2Timeline(diseases, stops, { intro: { hero, touch: true } }).captions;
    expect(touch[touch.length - 1].lines).toEqual([INTRO_WORDS.exploreTouch]);
  });

  it("names the hero from the data: today's words, and the same rule built here", () => {
    const d = diseases[hero];
    const rank = edgeRanking(diseases).indexOf(hero) + 1;
    expect(byId.hero.t).toBeCloseTo(byId.deaths.end + EDGE2.GAP, 9);
    expect(byId.hero.lines).toEqual([
      `${plainName(d)} kills ${fmtWord(d.mortality)} people a year.`,
      `It is ${rank >= INTRO.ONLY_FROM ? 'only ' : ''}the ${ordinal(rank)} most studied of ${fmtFull(N)}.`,
    ]);
    expect(byId.hero.data).toBe(`${noStop(plainSource(d))}.`);
    expect(byId.hero.lines).toEqual(['Sepsis kills 11 million people a year.', 'It is only the 22nd most studied of 153.']);
    expect(byId.distance.t).toBeCloseTo(byId.hero.end + EDGE2.GAP, 9);
  });

  it('leaves "only" out for a hero of rank 3, and the caption out with no hero', () => {
    const order = edgeRanking(diseases);
    const made = diseases.map((d, i) => (i === hero ? { ...d, papers: diseases[order[2]].papers + 1 } : d));
    expect(edgeRanking(made).indexOf(hero)).toBe(2);
    const h = edge2Timeline(made, introStops(made), { intro: { hero, touch: false } }).captions.find((c) => c.id === 'hero');
    expect(h.lines[1]).toBe(`It is the 3rd most studied of ${fmtFull(N)}.`);
    for (const bad of [-1, N, 1.5, null]) {
      const r = edge2Timeline(diseases, stops, { intro: { hero: bad, touch: false } });
      expect(r.captions.map((c) => c.id)).toEqual(['what', 'centre', 'outer', 'edge', 'deaths', 'distance', 'explore']);
      expect(r.T.hero0).toBe(0); expect(r.T.hero1).toBe(0); expect(r.T.heroI).toBe(-1);
    }
  });

  it('the deaths small line is true: a source names the World Health Organization', () => {
    // The data's sources name it by its initials (plainWords.js keeps "WHO").
    expect(diseases.some((d) => /\bWHO\b|World Health Organization/.test(plainSource(d)))).toBe(true);
  });
});

describe('the opening: its clock', () => {
  it('opens on the lines, then the flight; the named fact after the size change; under 52 s', () => {
    expect(T.open1).toBeGreaterThan(byId.what.end);
    expect(T.open1).toBeCloseTo(byId.centre.t + (EDGE2.OPEN - EDGE2.LINE0), 9);
    expect(T.legs[0]).toBe(T.open1);
    expect(T.seats[0]).toBeCloseTo(T.open1 + EDGE2.TRAVEL_IN, 9);
    expect(T.dip1).toBe(INTRO.DIP_UP);
    expect(T.hero0).toBe(byId.hero.t);
    expect(T.hero1).toBe(byId.hero.end);
    expect(T.heroI).toBe(hero);
    expect(T.hero0).toBeGreaterThanOrEqual(T.morph1);
    expect(T.pull0).toBeCloseTo(Math.max(byId.distance.t + EDGE2.PULL_AFTER, T.morph1), 9);
    expect(T.end).toBeCloseTo(Math.max(T.pull1 + EDGE2.TAIL, byId.explore.end + EDGE2.GAP), 9);
    expect(T.end).toBeGreaterThanOrEqual(byId.explore.end);
    expect(T.end).toBeLessThan(52);
    for (const [k, v] of Object.entries(T)) for (const x of [].concat(v)) expect(Number.isFinite(x), k).toBe(true);
  });

  it('leaves v2 exactly as it was', () => {
    const v2stops = edgeStops(diseases);
    const a = edge2Timeline(diseases, v2stops);
    const b = edge2Timeline(diseases, v2stops, {});
    expect(b).toEqual(a);
    expect(a.T.end).toBeCloseTo(41.84, 2);
    expect(a.captions.map((c) => c.id)).toEqual(['centre', 'inner', 'outer', 'edge', 'deaths', 'distance']);
    expect(a.T.open1).toBe(EDGE2.OPEN);
    expect(a.T.dip1).toBe(0); expect(a.T.hero0).toBe(0); expect(a.T.hero1).toBe(0); expect(a.T.heroI).toBe(-1);
    expect(edge2Data(diseases, v2stops, a.T).hero).toBe(-1);
  });
});

describe('the opening: its channels', () => {
  const o = {};

  it('the fade up: dip 1 at the start, 0 from T.dip1 on', () => {
    expect(edge2Cine(0.01, o, T, data, false).dip).toBeGreaterThan(0.99);
    expect(edge2Cine(T.dip1, o, T, data, false).dip).toBe(0);
    expect(edge2Cine(T.dip1 + 5, o, T, data, false).dip).toBe(0);
    let prev = 2;
    for (let t = 0.01; t <= T.dip1; t += 0.01) {
      const v = edge2Cine(t, o, T, data, false).dip;
      expect(v).toBeLessThanOrEqual(prev);
      prev = v;
    }
  });

  it('the ring: 0 before the hero caption, 1 in its middle, 0 at its end, around the hero', () => {
    expect(data.hero).toBe(hero);
    expect(edge2Cine(T.hero0 - 0.01, o, T, data, false).mark).toBe(0);
    expect(edge2Cine(T.hero0, o, T, data, false).mark).toBe(0);
    const mid = (T.hero0 + T.hero1) / 2;
    edge2Cine(mid, o, T, data, false);
    expect(o.mark).toBe(1);
    expect(o.markI).toBe(hero);
    expect(edge2Cine(T.hero1, o, T, data, false).mark).toBe(0);
    for (const red of [false, true]) {
      for (const t of TIMES) {
        edge2Cine(t, o, T, data, red);
        expect(o.mark).toBeGreaterThanOrEqual(0); expect(o.mark).toBeLessThanOrEqual(1);
        expect(o.dip).toBeGreaterThanOrEqual(0); expect(o.dip).toBeLessThanOrEqual(1);
        if (t > T.hero0 && t < T.hero1) expect(o.markI).toBe(hero);
      }
    }
  });

  it('at rest from the end on', () => {
    for (const t of [T.end, T.end + 2, -1]) expect(pick(edge2Cine(t, o, T, data, false))).toEqual(rest());
    // The press frame is dark, the rest of the channels at rest.
    expect(pick(edge2Cine(0, o, T, data, false))).toEqual({ ...rest(), dip: 1 });
    expect({ ...restInto({ dip: 0.5, markI: 3, mark: 0.4 }), on: false }).toMatchObject({ dip: 0, markI: -1, mark: 0 });
  });

  it('v2 leaves all three at rest', () => {
    const v2stops = edgeStops(diseases);
    const v2 = edge2Timeline(diseases, v2stops).T;
    const v2data = edge2Data(diseases, v2stops, v2);
    for (let k = 0; k <= 400; k++) {
      for (const red of [false, true]) {
        edge2Cine((k / 400) * v2.end, o, v2, v2data, red);
        expect(o.dip).toBe(0); expect(o.markI).toBe(-1); expect(o.mark).toBe(0);
      }
    }
  });

  it('reduced motion: no streaks or bank, and the ring still comes in whole', () => {
    let sawMark = 0;
    for (const t of TIMES) {
      edge2Cine(t, o, T, data, true);
      expect(o.warp).toBe(0); expect(o.roll).toBe(0);
      sawMark = Math.max(sawMark, o.mark);
    }
    expect(edge2Cine((T.hero0 + T.hero1) / 2, o, T, data, true).mark).toBe(1);
    expect(edge2Cine(T.hero0 + 0.15, o, T, data, true).mark).toBeCloseTo(0.5, 9);
    expect(sawMark).toBe(1);
  });

  it('the release eases the fade and the ring out, and holds the ring disease', () => {
    const from = { ...edge2Cine((T.hero0 + T.hero1) / 2, {}, T, data, false), dip: 0.7, mark: 1 };
    const out = {};
    edge2Release(from, out, 0.5, 0, data);
    expect(out.dip).toBeCloseTo(0.35, 9); expect(out.mark).toBeCloseTo(0.5, 9); expect(out.markI).toBe(hero);
    edge2Release(from, out, 1, 0, data);
    expect(out.dip).toBe(0); expect(out.mark).toBe(0); expect(out.markI).toBe(hero);
  });
});
