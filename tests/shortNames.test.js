// Which shown names are bare abbreviations (src/content/shortNames.js). The
// expectations are the rule itself, run over every disease in the data, and
// a few names made up for the test; no list of today's diseases is typed in.
import { describe, it, expect } from 'vitest';
import diseases from '../data/diseases.json';
import { isShortName } from '../src/content/shortNames';
import { plainName, glossOf } from '../src/content/plainWords';

const mk = (label) => ({ id: `test-${label}`, label, category: 'test' });

describe('isShortName', () => {
  it('marks letters a reader cannot say as a word, and an initial with a full stop', () => {
    for (const n of ['ALS', 'COPD', 'NAFLD', 'MRSA', 'PTSD', 'OCD', 'ADHD', 'HPV', 'C. difficile', 'E. coli']) {
      expect(isShortName(mk(n))).toBe(true);
    }
  });

  it('leaves names that read as words, or that are mostly lower case', () => {
    for (const n of ['COVID-19', 'HIV/AIDS', 'Heart Disease', 'Type 1 Diabetes', 'Fragile X Syndrome', 'Hepatitis B', 'Dengue', '']) {
      expect(isShortName(mk(n))).toBe(false);
    }
    expect(isShortName(null)).toBe(false);
  });

  it('over all the diseases: every name it marks is an abbreviation with its own plain description, and every name it leaves has a lower-case word or a spoken word', () => {
    const marked = [];
    for (const d of diseases) {
      const name = plainName(d);
      if (isShortName(d)) {
        marked.push(name);
        // Mostly capitals, or an initial with a full stop.
        const letters = name.replace(/[^A-Za-z]/g, '');
        const caps = letters.replace(/[^A-Z]/g, '').length;
        expect(caps * 3 >= letters.length * 2 || /^[A-Z]\.\s/.test(name)).toBe(true);
        // Its description is its own, not the category's fallback words.
        expect(glossOf(d).length).toBeGreaterThan(0);
        expect(glossOf(d)).not.toBe(glossOf({ ...d, id: '__none__' }));
      } else {
        const words = name.split(/[^A-Za-z]+/).filter(Boolean);
        const lower = words.some((w) => /[a-z]/.test(w) && w.length >= 3);
        const spoken = words.some((w) => w.length >= 3 && (w.match(/[AEIOUaeiou]/g) || []).length >= 2);
        expect(lower || spoken).toBe(true);
      }
    }
    // For a person to read: the names it marks today.
    console.log(`isShortName marks ${marked.length} of ${diseases.length}: ${marked.join(', ')}`);
    expect(marked.length).toBeGreaterThan(0);
  });
});
