import { describe, it, expect } from 'vitest';
import indexHtml from '../index.html?raw';
import card from '../src/components/ui/CompareCards.jsx?raw';
import panel from '../src/components/ui/Sidebar.jsx?raw';
import hover from '../src/components/ui/Tooltip.jsx?raw';
import { SANS, MONO } from '../src/utils/type';

// The card beside a selected disease, the side panel and the box that follows
// the pointer share two typefaces: words in IBM Plex Sans, figures in IBM
// Plex Mono.
const files = { 'CompareCards.jsx': card, 'Sidebar.jsx': panel, 'Tooltip.jsx': hover };

describe('the two typefaces', () => {
  it('name IBM Plex Sans and IBM Plex Mono, each with a fallback', () => {
    expect(SANS).toMatch(/^'IBM Plex Sans', .+sans-serif$/);
    expect(MONO).toBe("'IBM Plex Mono', monospace");
  });

  it('index.html asks for IBM Plex Sans at 400 and 600, in both of its links', () => {
    const asked = [...indexHtml.matchAll(/family=IBM\+Plex\+Sans:wght@([\d;]+)/g)].map((m) => m[1]);
    expect(asked).toEqual(['400;600', '400;600']);
  });

  for (const [name, src] of Object.entries(files)) {
    it(`${name} takes its fonts from utils/type.js and names none itself`, () => {
      expect(src).toMatch(/import \{ SANS, MONO \} from '\.\.\/\.\.\/utils\/type';/);
      // A font family written out in the file would open with a quote.
      expect(src).not.toMatch(/['"]IBM Plex/);
    });
    // A weight the page did not ask for is drawn with the nearer of 400 and
    // 600, so 500 would show as 400 without any error.
    it(`${name} sets no weight but 400 and 600`, () => {
      const weights = [...src.matchAll(/fontWeight:\s*([^,}\s]+)/g)].map((m) => m[1]);
      expect(weights.length).toBeGreaterThan(0);
      for (const w of weights) expect(['400', '600'], `${name}: fontWeight ${w}`).toContain(w);
    });
  }
});
