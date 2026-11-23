import { describe, it, expect } from 'vitest';
import diseases from '../data/diseases.json';
import {
  buildSequences, killersClosing, KILLERS_CLOSING, KILLERS_FALLBACK,
  RICHPOOR_CLOSING, RICHPOOR_FALLBACK,
} from '../src/utils/storyTiming';
import { storyProvenance } from '../src/utils/storyProvenance';
import { isNoGlobalEstimate } from '../src/utils/mortalityLabel';
import { fmtFull, fmtWord, ppd, ratioStr, deathsPerPaper } from '../src/utils/captions';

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
    expect(storyProvenance(first.kind, diseases[first.id])).toBe('GBD 2017, sepsis-associated');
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
    const cf = diseases[idMap['cystic-fibrosis']];
    const rhd = diseases[idMap['rheumatic-heart-disease']];
    const last = seqs.mismatch[seqs.mismatch.length - 1].caption;
    expect(last).toBe(
      `${cf.label}: ${perDeathWant(cf, true)}.\n` +
      `${rhd.label}: ${perDeathWant(rhd, false)}.`);
    expect(last).not.toMatch(/\dx\b|toggle/i);
  });

  it('has no em dash and no section sign in any caption', () => {
    for (const seq of Object.values(seqs)) for (const s of seq) {
      expect(s.caption).not.toMatch(/—|§/);
    }
  });
});

// The plain-words rule, computed here on its own: a ratio of 1 or more reads
// "{n} research papers for every death", under 1 "1 research paper for every
// {n} deaths"; after the first mention in a story "papers" is enough.
function perDeathWant(d, first) {
  const r = ppd(d);
  const many = first ? 'research papers' : 'papers';
  const one = first ? 'research paper' : 'paper';
  if (r >= 1) return `${ratioStr(r)} ${many} for every death`;
  return `1 ${one} for every ${ratioStr(deathsPerPaper(d))} deaths`;
}
const decade = (t) => (t >= 999 ? 'research surged from zero in ten years'
  : t > 0 ? `research up ${t}% in ten years`
  : t < 0 ? `research down ${-t}% in ten years` : 'research steady over ten years');
const row = (id) => diseases[idMap[id]];
const capOf = (seq, i) => seqs[seq][i].caption;

describe('the six stories in plain words (every figure recomputed)', () => {
  it('says "research papers" the first time in each story that counts papers, never "published"', () => {
    for (const [id, seq] of Object.entries(seqs)) {
      const text = seq.map((s) => s.caption).join('\n');
      expect(text).not.toMatch(/published/);
      const first = text.search(/papers?\b/);
      if (first >= 0) expect(text.slice(Math.max(0, first - 9), first)).toBe('research ');
      expect(text, id).not.toMatch(/per death/);
    }
  });

  it('Most Researched: each subject with its research papers, then a closing line counted from the data', () => {
    for (const s of seqs.researched.slice(0, -1)) {
      const d = diseases[s.id];
      expect(s.caption).toBe(`${d.label}\n${fmtFull(d.papers)} research papers`);
    }
    expect(seqs.researched.at(-1).caption).toBe(`The most papers of all ${diseases.length} diseases.`);
  });

  it('Biggest Killers keeps its yearly deaths and says the closing claim in plain words', () => {
    for (const s of seqs.killers.slice(0, -1)) {
      const d = diseases[s.id];
      expect(s.caption).toBe(`${d.label}\n${fmtWord(d.mortality)} deaths every year`);
    }
    expect(KILLERS_CLOSING).toBe('Each one kills more than some whole categories of disease.');
  });

  it('Forgotten Diseases says the ten-year span of each research trend', () => {
    const rv = row('rotavirus'), te = row('tetanus'), hc = row('hepatitis-c');
    expect(capOf('forgotten', 0)).toBe(`${rv.label}\n${fmtFull(rv.mortality)} children die yearly, ${decade(rv.trend)}`);
    expect(capOf('forgotten', 1)).toBe(`${te.label}\n${fmtFull(te.mortality)} deaths yearly, ${decade(te.trend)}`);
    expect(capOf('forgotten', 2)).toBe(`${hc.label}\n${fmtFull(hc.mortality)} deaths yearly, ${decade(hc.trend)}`);
    expect(capOf('forgotten', 3)).toBe('People still die. Research is falling.');
  });

  it('Silent Killers names deaths a year against research papers', () => {
    const rhd = row('rheumatic-heart-disease'), nv = row('norovirus'), pe = row('pertussis'), rv = row('rotavirus');
    expect(capOf('silent', 0)).toBe(`${rhd.label}\n${fmtFull(rhd.mortality)} deaths a year, only ${fmtFull(rhd.papers)} research papers`);
    expect(capOf('silent', 1)).toBe(`${nv.label}\n${fmtFull(nv.mortality)} deaths a year, only ${fmtFull(nv.papers)} papers`);
    expect(capOf('silent', 2)).toBe(`${pe.label}\n${fmtFull(pe.mortality)} deaths a year, only ${fmtFull(pe.papers)} papers`);
    expect(capOf('silent', 3)).toBe(`${rv.label}\n${fmtFull(rv.mortality)} child deaths a year, ${decade(rv.trend)}`);
    expect(capOf('silent', 4)).toBe('Many deaths, few research papers.');
  });

  it('Rich vs Poor says each ratio as papers for every death, with no claim of wealth', () => {
    const cf = row('cystic-fibrosis'), ms = row('multiple-sclerosis'), tb = row('tuberculosis'), ma = row('malaria');
    expect(capOf('richpoor', 0)).toBe(`${cf.label}\n${perDeathWant(cf, true)}`);
    expect(capOf('richpoor', 1)).toBe(`${ms.label}\n${perDeathWant(ms, false)}`);
    expect(capOf('richpoor', 2)).toBe(`${tb.label}\n${perDeathWant(tb, false)}, ${fmtWord(tb.mortality)} die yearly`);
    expect(capOf('richpoor', 3)).toBe(`${ma.label}\n${perDeathWant(ma, false)}, ${fmtWord(ma.mortality)} die yearly`);
    for (const s of seqs.richpoor) expect(s.caption).not.toMatch(/wealth|rich|poor|nation|born/i);
  });

  it('Rich vs Poor closes on its claim only while the data holds it', () => {
    const subs = ['cystic-fibrosis', 'multiple-sclerosis', 'tuberculosis', 'malaria'].map(row);
    const byDeaths = subs.slice().sort((a, b) => b.mortality - a.mortality).slice(0, 2).map((d) => d.id).sort();
    const byPpd = subs.slice().sort((a, b) => ppd(a) - ppd(b)).slice(0, 2).map((d) => d.id).sort();
    const want = byDeaths.join() === byPpd.join() ? RICHPOOR_CLOSING : RICHPOOR_FALLBACK;
    expect(seqs.richpoor.at(-1).caption).toBe(want);
    // An altered copy where multiple sclerosis kills the most breaks the claim.
    const altered = diseases.map((d) => ({ ...d }));
    altered[idMap['multiple-sclerosis']].mortality = Math.max(...altered.map((d) => d.mortality)) + 1;
    expect(buildSequences(idMap, altered).richpoor.at(-1).caption).toBe(RICHPOOR_FALLBACK);
  });

  it('See the Mismatch states research papers against deaths', () => {
    const cf = row('cystic-fibrosis'), rhd = row('rheumatic-heart-disease');
    expect(capOf('mismatch', 0)).toBe(`${cf.label}\n${fmtFull(cf.papers)} research papers for ${fmtFull(cf.mortality)} deaths`);
    expect(capOf('mismatch', 1)).toBe(`${rhd.label}\n${fmtFull(rhd.papers)} papers for ${fmtFull(rhd.mortality)} deaths`);
  });

  it('says 1 research paper for every N deaths when a ratio is under 1', () => {
    const tb = row('tuberculosis');
    const altered = diseases.map((d) => ({ ...d }));
    const cf = altered[idMap['cystic-fibrosis']];
    cf.papers = 10; cf.mortality = 40;
    const c = buildSequences(idMap, altered).richpoor[0].caption;
    expect(c).toBe(`${cf.label}\n1 research paper for every 4.0 deaths`);
    expect(ppd(tb)).toBeLessThan(1);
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
