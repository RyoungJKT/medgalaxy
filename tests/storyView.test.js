import { describe, it, expect } from 'vitest';
import { storyViewFor } from '../src/utils/storyView';

describe('storyViewFor', () => {
  const previous = [null, 'papers', 'deaths'];
  for (const prev of previous) {
    it(`papers -> papers (previous ${prev})`, () => expect(storyViewFor('papers', prev)).toBe('papers'));
    it(`deaths -> deaths (previous ${prev})`, () => expect(storyViewFor('deaths', prev)).toBe('deaths'));
    it(`ratio -> deaths (previous ${prev})`, () => expect(storyViewFor('ratio', prev)).toBe('deaths'));
    it(`none keeps the previous (previous ${prev})`, () => expect(storyViewFor('none', prev)).toBe(prev));
    it(`an unknown kind keeps the previous (previous ${prev})`, () => expect(storyViewFor('x', prev)).toBe(prev));
  }
});
