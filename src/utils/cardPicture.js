// The card that opens beside a selected disease ("The picture"): what it
// says, what it draws, which diseases it links to, and how far it must stand
// off the sphere's own label. Pure functions, so every word and figure on the
// card can be tested against what the rest of the site prints.
import { glossOf, plainName } from '../content/plainWords';
import { perDeath, decadeTrend } from './storyTiming';
import { fmtFull, fmtWord } from './captions';
import { ringGroup, GROUP } from './lookState';

// The picture: research papers from all years drawn against deaths in one
// year, one symbol each, with the rounding of perDeath() (storyTiming.js), so
// the symbols always match the sentence above them. null when the disease has
// no deaths figure above zero, or no research papers.
export function pictureOf(d) {
  if (!d || !(d.mortality > 0) || !(d.papers > 0)) return null;
  const r = d.papers / d.mortality;
  const n = Math.round(r >= 1 ? r : 1 / r);
  if (n <= 1) return { papers: 1, deaths: 1 };
  return r >= 1 ? { papers: n, deaths: 1 } : { papers: 1, deaths: n };
}

// The most symbols one side of the picture draws today is 148 (Leprosy). The
// card draws one symbol for each, so a figure far above this needs a scale
// (one symbol for ten) before it is shown; tests/cardPicture.test.js fails
// when the data first crosses the line.
export const PICTURE_MAX = 200;

// A symbol's size in px by how many are drawn: large up to 14, small above 60.
export function symbolSize(count) {
  if (count <= 14) return { w: 20, h: 25, gap: 7 };
  if (count <= 60) return { w: 12, h: 15, gap: 4 };
  return { w: 9, h: 11, gap: 3 };
}

export const PICTURE_NOTE = 'Research papers from all years, against deaths in one year.';
export const NO_COUNT_NOTE = 'Without a worldwide death count, its research papers cannot be drawn against its deaths.';
export const ZERO_DEATHS_NOTE = 'With no deaths counted, there is nothing to draw its research papers against.';
export const NO_PAPERS_NOTE = 'With no research papers on record, there is nothing to draw against its deaths.';
export const NOT_GLOBAL_FLAG = 'not a worldwide count';

const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : '');
const count = (n, one, many) => (n === 1 ? `1 ${one}` : `${fmtFull(n)} ${many}`);

// The ten-year change in research papers for the line under their count:
// storyTiming's words without the noun, an arrow, and the direction. `short`
// is the figure alone, for the box a tap opens on a phone. A stored 999 is
// not a figure: it marks research that began inside the ten years, so it is
// never printed as a percentage.
export function trendOf(d) {
  const text = decadeTrend(d ? d.trend : null, '').trim();
  if (!text) return null;
  const dir = Math.sign(d.trend);
  const short = /from zero/.test(text) ? ' from zero' : `${Math.abs(d.trend)}%`;
  return { text, short, dir, arrow: dir > 0 ? '↑' : dir < 0 ? '↓' : '→' };
}

// Everything the card prints for one disease.
export function cardModel(d) {
  const pic = pictureOf(d);
  const group = ringGroup(d);
  return {
    name: d.label,
    headline: cap(perDeath(d, true)),
    picture: pic && {
      papers: pic.papers,
      deaths: pic.deaths,
      papersLabel: count(pic.papers, 'research paper', 'research papers'),
      deathsLabel: count(pic.deaths, 'death', 'deaths'),
      alt: `${count(pic.papers, 'research paper', 'research papers')} drawn against ${count(pic.deaths, 'death', 'deaths')}`,
    },
    note: pic ? PICTURE_NOTE
      : d.mortality > 0 ? NO_PAPERS_NOTE
        : group === GROUP.ZERO_DEATHS ? ZERO_DEATHS_NOTE : NO_COUNT_NOTE,
    papers: { figure: fmtFull(d.papers), label: 'research papers', trend: trendOf(d) },
    deaths: d.mortality > 0
      ? { figure: fmtWord(d.mortality), label: 'deaths each year', flag: group === GROUP.NOT_GLOBAL ? NOT_GLOBAL_FLAG : '' }
      : null,
  };
}

// The diseases most often studied together with disease `idx`: the pairs with
// the most research papers naming both, most first. A pair whose one search
// term contains the other is left out: its count is the smaller term's whole
// count, not a measured overlap (processData, helpers.js).
export function topLinks(idx, displayEdges, n = 2) {
  return displayEdges
    .filter((e) => !e.termOverlap && (e.si === idx || e.ti === idx))
    .map((e) => ({ i: e.si === idx ? e.ti : e.si, sharedPapers: e.sharedPapers }))
    .sort((a, b) => b.sharedPapers - a.sharedPapers)
    .slice(0, n);
}

// Half the width in px of the selected sphere's own label on desktop
// (NodeLabels.jsx: the name at 15 px over its description at 11 px, both in
// IBM Plex Mono, where every letter is 0.6 em wide). The card stands clear of
// that label without measuring the page on every frame.
export const SEL_NAME_PX = 15;
export const SEL_GLOSS_PX = 11;
const MONO_ADVANCE = 0.6;
export function selectedLabelHalfWidth(d) {
  const name = plainName(d).length * SEL_NAME_PX * MONO_ADVANCE;
  const gloss = (glossOf(d) || '').length * SEL_GLOSS_PX * MONO_ADVANCE;
  return Math.max(name, gloss) / 2;
}
