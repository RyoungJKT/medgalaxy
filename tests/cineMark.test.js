// The opening story (kind 'intro'): the thin ring drawn around its hero's
// sphere while the named fact is up (src/utils/cineMark.js), and the source
// rules of the component that draws it (src/components/cine/HeroMark.jsx).
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { MARK, MARK_COLOR, MARK_ALPHA, markRadius, markDrawn, markAlpha } from '../src/utils/cineMark';
import { CINE_COLOR, CINE_ALPHA, hexRgb } from '../src/utils/cineMap';

const MS = Array.from({ length: 101 }, (_, k) => k / 100);

describe('markDrawn', () => {
  it('is 0 at 0, 1 at 1 and never falls as mark rises', () => {
    expect(markDrawn(0)).toBe(0);
    expect(markDrawn(1)).toBe(1);
    let prev = -1;
    for (const m of MS) {
      const d = markDrawn(m);
      expect(d).toBeGreaterThanOrEqual(prev);
      expect(d).toBeGreaterThanOrEqual(0);
      expect(d).toBeLessThanOrEqual(1);
      prev = d;
    }
    expect(markDrawn(0.5)).toBeGreaterThan(0);
    expect(markDrawn(-1)).toBe(0);
    expect(markDrawn(NaN)).toBe(0);
    expect(markDrawn(3)).toBe(1);
  });
});

describe('markAlpha', () => {
  it('is 0 at 0, its peak MARK_ALPHA at 1, and never above it', () => {
    expect(markAlpha(0)).toBe(0);
    expect(markAlpha(1)).toBeCloseTo(MARK_ALPHA, 12);
    let prev = -1;
    for (const m of MS) {
      const a = markAlpha(m);
      expect(a).toBeGreaterThanOrEqual(prev);
      expect(a).toBeLessThanOrEqual(MARK_ALPHA);
      prev = a;
    }
    expect(markAlpha(NaN)).toBe(0);
    expect(markAlpha(4)).toBeCloseTo(MARK_ALPHA, 12);
  });
});

describe('markRadius', () => {
  it('is the sphere radius times 1.6, never under the floor, and grows with the sphere', () => {
    expect(MARK.SCALE).toBe(1.6);
    expect(MARK.FLOOR).toBeGreaterThan(0);
    expect(markRadius(55)).toBeCloseTo(88, 9);
    expect(markRadius(0)).toBe(MARK.FLOOR);
    expect(markRadius(0.3)).toBe(MARK.FLOOR);
    let prev = 0;
    for (let r = 0; r <= 60; r += 0.5) {
      const R = markRadius(r);
      expect(R).toBeGreaterThanOrEqual(MARK.FLOOR);
      expect(R).toBeGreaterThanOrEqual(r * 1.6 - 1e-9);
      expect(R).toBeGreaterThanOrEqual(prev);
      prev = R;
    }
    expect(markRadius(50)).toBeGreaterThan(markRadius(20));
    expect(markRadius(NaN)).toBe(MARK.FLOOR);
  });
});

describe('colour', () => {
  it('added to the route line and a resting orbit ring stays under the bloom threshold in every channel', () => {
    const ring = hexRgb(MARK_COLOR);
    const route = hexRgb(CINE_COLOR.route);
    const rest = hexRgb(CINE_COLOR.ringRest);
    for (let k = 0; k < 3; k++) {
      const sum = ring[k] * MARK_ALPHA + route[k] * CINE_ALPHA.route + rest[k] * CINE_ALPHA.ringRest;
      expect(sum).toBeLessThan(1);
    }
    expect(MARK_ALPHA).toBeGreaterThan(0.2);
  });
});

describe('HeroMark.jsx source', () => {
  const src = readFileSync(new URL('../src/components/cine/HeroMark.jsx', import.meta.url), 'utf8');
  const code = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');

  // The body of the useFrame callback, by brace matching.
  function frameBody(text) {
    const at = text.indexOf('useFrame(');
    expect(at).toBeGreaterThan(-1);
    const open = text.indexOf('{', at);
    let depth = 0;
    for (let i = open; i < text.length; i++) {
      if (text[i] === '{') depth++;
      else if (text[i] === '}') { depth--; if (depth === 0) return text.slice(open + 1, i); }
    }
    throw new Error('unbalanced useFrame');
  }

  it('reads sceneRefs.cine, keeps no useState and is never culled', () => {
    expect(code).toMatch(/sceneRefs\.cine\b/);
    expect(code).toMatch(/\.markI\b/);
    expect(code).toMatch(/\.mark\b/);
    expect(code).not.toMatch(/useState/);
    expect(code).toMatch(/frustumCulled=\{false\}/);
    expect(code).toMatch(/name="cine-hero-mark"/);
  });

  it('allocates nothing in the frame callback', () => {
    const body = frameBody(code);
    expect(body).not.toMatch(/\bnew\s/);
    // No array literal (an opening bracket not following a name, ] or ) is a literal).
    expect(body).not.toMatch(/(^|[=(,:?&|!+\-*/%<>{};\s])\[/m);
    // No object literal: a brace after =, (, ',', ':', return or ? starts one.
    expect(body).not.toMatch(/(=|\(|,|:|\?|return)\s*\{/);
    expect(body).not.toMatch(/=>/);
    expect(body).not.toMatch(/\bfunction\b/);
  });
});
