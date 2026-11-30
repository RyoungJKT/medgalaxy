// The white spark of the two longer stories: one new research paper, drawn as
// a glint on the disease's own sphere (Sparks.jsx), not on a ring.
import { describe, it, expect } from 'vitest';
import {
  SPARK_MIN_PX, SPARK_MAX_PX, SPARK_BALL_SHARE, SPARK_GROW, SPARK_RIM, SPARK_LIT, SPARK_ALPHA, SPARK_VISIBLE_MIN,
  sparkHalfPx, anySpark,
} from '../src/utils/sparkMark';
import { createNodeFrame, writeNode, packStory, clearStory } from '../src/utils/nodeFrame';
import sparks from '../src/components/Sparks.jsx?raw';
import app from '../src/App.jsx?raw';
import vert from '../src/shaders/spark.vert.glsl?raw';
import frag from '../src/shaders/spark.frag.glsl?raw';

describe('the size of the glint', () => {
  it('follows the sphere on screen, between the smallest and the largest', () => {
    expect(sparkHalfPx(0)).toBe(SPARK_MIN_PX);
    expect(sparkHalfPx(2)).toBe(SPARK_MIN_PX);
    expect(sparkHalfPx(20)).toBeCloseTo(20 * SPARK_BALL_SHARE, 9);
    expect(sparkHalfPx(400)).toBe(SPARK_MAX_PX);
    expect(sparkHalfPx(-5)).toBe(SPARK_MIN_PX);
    expect(sparkHalfPx(NaN)).toBe(SPARK_MIN_PX);
  });
  it('opens as the spark rises and never grows past its size', () => {
    expect(sparkHalfPx(20, 0)).toBeCloseTo(20 * SPARK_BALL_SHARE * (1 - SPARK_GROW), 9);
    expect(sparkHalfPx(20, 0.5)).toBeCloseTo(20 * SPARK_BALL_SHARE * (1 - SPARK_GROW / 2), 9);
    expect(sparkHalfPx(20, 1)).toBeCloseTo(20 * SPARK_BALL_SHARE, 9);
    expect(sparkHalfPx(20, 4)).toBeCloseTo(20 * SPARK_BALL_SHARE, 9);
  });
  it('is large enough to be seen in the wide shot and small enough to leave a close sphere its face', () => {
    // The whole glint (two half sides) across: 32 CSS px at least, 80 at most.
    expect(SPARK_MIN_PX * 2).toBeGreaterThanOrEqual(28);
    expect(SPARK_MAX_PX * 2).toBeLessThanOrEqual(84);
    expect(SPARK_RIM).toBeCloseTo(Math.SQRT1_2, 12);
    expect(SPARK_GROW).toBeGreaterThan(0);
    expect(SPARK_GROW).toBeLessThan(0.6);
  });
  it('never reaches the bloom: one grey under 0.85', () => {
    expect(SPARK_LIT).toBeLessThan(0.85);
    expect(SPARK_LIT).toBeGreaterThan(0.75);
    expect(SPARK_ALPHA).toBeLessThanOrEqual(1);
  });
});

describe('whether any disease sparks this frame', () => {
  const frame = createNodeFrame(5);
  const story = { flash: new Float32Array(5), spark: new Float32Array(5), lit: new Float32Array(5) };
  const show = (i, on, dim = 1) => writeNode(frame, i, i * 10, 0, 0, 4, 0, 0, on ? 1 : 0, dim);
  it('reads the spark of row 3 times the presence and the dim of row 1', () => {
    for (let i = 0; i < 5; i++) show(i, true);
    packStory(frame, story, null);
    expect(anySpark(frame)).toBe(false);
    story.spark[3] = 0.4;
    packStory(frame, story, null);
    expect(anySpark(frame)).toBe(true);
    // A disease that is not shown draws no spark.
    show(3, false);
    expect(anySpark(frame)).toBe(false);
    // A disease dimmed by a filter keeps a spark as faint as itself: at 5
    // percent a full spark still draws, at 0 none does.
    story.spark[3] = 1;
    packStory(frame, story, null);
    show(3, true, 0.05);
    expect(anySpark(frame)).toBe(true);
    show(3, true, 0);
    expect(anySpark(frame)).toBe(false);
    show(3, true);
    story.spark[3] = SPARK_VISIBLE_MIN / 2;
    packStory(frame, story, null);
    expect(anySpark(frame)).toBe(false);
  });
  it('is false once the story has stopped, and with no frame', () => {
    story.spark[1] = 1;
    packStory(frame, story, null);
    expect(anySpark(frame)).toBe(true);
    clearStory(frame, null);
    expect(anySpark(frame)).toBe(false);
    expect(anySpark(null)).toBe(false);
    expect(anySpark({})).toBe(false);
  });
});

describe('wiring', () => {
  it('the scene mounts the glints after the dots', () => {
    expect(app).toMatch(/import Sparks from '\.\/components\/Sparks';/);
    expect(app).toMatch(/<DataParticles \/>\s*<Sparks \/>/);
  });
  it('the mesh draws only while a story is on and a disease sparks', () => {
    expect(sparks).toMatch(/sceneRefs\.story && sceneRefs\.story\.on && frame && frame\.count === count && anySpark\(frame\)/);
    expect(sparks).toMatch(/mesh\.visible = on;/);
    expect(sparks).toMatch(/depthWrite:\s*false/);
    expect(sparks).toMatch(/m\.raycast = \(\) => \{\};/);
  });
  it('the shader is handed the module\'s sizes and colour, not its own', () => {
    for (const [u, name] of [['uMinPx', 'SPARK_MIN_PX'], ['uMaxPx', 'SPARK_MAX_PX'], ['uShare', 'SPARK_BALL_SHARE'], ['uGrow', 'SPARK_GROW'], ['uRim', 'SPARK_RIM'], ['uLit', 'SPARK_LIT'], ['uAlpha', 'SPARK_ALPHA']]) {
      expect(sparks).toMatch(new RegExp(`${u}:\\s*\\{\\s*value:\\s*${name}\\s*\\}`));
    }
    // The shader draws with spark * show * dim, the product anySpark reads.
    expect(vert).toMatch(/ivec2\(\s*i\s*,\s*3\s*\)\s*,\s*0\s*\)\.y\s*,\s*0\.0\s*,\s*1\.0\s*\)\s*\*\s*clamp\(\s*s\.z\s*,\s*0\.0\s*,\s*1\.0\s*\)\s*\*\s*clamp\(\s*s\.w\s*,\s*0\.0\s*,\s*1\.0\s*\)/);
    expect(vert).toMatch(/clamp\(\s*ballCss\s*\*\s*uShare\s*,\s*uMinPx\s*,\s*uMaxPx\s*\)\s*\*\s*\(\s*1\.0\s*-\s*uGrow\s*\+\s*uGrow\s*\*\s*spark\s*\)/);
    expect(frag).toMatch(/vec4\(\s*vec3\(\s*uLit\s*\)\s*,\s*alpha\s*\)/);
    // No colour of its own, and no additive blend that could pile up past the bloom.
    expect(frag).not.toMatch(/vec3\(\s*1\.0\s*\)/);
    expect(sparks).toMatch(/blending:\s*THREE\.NormalBlending/);
  });
});
