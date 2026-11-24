import { describe, it, expect } from 'vitest';
import diseasesRaw from '../data/diseases.json';
import connections from '../data/connections.json';
import { processData } from '../src/utils/helpers';
import { perDeath } from '../src/utils/storyTiming';
import { fmtFull, fmtWord } from '../src/utils/captions';
import { ringGroup, GROUP } from '../src/utils/lookState';
import { glossOf, plainName } from '../src/content/plainWords';
import {
  pictureOf, symbolSize, cardModel, topLinks, trendOf, selectedLabelHalfWidth,
  PICTURE_MAX, PICTURE_NOTE, NO_COUNT_NOTE, ZERO_DEATHS_NOTE, NO_PAPERS_NOTE, NOT_GLOBAL_FLAG,
  SEL_NAME_PX, SEL_GLOSS_PX,
} from '../src/utils/cardPicture';
import nodeLabelsSrc from '../src/components/NodeLabels.jsx?raw';

const { diseases, displayEdges } = processData(diseasesRaw, connections);
const byId = (id) => diseases.find((d) => d.id === id);

describe('pictureOf', () => {
  it('draws the two sides of the sentence, one symbol each', () => {
    expect(pictureOf({ papers: 262670, mortality: 1950000 })).toEqual({ papers: 1, deaths: 7 });
    expect(pictureOf({ papers: 148000, mortality: 1000 })).toEqual({ papers: 148, deaths: 1 });
    expect(pictureOf({ papers: 1000, mortality: 1000 })).toEqual({ papers: 1, deaths: 1 });
    expect(pictureOf({ papers: 1400, mortality: 1000 })).toEqual({ papers: 1, deaths: 1 });
  });
  it('draws nothing without a deaths figure above zero, or without research papers', () => {
    expect(pictureOf({ papers: 5000, mortality: 0 })).toBeNull();
    expect(pictureOf({ papers: 5000, mortality: null })).toBeNull();
    expect(pictureOf({ papers: 0, mortality: 900 })).toBeNull();
    expect(pictureOf(null)).toBeNull();
  });
  it('matches the sentence perDeath() prints, for every disease', () => {
    for (const d of diseases) {
      const pic = pictureOf(d);
      const words = perDeath(d, true);
      if (!pic) { expect(words, d.id).not.toMatch(/\d/); continue; }
      const n = Math.max(pic.papers, pic.deaths);
      if (n === 1) expect(words, d.id).toBe('about 1 research paper for every death');
      else if (pic.papers > 1) expect(words, d.id).toBe(`${fmtFull(n)} research papers for every death`);
      else expect(words, d.id).toBe(`1 research paper for every ${fmtFull(n)} deaths`);
    }
  });
  it('never asks for more symbols than the card can draw one by one', () => {
    const most = Math.max(...diseases.map((d) => { const p = pictureOf(d); return p ? Math.max(p.papers, p.deaths) : 0; }));
    expect(most).toBeGreaterThan(100);
    expect(most, 'a figure this large needs a scale, one symbol for ten').toBeLessThanOrEqual(PICTURE_MAX);
  });
  it('is drawn for every disease with a deaths figure, and for no other', () => {
    for (const d of diseases) {
      const g = ringGroup(d);
      const drawn = pictureOf(d) !== null;
      expect(drawn, d.id).toBe(g === GROUP.GLOBAL || g === GROUP.NOT_GLOBAL);
    }
  });
});

describe('symbolSize', () => {
  it('shrinks the symbols as their number grows', () => {
    expect(symbolSize(1).w).toBe(20);
    expect(symbolSize(14).w).toBe(20);
    expect(symbolSize(15).w).toBe(12);
    expect(symbolSize(60).w).toBe(12);
    expect(symbolSize(61).w).toBe(9);
  });
  // The card is 380 px wide with 20 px of padding each side, and 300 px at
  // its narrowest. Today's largest picture is the 148 symbols of Leprosy.
  it('draws today\'s largest picture in six rows at full width and eight at the narrowest', () => {
    const { w, gap } = symbolSize(148);
    const rowsAt = (inner) => Math.ceil(148 / Math.floor((inner + gap) / (w + gap)));
    expect(rowsAt(340)).toBe(6);
    expect(rowsAt(260)).toBe(8);
  });
});

describe('cardModel', () => {
  it('Alzheimer\'s Disease: the sentence, the picture and the two figures', () => {
    const m = cardModel(byId('alzheimers-disease'));
    expect(m.name).toBe("Alzheimer's Disease");
    expect(m.headline).toBe('1 research paper for every 7 deaths');
    expect(m.picture).toMatchObject({ papers: 1, deaths: 7, papersLabel: '1 research paper', deathsLabel: '7 deaths' });
    expect(m.picture.alt).toBe('1 research paper drawn against 7 deaths');
    expect(m.note).toBe(PICTURE_NOTE);
    expect(m.papers.figure).toBe(fmtFull(byId('alzheimers-disease').papers));
    expect(m.papers.label).toBe('research papers');
    expect(m.deaths).toEqual({ figure: fmtWord(byId('alzheimers-disease').mortality), label: 'deaths each year', flag: '' });
  });
  it('Leprosy: many research papers against one death', () => {
    const m = cardModel(byId('leprosy'));
    expect(m.headline).toBe('148 research papers for every death');
    expect(m.picture).toMatchObject({ papers: 148, deaths: 1, papersLabel: '148 research papers', deathsLabel: '1 death' });
  });
  it('prints no picture and no deaths figure where there is none, and says why', () => {
    for (const d of diseases) {
      const m = cardModel(d);
      const g = ringGroup(d);
      if (g === GROUP.NO_FIGURE) {
        expect(m.picture, d.id).toBeNull();
        expect(m.deaths, d.id).toBeNull();
        expect(m.headline, d.id).toBe('No worldwide death count');
        expect(m.note, d.id).toBe(NO_COUNT_NOTE);
      } else if (g === GROUP.ZERO_DEATHS) {
        expect(m.picture, d.id).toBeNull();
        expect(m.deaths, d.id).toBeNull();
        expect(m.headline, d.id).toBe('No deaths counted under it worldwide');
        expect(m.note, d.id).toBe(ZERO_DEATHS_NOTE);
      } else {
        expect(m.picture, d.id).not.toBeNull();
        expect(m.deaths.figure, d.id).toBe(fmtWord(d.mortality));
        expect(m.deaths.flag, d.id).toBe(g === GROUP.NOT_GLOBAL ? NOT_GLOBAL_FLAG : '');
        expect(m.note, d.id).toBe(PICTURE_NOTE);
      }
    }
  });
  it('a disease with deaths counted and no research papers: no picture, and the note says which is missing', () => {
    const real = byId('leprosy');
    const m = cardModel({ ...real, papers: 0 });
    expect(m.headline).toBe('No research papers on record');
    expect(m.picture).toBeNull();
    expect(m.note).toBe(NO_PAPERS_NOTE);
    expect(m.papers.figure).toBe('0');
    expect(m.deaths.figure).toBe(fmtWord(real.mortality));
  });
  it('starts every headline with a capital or a figure, and ends none with a full stop', () => {
    for (const d of diseases) {
      const { headline } = cardModel(d);
      expect(headline, d.id).toMatch(/^[A-Z0-9]/);
      expect(headline, d.id).not.toMatch(/\.$/);
    }
  });
  it('writes no dash, section sign, bare "papers" or deaths/yr anywhere on the card', () => {
    for (const d of diseases) {
      const m = cardModel(d);
      const all = [m.name, m.headline, m.note, m.papers.label, m.papers.trend?.text, m.deaths?.label, m.deaths?.flag,
        m.picture?.papersLabel, m.picture?.deathsLabel, m.picture?.alt].filter(Boolean).join(' | ');
      expect(all, d.id).not.toMatch(/[–—§]|deaths\/yr/);
      expect(all.replace(/research papers?/gi, ''), d.id).not.toMatch(/\bpapers?\b/i);
    }
  });
});

describe('trendOf', () => {
  it('gives the words without the noun, an arrow and a direction', () => {
    expect(trendOf({ trend: 66 })).toEqual({ text: 'up 66% in ten years', short: '66%', dir: 1, arrow: '↑' });
    expect(trendOf({ trend: -25 })).toEqual({ text: 'down 25% in ten years', short: '25%', dir: -1, arrow: '↓' });
    expect(trendOf({ trend: 0 })).toEqual({ text: 'steady over ten years', short: '0%', dir: 0, arrow: '→' });
  });
  // 999 marks research that began inside the ten years (COVID-19); it is not
  // a measured rise, so neither form prints it as a percentage.
  it('never prints the stored 999 as a percentage', () => {
    expect(trendOf({ trend: 999 })).toEqual({ text: 'surged from zero in ten years', short: ' from zero', dir: 1, arrow: '↑' });
    for (const d of diseases) {
      const t = trendOf(d);
      if (t) expect(`${t.text} ${t.short}`, d.id).not.toMatch(/999/);
    }
  });
  it('gives nothing where there is no trend', () => {
    expect(trendOf({ trend: null })).toBeNull();
    expect(trendOf({})).toBeNull();
    expect(trendOf(null)).toBeNull();
  });
});

describe('topLinks', () => {
  const edges = [
    { si: 0, ti: 1, sharedPapers: 50 },
    { si: 2, ti: 0, sharedPapers: 90 },
    { si: 0, ti: 3, sharedPapers: 400, termOverlap: true },
    { si: 0, ti: 4, sharedPapers: 70 },
    { si: 1, ti: 2, sharedPapers: 999 },
  ];
  it('gives the pairs with the most research papers on both, most first', () => {
    expect(topLinks(0, edges)).toEqual([{ i: 2, sharedPapers: 90 }, { i: 4, sharedPapers: 70 }]);
    expect(topLinks(0, edges, 3)).toEqual([{ i: 2, sharedPapers: 90 }, { i: 4, sharedPapers: 70 }, { i: 1, sharedPapers: 50 }]);
  });
  it('leaves out a pair whose one search term contains the other', () => {
    expect(topLinks(0, edges, 9).map((l) => l.i)).not.toContain(3);
    expect(topLinks(3, edges)).toEqual([]);
  });
  it('never links a disease to itself, in the real data', () => {
    for (let i = 0; i < diseases.length; i++) {
      const links = topLinks(i, displayEdges);
      expect(links.length).toBeLessThanOrEqual(2);
      for (const l of links) {
        expect(l.i).not.toBe(i);
        expect(diseases[l.i]).toBeTruthy();
      }
      if (links.length === 2) expect(links[0].sharedPapers).toBeGreaterThanOrEqual(links[1].sharedPapers);
    }
  });
});

describe('selectedLabelHalfWidth', () => {
  it('is half the wider of the name and its description, in IBM Plex Mono', () => {
    const d = byId('alzheimers-disease');
    const name = plainName(d).length * 15 * 0.6;
    const gloss = glossOf(d).length * 11 * 0.6;
    expect(selectedLabelHalfWidth(d)).toBeCloseTo(Math.max(name, gloss) / 2, 6);
  });
  it('uses the sizes NodeLabels.jsx draws the selected label at', () => {
    expect(nodeLabelsSrc).toContain(`const SEL_GLOSS = ${SEL_GLOSS_PX};`);
    expect(nodeLabelsSrc).toContain(`Math.min(18, screenR * 1.2)) : ${SEL_NAME_PX})`);
    expect(nodeLabelsSrc).toContain("fontFamily: \"'IBM Plex Mono', monospace\"");
  });
});
