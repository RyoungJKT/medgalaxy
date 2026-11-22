import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, it, expect, vi } from 'vitest';
import diseases from '../data/diseases.json';
import meta from '../data/meta.json';
import searchOverrides from '../data/search-overrides.json';
import { nonDefaultMortalitySources, timeMachineMapping } from '../src/components/ui/MethodologyPanel';
import MethodologyPanel from '../src/components/ui/MethodologyPanel';
import { fmt } from '../src/utils/helpers';
import { MAX_PAPERS, MAX_MORT } from '../src/utils/constants';
import {
  buildTimeMachineData, KNEE_PCT, KNEE_SHARE, BULK_EXP, MXY, MIN_RY, nRY,
} from '../src/utils/timeMachineData';
import { isNoGlobalEstimate, isRegistryFigure } from '../src/utils/mortalityLabel';
import { pubmedTermFor } from '../src/utils/pubmedTerms';
import { perParticle } from '../src/utils/lookState';

let mockState;
vi.mock('../src/store', () => ({
  default: (selector) => selector(mockState),
}));

function panelHtml(extra = {}, Panel = MethodologyPanel) {
  mockState = {
    methodologyOpen: true,
    setMethodologyOpen: () => {},
    diseases,
    displayEdges: [],
    loadLevel: 0,
    ...extra,
  };
  return renderToStaticMarkup(React.createElement(Panel));
}

describe('methodology "Reading the picture" block', () => {
  it('carries the three verbatim lines and the scale line', () => {
    const html = panelHtml();
    expect(html).toContain('Reading the picture');
    expect(html).toContain('Dashed ring: no global death estimate. A sphere with a dashed ring is dimmed.');
    expect(html).toContain('Solid ring with no sphere: no deaths attributed directly to this cause.');
    // The old line claimed no deaths for every ring with no sphere, dashed ones
    // included, which have no figure at all.
    expect(html).not.toContain('>Ring with no sphere:');
    expect(html).toContain('Red rim: the lowest tenth by papers per death, among diseases with a death figure.');
    expect(html).toContain(`rings against the most papers (about ${fmt(MAX_PAPERS)}), spheres in the Mortality view against the most deaths (about ${fmt(MAX_MORT)}). A sphere larger than its ring does not mean more deaths than papers.`);
  });

  it('states the mote and ember counts from the load level, and drops them at level 2', () => {
    expect(panelHtml({ loadLevel: 0 })).toContain('1 mote = 1,000 papers. 1 ember = 10,000 deaths a year, for the diseases with a global death figure.');
    const p = perParticle(1);
    const n = (v) => v.toLocaleString('en-US');
    expect(panelHtml({ loadLevel: 1 })).toContain(`1 mote = ${n(p.papers)} papers. 1 ember = ${n(p.deaths)} deaths a year`);
    expect(panelHtml({ loadLevel: 2 })).not.toContain('1 mote =');
  });

  it('states no mote or ember count on the phone tier, even in a wide window', async () => {
    vi.resetModules();
    vi.doMock('../src/utils/tiers', async (orig) => ({ ...(await orig()), TIER: 'LOW' }));
    try {
      const { default: LowPanel } = await import('../src/components/ui/MethodologyPanel');
      const html = panelHtml({ loadLevel: 0 }, LowPanel);
      expect(html).toContain('Reading the picture');
      expect(html).not.toContain('1 mote =');
      expect(html).not.toContain('1 ember =');
    } finally {
      vi.doUnmock('../src/utils/tiers');
      vi.resetModules();
    }
  });
});

describe('methodology non-default mortality source table', () => {
  const rows = nonDefaultMortalitySources(diseases, meta.mortalityDefaultSource);
  const ids = rows.map(d => d.id);

  it('returns exactly the diseases whose mortalitySource differs from meta.mortalityDefaultSource', () => {
    const expected = diseases
      .filter(d => d.mortalitySource !== meta.mortalityDefaultSource)
      .map(d => d.id)
      .sort();
    expect([...ids].sort()).toEqual(expected);
  });

  it('spot-checks the diseases known to carry a non-default source', () => {
    expect(ids).toContain('sepsis');
    expect(ids).toContain('covid-19');
    expect(ids).toContain('ebola');
  });

  it('excludes a disease known to use the default source', () => {
    expect(ids).not.toContain('dengue');
  });

  it('every row carries the fields the table renders', () => {
    for (const d of rows) {
      expect(d.label, d.id).toBeTruthy();
      expect(d.mortalitySource, d.id).toBeTruthy();
      // Year is optional: rows where no authority publishes an estimate
      // describe no reference year, and the table prints "none" for them.
      if (d.mortalityYear !== undefined) expect(typeof d.mortalityYear, d.id).toBe('number');
    }
  });

  it('the no-global-estimate count the panel states is derived from the data it shows', () => {
    // The panel computes this with the same predicate the sidebar tile uses, so
    // the sentence cannot claim a count the source column contradicts.
    // 44, not 46: the two rows whose figure is national registry data now say
    // that instead, and the panel counts them in their own bucket below.
    const derived = diseases.filter(d => isNoGlobalEstimate(d.mortalitySource)).length;
    expect(derived).toBe(44);
    expect(derived).toBeLessThan(diseases.length);
    // Every one of them is an exception row, never the shared default source.
    for (const d of diseases) {
      if (!isNoGlobalEstimate(d.mortalitySource)) continue;
      expect(d.mortalitySource, d.id).not.toBe(meta.mortalityDefaultSource);
      expect(ids, d.id).toContain(d.id);
    }
  });

  it('counts the registry rows in their own bucket, disjoint from the no-estimate rows', () => {
    // The panel's source paragraph subtracts every named bucket from the total
    // to size the "programme report, fact sheet or single modelling study"
    // remainder, so a row counted in two buckets, or in none, silently moves a
    // number the paragraph states. These two are registry counts: real figures,
    // not global estimates, and not rows with nothing published at all.
    const registry = diseases.filter(d => isRegistryFigure(d.mortalitySource));
    expect(registry.map(d => d.id).sort()).toEqual(['cystic-fibrosis', 'duchenne-muscular-dystrophy']);
    for (const d of registry) {
      expect(isNoGlobalEstimate(d.mortalitySource), d.id).toBe(false);
      expect(ids, d.id).toContain(d.id);
      expect(d.mortality, d.id).toBeGreaterThan(0);
    }
  });
});

// The sidebar's "View on PubMed" link must reproduce the totals the pipeline
// queried for, which means it has to resolve the same 11 overrides
// scripts/refresh_pubmed.py and scripts/backfill_yearly.py use — all three
// now load from the single data/search-overrides.json file.
describe('data/search-overrides.json', () => {
  it('holds exactly the 11 diseases the pipeline overrides', () => {
    const expected = [
      'plague', 'hpv', 'mrsa', 'nafld', 'als', 'copd',
      'adhd', 'ocd', 'ptsd', 'c-difficile', 'hiv-aids',
    ].sort();
    expect(Object.keys(searchOverrides).sort()).toEqual(expected);
  });

  it('every override id is a real disease in diseases.json', () => {
    const ids = new Set(diseases.map(d => d.id));
    for (const id of Object.keys(searchOverrides)) {
      expect(ids.has(id), id).toBe(true);
    }
  });
});

describe('pubmedTermFor (Sidebar link term)', () => {
  it('resolves an overridden id to its expanded clinical phrase', () => {
    expect(pubmedTermFor('copd', 'COPD')).toBe('chronic obstructive pulmonary disease');
  });

  it('resolves a non-overridden id to its plain label', () => {
    expect(pubmedTermFor('dengue', 'Dengue')).toBe('Dengue');
  });

  it('strips a parenthetical from the label when there is no override', () => {
    expect(pubmedTermFor('sleeping-sickness', 'Sleeping Sickness (African Trypanosomiasis)')).toBe('Sleeping Sickness');
  });

  it('every disease in diseases.json resolves to a non-empty term', () => {
    for (const d of diseases) {
      expect(pubmedTermFor(d.id, d.label), d.id).toBeTruthy();
    }
  });
});

// ─── Delta-list item 7: disclosure keeps pace with drama ─────────────────────
// The per-year curve is now shaped for legibility past the area-proportional
// convention the cumulative view follows, so it has to be described where every
// other mapping is described. This is the price of the extra drama.
describe('methodology "Time Machine size mapping" subsection', () => {
  const data = buildTimeMachineData(diseases);
  const map = timeMachineMapping(data);

  it('names the file the curve lives in', () => {
    expect(map.file).toBe('src/utils/timeMachineData.js');
    expect(map.text).toContain('src/utils/timeMachineData.js');
  });

  it('states the knee percentile, the knee count, the exponent, the share and the ceiling', () => {
    expect(map.kneePct).toBe(KNEE_PCT);
    expect(map.knee).toBe(data.knee);
    expect(map.sharePct).toBe(Math.round(KNEE_SHARE * 100));
    expect(map.exponent).toBe(BULK_EXP);
    expect(map.ceiling).toBe(MXY);
    expect(map.text).toContain(`${KNEE_PCT}th percentile`);
    expect(map.text).toContain(data.knee.toLocaleString('en-US'));
    expect(map.text).toContain(data.maxYearly.toLocaleString('en-US'));
    expect(map.text).toContain(`${Math.round(KNEE_SHARE * 100)} percent`);
    expect(map.text).toContain(BULK_EXP.toFixed(2));
    expect(map.text).toContain(`ceiling of ${MXY} units`);
  });

  // Round-5 gate, depth: the sub-knee sentence used to read "radius is
  // proportional to the count" where the mapping is affine. The floor is small
  // and it errs anti-drama, which is exactly why omitting it was the wrong kind
  // of shortcut for a panel whose whole job is to be checkable.
  it('discloses the visibility floor the sub-knee segment sits on', () => {
    expect(map.floor).toBe(MIN_RY);
    expect(map.text).toContain(`${MIN_RY} floor plus a term proportional to the count`);
    expect(map.text).not.toContain('radius is proportional to the count');
    // The disclosed floor is the one the curve actually uses at its bottom end.
    expect(nRY(0, data.maxYearly, data.knee)).toBeLessThan(MIN_RY);
    expect(nRY(1e-9, data.maxYearly, data.knee)).toBeGreaterThanOrEqual(MIN_RY - 1e-9);
  });

  it('reads every numeral from the built table rather than transcribing one', () => {
    // Feed it a different table and every figure in the sentence moves. A
    // transcribed numeral would survive this unchanged.
    const half = buildTimeMachineData(
      diseases.map(d => ({ ...d, yearlyPapers: d.yearlyPapers.map(v => Math.round(v / 3)) }))
    );
    const other = timeMachineMapping(half);
    expect(other.knee).not.toBe(map.knee);
    expect(other.maxYearly).not.toBe(map.maxYearly);
    expect(other.text).not.toBe(map.text);
    expect(other.text).toContain(half.knee.toLocaleString('en-US'));
    // The shape of the curve is a constant, not data: those do not move.
    expect(other.ceiling).toBe(map.ceiling);
    expect(other.exponent).toBe(map.exponent);
  });

  it('keeps the house copy rules', () => {
    expect(map.text).not.toContain('—'); // em dash
    expect(map.text).not.toContain('§'); // section sign
  });
});
