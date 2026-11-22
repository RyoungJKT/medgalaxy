import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { focusFor, blurAt, FOCUS_RANGE_K } from '../src/utils/dofFocus.js';
import { nR, nRM } from '../src/utils/helpers.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const diseases = JSON.parse(fs.readFileSync(path.join(here, '..', 'data/diseases.json'), 'utf8'));
const byId = (id) => diseases.find((d) => d.id === id);

// The selection camera stops 5 papers radii from the centre on a desktop
// (store.selectDisease), whatever the size mode.
const CAM_K = 5;
// The subject may carry at most this share of the full blur anywhere on the
// part of its sphere the camera sees.
const SUBJECT_BLUR = 0.05;

// Every distance from the camera at which the drawn sphere can be seen: from
// its nearest point to its limb (the tangent distance).
function sphereSpan(camDist, r) {
  const near = Math.max(camDist - r, 0);
  const limb = camDist > r ? Math.sqrt(camDist * camDist - r * r) : near;
  return [near, limb];
}

describe('blurAt (the library\'s rule: smoothstep(0, range, |distance - focus|))', () => {
  it('is 0 at the focus distance and 1 a full range away, on both sides', () => {
    expect(blurAt(100, 100, 40)).toBe(0);
    expect(blurAt(140, 100, 40)).toBe(1);
    expect(blurAt(60, 100, 40)).toBe(1);
    expect(blurAt(500, 100, 40)).toBe(1);
  });
  it('is one half at half the range', () => {
    expect(blurAt(120, 100, 40)).toBeCloseTo(0.5, 10);
  });
});

describe('focusFor: the selected disease is in focus', () => {
  it('keeps the visible sphere under 5 percent of the full blur for every disease, in the Papers view', () => {
    for (const d of diseases) {
      const r = nR(d.papers);
      const camDist = CAM_K * r;
      const f = focusFor(camDist, r, r);
      for (const dist of sphereSpan(camDist, r)) {
        expect(blurAt(dist, f.distance, f.range), `${d.id} at ${dist}`).toBeLessThanOrEqual(SUBJECT_BLUR);
      }
    }
  });

  it('keeps the visible sphere and the ring under 5 percent in the Mortality view, where the sphere has its deaths size', () => {
    for (const d of diseases) {
      const ring = nR(d.papers);
      const r = nRM(d.mortality || 0);
      const camDist = CAM_K * ring;
      const f = focusFor(camDist, r, ring);
      for (const dist of sphereSpan(camDist, r)) {
        expect(blurAt(dist, f.distance, f.range), `${d.id} sphere at ${dist}`).toBeLessThanOrEqual(SUBJECT_BLUR);
      }
      // The ring is drawn in front of its sphere, at the centre moved toward
      // the camera by the sphere's radius.
      const ringDist = Math.max(camDist - r, 0);
      expect(blurAt(ringDist, f.distance, f.range), `${d.id} ring`).toBeLessThanOrEqual(SUBJECT_BLUR);
    }
  });

  it('still blurs what is far behind the subject', () => {
    const d = byId('breast-cancer');
    const r = nR(d.papers);
    const camDist = CAM_K * r;
    const f = focusFor(camDist, r, r);
    expect(blurAt(camDist + f.range + r, f.distance, f.range)).toBe(1);
    // The far side of the field (the layout is a sphere of radius 800).
    expect(blurAt(camDist + 800, f.distance, f.range)).toBe(1);
  });

  it('the range grows with the subject, FOCUS_RANGE_K radii of the larger of sphere and ring', () => {
    const a = focusFor(500, 20, 20);
    const b = focusFor(500, 40, 20);
    const c = focusFor(500, 5, 40);
    expect(a.range).toBeCloseTo(FOCUS_RANGE_K * 20, 10);
    expect(b.range).toBeCloseTo(FOCUS_RANGE_K * 40, 10);
    expect(c.range).toBeCloseTo(FOCUS_RANGE_K * 40, 10);
  });

  it('never returns a zero or negative range or a negative distance', () => {
    for (const [cd, r, ring] of [[0, 0, 0], [0, 10, 10], [3, 50, 10], [1e-6, 0, 0], [100, 0, 0]]) {
      const f = focusFor(cd, r, ring);
      expect(f.range).toBeGreaterThan(0);
      expect(f.distance).toBeGreaterThanOrEqual(0);
      expect(Number.isFinite(f.range) && Number.isFinite(f.distance)).toBe(true);
    }
  });

  it('writes into the object it is given and returns it', () => {
    const out = { distance: -1, range: -1 };
    expect(focusFor(100, 10, 10, out)).toBe(out);
    expect(out.distance).toBeGreaterThan(0);
  });
});

describe('PostFX uses it', () => {
  const src = fs.readFileSync(path.join(here, '..', 'src/components/PostFX.jsx'), 'utf8');
  it('sets the focus distance and the focus range from focusFor on the selected disease', () => {
    expect(src).toContain('focusFor(');
    expect(src).toMatch(/cocMaterial\.focusDistance\s*=/);
    expect(src).toMatch(/cocMaterial\.focusRange\s*=/);
  });
  it('no longer hands the library the 0.04 focus range that blurred the whole frame', () => {
    expect(src).not.toMatch(/focalLength=\{0\.04\}/);
  });
});
