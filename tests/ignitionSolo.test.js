import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { igniteColor, HERO_W, HERO_REST } from '../src/utils/igniteColor';

// IGNITION_SHADER_DIR points the shader checks at a scratch copy (used to show
// each check failing on a mutated shader); unset, they read the real sources.
const SHADER_DIR = process.env.IGNITION_SHADER_DIR || resolve(__dirname, '../src/shaders');
const src = (f) => readFileSync(resolve(SHADER_DIR, f), 'utf8');
const SHADERS = ['plasma.frag.glsl', 'pulse.frag.glsl'];
// Comments removed so a rule stated in prose cannot pass for code.
const code = (s) => s.replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');

describe('only the hero takes the ignition (shaders)', () => {
  for (const f of SHADERS) {
    describe(f, () => {
      const c = code(src(f));

      it('declares the heroPulse uniform', () => {
        expect(c).toMatch(/uniform\s+float\s+heroPulse\s*;/);
      });

      it('derives a hero mask from the ignite weight at 0.999', () => {
        expect(c).toMatch(/float\s+heroMask\s*=\s*step\(\s*0\.999\s*,\s*vIgnite\s*\)\s*;/);
      });

      it('the ignition amount is the mask times the clamped ignite, as a product', () => {
        expect(c).toMatch(/float\s+ig\s*=\s*heroMask\s*\*\s*clamp\(\s*igniteAmount\s*,\s*0\.0\s*,\s*1\.0\s*\)\s*;/);
      });

      it('reads the ignite weight exactly once (no second vIgnite term elsewhere)', () => {
        // The varying declaration is not a use; every other line is.
        const uses = c.split('\n').filter((l) => !/^\s*varying\b/.test(l)).join('\n').match(/\bvIgnite\b/g) || [];
        expect(uses.length).toBe(1);
      });

      it('no longer reads igniteContrast or caps the field under bloom', () => {
        expect(c).not.toMatch(/igniteContrast/);
        expect(c).not.toMatch(/underBloom/);
      });

      it('brightens the ignited hero by 1 + 0.6 * pulse * ignite, with the pulse clamped', () => {
        expect(c).toMatch(/const\s+float\s+PULSE_GAIN\s*=\s*0\.6\s*;/);
        const m = c.match(/float\s+(\w+)\s*=\s*clamp\(\s*heroPulse\s*,\s*0\.0\s*,\s*1\.0\s*\)\s*;/);
        expect(m, 'a variable assigned from clamp(heroPulse, 0.0, 1.0)').toBeTruthy();
        const mul = new RegExp(`col\\s*\\*=\\s*1\\.0\\s*\\+\\s*PULSE_GAIN\\s*\\*\\s*${m[1]}\\s*\\*\\s*ig\\s*;`);
        expect(c).toMatch(mul);
        // heroPulse is read nowhere else, so the clamp cannot be bypassed.
        expect((c.match(/\bheroPulse\b/g) || []).length).toBe(2);
      });

      it('keeps the stage 2 white-flash guard', () => {
        expect(c).toMatch(/clamp\(\s*dot\(/);
        expect(c).toMatch(/isnan\(col\)/);
        expect(c).toMatch(/clamp\(\s*col\s*,\s*0\.0\s*,\s*OUT_CAP\s*\)/);
      });
    });
  }
});

// The sRGB transfer function, written out here so the expectation does not
// come from the code under test.
const toLinear = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const linearHex = (h) => ({
  r: toLinear(parseInt(h.slice(1, 3), 16) / 255),
  g: toLinear(parseInt(h.slice(3, 5), 16) / 255),
  b: toLinear(parseInt(h.slice(5, 7), 16) / 255),
});

describe('phone tier colour (igniteColor)', () => {
  const base = { r: 0.3, g: 0.4, b: 0.5 };
  const lum = (c) => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;

  it('uses the shared hero rule and rest level', () => {
    expect(HERO_W).toBe(0.999);
    // 0.60: the first of 0.80, 0.70, 0.60 at which the hero disc's mean screen
    // luminance at pulse 0 is at most 0.88 of its value at pulse 1 on a phone
    // (measured 2026-11-23, film held at 9.6, ignite 1: 0.80 gave 0.936,
    // 0.70 gave 0.895, 0.60 gave 0.844).
    expect(HERO_REST).toBe(0.6);
  });

  it('a non-hero (weight 0.95) keeps its colour at ignite 1', () => {
    for (const pulse of [0, 1]) {
      const c = igniteColor(base, 0.95, 1, pulse);
      expect(c.r).toBeCloseTo(base.r, 10);
      expect(c.g).toBeCloseTo(base.g, 10);
      expect(c.b).toBeCloseTo(base.b, 10);
    }
  });

  it('the hero (weight 1) takes the ignited colour at ignite 1, in linear space', () => {
    const c = igniteColor(base, 1, 1, 1);
    // Full ignite: ember then white-hot at t^3 = 1, so the white-hot core
    // #fff3e0, converted to linear like the instance colour it replaces.
    const want = linearHex('#fff3e0');
    expect(c.r).toBeCloseTo(want.r, 5);
    expect(c.g).toBeCloseTo(want.g, 5);
    expect(c.b).toBeCloseTo(want.b, 5);
  });

  it('half way, the hero lerps toward the linear ember red, then the linear white-hot', () => {
    const ig = 0.5, w = ig * ig * ig, rest = 1 - (1 - HERO_REST) * ig; // pulse 0
    const e = linearHex('#ff4d1a'), wh = linearHex('#fff3e0');
    const c = igniteColor(base, 1, ig, 0);
    for (const k of ['r', 'g', 'b']) {
      const ember = base[k] + (e[k] - base[k]) * ig;
      expect(c[k], k).toBeCloseTo((ember + (wh[k] - ember) * w) * rest, 6);
    }
  });

  it('the hero is unchanged at ignite 0, whatever the pulse', () => {
    for (const pulse of [0, 0.5, 1]) {
      const c = igniteColor(base, 1, 0, pulse);
      expect(c).toEqual(base);
    }
  });

  it('the hero at ignite 1 sits at 0.60 of its full colour between pulses', () => {
    const lo = igniteColor(base, 1, 1, 0);
    const hi = igniteColor(base, 1, 1, 1);
    expect(lum(lo) / lum(hi)).toBeCloseTo(0.6, 6);
    expect(lo.r / hi.r).toBeCloseTo(0.6, 6);
  });

  it('never goes negative or above 1 for out-of-range inputs', () => {
    for (const [ig, p] of [[2, 5], [-1, -1], [1, Infinity], [NaN, 0.5]]) {
      const c = igniteColor(base, 1, ig, p);
      for (const k of ['r', 'g', 'b']) {
        expect(Number.isFinite(c[k])).toBe(true);
        expect(c[k]).toBeGreaterThanOrEqual(0);
        expect(c[k]).toBeLessThanOrEqual(1);
      }
    }
  });
});
