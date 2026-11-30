import { describe, it, expect } from 'vitest';
import diseases from '../data/diseases.json';
import { CATS } from '../src/utils/constants';
import { ringGroup, GROUP } from '../src/utils/lookState';
import {
  PLAIN, CATEGORY_WORDS, glossOf, plainName, plainSource, sourceName,
  NO_PUBLISHED_COUNT, NONE_COUNTED,
} from '../src/content/plainWords';

// Clinical words a general reader may not know. A gloss never uses them.
const BANNED = [
  'necrotizing', 'subcutaneous', 'granuloma', 'lysosomal', 'trisomy',
  'dystrophin', 'methicillin', 'etiology', 'idiopathic', 'pathogen',
  'serotype', 'hemorrhagic', 'endemic', 'zoonotic', 'febrile', 'comorbid',
  'autosomal', 'chronic', 'acute', 'inflammation', 'inflammatory', 'lesion',
  'neurodegenerative', 'malignant', 'malignancy', 'protozoan', 'parasitic',
  'helminth', 'bacterium', 'bacterial', 'viral', 'dysfunction', 'mutation',
  'enzyme', 'cardiac', 'pulmonary', 'renal', 'hepatic',
  'vector', 'transmitted', 'congenital', 'gastrointestinal', 'neuron',
  'myelin', 'immunodeficiency', 'tumour', 'tumor',
];

const ids = diseases.map((d) => d.id);

describe('PLAIN covers the data exactly', () => {
  it('has an entry for every disease', () => {
    const missing = ids.filter((id) => !PLAIN[id]);
    expect(missing).toEqual([]);
  });
  it('has no id the data lacks', () => {
    const extra = Object.keys(PLAIN).filter((id) => !ids.includes(id));
    expect(extra).toEqual([]);
  });
});

describe('every gloss reads on one short line', () => {
  for (const d of diseases) {
    const p = PLAIN[d.id];
    if (!p) continue;
    it(`${d.id}: ${p.gloss}`, () => {
      const g = p.gloss;
      expect(typeof g).toBe('string');
      expect(g.length).toBeGreaterThanOrEqual(12);
      expect(g.length).toBeLessThanOrEqual(48);
      expect(g.endsWith('.')).toBe(false);
      expect(g).not.toMatch(/[—–§()]/);
      expect(g).toBe(g.trim());
      expect(g.trim().toLowerCase()).not.toBe('syndrome');
      const lower = g.toLowerCase();
      for (const w of BANNED) expect(lower, `banned word "${w}"`).not.toMatch(new RegExp(`\\b${w}`));
      expect(lower).not.toContain(d.label.toLowerCase());
      if (p.name) expect(lower).not.toContain(p.name.toLowerCase());
      // Starts lower case unless it starts with a proper noun (a capital
      // followed by a lower-case letter, never an all-caps abbreviation).
      if (/^[A-Z]/.test(g)) expect(g).toMatch(/^[A-Z][a-z]/);
    });
  }
});

describe('plain names', () => {
  it('a name, where set, is short and has no parenthesis or slash', () => {
    for (const [id, p] of Object.entries(PLAIN)) {
      if (p.name === undefined) continue;
      expect(p.name, id).not.toMatch(/[()/]/);
      expect(p.name.length, id).toBeGreaterThan(1);
    }
  });
  it('labels with a parenthesis all get a plain name', () => {
    for (const d of diseases) {
      if (/[()]/.test(d.label)) expect(PLAIN[d.id]?.name, d.id).toBeTruthy();
    }
  });
  it('plainName returns the label when no name is set', () => {
    const d = diseases.find((x) => PLAIN[x.id] && !PLAIN[x.id].name);
    expect(plainName(d)).toBe(d.label);
    expect(plainName({ id: 'not-a-disease', label: 'Made Up' })).toBe('Made Up');
  });
  it('plainName returns the name when set', () => {
    const d = diseases.find((x) => PLAIN[x.id]?.name);
    expect(plainName(d)).toBe(PLAIN[d.id].name);
  });
});

describe('CATEGORY_WORDS and the fallback', () => {
  it('has one phrase per category, each with its article', () => {
    expect(Object.keys(CATEGORY_WORDS).sort()).toEqual([...CATS].sort());
    for (const [c, w] of Object.entries(CATEGORY_WORDS)) {
      expect(w, c).toMatch(/^(a [^aeiou]|an [aeiou])/);
    }
  });
  it('glossOf returns the gloss for a known id', () => {
    const d = diseases[0];
    expect(glossOf(d)).toBe(PLAIN[d.id].gloss);
  });
  it('glossOf falls back to the category phrase for an unknown id', () => {
    for (const c of CATS) {
      expect(glossOf({ id: 'not-a-disease', category: c })).toBe(CATEGORY_WORDS[c]);
    }
  });
  it('glossOf falls back to "a disease" for an unknown category', () => {
    expect(glossOf({ id: 'x', category: 'nope' })).toBe('a disease');
  });
});

describe('sourceName', () => {
  const cases = [
    ['IHME GBD 2021 (cardiomyopathy)', 'Global Burden of Disease study 2021'],
    ['WHO Global Health Estimates 2021 (kidney diseases)', 'WHO Global Health Estimates 2021'],
    ['IARC GLOBOCAN 2022', 'Global Cancer Observatory 2022'],
    ['Rudd et al., Lancet 2020 (GBD 2017), WHO-cited; sepsis-associated deaths overlap underlying causes', 'Rudd et al., Lancet 2020'],
    ['IHME Global Burden of Disease 2021', 'Global Burden of Disease study 2021'],
    ['Paget et al. 2019, J Glob Health (GLaMOR study)', 'Paget et al. 2019, Journal of Global Health'],
    ['Ali et al. 2015, PLOS NTD', 'Ali et al. 2015, PLOS Neglected Tropical Diseases'],
    ['WHO plague fact sheet: 3,248 cases', 'WHO plague fact sheet'],
    ['UNAIDS Global AIDS Update 2025.', 'UNAIDS Global AIDS Update 2025'],
    ['CDC, US mean 2014-2023; no global estimate exists', 'CDC, US mean 2014-2023'],
    ['Lopman et al., PLOS Medicine 2016 modeling, WHO-cited', 'Lopman et al., PLOS Medicine 2016 modeling'],
    ['GBD/Troeger et al. 2018, WHO-cited (under-5 deaths)', 'Global Burden of Disease study/Troeger et al. 2018'],
    ['Smith et al. 2020, WHO-cited, Lancet', 'Smith et al. 2020, Lancet'],
    ['WHO-cited estimate', 'WHO-cited estimate'],
    ['No citable global figure; national registry data only', 'No citable global figure'],
    ['', ''],
    [undefined, ''],
    [null, ''],
  ];
  for (const [raw, want] of cases) {
    it(`${JSON.stringify(raw)} gives ${JSON.stringify(want)}`, () => {
      expect(sourceName(raw)).toBe(want);
    });
  }
  it('cuts a long name at the last comma that leaves 64 characters or fewer', () => {
    const raw = 'IHME GBD 2021, total sickle cell mortality burden, more words here';
    expect(sourceName(raw)).toBe('Global Burden of Disease study 2021');
  });
  it('leaves a long name with no usable comma as it is', () => {
    const raw = 'A'.repeat(70);
    expect(sourceName(raw)).toBe(raw);
  });
  it('never empties a non-empty input', () => {
    expect(sourceName('(only a note)')).toBe('(only a note)');
    expect(sourceName(': x')).toBe(': x');
  });
});

describe('plainSource', () => {
  it('names the source only for a worldwide figure', () => {
    for (const d of diseases) {
      const name = sourceName(d.mortalitySource);
      let want = 'No worldwide death count.';
      if (ringGroup(d) === GROUP.ZERO_DEATHS) want = 'Deaths: none counted under this disease worldwide.';
      if (ringGroup(d) === GROUP.GLOBAL) {
        want = name.startsWith('No ')
          ? 'Deaths: an estimate. No worldwide count is published.'
          : 'Deaths: ' + name;
      }
      expect(plainSource(d), d.id).toBe(want);
    }
  });
  it('a worldwide estimate of zero deaths is told as none counted, never as no count', () => {
    expect(NONE_COUNTED).toBe('Deaths: none counted under this disease worldwide.');
    expect(NO_PUBLISHED_COUNT).toBe('Deaths: an estimate. No worldwide count is published.');
    const zero = diseases.filter((d) => ringGroup(d) === GROUP.ZERO_DEATHS);
    expect(zero.length).toBeGreaterThan(0);
    for (const d of zero) expect(plainSource(d), d.id).toBe(NONE_COUNTED);
    // The two rows with no figure keep "no worldwide death count".
    for (const d of diseases.filter((r) => ringGroup(r) === GROUP.NO_FIGURE || ringGroup(r) === GROUP.NOT_GLOBAL)) {
      expect(plainSource(d), d.id).toBe('No worldwide death count.');
    }
    // A synthetic zero row, by the group rule (a source that is an estimate).
    expect(plainSource({ mortality: 0, mortalitySource: 'WHO Global Health Estimates 2021' })).toBe(NONE_COUNTED);
    expect(plainSource({ mortality: 0, mortalitySource: 'No global estimate; national registries only' })).toBe('No worldwide death count.');
  });
  it('says "an estimate" for a worldwide row whose source says none is published', () => {
    const NO_COUNT = 'Deaths: an estimate. No worldwide count is published.';
    expect(plainSource({
      mortality: 500, mortalitySource: 'No citable global figure; national registry data only',
    })).toBe(NO_COUNT);
    // Case-sensitive, as the data writes it: a source that merely starts
    // with the letters "No" is named as usual.
    expect(plainSource({ mortality: 500, mortalitySource: 'Norwegian registry 2020' }))
      .toBe('Deaths: Norwegian registry 2020');
    for (const d of diseases.filter((r) => ringGroup(r) === GROUP.GLOBAL)) {
      const caught = sourceName(d.mortalitySource).startsWith('No ');
      if (caught) expect(plainSource(d), d.id).toBe(NO_COUNT);
      else expect(plainSource(d).startsWith('Deaths: No '), d.id).toBe(false);
    }
  });
  it('prints a short source in plain words for every worldwide row', () => {
    for (const d of diseases.filter((r) => ringGroup(r) === GROUP.GLOBAL)) {
      const s = plainSource(d);
      expect(s.startsWith('Deaths: '), d.id).toBe(true);
      const rest = s.slice('Deaths: '.length);
      expect(rest, d.id).not.toMatch(/[(;:]/);
      expect(rest, d.id).not.toMatch(/IHME|GLOBOCAN|\bGBD\b|WHO-cited/);
      expect(s, d.id).not.toMatch(/—/);
      // At most 72 characters, unless the cut rule had no comma to cut at
      // (such rows are listed in the task report).
      if (s.length > 72) expect(rest.slice(0, 65), `${d.id}: ${s}`).not.toContain(',');
    }
  });
  it('every row with a worldwide figure has a source to name', () => {
    const global = diseases.filter((d) => ringGroup(d) === GROUP.GLOBAL);
    expect(global.length).toBeGreaterThan(0);
    for (const d of global) {
      expect(typeof d.mortalitySource, d.id).toBe('string');
      expect(d.mortalitySource.trim().length, d.id).toBeGreaterThan(0);
      expect(plainSource(d), d.id).not.toMatch(/undefined|null/);
    }
  });
});

describe('the reading copy in docs/content/plain-words.md', () => {
  const doc = Object.values(import.meta.glob('../docs/content/plain-words.md', {
    query: '?raw', import: 'default', eager: true,
  }))[0];
  it('exists and says how it is regenerated', () => {
    expect(typeof doc).toBe('string');
    expect(doc).toContain('npx vite-node tools/plain-words-doc.mjs');
  });
  it('carries every gloss and plain name in PLAIN', () => {
    for (const [id, p] of Object.entries(PLAIN)) {
      expect(doc, id).toContain(`| ${p.gloss} |`);
      if (p.name) expect(doc, id).toContain(`| ${p.name} |`);
    }
  });
});
