// The links of a selected disease stay sharp while the depth of field blurs
// what is out of focus: the rules (src/utils/sharpLinks.js) and how
// EdgeNetwork.jsx, the link shader and PostFX.jsx use them.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { sharpShare, sharpWanted, worldPerPx, sharpHalfWidth, SHARP_FULL, MIN_PX, VIGNETTE } from '../src/utils/sharpLinks';

const read = (p) => readFileSync(new URL(`../src/${p}`, import.meta.url), 'utf8');

describe('sharpShare: how much of the links the sharp copy draws', () => {
  it('is 0 with no blur and 1 from SHARP_FULL up', () => {
    expect(sharpShare(0)).toBe(0);
    expect(sharpShare(SHARP_FULL)).toBe(1);
    expect(sharpShare(2)).toBe(1);
    expect(sharpShare(3)).toBe(1);
  });

  it('eases between, never outside 0..1, never going back', () => {
    let prev = 0;
    for (let b = 0; b <= SHARP_FULL + 0.2; b += 0.01) {
      const v = sharpShare(b);
      expect(v).toBeGreaterThanOrEqual(prev);
      expect(v).toBeLessThanOrEqual(1);
      prev = v;
    }
    expect(sharpShare(SHARP_FULL / 2)).toBeCloseTo(0.5, 6);
  });

  it('takes a bad or negative value as no blur', () => {
    for (const b of [undefined, null, NaN, -1, Infinity]) expect(sharpShare(b)).toBe(b === Infinity ? 0 : 0);
  });

  it('hands over while the blur is still slight: SHARP_FULL is a quarter of the weakest full blur or less', () => {
    expect(SHARP_FULL).toBeLessThanOrEqual(2 / 4);
  });
});

describe('sharpWanted: when the links are drawn as sharp lines', () => {
  const home = { selectedNode: null, storyActive: null, spotlightActive: false };
  it('one disease selected, no story, no Spotlight', () => {
    expect(sharpWanted({ ...home, selectedNode: { index: 3 } })).toBe(true);
  });
  it('not at home, in a story or in the Spotlight', () => {
    expect(sharpWanted(home)).toBe(false);
    expect(sharpWanted({ ...home, selectedNode: { index: 3 }, storyActive: 'killers' })).toBe(false);
    expect(sharpWanted({ ...home, selectedNode: { index: 3 }, spotlightActive: true })).toBe(false);
    expect(sharpWanted(null)).toBe(false);
  });
});

describe('the least width of a sharp link', () => {
  it('worldPerPx: one CSS px at distance 1, from the field of view and the viewport height', () => {
    // 60 degrees in 900 px: 2 tan(30 deg) / 900.
    expect(worldPerPx(60, 900)).toBeCloseTo((2 * Math.tan(Math.PI / 6)) / 900, 12);
    expect(Number.isFinite(worldPerPx(60, 0))).toBe(true);
  });

  it('a ribbon thinner than MIN_PX on screen is widened to it; a wider one is left alone', () => {
    const perPx = worldPerPx(60, 900);
    // Far away: 0.05 world units is under a pixel; the half width becomes half of MIN_PX there.
    const far = sharpHalfWidth(0.05, 600, perPx);
    expect(far).toBeCloseTo(0.5 * MIN_PX * 600 * perPx, 12);
    expect((2 * far) / (600 * perPx)).toBeCloseTo(MIN_PX, 9);
    // Close up the ribbon's own width is already wider.
    expect(sharpHalfWidth(0.25, 20, perPx)).toBe(0.25);
  });

  it('MIN_PX is a thin line, not a band', () => {
    expect(MIN_PX).toBeGreaterThanOrEqual(1);
    expect(MIN_PX).toBeLessThanOrEqual(2);
  });
});

describe('how the page uses them', () => {
  const edge = read('components/EdgeNetwork.jsx');
  const frag = read('shaders/edge.frag.glsl');
  const postfx = read('components/PostFX.jsx');

  it('the sharp copy is drawn after the effects, never on a phone, and only while it has a share', () => {
    expect(edge).toMatch(/const SHARP_PRIORITY = 2;/);
    expect(edge).toMatch(/\{TIER !== 'LOW' && <SharpLinks geo=\{geo\} mat=\{sharpMat\} \/>\}/);
    expect(edge).toMatch(/if \(!\(mat\.uniforms\.uMix\.value > 0\) \|\| !depth\) return;/);
    // The composer renders at priority 1 (PostFX.jsx says so).
    expect(postfx).toContain('EffectComposer renderPriority 1');
  });

  it('the two copies always share the links: the shares add to 1 while the links are live', () => {
    expect(edge).toMatch(/mat\.uniforms\.uMix\.value = 1 - share;/);
    expect(edge).toMatch(/sharpMat\.uniforms\.uMix\.value = live \? share : 0;/);
    expect(edge).toMatch(/const share = TIER === 'LOW' \? 0 : /);
  });

  it('the sharp copy stays behind the spheres: it tests the scene depth by hand and writes none', () => {
    expect(frag).toMatch(/#ifdef SHARP[\s\S]*if \(gl_FragCoord\.z > texture2D\(uDepth, suv\)\.r\) discard;/);
    expect(edge).toMatch(/defines: \{ SHARP: '' \}/);
    expect(edge).toMatch(/premultipliedAlpha: true,\s*depthTest: false,\s*depthWrite: false,/);
  });

  it('both copies multiply their alpha by their share', () => {
    expect(frag).toMatch(/alpha = clamp\(alpha, 0\.0, 0\.9\) \* uMix;/);
  });

  it('the vignette the sharp copy applies is the one the effects chain uses', () => {
    expect(VIGNETTE).toEqual({ offset: 0.28, darkness: 0.62 });
    expect(postfx).toMatch(/<Vignette eskil=\{false\} offset=\{VIGNETTE\.offset\} darkness=\{VIGNETTE\.darkness\} \/>/);
    expect(edge).toMatch(/uVig: \{ value: new THREE\.Vector2\(VIGNETTE\.offset, VIGNETTE\.darkness\) \}/);
    expect(frag).toContain('smoothstep(0.8, uVig.x * 0.799, vd * (uVig.y + uVig.x))');
  });

  it('the ribbons face the camera only while the sharp lines are wanted', () => {
    expect(edge).toMatch(/const facing = sharpWanted\(store\);/);
    expect(edge).toMatch(/if \(facing\) \{[\s\S]*halfW = sharpHalfWidth\(halfW, dist, perPx\);/);
  });
});
