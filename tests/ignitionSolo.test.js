import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { igniteColor, HERO_W, HERO_REST, IG_REST, IG_PEAK } from '../src/utils/igniteColor';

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

      it('the ignition amount is the mask times the clamped ignite, or the story\'s lit, whichever is larger', () => {
        // The hero's term is still the mask times the clamped ignite, as a
        // product; the story's per-sphere lit (0 outside it) is the only other
        // way in (tests/storyChannels.test.js).
        expect(c).toMatch(/float\s+ig\s*=\s*max\(\s*heroMask\s*\*\s*clamp\(\s*igniteAmount\s*,\s*0\.0\s*,\s*1\.0\s*\)\s*,\s*clamp\(\s*vLit\s*,\s*0\.0\s*,\s*1\.0\s*\)\s*\)\s*;/);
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

      it('rests at IG_REST and each pulse lifts it part way, to IG_PEAK', () => {
        const rest = c.match(/const\s+float\s+IG_REST\s*=\s*([\d.]+)\s*;/);
        expect(rest, 'an IG_REST constant').toBeTruthy();
        expect(+rest[1]).toBeGreaterThan(0);
        expect(+rest[1]).toBeLessThan(1);
        expect(+rest[1]).toBe(IG_REST); // the phone tier rests at the same burn
        const peak = c.match(/const\s+float\s+IG_PEAK\s*=\s*([\d.]+)\s*;/);
        expect(peak, 'an IG_PEAK constant').toBeTruthy();
        expect(+peak[1]).toBeGreaterThan(+rest[1]);
        expect(+peak[1]).toBeLessThan(1);    // part of the way, never the full white burn
        expect(+peak[1]).toBe(IG_PEAK);      // the phone tier lifts by the same constant
        const m = c.match(/float\s+(\w+)\s*=\s*heroMask\s*\*\s*clamp\(\s*heroPulse\s*,\s*0\.0\s*,\s*1\.0\s*\)\s*;/);
        expect(m, 'a variable assigned from heroMask * clamp(heroPulse, 0.0, 1.0): the pulse is the hero\'s alone').toBeTruthy();
        expect(c).toMatch(new RegExp(`float\\s+igEff\\s*=\\s*ig\\s*\\*\\s*\\(\\s*IG_REST\\s*\\+\\s*\\(\\s*IG_PEAK\\s*-\\s*IG_REST\\s*\\)\\s*\\*\\s*${m[1]}\\s*\\)\\s*;`));
        // The black-body temperature, the emissive gain and the mix all ride igEff.
        expect(c).toMatch(/float\s+temp\s*=\s*core\s*\*\s*igEff\s*;/);
        expect(c).toMatch(/col\s*=\s*mix\(\s*col\s*,\s*ramp\s*\*\s*\(\s*1\.0\s*\+\s*CORE_GAIN\s*\*\s*temp\s*\*\s*igEff\s*\)\s*,\s*igEff\s*\)\s*;/);
      });

      it('brightens the body by 1 + 0.6 * pulse * ignite up to PULSE_CAP, under the bloom knee', () => {
        expect(c).toMatch(/const\s+float\s+PULSE_GAIN\s*=\s*0\.6\s*;/);
        const cap = c.match(/const\s+float\s+PULSE_CAP\s*=\s*([\d.]+)\s*;/);
        expect(cap, 'a PULSE_CAP constant').toBeTruthy();
        expect(+cap[1]).toBeLessThan(0.95); // under the bloom's soft knee (threshold 1.0, smoothing 0.05)
        const m = c.match(/float\s+(\w+)\s*=\s*heroMask\s*\*\s*clamp\(\s*heroPulse\s*,\s*0\.0\s*,\s*1\.0\s*\)\s*;/);
        expect(m, 'a variable assigned from heroMask * clamp(heroPulse, 0.0, 1.0): the pulse is the hero\'s alone').toBeTruthy();
        const mul = new RegExp(`col\\s*=\\s*max\\(\\s*col\\s*,\\s*min\\(\\s*col\\s*\\*\\s*\\(\\s*1\\.0\\s*\\+\\s*PULSE_GAIN\\s*\\*\\s*${m[1]}\\s*\\*\\s*ig\\s*\\)\\s*,\\s*vec3\\(\\s*PULSE_CAP\\s*\\)\\s*\\)\\s*\\)\\s*;`);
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

  // The rule, written out independently of the code under test.
  const ref = (c, ig, p) => {
    const e = linearHex('#ff4d1a'), wh = linearHex('#fff3e0');
    const igEff = ig * (IG_REST + (IG_PEAK - IG_REST) * p), w = igEff ** 3;
    const k = 1 - (1 - HERO_REST) * (1 - p) * ig;
    const out = {};
    for (const ch of ['r', 'g', 'b']) {
      const ember = c[ch] + (e[ch] - c[ch]) * igEff;
      out[ch] = (ember + (wh[ch] - ember) * w) * k;
    }
    return out;
  };
  const close = (a, b, d = 6) => { for (const k of ['r', 'g', 'b']) expect(a[k], k).toBeCloseTo(b[k], d); };

  it('uses the shared hero rule, resting burn and rest level', () => {
    expect(HERO_W).toBe(0.999);
    // 0.74: the burn of the film's 12.0 s frame (ignite 0.742), shared with
    // the shaders. HERO_REST: see src/utils/igniteColor.js for the measurement.
    expect(IG_REST).toBe(0.74);
    expect(IG_PEAK).toBe(0.79);
    expect(HERO_REST).toBe(0.7);
  });

  it('a non-hero (weight 0.95) keeps its colour at every ignite and pulse', () => {
    for (const ig of [0.25, 0.5, 0.74, 1]) for (const pulse of [0, 0.5, 1]) {
      const c = igniteColor(base, 0.95, ig, pulse);
      expect(c.r).toBeCloseTo(base.r, 10);
      expect(c.g).toBeCloseTo(base.g, 10);
      expect(c.b).toBeCloseTo(base.b, 10);
    }
  });

  it('the peak sits part of the way from the resting coral toward the cream', () => {
    const rest = igniteColor(base, 1, 1, 0), peak = igniteColor(base, 1, 1, 1);
    close(peak, ref(base, 1, 1));
    // Linear colours before the tone curve: the peak is warm (red still well
    // above green) and lighter than rest; on screen the rest is 0.88 or less
    // of the peak (measured, see src/utils/igniteColor.js).
    expect(peak.r / peak.g).toBeGreaterThan(1.5);
    expect(lum(rest) / lum(peak)).toBeLessThan(0.88);
  });

  it('follows the rule at rest, at a pulse and on the way up', () => {
    for (const [ig, p] of [[1, 0], [1, 0.5], [0.5, 0], [0.742, 0], [0.3, 1]]) close(igniteColor(base, 1, ig, p), ref(base, ig, p));
  });

  it('rests coral, not cream, and a pulse lifts it steadily', () => {
    const rest = igniteColor(base, 1, 1, 0);
    expect(rest.r / rest.g).toBeGreaterThan(1.5);   // coral: red well above green
    let prev = -1;
    for (let p = 0; p <= 1.0001; p += 0.1) { const l = lum(igniteColor(base, 1, 1, p)); expect(l).toBeGreaterThan(prev); prev = l; }
  });

  it('the first rise arrives at the resting look without passing it', () => {
    const rest = igniteColor(base, 1, 1, 0);
    const dist = (c) => Math.hypot(c.r - rest.r, c.g - rest.g, c.b - rest.b);
    let prev = Infinity;
    for (let ig = 0; ig <= 1.0001; ig += 0.05) {
      const d = dist(igniteColor(base, 1, Math.min(1, ig), 0));
      expect(d).toBeLessThanOrEqual(prev + 1e-12);
      prev = d;
    }
    expect(prev).toBeCloseTo(0, 10);
  });

  it('the hero is unchanged at ignite 0, whatever the pulse', () => {
    for (const pulse of [0, 0.5, 1]) {
      const c = igniteColor(base, 1, 0, pulse);
      expect(c).toEqual(base);
    }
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
