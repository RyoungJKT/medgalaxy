// The six stories, pure: their steps, how long each step holds, and the two
// closing lines that are checked against the data at run time. Every numeral
// in a caption is computed here from the live rows (papers, mortality, trend),
// so a weekly refresh never leaves a stale figure in a string.
import { fmtFull, fmtWord } from './captions';
import { ringGroup, GROUP } from './lookState';

// A subject step's reveal: the supernova's prefocus 1200 ms, charge 1000 ms
// and burst 250 ms (SupernovaReveal.jsx), after which a story step completes.
export const REVEAL_MS = 2450;
export const READ_MIN_MS = 3500;
export const READ_BASE_MS = 1200;
export const READ_PER_CHAR_MS = 55;

// Reading time for a caption: its characters, line breaks not counted.
export function readMs(caption) {
  const n = String(caption || '').replace(/\n/g, '').length;
  return Math.max(READ_MIN_MS, READ_BASE_MS + READ_PER_CHAR_MS * n);
}

export function isSubjectStep(step) {
  return !!step && step.id !== undefined && step.id !== null;
}

// How long a step holds before the story moves on by itself. `reveal` is the
// length of the reveal in use (revealStyles.js); the site's own is REVEAL_MS.
export function stepMs(step, reveal = REVEAL_MS) {
  return (isSubjectStep(step) ? reveal : 0) + readMs(step && step.caption);
}

export const KILLERS_CLOSING = 'Each one kills more than some whole categories of disease.';
export const KILLERS_FALLBACK = 'The four largest death figures in the data.';

// Summed deaths per category over the rows that carry a global estimate.
export function categoryDeaths(diseases) {
  const sums = {};
  for (const d of diseases) {
    if (!(d.category in sums)) sums[d.category] = 0;
    if (ringGroup(d) === GROUP.GLOBAL) sums[d.category] += d.mortality;
  }
  return sums;
}

// How many whole categories, other than the subject's own, sum to fewer deaths
// than the subject alone.
export function categoriesBeaten(diseases, subject, sums = categoryDeaths(diseases)) {
  let n = 0;
  for (const cat of Object.keys(sums)) {
    if (cat === subject.category) continue;
    if (sums[cat] < subject.mortality) n++;
  }
  return n;
}

// The Biggest Killers closing line: the claim stands only while every subject
// outranks at least three whole categories.
export function killersClosing(diseases, subjects) {
  const sums = categoryDeaths(diseases);
  const holds = subjects.length > 0 &&
    subjects.every((s) => categoriesBeaten(diseases, s, sums) >= 3);
  return holds ? KILLERS_CLOSING : KILLERS_FALLBACK;
}

// The four largest global death figures in the data, largest first: the same
// rows killersClosing counts.
export function topByDeaths(diseases, n = 4) {
  return diseases.map((d, i) => i)
    .filter((i) => ringGroup(diseases[i]) === GROUP.GLOBAL)
    .sort((a, b) => diseases[b].mortality - diseases[a].mortality)
    .slice(0, n);
}

// The n largest papers figures in the data, largest first.
export function topByPapers(diseases, n = 4) {
  return diseases.map((d, i) => i)
    .sort((a, b) => diseases[b].papers - diseases[a].papers)
    .slice(0, n);
}

// Plain words for a ratio in a story (plan 6), whole numbers only (the shared
// ratioStr keeps its decimals for the sidebar): "{n} research papers for
// every death", or "1 research paper for every {n} deaths" when there are
// fewer papers than deaths; "about 1 research paper for every death" when
// either side rounds to 1. `first` says "research papers" (the first mention
// in a story), later mentions say "papers". A row with no deaths figure says
// "no worldwide death count", one whose worldwide estimate is zero deaths (the
// ZERO_DEATHS group) "no deaths counted under it worldwide", one with no
// papers "no research papers on record".
export const NO_COUNT_WORDS = 'no worldwide death count';
export const NONE_COUNTED_WORDS = 'no deaths counted under it worldwide';
const isZeroEstimate = (d) => d.mortality === 0 && !!d.mortalitySource && ringGroup(d) === GROUP.ZERO_DEATHS;
export function perDeath(d, first) {
  const many = first ? 'research papers' : 'papers';
  const one = first ? 'research paper' : 'paper';
  if (!d || !(d.mortality > 0)) return d && isZeroEstimate(d) ? NONE_COUNTED_WORDS : NO_COUNT_WORDS;
  if (!(d.papers > 0)) return 'no research papers on record';
  const r = d.papers / d.mortality;
  const n = Math.round(r >= 1 ? r : 1 / r);
  if (n <= 1) return `about 1 ${one} for every death`;
  return r >= 1 ? `${fmtFull(n)} ${many} for every death` : `1 ${one} for every ${fmtFull(n)} deaths`;
}

// A row's trend is the change in papers over ten years; the story says so.
// `noun` is what changed ("research papers" the first time in a story,
// "papers" after). A missing trend gives '' and the caller drops the clause.
export function decadeTrend(t, noun = 'research papers') {
  if (t == null || !Number.isFinite(t)) return '';
  if (t >= 999) return `${noun} surged from zero in ten years`;
  if (t > 0) return `${noun} up ${t}% in ten years`;
  if (t < 0) return `${noun} down ${-t}% in ten years`;
  return `${noun} steady over ten years`;
}

// "{first}, {trend}", or "{first}" alone when there is no trend.
const withTrend = (head, t, noun) => {
  const tr = decadeTrend(t, noun);
  return tr ? `${head}, ${tr}` : head;
};

// The Forgotten closing line: it stands only while every subject's papers are
// falling.
export const FORGOTTEN_CLOSING = 'People still die. Research is falling.';
export const FORGOTTEN_FALLBACK = 'Deaths a year, and research over ten years.';
export function forgottenClosing(rows) {
  const ok = rows.length > 0 && rows.every((d) => Number.isFinite(d.trend) && d.trend < 0);
  return ok ? FORGOTTEN_CLOSING : FORGOTTEN_FALLBACK;
}

// A small count as a word ("three", "four"); digits from thirteen on.
const NUMBER_WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
export const numberWord = (n) => NUMBER_WORDS[n] || String(n);

// The Rich vs Poor closing line. "Poorer countries" is the site's own text
// (data/disease-insights.json, tuberculosis and malaria; tests pin those
// sentences), and the second line stands only while tuberculosis and malaria
// are the two of the story's subjects with the fewest papers for every death.
// "Of these four" says the number of subjects there are.
const richPoorLine = (n) => `Tuberculosis and malaria hit poorer countries hardest.\nOf these ${numberWord(n)}, they get the fewest papers for every death.`;
export const RICHPOOR_CLOSING = richPoorLine(4);
export const RICHPOOR_FALLBACK = 'Research papers for every death, side by side.';
export function richPoorClosing(subjects) {
  const rated = subjects.filter((d) => d && d.mortality > 0 && d.papers > 0);
  if (rated.length !== subjects.length || rated.length < 3) return RICHPOOR_FALLBACK;
  const low = rated.slice().sort((a, b) => a.papers / a.mortality - b.papers / b.mortality)
    .slice(0, 2).map((d) => d.id).sort().join();
  return low === 'malaria,tuberculosis' ? richPoorLine(rated.length) : RICHPOOR_FALLBACK;
}

// A Rich vs Poor step: the ratio, then how many die each year when there is
// a deaths figure; the ratio's own words alone when there is none.
const ratioDies = (r) => (r.mortality > 0 ? `${perDeath(r, false)}, ${fmtWord(r.mortality)} die each year` : perDeath(r, false));

// The Most Researched closing line: it says "these four" only while the four
// subjects are the four diseases with the most papers in the data.
export function researchedClosing(diseases, subjects) {
  const n = diseases.length;
  const top = topByPapers(diseases, 4).map((i) => diseases[i].id).sort().join();
  const mine = subjects.map((d) => d.id).sort().join();
  return subjects.length === 4 && top === mine
    ? `These four have the most papers of all ${n} diseases.`
    : `Research papers on record, for ${n} diseases.`;
}

// Story sequences keyed by chip id. A subject step is
// { id, supernova: true, kind, caption }; a closing line is { kind: 'none', caption }.
export function buildSequences(idMap, diseases) {
  const d = (id) => (idMap[id] != null && diseases[idMap[id]] ? diseases[idMap[id]] : null);
  // A subject step, or null when the disease is missing from the data (the
  // step is dropped rather than the story throwing).
  // `picture`: the caption draws this disease's research papers against its
  // deaths as symbols (storyPicture.js). Set in the stories that compare the
  // two: Silent Killers, Rich vs Poor and Mismatch.
  const step = (id, kind, text, picture = false) => {
    const row = d(id);
    if (!row) return null;
    const s = { id: idMap[id], supernova: true, kind, caption: `${row.label}\n${text(row)}` };
    if (picture) s.picture = true;
    return s;
  };
  const steps = (list, closing) => [...list.filter(Boolean), { kind: 'none', caption: closing }];

  const researched = topByPapers(diseases, 4);
  const killerIdx = topByDeaths(diseases, 4);
  const present = (ids) => ids.map(d).filter(Boolean);

  return {
    researched: steps(
      researched.map((i) => ({
        id: i, supernova: true, kind: 'papers',
        caption: `${diseases[i].label}\n${fmtFull(diseases[i].papers)} research papers`,
      })),
      researchedClosing(diseases, researched.map((i) => diseases[i])),
    ),
    killers: steps(
      killerIdx.map((i) => ({
        id: i, supernova: true, kind: 'deaths',
        caption: `${diseases[i].label}\n${fmtWord(diseases[i].mortality)} deaths a year`,
      })),
      killersClosing(diseases, killerIdx.map((i) => diseases[i])),
    ),
    forgotten: steps([
      step('rotavirus', 'deaths', (r) => withTrend(`${fmtFull(r.mortality)} children die each year`, r.trend, 'research papers')),
      step('tetanus', 'deaths', (r) => withTrend(`${fmtFull(r.mortality)} deaths a year`, r.trend, 'papers')),
      step('hepatitis-c', 'deaths', (r) => withTrend(`${fmtFull(r.mortality)} deaths a year`, r.trend, 'papers')),
    ], forgottenClosing(present(['rotavirus', 'tetanus', 'hepatitis-c']))),
    silent: steps([
      step('rheumatic-heart-disease', 'deaths', (r) => `${fmtFull(r.mortality)} deaths a year, only ${fmtFull(r.papers)} research papers`, true),
      step('norovirus', 'deaths', (r) => `${fmtFull(r.mortality)} deaths a year, only ${fmtFull(r.papers)} papers`, true),
      step('pertussis', 'deaths', (r) => `${fmtFull(r.mortality)} deaths a year, only ${fmtFull(r.papers)} papers`, true),
      step('rotavirus', 'deaths', (r) => withTrend(`${fmtFull(r.mortality)} child deaths a year`, r.trend, 'papers'), true),
    ], 'Many deaths, few research papers.'),
    richpoor: steps([
      step('cystic-fibrosis', 'ratio', (r) => perDeath(r, true), true),
      step('multiple-sclerosis', 'ratio', (r) => perDeath(r, false), true),
      step('tuberculosis', 'ratio', ratioDies, true),
      step('malaria', 'ratio', ratioDies, true),
    ], richPoorClosing(present(['cystic-fibrosis', 'multiple-sclerosis', 'tuberculosis', 'malaria']))),
    mismatch: steps([
      step('cystic-fibrosis', 'ratio', (r) => `${fmtFull(r.papers)} research papers for ${fmtFull(r.mortality)} deaths`, true),
      step('rheumatic-heart-disease', 'ratio', (r) => `${fmtFull(r.papers)} papers for ${fmtFull(r.mortality)} deaths`, true),
    ], mismatchClosing(d('cystic-fibrosis'), d('rheumatic-heart-disease'))),
  };
}

// The Mismatch closing: both figures said in words, or the one that is there.
function mismatchClosing(cf, rhd) {
  const lines = [];
  if (cf) lines.push(`${cf.label}: ${perDeath(cf, true)}.`);
  if (rhd) lines.push(`${rhd.label}: ${perDeath(rhd, !cf)}.`);
  return lines.length ? lines.join('\n') : 'Research papers for every death.';
}
