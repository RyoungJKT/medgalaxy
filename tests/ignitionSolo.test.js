import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { igniteColor, HERO_W, HERO_REST } from '../src/utils/igniteColor';

const src = (f) => readFileSync(resolve(__dirname, '../src/shaders', f), 'utf8');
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

      it('multiplies the ignition amount by that mask', () => {
        const m = c.match(/float\s+ig\s*=([^;]*);/);
        expect(m, 'an ig assignment').toBeTruthy();
        expect(m[1]).toMatch(/heroMask/);
        expect(m[1]).toMatch(/igniteAmount/);
      });

      it('no longer reads igniteContrast or caps the field under bloom', () => {
        expect(c).not.toMatch(/igniteContrast/);
        expect(c).not.toMatch(/underBloom/);
      });

      it('brightens the ignited hero by 1 + 0.6 * pulse * ignite, with the pulse clamped', () => {
        expect(c).toMatch(/const\s+float\s+PULSE_GAIN\s*=\s*0\.6\s*;/);
        expect(c).toMatch(/clamp\(\s*heroPulse\s*,\s*0\.0\s*,\s*1\.0\s*\)/);
        expect(c).toMatch(/col\s*\*=\s*1\.0\s*\+\s*PULSE_GAIN\s*\*\s*\w+\s*\*\s*ig\s*;/);
      });

      it('keeps the stage 2 white-flash guard', () => {
        expect(c).toMatch(/clamp\(\s*dot\(/);
        expect(c).toMatch(/isnan\(col\)/);
        expect(c).toMatch(/clamp\(\s*col\s*,\s*0\.0\s*,\s*OUT_CAP\s*\)/);
      });
    });
  }
});

describe('phone tier colour (igniteColor)', () => {
  const base = { r: 0.3, g: 0.4, b: 0.5 };
  const lum = (c) => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;

  it('uses the shared hero rule and rest level', () => {
    expect(HERO_W).toBe(0.999);
    expect(HERO_REST).toBe(0.8);
  });

  it('a non-hero (weight 0.95) keeps its colour at ignite 1', () => {
    for (const pulse of [0, 1]) {
      const c = igniteColor(base, 0.95, 1, pulse);
      expect(c.r).toBeCloseTo(base.r, 10);
      expect(c.g).toBeCloseTo(base.g, 10);
      expect(c.b).toBeCloseTo(base.b, 10);
    }
  });

  it('the hero (weight 1) takes the ignited colour at ignite 1', () => {
    const c = igniteColor(base, 1, 1, 1);
    // Full ignite: ember then white-hot at t^3 = 1, so the white-hot core.
    expect(c.r).toBeCloseTo(1.0, 5);
    expect(c.g).toBeCloseTo(0xf3 / 255, 5);
    expect(c.b).toBeCloseTo(0xe0 / 255, 5);
  });

  it('the hero is unchanged at ignite 0, whatever the pulse', () => {
    for (const pulse of [0, 0.5, 1]) {
      const c = igniteColor(base, 1, 0, pulse);
      expect(c).toEqual(base);
    }
  });

  it('the hero at ignite 1 sits at 0.80 of its full colour between pulses', () => {
    const lo = igniteColor(base, 1, 1, 0);
    const hi = igniteColor(base, 1, 1, 1);
    expect(lum(lo) / lum(hi)).toBeCloseTo(0.8, 6);
    expect(lo.r / hi.r).toBeCloseTo(0.8, 6);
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
