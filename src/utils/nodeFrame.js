// The per-disease state the sphere pass publishes once per frame, for the ring
// and particle layers. One float texel per disease per row, `count` wide and
// NODE_ROWS high; shaders read it with
//   texelFetch(uNodes, ivec2(int(aNode + 0.5), row), 0)
//   row 0: x, y, z, r        world-space centre; r is the radius the sphere is
//                            drawn with this frame (hover and breathing in)
//   row 1: deaths, ring, show, dim   each 0..1: this sphere's own progress from
//                            papers size to deaths size; ring visibility;
//                            presence; highlight factor
//   row 2: r, g, b, 0        the sphere's instance colour this frame, linear
//   row 3: flash, spark, lit, 0   the self-playing story's channels
//                            (sceneRefs.story), each 0..1; all 0 while the
//                            story is off (written once when it stops)
import { DataTexture, RGBAFormat, FloatType, NearestFilter } from 'three';

export const NODE_ROWS = 4;

export function createNodeFrame(count) {
  const data = new Float32Array(count * 4 * NODE_ROWS);
  const texture = new DataTexture(data, count, NODE_ROWS, RGBAFormat, FloatType);
  texture.minFilter = NearestFilter;
  texture.magFilter = NearestFilter;
  texture.generateMipmaps = false;
  texture.needsUpdate = true;
  return { count, data, texture };
}

export function writeNode(frame, i, x, y, z, r, deaths, ring, show, dim) {
  const d = frame.data;
  const o = i * 4;
  d[o] = x; d[o + 1] = y; d[o + 2] = z; d[o + 3] = r;
  const o1 = (frame.count + i) * 4;
  d[o1] = deaths; d[o1 + 1] = ring; d[o1 + 2] = show; d[o1 + 3] = dim;
}

export function writeNodeColor(frame, i, r, g, b) {
  const d = frame.data;
  const o = (frame.count * 2 + i) * 4;
  d[o] = r; d[o + 1] = g; d[o + 2] = b; d[o + 3] = 0;
}

// 0..1, with NaN and a missing entry read as 0.
const unit = (v) => (v > 0 ? (v < 1 ? v : 1) : 0);

// The story's channels for one frame: row 3 of the node frame and the
// spheres' per-instance (flash, lit) pairs in `pairs` (Float32Array(count * 2),
// may be null). Returns the largest `lit`, for the bloom gate.
export function packStory(frame, story, pairs) {
  const n = frame.count;
  const d = frame.data;
  const o3 = n * 3 * 4;
  const f = story.flash, s = story.spark, l = story.lit;
  let litMax = 0;
  for (let i = 0; i < n; i++) {
    const fl = unit(f[i]), sp = unit(s[i]), li = unit(l[i]);
    const o = o3 + i * 4;
    d[o] = fl; d[o + 1] = sp; d[o + 2] = li; d[o + 3] = 0;
    if (pairs) { pairs[i * 2] = fl; pairs[i * 2 + 1] = li; }
    if (li > litMax) litMax = li;
  }
  return litMax;
}

// Every story channel back to 0 (row 3 and the pairs), once, when it stops.
export function clearStory(frame, pairs) {
  frame.data.fill(0, frame.count * 3 * 4, frame.count * 4 * 4);
  if (pairs) pairs.fill(0);
}

export function readNode(frame, i) {
  const d = frame.data;
  const o = i * 4;
  const o1 = (frame.count + i) * 4;
  const o2 = (frame.count * 2 + i) * 4;
  const o3 = (frame.count * 3 + i) * 4;
  return {
    x: d[o], y: d[o + 1], z: d[o + 2], r: d[o + 3],
    deaths: d[o1], ring: d[o1 + 1], show: d[o1 + 2], dim: d[o1 + 3],
    color: [d[o2], d[o2 + 1], d[o2 + 2]],
    flash: d[o3], spark: d[o3 + 1], lit: d[o3 + 2],
  };
}
