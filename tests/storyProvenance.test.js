import { describe, it, expect } from 'vitest';
import diseases from '../data/diseases.json';
import { storyProvenance } from '../src/utils/storyProvenance';
import { isNoGlobalEstimate, mortalitySourceLabel } from '../src/utils/mortalityLabel';
import { sourceName } from '../src/content/plainWords';

const byId = Object.fromEntries(diseases.map((d) => [d.id, d]));

describe('storyProvenance (the story caption micro-line)', () => {
  it('names PubMed for a papers figure', () => {
    expect(storyProvenance('papers', byId['breast-cancer'])).toBe('PubMed, refreshed weekly');
  });
  // The rule, restated: the source's plain name (plainWords.sourceName); where
  // that name is a citation ("... et al.") or says no figure is published,
  // the short label spelled out the same way.
  const want = (d) => {
    const name = sourceName(d.mortalitySource);
    return name.startsWith('No ') || /\bet al\b/.test(name)
      ? sourceName(mortalitySourceLabel(d.mortalitySource, d.mortalityYear))
      : name;
  };
  it('names the mortality source in full words for a deaths figure', () => {
    for (const d of diseases.filter((r) => !isNoGlobalEstimate(r.mortalitySource))) {
      const s = storyProvenance('deaths', d);
      expect(s, d.id).toBe(want(d));
      expect(s, d.id).not.toMatch(/\b(GHE|GBD|GLOBOCAN|WMR|GTB|IHME)\b/);
      expect(s, d.id).not.toMatch(/\bet al\b/);
    }
    expect(storyProvenance('deaths', byId['sepsis'])).toMatch(/Global Burden of Disease study \d{4}/);
  });
  it('joins both with a middle dot for a ratio', () => {
    const s = storyProvenance('ratio', byId['malaria']);
    expect(s).toBe(`PubMed, refreshed weekly · ${want(byId['malaria'])}`);
    expect(s).not.toMatch(/\bWMR\b/);
  });
  it('never invents a mortality source for a no-estimate row', () => {
    const noEst = diseases.find((d) => isNoGlobalEstimate(d.mortalitySource));
    expect(noEst).toBeTruthy();
    expect(storyProvenance('deaths', noEst)).toBe('');
    expect(storyProvenance('ratio', noEst)).toBe('PubMed, refreshed weekly');
  });
  it('is empty for a moral line', () => {
    expect(storyProvenance('none', byId['sepsis'])).toBe('');
  });
  it('carries no em dash for any disease and kind', () => {
    for (const d of diseases) for (const k of ['papers', 'deaths', 'ratio'])
      expect(storyProvenance(k, d)).not.toContain('—');
  });
});
