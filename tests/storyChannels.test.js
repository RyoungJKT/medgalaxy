import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { sceneRefs } from '../src/sceneRefs';
import { createNodeFrame, packStory, clearStory, readNode, NODE_ROWS } from '../src/utils/nodeFrame';
import { igniteColor, flashColor, storyRestore, FLASH_RED, HERO_W } from '../src/utils/igniteColor';
import { bloomWanted } from '../src/utils/postfxGate';

// The story's three per-disease channels (flash = one death, spark = one new
// paper, lit = ignition) and the per-sphere offset: the shared refs, the node
// frame's row 3, the phone tier's colour rule, the shader sources (house style
// of tests/ignitionSolo.test.js: comments stripped, so prose cannot pass for
// code) and the bloom gate.
const SHADER_DIR = resolve(__dirname, '../src/shaders');
const src = (f) => readFileSync(resolve(SHADER_DIR, f), 'utf8');
const code = (s) => s.replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
const srcFile = (f) => code(readFileSync(resolve(__dirname, '..', f), 'utf8'));

describe('sceneRefs.story and sceneRefs.nodeOffset', () => {
  it('starts off, with float arrays, litMax 0 and litGain 1', () => {
    const s = sceneRefs.story;
    expect(s.on).toBe(false);
    for (const k of ['flash', 'spark', 'lit']) expect(s[k]).toBeInstanceOf(Float32Array);
    expect(s.litMax).toBe(0);
    expect(s.litGain).toBe(1);
  });
  it('DiseaseNodes feeds litGain to the spheres only while the story is on, else 1', () => {
    const dn = srcFile('src/components/DiseaseNodes.jsx');
    expect(dn).toMatch(/litGain\.value\s*=\s*\w+\.on\s*&&\s*\w+\.litGain\s*>\s*1\s*\?\s*\w+\.litGain\s*:\s*1/);
  });
  it('nodeOffset starts null', () => {
    expect(sceneRefs.nodeOffset).toBe(null);
  });
});

describe('node frame row 3: flash, spark, lit', () => {
  it('is a fourth row', () => {
    expect(NODE_ROWS).toBe(4);
  });
  it('packStory writes row 3 and the (flash, lit) pairs and returns the largest lit', () => {
    const f = createNodeFrame(4);
    const pairs = new Float32Array(8);
    const story = {
      on: true,
      flash: Float32Array.from([0, 1, 0.5, 0]),
      spark: Float32Array.from([0.25, 0, 0, 1]),
      lit: Float32Array.from([0, 0, 0.75, 0.3]),
      litMax: 0,
    };
    expect(packStory(f, story, pairs)).toBe(0.75);
    expect(readNode(f, 1)).toMatchObject({ flash: 1, spark: 0, lit: 0 });
    expect(readNode(f, 2)).toMatchObject({ flash: 0.5, spark: 0, lit: 0.75 });
    expect(readNode(f, 3)).toMatchObject({ flash: 0, spark: 1, lit: Math.fround(0.3) });
    expect(Array.from(pairs)).toEqual([0, 0, 1, 0, 0.5, 0.75, 0, Math.fround(0.3)]);
  });
  it('holds every value to 0..1 and reads a short or NaN array as 0', () => {
    const f = createNodeFrame(3);
    const story = { flash: [2, NaN], spark: [-1], lit: [Infinity], litMax: 0 };
    expect(packStory(f, story, null)).toBe(1);
    expect(readNode(f, 0)).toMatchObject({ flash: 1, spark: 0, lit: 1 });
    expect(readNode(f, 1)).toMatchObject({ flash: 0, spark: 0, lit: 0 });
    expect(readNode(f, 2)).toMatchObject({ flash: 0, spark: 0, lit: 0 });
  });
  it('clearStory zeroes row 3 and the pairs and leaves rows 0 to 2 alone', () => {
    const f = createNodeFrame(2);
    f.data.fill(0.5, 0, 2 * 4 * 3);
    const pairs = new Float32Array(4).fill(1);
    packStory(f, { flash: [1, 1], spark: [1, 1], lit: [1, 1] }, pairs);
    clearStory(f, pairs);
    expect(readNode(f, 0)).toMatchObject({ flash: 0, spark: 0, lit: 0, x: 0.5, dim: 0.5 });
    expect(readNode(f, 1).color).toEqual([0.5, 0.5, 0.5]);
    expect(Array.from(pairs)).toEqual([0, 0, 0, 0]);
  });
});

describe('phone tier colour: lit and flash', () => {
  const base = { r: 0.3, g: 0.4, b: 0.5 };
  it('lit on a non-hero gives the hero resting look (ignite 1, pulse 0)', () => {
    const hero = igniteColor(base, 1, 1, 0);
    const lit = igniteColor(base, 0.2, 0, 0, undefined, 1);
    for (const k of ['r', 'g', 'b']) expect(lit[k]).toBeCloseTo(hero[k], 10);
  });
  it('the pulse lifts the hero only, never a lit node', () => {
    const a = igniteColor(base, 0.2, 0, 0, undefined, 1);
    const b = igniteColor(base, 0.2, 1, 1, undefined, 1);
    expect(b).toEqual(a);
  });
  it('lit 0 changes nothing: the hero rule is as before', () => {
    expect(igniteColor(base, 0.5, 1, 1, undefined, 0)).toEqual(base);
    expect(igniteColor(base, 1, 0.6, 0.3, undefined, 0)).toEqual(igniteColor(base, 1, 0.6, 0.3));
  });
  it('ig is max(hero ignite, lit)', () => {
    expect(igniteColor(base, 1, 0.3, 0, undefined, 0.8)).toEqual(igniteColor(base, 1, 0.8, 0));
    expect(igniteColor(base, 1, 0.8, 0, undefined, 0.3)).toEqual(igniteColor(base, 1, 0.8, 0));
  });
  it('flash goes to ember red at 0.84, no channel above 0.85', () => {
    expect(FLASH_RED.r).toBeCloseTo(0.84, 10);
    expect(FLASH_RED.g).toBeCloseTo(0.23 * 0.84, 10);
    expect(FLASH_RED.b).toBeCloseTo(0.08 * 0.84, 10);
    const f = flashColor(base, 1);
    for (const k of ['r', 'g', 'b']) expect(f[k]).toBeCloseTo(FLASH_RED[k], 10);
    expect(flashColor(base, 0)).toEqual(base);
    for (const fl of [0, 0.3, 0.7, 1, 5]) {
      const c = flashColor({ r: 0.8, g: 0.8, b: 0.8 }, fl);
      for (const k of ['r', 'g', 'b']) expect(c[k]).toBeLessThanOrEqual(0.85);
    }
    expect(HERO_W).toBe(0.999);
  });
});

describe('phone tier hand-back when the story stops (storyRestore)', () => {
  it('puts back the painted snapshot', () => {
    const arr = new Float32Array([0.9, 0.1, 0.1, 0.9, 0.1, 0.1]);
    const painted = new Float32Array([0.2, 0.3, 0.4, 0.5, 0.6, 0.7]);
    const cat = new Float32Array([1, 1, 1, 1, 1, 1]);
    expect(Array.from(storyRestore(arr, painted, cat))).toEqual(Array.from(painted));
  });
  it('with no snapshot (the highlight pass never painted) repaints the category colours', () => {
    const arr = new Float32Array([0.9, 0.1, 0.1, 0.9, 0.1, 0.1]);
    const cat = new Float32Array([0.25, 0.5, 0.75, 0.125, 0.25, 0.375]);
    expect(Array.from(storyRestore(arr, null, cat))).toEqual(Array.from(cat));
  });
  it('a snapshot of the wrong length is not used', () => {
    const arr = new Float32Array(6).fill(0.9);
    const cat = new Float32Array(6).fill(0.5);
    expect(Array.from(storyRestore(arr, new Float32Array(3), cat))).toEqual(Array.from(cat));
  });
  it('HighlightSystem keeps the snapshot in a ref and restores through storyRestore', () => {
    const hs = srcFile('src/components/HighlightSystem.jsx');
    expect(hs).toMatch(/const\s+paintedRef\s*=\s*useRef\(\s*null\s*\)/);
    expect(hs).not.toMatch(/^let\s+painted\b/m);
    expect(hs).toMatch(/storyRestore\(\s*arr\s*,\s*painted\s*,\s*catLinear\s*\)/);
  });
});

describe('sphere shaders carry flash and lit', () => {
  for (const [vert, frag] of [['plasma.vert.glsl', 'plasma.frag.glsl'], ['pulse.vert.glsl', 'pulse.frag.glsl']]) {
    describe(frag, () => {
      const v = code(src(vert));
      const c = code(src(frag));
      it('the vertex stage reads one per-instance vec2 aStory (flash, lit)', () => {
        expect(v).toMatch(/attribute\s+vec2\s+aStory\s*;/);
        expect(v).toMatch(/vFlash\s*=\s*aStory\.x\s*;/);
        expect(v).toMatch(/vLit\s*=\s*aStory\.y\s*;/);
      });
      it('ignition is max(hero mask times ignite, lit)', () => {
        expect(c).toMatch(/float\s+ig\s*=\s*max\(\s*heroMask\s*\*\s*clamp\(\s*igniteAmount\s*,\s*0\.0\s*,\s*1\.0\s*\)\s*,\s*clamp\(\s*vLit\s*,\s*0\.0\s*,\s*1\.0\s*\)\s*\)\s*;/);
      });
      it('the pulse applies only to the film hero', () => {
        expect(c).toMatch(/float\s+pulseK\s*=\s*heroMask\s*\*\s*clamp\(\s*heroPulse\s*,\s*0\.0\s*,\s*1\.0\s*\)\s*;/);
      });
      it('the flash glows like an ember: shaded from FLASH_RED to FLASH_CORE by a heat held to 0..1, both at 0.84', () => {
        expect(c).toMatch(/const\s+vec3\s+FLASH_RED\s*=\s*vec3\(\s*1\.0\s*,\s*0\.23\s*,\s*0\.08\s*\)\s*\*\s*0\.84\s*;/);
        const core = c.match(/const\s+vec3\s+FLASH_CORE\s*=\s*vec3\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*\)\s*\*\s*([\d.]+)\s*;/);
        expect(core, 'a FLASH_CORE constant').toBeTruthy();
        for (const k of [1, 2, 3]) expect(+core[k] * +core[4]).toBeLessThanOrEqual(0.84 + 1e-9);
        // heat: shading (facing the camera, the key light) clamped to 0..1, so
        // the ember colour never passes the 0.84 constants.
        expect(c).toMatch(/float\s+heat\s*=\s*clamp\([^;]*NdotV[^;]*diffuse[^;]*,\s*0\.0\s*,\s*1\.0\s*\)\s*;/);
        expect(c).toMatch(/vec3\s+ember\s*=\s*mix\(\s*FLASH_RED\s*,\s*FLASH_CORE\s*,\s*heat\s*\*\s*heat\s*\)\s*\*\s*heat\s*;/);
        expect(c).toMatch(/col\s*=\s*mix\(\s*col\s*,\s*ember\s*,\s*flash\s*\)\s*;/);
      });
      it('litGain lifts only the story\'s ignition, never the hero path, less on spheres drawn large', () => {
        expect(c).toMatch(/uniform\s+float\s+litGain\s*;/);
        // Applied only where vLit leads the hero's own ignition.
        expect(c).toMatch(/float\s+litLead\s*=\s*step\(\s*heroMask\s*\*\s*clamp\(\s*igniteAmount\s*,\s*0\.0\s*,\s*1\.0\s*\)\s*\+\s*1e-4\s*,\s*clamp\(\s*vLit\s*,\s*0\.0\s*,\s*1\.0\s*\)\s*\)\s*;/);
        expect(c).toMatch(/max\(\s*litGain\s*-\s*1\.0\s*,\s*0\.0\s*\)\s*\*\s*litLead\s*\*\s*mix\(\s*1\.0\s*,\s*LIT_KEEP\s*,\s*smoothstep\(\s*LIT_FULL\s*,\s*LIT_FADE\s*,\s*vSizeNdc\s*\)\s*\)/);
        expect(c).toMatch(/col\s*\*=\s*1\.0\s*\+\s*\(\s*litK\s*-\s*1\.0\s*\)\s*\*\s*core\s*\*\s*core\s*;/);
        // litGain is read once: in that term.
        expect((c.match(/\blitGain\b/g) || []).length).toBe(2);
        expect(v).toMatch(/vSizeNdc\s*=\s*sizeR\s*\*\s*projectionMatrix\[1\]\[1\]\s*\/\s*max\(\s*sizeD\s*,\s*1e-3\s*\)\s*;/);
      });
    });
  }
});

describe('particles and rings read row 3', () => {
  const pv = code(src('particle.vert.glsl'));
  const rv = code(src('ring.vert.glsl'));
  const rf = code(src('ring.frag.glsl'));
  it('particles fetch row 3 and keep the 0.84 cap and the 3.5 px ceiling', () => {
    expect(pv).toMatch(/texelFetch\(\s*uNodes\s*,\s*ivec2\(\s*n\s*,\s*3\s*\)\s*,\s*0\s*\)/);
    expect(pv).toMatch(/const\s+float\s+CAP\s*=\s*0\.84\s*;/);
    expect(pv).toMatch(/const\s+float\s+MAX_PX\s*=\s*3\.5\s*;/);
    expect(pv).toMatch(/gl_PointSize\s*=\s*clamp\(\s*size\s*,\s*MIN_PX\s*\*\s*uPxRatio\s*,\s*MAX_PX\s*\*\s*uPxRatio\s*\)/);
  });
  it('while the story is on the motes drain fully with fx.desat and dim to MOTE_STORY_DIM', () => {
    const dim = pv.match(/const\s+float\s+MOTE_STORY_DIM\s*=\s*([\d.]+)\s*;/);
    expect(dim).toBeTruthy();
    expect(+dim[1]).toBeGreaterThan(0.2);
    expect(+dim[1]).toBeLessThan(0.5);
    expect(pv).toMatch(/uDesat\s*\*\s*mix\(\s*0\.85\s*,\s*1\.0\s*,\s*uStory\s*\)/);
    expect(pv).toMatch(/\*\s*mix\(\s*1\.0\s*,\s*MOTE_STORY_DIM\s*,\s*uDesat\s*\*\s*uStory\s*\)/);
    const dp = srcFile('src/components/DataParticles.jsx');
    expect(dp).toMatch(/uStory\.value\s*=\s*sceneRefs\.story\.on\s*\?\s*1\s*:\s*0/);
  });
  it('a sparking disease turns its motes white at the cap', () => {
    expect(pv).toMatch(/col\s*=\s*mix\(\s*col\s*,\s*vec3\(\s*CAP\s*\)\s*,\s*spark\s*\)\s*;/);
  });
  it('a ring never changes with a spark: its shaders do not read row 3', () => {
    expect(rv).not.toMatch(/ivec2\(\s*i\s*,\s*3\s*\)/);
    expect(rv).not.toMatch(/\bvSpark\b|SPARK_SWELL|\bvLineW\b/);
    expect(rf).not.toMatch(/\bvSpark\b|SPARK_LIT|SPARK_ALPHA/);
  });
  it('the white glint reads the spark from row 3 and the presence from row 1', () => {
    const sv = srcFile('src/shaders/spark.vert.glsl');
    expect(sv).toMatch(/texelFetch\(\s*uNodes\s*,\s*ivec2\(\s*i\s*,\s*3\s*\)\s*,\s*0\s*\)\.y/);
    expect(sv).toMatch(/texelFetch\(\s*uNodes\s*,\s*ivec2\(\s*i\s*,\s*1\s*\)\s*,\s*0\s*\)/);
    // On the sphere's outline, at the depth of the sphere's nearest point.
    expect(sv).toMatch(/mv\.xy\s*\+\s*vec2\(\s*uRim\s*,\s*uRim\s*\)\s*\*\s*c\.w/);
    expect(sv).toMatch(/min\(\s*mv\.z\s*\+\s*c\.w\s*,/);
  });
});

describe('scene loop guards', () => {
  const dn = srcFile('src/components/DiseaseNodes.jsx');
  it('DiseaseNodes uploads the story attribute only in the on branch and once in the was-on branch', () => {
    // The guard, as structure: `if (storyOn) { packStory ... needsUpdate }
    // else if (storyWasOn.current) { clearStory ... needsUpdate }`, and no
    // other write of the attribute's needsUpdate anywhere in the file.
    const m = dn.match(/if\s*\(\s*storyOn\s*\)\s*\{([^{}]*)\}\s*else\s+if\s*\(\s*storyWasOn\.current\s*\)\s*\{([^{}]*)\}/);
    expect(m, 'the on / was-on branches').toBeTruthy();
    const [whole, onB, wasB] = m;
    const upd = /storyAttr\.needsUpdate\s*=\s*true/;
    expect(onB).toMatch(/story\.litMax\s*=\s*packStory\(/);
    expect(onB).toMatch(upd);
    expect(onB).toMatch(/storyWasOn\.current\s*=\s*true/);
    expect(wasB).toMatch(/clearStory\(/);
    expect(wasB).toMatch(upd);
    expect(wasB).toMatch(/story\.litMax\s*=\s*0/);
    expect(wasB).toMatch(/storyWasOn\.current\s*=\s*false/);
    // Exactly those two writes in the whole file.
    expect((dn.match(/storyAttr\.needsUpdate\s*=\s*true/g) || []).length).toBe(2);
    expect((whole.match(/storyAttr\.needsUpdate\s*=\s*true/g) || []).length).toBe(2);
    // packStory and clearStory are called nowhere else.
    expect((dn.match(/packStory\(/g) || []).length).toBe(1);
    expect((dn.match(/clearStory\(/g) || []).length).toBe(1);
    // storyOn is the story's own flag.
    expect(dn).toMatch(/const\s+storyOn\s*=\s*!!\s*story\.on\s*;/);
    expect(dn).toMatch(/sceneRefs\.nodeOffset/);
  });
  it('the particle film gate does not hold embers off during the story', () => {
    const dp = srcFile('src/components/DataParticles.jsx');
    expect(dp).toMatch(/uFilm\.value\s*=\s*useStore\.getState\(\)\.overtureActive\s*\?\s*1\s*:\s*0/);
  });
});

describe('bloom gate: the story wakes it only through litMax', () => {
  const quiet = () => ({ supernovaPhase: 'idle', storyActive: false, selectedNode: null, activeMode: 'explore', roulettePhase: 'idle', spotlightActive: false });
  it('litMax above 0.001 wakes bloom', () => {
    expect(bloomWanted(quiet(), { ignite: 0, litMax: 0.0011 })).toBe(true);
    expect(bloomWanted(quiet(), { ignite: 0, litMax: 1 })).toBe(true);
  });
  it('litMax at or under 0.001, or missing, does not', () => {
    expect(bloomWanted(quiet(), { ignite: 0, litMax: 0.001 })).toBe(false);
    expect(bloomWanted(quiet(), { ignite: 0, litMax: 0 })).toBe(false);
    expect(bloomWanted(quiet(), { ignite: 0 })).toBe(false);
  });
  it('PostFX feeds the gate litMax from the story only while it is on', () => {
    const p = srcFile('src/components/PostFX.jsx');
    expect(p).toMatch(/litMax\s*=\s*\w+\.on\s*\?\s*\w+\.litMax\s*:\s*0/);
  });
});
