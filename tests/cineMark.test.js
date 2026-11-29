// The opening story (kind 'intro'): the thin ring drawn around its hero's
// sphere while the named fact is up (src/utils/cineMark.js), and the source
// rules of the component that draws it (src/components/cine/HeroMark.jsx).
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { MARK, MARK_COLOR, MARK_ALPHA, markRadius, markDrawn, markAlpha } from '../src/utils/cineMark';
import { CINE_COLOR, CINE_ALPHA, RING_GLOW, hexRgb, waveFrontAlpha, waveBand } from '../src/utils/cineMap';
import useStore from '../src/store';
import { filmHero } from '../src/utils/edgeStory';
import { introStops, edge2Timeline, edge2Data } from '../src/utils/edgeStory2';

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

describe('markDrawn under reduced motion', () => {
  it('draws the whole circle at any mark above 0: only the strength rises', () => {
    expect(markDrawn(0, true)).toBe(0);
    for (const m of [0.001, 0.05, 0.2, 0.5, 1]) expect(markDrawn(m, true)).toBe(1);
    expect(markDrawn(NaN, true)).toBe(0);
    // The strength still rises: the ring fades in whole.
    expect(markAlpha(0.05)).toBeLessThan(markAlpha(0.4));
  });
  it('the play data carries the reduced flag the engine plays with', () => {
    expect(edge2Data(diseases, stops, T, true).reduced).toBe(true);
    expect(edge2Data(diseases, stops, T, false).reduced).toBe(false);
    expect(edge2Data(diseases, stops, T).reduced).toBe(false);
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

// The opening's own timeline and data, built as tests/introStory.test.js does.
const diseases = useStore.getState().diseases;
const stops = introStops(diseases);
const { T } = edge2Timeline(diseases, stops, { intro: { hero: filmHero(diseases), touch: false } });
const data = edge2Data(diseases, stops, T);

describe('colour', () => {
  // What can lie under the mark on one pixel while it is drawn: the route
  // line and, we assume, one settled orbit ring (rings are thin and spaced,
  // so two never share a pixel with the mark). The wave's front line and its
  // band, and an orbit ring still flashing, are shown below to be gone by
  // then, so they are not in the sum.
  it('added to the route line and one settled orbit ring stays at 0.95 or under in every channel', () => {
    const ring = hexRgb(MARK_COLOR);
    const route = hexRgb(CINE_COLOR.route);
    const rest = hexRgb(CINE_COLOR.ringRest);
    const flash = hexRgb(CINE_COLOR.ringFlash);
    const g = RING_GLOW.rest; // a settled ring's glow, as OrbitRings colours it
    let worst = 0;
    for (let k = 0; k < 3; k++) {
      const settled = rest[k] * CINE_ALPHA.ringRest + (flash[k] * CINE_ALPHA.ringFlash - rest[k] * CINE_ALPHA.ringRest) * g;
      const sum = ring[k] * MARK_ALPHA + route[k] * CINE_ALPHA.route + settled;
      expect(sum).toBeLessThanOrEqual(0.95);
      worst = Math.max(worst, sum);
    }
    expect(worst).toBeGreaterThan(0.9); // the budget is used, not wasted
    expect(MARK_ALPHA).toBeGreaterThan(0.2);
  });

  it('meets no wave front or band: the hero caption starts after the size wave ends, and both draw nothing at wave 1', () => {
    expect(T.hero1).toBeGreaterThan(T.hero0);
    expect(T.hero0).toBeGreaterThanOrEqual(T.morph1);
    expect(waveFrontAlpha(1)).toBe(0);
    expect(waveBand(1).alpha).toBe(0);
  });

  it('meets no orbit ring still flashing: the last ring settles before the hero caption starts', () => {
    // A ring flashes from the moment the counter crosses it (data.ringTimes)
    // for RING_GLOW.settle seconds, then holds its settled glow.
    expect(data.ringTimes.length).toBeGreaterThan(0);
    let last = -Infinity;
    for (const t of data.ringTimes) if (t > last) last = t;
    expect(last + RING_GLOW.settle).toBeLessThan(T.hero0);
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

  it('draws the whole circle under reduced motion, read from the play data', () => {
    expect(frameBody(code)).toMatch(/markDrawn\(c\.mark, !!\(sceneRefs\.cineData && sceneRefs\.cineData\.reduced\)\)/);
    expect(code).not.toMatch(/matchMedia/);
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
    expect(body).not.toMatch(/\.(map|filter|slice|concat)\(/);
  });
});
