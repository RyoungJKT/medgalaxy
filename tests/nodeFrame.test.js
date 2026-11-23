import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { NODE_ROWS, createNodeFrame, writeNode, writeNodeColor, readNode } from '../src/utils/nodeFrame';

describe('nodeFrame: the per-disease state texture', () => {
  it('has four rows', () => {
    expect(NODE_ROWS).toBe(4);
  });

  it('reads back a written node exactly', () => {
    const f = createNodeFrame(5);
    writeNode(f, 2, 10.5, -3.25, 7, 4.5, 0.75, 0.5, 1, 0.25);
    writeNodeColor(f, 2, 0.125, 0.5, 0.875);
    expect(readNode(f, 2)).toEqual({
      x: 10.5, y: -3.25, z: 7, r: 4.5, deaths: 0.75, ring: 0.5, show: 1, dim: 0.25,
      color: [0.125, 0.5, 0.875], flash: 0, spark: 0, lit: 0,
    });
  });

  it('does not disturb the next node', () => {
    const f = createNodeFrame(4);
    writeNode(f, 2, 1, 2, 3, 4, 0.5, 0.5, 0.5, 0.5);
    writeNodeColor(f, 2, 0.25, 0.25, 0.25);
    writeNode(f, 1, 9, 9, 9, 9, 1, 1, 1, 1);
    writeNodeColor(f, 1, 1, 1, 1);
    expect(readNode(f, 2)).toEqual({
      x: 1, y: 2, z: 3, r: 4, deaths: 0.5, ring: 0.5, show: 0.5, dim: 0.5, color: [0.25, 0.25, 0.25],
      flash: 0, spark: 0, lit: 0,
    });
    expect(readNode(f, 3)).toEqual({
      x: 0, y: 0, z: 0, r: 0, deaths: 0, ring: 0, show: 0, dim: 0, color: [0, 0, 0],
      flash: 0, spark: 0, lit: 0,
    });
  });

  it('wraps the same array in a count-wide, four-high float texture', () => {
    const f = createNodeFrame(153);
    expect(f.count).toBe(153);
    expect(f.data).toBeInstanceOf(Float32Array);
    expect(f.data.length).toBe(153 * 4 * 4);
    expect(f.texture).toBeInstanceOf(THREE.DataTexture);
    expect(f.texture.image.width).toBe(153);
    expect(f.texture.image.height).toBe(4);
    expect(f.texture.image.data).toBe(f.data);
    expect(f.texture.format).toBe(THREE.RGBAFormat);
    expect(f.texture.type).toBe(THREE.FloatType);
    expect(f.texture.minFilter).toBe(THREE.NearestFilter);
    expect(f.texture.magFilter).toBe(THREE.NearestFilter);
  });
});
