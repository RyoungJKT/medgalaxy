import { describe, it, expect } from 'vitest';
import diseases from '../data/diseases.json';
import {
  buildSequences, killersClosing, KILLERS_CLOSING, KILLERS_FALLBACK,
  RICHPOOR_CLOSING, RICHPOOR_FALLBACK, FORGOTTEN_CLOSING, FORGOTTEN_FALLBACK,
  perDeath, decadeTrend, researchedClosing,
} from '../src/utils/storyTiming';
import { storyProvenance } from '../src/utils/storyProvenance';
import { isNoGlobalEstimate, mortalitySourceLabel } from '../src/utils/mortalityLabel';
import { sourceName } from '../src/content/plainWords';
import { fmtFull, fmtWord } from '../src/utils/captions';
import insights from '../data/disease-insights.json';

const idMap = Object.fromEntries(diseases.map((d, i) => [d.id, i]));
const seqs = buildSequences(idMap, diseases);
const ids = (seq) => seq.filter((s) => s.id !== undefined).map((s) => diseases[s.id].id);

// Same rule as the brief, computed here on its own: per category, the deaths of
// rows with a global estimate above 0; per subject, the categories other than
// its own that sum to fewer deaths than the subject.
function beaten(rows, subject) {
  const sums = {};
  for (const d of rows) {
    sums[d.category] = sums[d.category] || 0;
    if (isGlobal(d)) sums[d.category] += d.mortality;
  }
  return Object.entries(sums).filter(([c, v]) => c !== subject.category && v < subject.mortality).length;
}

// A global death figure: above 0, from a source that is a global estimate.
const isGlobal = (d) => d.mortality > 0 && !isNoGlobalEstimate(d.mortalitySource);
const topGlobalDeaths = (rows) => rows.filter(isGlobal)
  .sort((a, b) => b.mortality - a.mortality).slice(0, 4).map((d) => d.id);

describe('buildSequences', () => {
  it('has the six stories, each ending on a closing line', () => {
    expect(Object.keys(seqs).sort()).toEqual(
      ['forgotten', 'killers', 'mismatch', 'researched', 'richpoor', 'silent']);
    for (const seq of Object.values(seqs)) {
      const last = seq[seq.length - 1];
      expect(last.id).toBeUndefined();
      expect(last.kind).toBe('none');
      for (const s of seq.slice(0, -1)) expect(s.id).toBeGreaterThanOrEqual(0);
    }
  });

  it('Biggest Killers is the four largest death figures, largest first, then the closing line', () => {
    expect(ids(seqs.killers)).toEqual(topGlobalDeaths(diseases));
    expect(seqs.killers).toHaveLength(5);
  });

  it('never lets a death figure that is not global into Biggest Killers', () => {
    const altered = diseases.map((d) => ({ ...d }));
    const row = altered.find((d) => d.mortality > 0 && isNoGlobalEstimate(d.mortalitySource));
    expect(row).toBeTruthy();
    row.mortality = Math.max(...altered.map((d) => d.mortality)) + 1;
    const got = buildSequences(idMap, altered).killers
      .filter((s) => s.id !== undefined).map((s) => altered[s.id].id);
    expect(got).not.toContain(row.id);
    expect(got).toEqual(topGlobalDeaths(altered));
  });

  it('opens Biggest Killers on Sepsis with its source line from the data', () => {
    const first = seqs.killers[0];
    expect(first.caption.split('\n')[0]).toBe('Sepsis');
    // Its source is a citation, so the line spells out the short label.
    const d = diseases[first.id];
    expect(storyProvenance(first.kind, d)).toBe(sourceName(mortalitySourceLabel(d.mortalitySource, d.mortalityYear)));
    expect(storyProvenance(first.kind, d)).not.toMatch(/\bGBD\b|et al/);
  });

  const topPapers = (rows) => rows.slice().sort((a, b) => b.papers - a.papers).slice(0, 4).map((d) => d.id);

  it('Most Researched is the four largest papers figures, largest first, then the closing line', () => {
    expect(ids(seqs.researched)).toEqual(topPapers(diseases));
    expect(seqs.researched).toHaveLength(5);
  });

  it('Most Researched follows the data when another disease gets the most papers', () => {
    const altered = diseases.map((d) => ({ ...d }));
    const top = Math.max(...altered.map((d) => d.papers));
    const outsider = altered.slice().sort((a, b) => b.papers - a.papers)[10];
    outsider.papers = top + 1;
    const alteredSeqs = buildSequences(idMap, altered);
    const got = alteredSeqs.researched.filter((s) => s.id !== undefined).map((s) => altered[s.id].id);
    expect(got[0]).toBe(outsider.id);
    expect(got).toEqual(topPapers(altered));
  });

  it('prints every figure from the data', () => {
    const lead = diseases[seqs.researched[0].id];
    expect(seqs.researched[0].caption).toBe(`${lead.label}\n${fmtFull(lead.papers)} research papers`);
  });

  it('closes the Mismatch on both computed figures, with no multiplier', () => {
    const cf = row('cystic-fibrosis');
    const rhd = row('rheumatic-heart-disease');
    const last = seqs.mismatch[seqs.mismatch.length - 1].caption;
    expect(last).toBe(`${cf.label}: ${perDeathWant(cf, true)}.\n${rhd.label}: ${perDeathWant(rhd, false)}.`);
    expect(last).not.toMatch(/\dx\b|toggle/i);
  });

  it('has no em dash and no section sign in any caption', () => {
    for (const seq of Object.values(seqs)) for (const s of seq) {
      expect(s.caption).not.toMatch(/—|§/);
    }
  });
});

// The plain-words rules, computed here on their own. A ratio is said in whole
// numbers: "{n} research papers for every death" when there are more papers
// than deaths, "1 research paper for every {n} deaths" when fewer, "about 1
// research paper for every death" when the rounded figure is 1; after the first
// mention in a story "papers" is enough.
function perDeathWant(d, first) {
  const many = first ? 'research papers' : 'papers';
  const one = first ? 'research paper' : 'paper';
  if (!(d.mortality > 0)) {
    // A worldwide estimate of zero: the row's source is an estimate.
    const zero = d.mortality === 0 && !!d.mortalitySource && !isNoGlobalEstimate(d.mortalitySource);
    return zero ? 'no deaths counted under it worldwide' : 'no worldwide death count';
  }
  if (!(d.papers > 0)) return 'no research papers on record';
  const more = d.papers >= d.mortality;
  const n = Math.round(more ? d.papers / d.mortality : d.mortality / d.papers);
  if (n === 1) return `about 1 ${one} for every death`;
  return more ? `${fmtFull(n)} ${many} for every death` : `1 ${one} for every ${fmtFull(n)} deaths`;
}
function decade(t, noun) {
  if (t == null || !Number.isFinite(t)) return '';
  if (t >= 999) return `${noun} surged from zero in ten years`;
  if (t > 0) return `${noun} up ${t}% in ten years`;
  if (t < 0) return `${noun} down ${-t}% in ten years`;
  return `${noun} steady over ten years`;
}
const join = (head, tr) => (tr ? `${head}, ${tr}` : head);
const row = (id) => diseases[idMap[id]];
const capOf = (seq, i) => seqs[seq][i].caption;
const copy = () => diseases.map((d) => ({ ...d }));
const alt = (rows, id) => rows[idMap[id]];

describe('the six stories in plain words (every figure recomputed)', () => {
  it('says "research papers" the first time in each story that counts papers, never "published" or "per death"', () => {
    for (const [id, seq] of Object.entries(seqs)) {
      const text = seq.map((s) => s.caption).join('\n');
      expect(text).not.toMatch(/published/);
      const first = text.search(/papers?\b/);
      if (first >= 0) expect(text.slice(Math.max(0, first - 9), first), id).toBe('research ');
      expect(text, id).not.toMatch(/per death|null|N\/A|NaN|undefined/);
    }
  });

  it('one wording for deaths: "deaths a year" and "die each year", never "yearly" or "every year"', () => {
    for (const [id, seq] of Object.entries(seqs)) {
      const text = seq.map((s) => s.caption).join('\n');
      expect(text, id).not.toMatch(/yearly|deaths every year|die every year/);
    }
  });

  it('Most Researched: each subject with its research papers, then "these four" while they are the top four', () => {
    for (const s of seqs.researched.slice(0, -1)) {
      const d = diseases[s.id];
      expect(s.caption).toBe(`${d.label}\n${fmtFull(d.papers)} research papers`);
    }
    const top4 = diseases.slice().sort((a, b) => b.papers - a.papers).slice(0, 4).map((d) => d.id).sort();
    const shown = seqs.researched.slice(0, -1).map((s) => diseases[s.id].id).sort();
    const want = top4.join() === shown.join()
      ? `These four have the most papers of all ${diseases.length} diseases.`
      : `Research papers on record, for ${diseases.length} diseases.`;
    expect(seqs.researched.at(-1).caption).toBe(want);
  });

  it('Most Researched falls back when the four shown are not the top four', () => {
    const top = diseases.slice().sort((a, b) => b.papers - a.papers).slice(0, 4);
    const notTop = researchedClosing(diseases, [...top.slice(0, 3), diseases.find((d) => !top.includes(d))]);
    expect(notTop).toBe(`Research papers on record, for ${diseases.length} diseases.`);
  });

  it('Biggest Killers says deaths a year and the closing claim in plain words', () => {
    for (const s of seqs.killers.slice(0, -1)) {
      const d = diseases[s.id];
      expect(s.caption).toBe(`${d.label}\n${fmtWord(d.mortality)} deaths a year`);
    }
    expect(KILLERS_CLOSING).toBe('Each one kills more than some whole categories of disease.');
  });

  it('Forgotten Diseases says research papers the first time, papers after, over ten years', () => {
    const rv = row('rotavirus'), te = row('tetanus'), hc = row('hepatitis-c');
    expect(capOf('forgotten', 0)).toBe(`${rv.label}\n${join(`${fmtFull(rv.mortality)} children die each year`, decade(rv.trend, 'research papers'))}`);
    expect(capOf('forgotten', 1)).toBe(`${te.label}\n${join(`${fmtFull(te.mortality)} deaths a year`, decade(te.trend, 'papers'))}`);
    expect(capOf('forgotten', 2)).toBe(`${hc.label}\n${join(`${fmtFull(hc.mortality)} deaths a year`, decade(hc.trend, 'papers'))}`);
  });

  it('Forgotten closes on "Research is falling" only while every subject falls', () => {
    const subs = ['rotavirus', 'tetanus', 'hepatitis-c'].map(row);
    const want = subs.every((d) => d.trend < 0) ? FORGOTTEN_CLOSING : FORGOTTEN_FALLBACK;
    expect(seqs.forgotten.at(-1).caption).toBe(want);
    const falling = copy();
    for (const id of ['rotavirus', 'tetanus', 'hepatitis-c']) alt(falling, id).trend = -5;
    expect(buildSequences(idMap, falling).forgotten.at(-1).caption).toBe('People still die. Research is falling.');
    const rising = copy();
    for (const id of ['rotavirus', 'tetanus', 'hepatitis-c']) alt(rising, id).trend = -5;
    alt(rising, 'tetanus').trend = 4;
    expect(buildSequences(idMap, rising).forgotten.at(-1).caption).toBe('Deaths a year, and research over ten years.');
  });

  it('a trend of 999 or more reads "surged from zero"; a missing trend drops the clause', () => {
    const rows = copy();
    alt(rows, 'rotavirus').trend = 999;
    delete alt(rows, 'tetanus').trend;
    const f = buildSequences(idMap, rows).forgotten;
    const rv = alt(rows, 'rotavirus'), te = alt(rows, 'tetanus');
    expect(f[0].caption).toBe(`${rv.label}\n${fmtFull(rv.mortality)} children die each year, research papers surged from zero in ten years`);
    expect(f[1].caption).toBe(`${te.label}\n${fmtFull(te.mortality)} deaths a year`);
    expect(decadeTrend(1500, 'papers')).toBe('papers surged from zero in ten years');
    expect(decadeTrend(undefined)).toBe('');
  });

  it('Silent Killers names deaths a year against research papers', () => {
    const rhd = row('rheumatic-heart-disease'), nv = row('norovirus'), pe = row('pertussis'), rv = row('rotavirus');
    expect(capOf('silent', 0)).toBe(`${rhd.label}\n${fmtFull(rhd.mortality)} deaths a year, only ${fmtFull(rhd.papers)} research papers`);
    expect(capOf('silent', 1)).toBe(`${nv.label}\n${fmtFull(nv.mortality)} deaths a year, only ${fmtFull(nv.papers)} papers`);
    expect(capOf('silent', 2)).toBe(`${pe.label}\n${fmtFull(pe.mortality)} deaths a year, only ${fmtFull(pe.papers)} papers`);
    expect(capOf('silent', 3)).toBe(`${rv.label}\n${join(`${fmtFull(rv.mortality)} child deaths a year`, decade(rv.trend, 'papers'))}`);
    expect(capOf('silent', 4)).toBe('Many deaths, few research papers.');
  });

  it('Rich vs Poor says each ratio in whole numbers, papers for every death', () => {
    const cf = row('cystic-fibrosis'), ms = row('multiple-sclerosis'), tb = row('tuberculosis'), ma = row('malaria');
    expect(capOf('richpoor', 0)).toBe(`${cf.label}\n${perDeathWant(cf, true)}`);
    expect(capOf('richpoor', 1)).toBe(`${ms.label}\n${perDeathWant(ms, false)}`);
    expect(capOf('richpoor', 2)).toBe(`${tb.label}\n${perDeathWant(tb, false)}, ${fmtWord(tb.mortality)} die each year`);
    expect(capOf('richpoor', 3)).toBe(`${ma.label}\n${perDeathWant(ma, false)}, ${fmtWord(ma.mortality)} die each year`);
    for (const s of seqs.richpoor.slice(0, -1)) expect(s.caption.split('\n')[1].split(', ')[0]).not.toMatch(/\d\.\d/);
    // The steps carry no claim about wealth; only the closing, checked against
    // the data and the insights, speaks of poorer countries.
    for (const s of seqs.richpoor.slice(0, -1)) expect(s.caption).not.toMatch(/wealth|rich|poor|nation|born/i);
  });

  it('Rich vs Poor closes on poorer countries only while tuberculosis and malaria have the fewest papers for every death', () => {
    const subs = ['cystic-fibrosis', 'multiple-sclerosis', 'tuberculosis', 'malaria'].map(row);
    const low = subs.slice().sort((a, b) => a.papers / a.mortality - b.papers / b.mortality).slice(0, 2).map((d) => d.id).sort();
    const want = low.join() === 'malaria,tuberculosis' ? RICHPOOR_CLOSING : RICHPOOR_FALLBACK;
    expect(seqs.richpoor.at(-1).caption).toBe(want);
    expect(RICHPOOR_CLOSING).toBe('Tuberculosis and malaria hit poorer countries hardest.\nOf these four, they get the fewest papers for every death.');
    // Altered copies that do not depend on today's figures.
    const holds = copy();
    Object.assign(alt(holds, 'cystic-fibrosis'), { papers: 1000, mortality: 10 });
    Object.assign(alt(holds, 'multiple-sclerosis'), { papers: 1000, mortality: 100 });
    Object.assign(alt(holds, 'tuberculosis'), { papers: 10, mortality: 1000 });
    Object.assign(alt(holds, 'malaria'), { papers: 20, mortality: 1000 });
    expect(buildSequences(idMap, holds).richpoor.at(-1).caption).toBe(RICHPOOR_CLOSING);
    const broken = copy();
    Object.assign(alt(broken, 'cystic-fibrosis'), { papers: 1000, mortality: 10 });
    Object.assign(alt(broken, 'multiple-sclerosis'), { papers: 1, mortality: 1000 });
    Object.assign(alt(broken, 'tuberculosis'), { papers: 1000, mortality: 100 });
    Object.assign(alt(broken, 'malaria'), { papers: 20, mortality: 1000 });
    expect(buildSequences(idMap, broken).richpoor.at(-1).caption).toBe(RICHPOOR_FALLBACK);
  });

  it('the insights still say what "poorer countries" rests on, for tuberculosis and for malaria', () => {
    expect(insights.tuberculosis.whyNeglected).toContain('poverty');
    expect(insights.tuberculosis.whyNeglected).toContain('low-income countries');
    expect(insights.tuberculosis.burdenAnswer).toContain('affects poor populations');
    expect(insights.malaria.burdenAnswer).toContain('young children in sub-Saharan Africa');
    expect(insights.malaria.burdenAnswer).toContain('no political or economic voice');
  });

  it('See the Mismatch states research papers against deaths', () => {
    const cf = row('cystic-fibrosis'), rhd = row('rheumatic-heart-disease');
    expect(capOf('mismatch', 0)).toBe(`${cf.label}\n${fmtFull(cf.papers)} research papers for ${fmtFull(cf.mortality)} deaths`);
    expect(capOf('mismatch', 1)).toBe(`${rhd.label}\n${fmtFull(rhd.papers)} papers for ${fmtFull(rhd.mortality)} deaths`);
  });

  it('whole-number ratios: under 1, about 1, no deaths figure, no papers', () => {
    const d = (papers, mortality) => ({ papers, mortality });
    expect(perDeath(d(10, 40), true)).toBe('1 research paper for every 4 deaths');
    expect(perDeath(d(10, 38), false)).toBe('1 paper for every 4 deaths');
    expect(perDeath(d(798, 100), false)).toBe('8 papers for every death');
    expect(perDeath(d(70082, 1000), true)).toBe('70 research papers for every death');
    expect(perDeath(d(120, 100), true)).toBe('about 1 research paper for every death');
    expect(perDeath(d(100, 140), false)).toBe('about 1 paper for every death');
    expect(perDeath(d(100, 0), true)).toBe('no worldwide death count');
    expect(perDeath(d(100, undefined), true)).toBe('no worldwide death count');
    expect(perDeath(d(0, 100), true)).toBe('no research papers on record');
  });

  it('a worldwide estimate of zero deaths is told apart from no figure', () => {
    const zero = diseases.filter((r) => r.mortality === 0 && !isNoGlobalEstimate(r.mortalitySource));
    const none = diseases.filter((r) => !(r.mortality > 0) && isNoGlobalEstimate(r.mortalitySource));
    expect(zero.length).toBeGreaterThan(0);
    expect(none.length).toBeGreaterThan(0);
    for (const r of zero) expect(perDeath(r, true), r.id).toBe('no deaths counted under it worldwide');
    for (const r of none) expect(perDeath(r, true), r.id).toBe('no worldwide death count');
  });

  it('Rich vs Poor reads right for a subject with no deaths figure and for one with zero', () => {
    const zeroSrc = diseases.find((r) => r.mortality === 0 && !isNoGlobalEstimate(r.mortalitySource)).mortalitySource;
    const noneSrc = diseases.find((r) => !(r.mortality > 0) && isNoGlobalEstimate(r.mortalitySource)).mortalitySource;
    const rows = copy();
    Object.assign(alt(rows, 'tuberculosis'), { mortality: 0, mortalitySource: zeroSrc });
    Object.assign(alt(rows, 'malaria'), { mortality: 0, mortalitySource: noneSrc });
    const rp = buildSequences(idMap, rows).richpoor;
    expect(rp[2].caption).toBe(`${row('tuberculosis').label}\nno deaths counted under it worldwide`);
    expect(rp[3].caption).toBe(`${row('malaria').label}\nno worldwide death count`);
    for (const st of rp) expect(st.caption).not.toMatch(/\b0 die|die each year/);
  });

  it('the Rich vs Poor closing says how many subjects it compares, as a word', () => {
    const rows = copy();
    Object.assign(alt(rows, 'cystic-fibrosis'), { papers: 1000, mortality: 10 });
    Object.assign(alt(rows, 'tuberculosis'), { papers: 10, mortality: 1000 });
    Object.assign(alt(rows, 'malaria'), { papers: 20, mortality: 1000 });
    Object.assign(alt(rows, 'multiple-sclerosis'), { papers: 1000, mortality: 100 });
    const four = buildSequences(idMap, rows).richpoor.at(-1).caption;
    expect(four).toBe('Tuberculosis and malaria hit poorer countries hardest.\nOf these four, they get the fewest papers for every death.');
    const map = { ...idMap };
    delete map['multiple-sclerosis'];
    const three = buildSequences(map, rows).richpoor;
    expect(three.filter((x) => x.id !== undefined)).toHaveLength(3);
    expect(three.at(-1).caption).toBe('Tuberculosis and malaria hit poorer countries hardest.\nOf these three, they get the fewest papers for every death.');
  });

  it('drops the step of a subject missing from the data instead of throwing', () => {
    const map = { ...idMap };
    delete map.tetanus;
    const s = buildSequences(map, diseases);
    expect(s.forgotten).toHaveLength(seqs.forgotten.length - 1);
    expect(s.forgotten.map((x) => x.caption).join('\n')).not.toMatch(/Tetanus/);
    for (const seq of Object.values(s)) expect(seq.at(-1).kind).toBe('none');
  });
});

describe('killersClosing (checked against the data)', () => {
  const subjects = seqs.killers.filter((s) => s.id !== undefined).map((s) => diseases[s.id]);

  it('uses the outranks line exactly when every subject beats at least 3 categories', () => {
    const counts = subjects.map((s) => beaten(diseases, s));
    const want = counts.every((c) => c >= 3) ? KILLERS_CLOSING : KILLERS_FALLBACK;
    expect(killersClosing(diseases, subjects)).toBe(want);
    expect(seqs.killers[seqs.killers.length - 1].caption).toBe(want);
  });

  it('falls back when one subject no longer beats 3 categories', () => {
    // Altered copy: every other category grows past the weakest subject.
    const weakest = subjects.slice().sort((a, b) => a.mortality - b.mortality)[0];
    const big = weakest.mortality + 1;
    const altered = diseases.map((d) => ({ ...d }));
    const cats = [...new Set(altered.map((d) => d.category))].filter((c) => c !== weakest.category);
    for (const c of cats) {
      const row = altered.find((d) => d.category === c && isGlobal(d));
      if (row) row.mortality = Math.max(row.mortality, big);
    }
    const subs = subjects.map((s) => altered.find((d) => d.id === s.id));
    const w = subs.find((d) => d.id === weakest.id);
    expect(beaten(altered, w)).toBeLessThan(3);
    expect(killersClosing(altered, subs)).toBe(KILLERS_FALLBACK);
  });

  it('keeps the outranks line on a copy where every subject clearly wins', () => {
    const altered = diseases.map((d) => ({ ...d }));
    const subs = subjects.map((s) => altered.find((d) => d.id === s.id));
    for (const d of altered) if (!subs.includes(d)) d.mortality = Math.min(d.mortality, 1);
    expect(killersClosing(altered, subs)).toBe(KILLERS_CLOSING);
  });
});
