import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { craterSupported, bakeCraterMap, craterBakeSource } from '../src/utils/craterMap';

const FRAG = readFileSync(resolve(__dirname, '../src/shaders/plasma.frag.glsl'), 'utf8');

// The body of `void main(){ ... }`: from its opening brace to the brace that
// closes it, counted, so nested blocks do not end it early.
function mainBody(src) {
  const start = src.indexOf('void main');
  expect(start).toBeGreaterThanOrEqual(0);
  const open = src.indexOf('{', start);
  let depth = 0;
  for (let i = open; i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}') { depth--; if (depth === 0) return src.slice(open + 1, i); }
  }
  throw new Error('unbalanced main');
}

describe('plasma craters come from the baked map', () => {
  it('main() in plasma.frag.glsl makes no voronoi() call', () => {
    const body = mainBody(FRAG);
    expect(body.length).toBeGreaterThan(100);
    expect(body).not.toMatch(/voronoi\s*\(/);
  });

  it('main() samples the crater map only behind uCrater', () => {
    const body = mainBody(FRAG);
    expect(body).toMatch(/uCraterMap/);
    expect(body).toMatch(/uCrater\s*>\s*0\.5/);
  });

  it('the animated surface block is gated on usePlasma and uAnimate', () => {
    const body = mainBody(FRAG);
    expect(body).toMatch(/usePlasma\s*>\s*0\.5\s*&&\s*uAnimate\s*>\s*0\.5/);
  });

  it('the bake uses the shader\'s own voronoi() and CRATER_SCALE', () => {
    const src = craterBakeSource();
    const vor = FRAG.slice(FRAG.indexOf('vec2 voronoi('), FRAG.indexOf('void main'));
    expect(src).toContain(vor.trim());
    expect(src).toMatch(/const float CRATER_SCALE = 5\.5;/);
    expect(src).toMatch(/float hash\(vec3 p\)/);
  });

  it('the map stores the floor value after its smoothstep, and main() uses it as is', () => {
    // Mips must average the lit quantity, not its input (fix round 1).
    const src = craterBakeSource();
    expect(src).toMatch(/const float CRATER_BOWL = 0\.45;/);
    expect(src).toMatch(/smoothstep\(0\.0, CRATER_BOWL, hC\)/);
    const body = mainBody(FRAG);
    expect(body).toMatch(/craterBowl = crater\.a;/);
    expect(body).not.toMatch(/smoothstep\([^)]*crater\.a/);
  });
});

describe('a context that cannot bake (Review Focus 4)', () => {
  const stub = (caps, exts = []) => ({
    capabilities: caps,
    extensions: { has: (n) => exts.includes(n), get: () => null },
    getContext: () => ({ isContextLost: () => false }),
  });

  it('craterSupported is false without WebGL2', () => {
    expect(craterSupported(stub({ isWebGL2: false }, ['EXT_color_buffer_float']))).toBe(false);
  });

  it('bakeCraterMap returns null without throwing when unsupported', () => {
    let out;
    expect(() => { out = bakeCraterMap(stub({ isWebGL2: false })); }).not.toThrow();
    expect(out).toBeNull();
  });

  it('craterSupported is false on WebGL2 without a float colour buffer', () => {
    expect(craterSupported(stub({ isWebGL2: true }, []))).toBe(false);
  });

  it('craterSupported is false for a lost context, and for no renderer at all', () => {
    const lost = stub({ isWebGL2: true }, ['EXT_color_buffer_float']);
    lost.getContext = () => ({ isContextLost: () => true });
    expect(craterSupported(lost)).toBe(false);
    expect(craterSupported(null)).toBe(false);
    expect(bakeCraterMap(null)).toBeNull();
  });

  it('a bake that throws returns null', () => {
    const bad = stub({ isWebGL2: true }, ['EXT_color_buffer_float']);
    // Missing every renderer method the bake needs: it throws inside, and
    // bakeCraterMap swallows it.
    let out;
    expect(() => { out = bakeCraterMap(bad); }).not.toThrow();
    expect(out).toBeNull();
  });
});
