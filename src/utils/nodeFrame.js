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
import { DataTexture, RGBAFormat, FloatType, NearestFilter } from 'three';

export const NODE_ROWS = 3;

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

export function readNode(frame, i) {
  const d = frame.data;
  const o = i * 4;
  const o1 = (frame.count + i) * 4;
  const o2 = (frame.count * 2 + i) * 4;
  return {
    x: d[o], y: d[o + 1], z: d[o + 2], r: d[o + 3],
    deaths: d[o1], ring: d[o1 + 1], show: d[o1 + 2], dim: d[o1 + 3],
    color: [d[o2], d[o2 + 1], d[o2 + 2]],
  };
}
