import { describe, it, expect } from 'vitest';
import diseases from '../data/diseases.json';
import {
  buildSequences, killersClosing, KILLERS_CLOSING, KILLERS_FALLBACK,
} from '../src/utils/storyTiming';
import { storyProvenance } from '../src/utils/storyProvenance';
import { isNoGlobalEstimate } from '../src/utils/mortalityLabel';
import { fmtFull, ppd, ratioStr } from '../src/utils/captions';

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
    expect(seqs.researched[0].caption).toBe(`${lead.label}\n${fmtFull(lead.papers)} published papers`);
  });

  it('closes the Mismatch on two computed lines', () => {
    const cf = diseases[idMap['cystic-fibrosis']];
    const rhd = diseases[idMap['rheumatic-heart-disease']];
    const last = seqs.mismatch[seqs.mismatch.length - 1].caption;
    expect(last).toBe(
      `A ${fmtFull(Math.round(ppd(cf) / ppd(rhd)))}x research gap.\n` +
      `Papers per death: Cystic Fibrosis ${ratioStr(ppd(cf))}, Rheumatic Heart Disease ${ratioStr(ppd(rhd))}.`);
    expect(last).not.toMatch(/toggle/i);
  });

  it('has no em dash and no section sign in any caption', () => {
    for (const seq of Object.values(seqs)) for (const s of seq) {
      expect(s.caption).not.toMatch(/—|§/);
    }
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
