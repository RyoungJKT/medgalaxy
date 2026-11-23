// The six stories, pure: their steps, how long each step holds, and the two
// closing lines that are checked against the data at run time. Every numeral
// in a caption is computed here from the live rows (papers, mortality, trend),
// so a weekly refresh never leaves a stale figure in a string.
import { fmtFull, fmtWord, ppd, deathsPerPaper, trendLabel, ratioStr } from './captions';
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

// How long a step holds before the story moves on by itself.
export function stepMs(step) {
  return (isSubjectStep(step) ? REVEAL_MS : 0) + readMs(step && step.caption);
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

// Plain words for a ratio (plan 6): "{n} research papers for every death", or
// "1 research paper for every {n} deaths" when it is under 1. `first` says
// "research papers" (the first mention in a story); later mentions say
// "papers". Null when the row has no deaths to divide by.
export function perDeath(d, first) {
  const r = ppd(d);
  if (r == null) return null;
  const many = first ? 'research papers' : 'papers';
  const one = first ? 'research paper' : 'paper';
  if (r >= 1) return `${ratioStr(r)} ${many} for every death`;
  return `1 ${one} for every ${ratioStr(deathsPerPaper(d))} deaths`;
}

// A row's trend is the change in papers over ten years; the story says so.
export function decadeTrend(t) {
  return t === 0 ? 'research steady over ten years' : `${trendLabel(t)} in ten years`;
}

// The Rich vs Poor closing line: it stands only while the two subjects with
// the most deaths are also the two with the fewest papers for every death.
export const RICHPOOR_CLOSING = 'The two that kill the most\nget the fewest papers for every death.';
export const RICHPOOR_FALLBACK = 'Research papers for every death, side by side.';
export function richPoorClosing(subjects) {
  const two = (rows, key) => rows.slice().sort(key).slice(0, 2).map((d) => d.id).sort().join();
  const ok = subjects.length >= 4 && subjects.every((d) => ppd(d) != null) &&
    two(subjects, (a, b) => b.mortality - a.mortality) === two(subjects, (a, b) => ppd(a) - ppd(b));
  return ok ? RICHPOOR_CLOSING : RICHPOOR_FALLBACK;
}

// Story sequences keyed by chip id. A subject step is
// { id, supernova: true, kind, caption }; a closing line is { kind: 'none', caption }.
export function buildSequences(idMap, diseases) {
  const find = (id) => idMap[id];
  const d = (id) => diseases[idMap[id]];
  const papersStep = (i) => ({
    id: i, supernova: true, kind: 'papers',
    caption: `${diseases[i].label}\n${fmtFull(diseases[i].papers)} research papers`,
  });

  const researched = topByPapers(diseases, 4);

  const killerIdx = topByDeaths(diseases, 4);
  const killers = killerIdx.map((i) => ({
    id: i, supernova: true, kind: 'deaths',
    caption: `${diseases[i].label}\n${fmtWord(diseases[i].mortality)} deaths every year`,
  }));

  const cf = d('cystic-fibrosis');
  const rhd = d('rheumatic-heart-disease');
  const ms = d('multiple-sclerosis');
  const tb = d('tuberculosis');
  const ma = d('malaria');

  return {
    researched: [
      ...researched.map(papersStep),
      { kind: 'none', caption: `The most papers of all ${diseases.length} diseases.` },
    ],
    killers: [
      ...killers,
      { kind: 'none', caption: killersClosing(diseases, killerIdx.map((i) => diseases[i])) },
    ],
    forgotten: [
      { id: find('rotavirus'), supernova: true, kind: 'deaths', caption: `Rotavirus\n${fmtFull(d('rotavirus').mortality)} children die yearly, ${decadeTrend(d('rotavirus').trend)}` },
      { id: find('tetanus'), supernova: true, kind: 'deaths', caption: `Tetanus\n${fmtFull(d('tetanus').mortality)} deaths yearly, ${decadeTrend(d('tetanus').trend)}` },
      { id: find('hepatitis-c'), supernova: true, kind: 'deaths', caption: `Hepatitis C\n${fmtFull(d('hepatitis-c').mortality)} deaths yearly, ${decadeTrend(d('hepatitis-c').trend)}` },
      { kind: 'none', caption: 'People still die. Research is falling.' },
    ],
    silent: [
      { id: find('rheumatic-heart-disease'), supernova: true, kind: 'deaths', caption: `Rheumatic Heart Disease\n${fmtFull(rhd.mortality)} deaths a year, only ${fmtFull(rhd.papers)} research papers` },
      { id: find('norovirus'), supernova: true, kind: 'deaths', caption: `Norovirus\n${fmtFull(d('norovirus').mortality)} deaths a year, only ${fmtFull(d('norovirus').papers)} papers` },
      { id: find('pertussis'), supernova: true, kind: 'deaths', caption: `Pertussis\n${fmtFull(d('pertussis').mortality)} deaths a year, only ${fmtFull(d('pertussis').papers)} papers` },
      { id: find('rotavirus'), supernova: true, kind: 'deaths', caption: `Rotavirus\n${fmtFull(d('rotavirus').mortality)} child deaths a year, ${decadeTrend(d('rotavirus').trend)}` },
      { kind: 'none', caption: 'Many deaths, few research papers.' },
    ],
    richpoor: [
      { id: find('cystic-fibrosis'), supernova: true, kind: 'ratio', caption: `Cystic Fibrosis\n${perDeath(cf, true)}` },
      { id: find('multiple-sclerosis'), supernova: true, kind: 'ratio', caption: `Multiple Sclerosis\n${perDeath(ms, false)}` },
      { id: find('tuberculosis'), supernova: true, kind: 'ratio', caption: `Tuberculosis\n${perDeath(tb, false)}, ${fmtWord(tb.mortality)} die yearly` },
      { id: find('malaria'), supernova: true, kind: 'ratio', caption: `Malaria\n${perDeath(ma, false)}, ${fmtWord(ma.mortality)} die yearly` },
      { kind: 'none', caption: richPoorClosing([cf, ms, tb, ma]) },
    ],
    mismatch: [
      { id: find('cystic-fibrosis'), supernova: true, kind: 'ratio', caption: `Cystic Fibrosis\n${fmtFull(cf.papers)} research papers for ${fmtFull(cf.mortality)} deaths` },
      { id: find('rheumatic-heart-disease'), supernova: true, kind: 'ratio', caption: `Rheumatic Heart Disease\n${fmtFull(rhd.papers)} papers for ${fmtFull(rhd.mortality)} deaths` },
      { kind: 'none', caption: `${cf.label}: ${perDeath(cf, true)}.\n${rhd.label}: ${perDeath(rhd, false)}.` },
    ],
  };
}
