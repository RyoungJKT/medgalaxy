import { describe, it, expect } from 'vitest';
import diseases from '../data/diseases.json';
import { CATS } from '../src/utils/constants';
import { ringGroup, GROUP } from '../src/utils/lookState';
import {
  PLAIN, CATEGORY_WORDS, glossOf, plainName, plainSource,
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

describe('plainSource', () => {
  it('names the source only for a worldwide figure', () => {
    for (const d of diseases) {
      const want = ringGroup(d) === GROUP.GLOBAL
        ? 'Deaths: ' + d.mortalitySource
        : 'No worldwide death count.';
      expect(plainSource(d), d.id).toBe(want);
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
