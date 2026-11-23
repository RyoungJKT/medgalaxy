// The six stories, pure: their steps, how long each step holds, and the two
// closing lines that are checked against the data at run time. Every numeral
// in a caption is computed here from the live rows (papers, mortality, trend),
// so a weekly refresh never leaves a stale figure in a string.
import { fmtFull, fmtWord, ppd, trendLabel, ratioStr } from './captions';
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

export const KILLERS_CLOSING = 'Each of these alone outranks entire categories of disease.';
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

// Story sequences keyed by chip id. A subject step is
// { id, supernova: true, kind, caption }; a closing line is { kind: 'none', caption }.
export function buildSequences(idMap, diseases) {
  const find = (id) => idMap[id];
  const d = (id) => diseases[idMap[id]];
  const papersStep = (i) => ({
    id: i, supernova: true, kind: 'papers',
    caption: `${diseases[i].label}\n${fmtFull(diseases[i].papers)} published papers`,
  });

  const researched = topByPapers(diseases, 4);

  const killerIdx = topByDeaths(diseases, 4);
  const killers = killerIdx.map((i) => ({
    id: i, supernova: true, kind: 'deaths',
    caption: `${diseases[i].label}\n${fmtWord(diseases[i].mortality)} deaths every year`,
  }));

  const cf = d('cystic-fibrosis');
  const rhd = d('rheumatic-heart-disease');
  const gap = fmtFull(Math.round(ppd(cf) / ppd(rhd)));

  return {
    researched: [
      ...researched.map(papersStep),
      { kind: 'none', caption: 'Science is paying attention here.' },
    ],
    killers: [
      ...killers,
      { kind: 'none', caption: killersClosing(diseases, killerIdx.map((i) => diseases[i])) },
    ],
    forgotten: [
      { id: find('rotavirus'), supernova: true, kind: 'deaths', caption: `Rotavirus\n${fmtFull(d('rotavirus').mortality)} children die yearly, ${trendLabel(d('rotavirus').trend)}` },
      { id: find('tetanus'), supernova: true, kind: 'deaths', caption: `Tetanus\n${fmtFull(d('tetanus').mortality)} deaths yearly, ${trendLabel(d('tetanus').trend)}` },
      { id: find('hepatitis-c'), supernova: true, kind: 'deaths', caption: `Hepatitis C\n${fmtFull(d('hepatitis-c').mortality)} deaths yearly, ${trendLabel(d('hepatitis-c').trend)}` },
      { kind: 'none', caption: 'And the world is looking away.' },
    ],
    silent: [
      { id: find('rheumatic-heart-disease'), supernova: true, kind: 'deaths', caption: `Rheumatic Heart Disease\n${fmtFull(rhd.mortality)} deaths, only ${fmtFull(rhd.papers)} papers` },
      { id: find('norovirus'), supernova: true, kind: 'deaths', caption: `Norovirus\n${fmtFull(d('norovirus').mortality)} deaths, only ${fmtFull(d('norovirus').papers)} papers` },
      { id: find('pertussis'), supernova: true, kind: 'deaths', caption: `Pertussis\n${fmtFull(d('pertussis').mortality)} deaths, only ${fmtFull(d('pertussis').papers)} papers` },
      { id: find('rotavirus'), supernova: true, kind: 'deaths', caption: `Rotavirus\n${fmtFull(d('rotavirus').mortality)} child deaths, ${trendLabel(d('rotavirus').trend)}` },
      { kind: 'none', caption: 'Almost no one is studying why.' },
    ],
    richpoor: [
      { id: find('cystic-fibrosis'), supernova: true, kind: 'ratio', caption: `Cystic Fibrosis\n${ratioStr(ppd(cf))} papers per death, wealthy nations` },
      { id: find('multiple-sclerosis'), supernova: true, kind: 'ratio', caption: `Multiple Sclerosis\n${ratioStr(ppd(d('multiple-sclerosis')))} papers per death, wealthy nations` },
      { id: find('tuberculosis'), supernova: true, kind: 'ratio', caption: `Tuberculosis\n${ratioStr(ppd(d('tuberculosis')))} papers per death, ${fmtWord(d('tuberculosis').mortality)} die yearly` },
      { id: find('malaria'), supernova: true, kind: 'ratio', caption: `Malaria\n${ratioStr(ppd(d('malaria')))} papers per death, ${fmtWord(d('malaria').mortality)} die yearly` },
      { kind: 'none', caption: 'Where you are born decides\nhow much science fights for your life.' },
    ],
    mismatch: [
      { id: find('cystic-fibrosis'), supernova: true, kind: 'ratio', caption: `Cystic Fibrosis\n${fmtFull(cf.papers)} papers for ${fmtFull(cf.mortality)} deaths` },
      { id: find('rheumatic-heart-disease'), supernova: true, kind: 'ratio', caption: `Rheumatic Heart Disease\n${fmtFull(rhd.papers)} papers for ${fmtFull(rhd.mortality)} deaths` },
      { kind: 'none', caption: `A ${gap}x research gap.\nPapers per death: Cystic Fibrosis ${ratioStr(ppd(cf))}, Rheumatic Heart Disease ${ratioStr(ppd(rhd))}.` },
    ],
  };
}
