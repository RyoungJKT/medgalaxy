import { describe, it, expect } from 'vitest';
import diseases from '../data/diseases.json';
import { PAPERS_PER_MOTE } from '../src/utils/lookState';
import {
  DET, FLASH, BURST,
  detonationPush, detonationSpring, burstCount, burstSeeds, flashAt, flashColor,
} from '../src/utils/detonation';
import { buildTourTimeline } from '../src/components/TimeMachine';
import { buildTimeMachineData } from '../src/utils/timeMachineData';

// The real layout is a force layout of radius about 800; the push only needs
// positions, so a deterministic stand-in sphere of the same radius serves, with
// COVID-19's own index from the data.
const idMap = Object.fromEntries(diseases.map((d, i) => [d.id, i]));
const covidIdx = idMap['covid-19'];
const n = diseases.length;
const positions = diseases.map((_, i) => {
  // Golden-angle points on shells of radius 300..800.
  const y = 1 - (2 * (i + 0.5)) / n;
  const s = Math.sqrt(1 - y * y);
  const a = i * 2.399963229728653;
  const R = 300 + 500 * (((i * 37) % 11) / 10);
  return [R * s * Math.cos(a), R * y, R * s * Math.sin(a)];
});
const layoutR = Math.max(...positions.map((p) => Math.hypot(p[0], p[1], p[2])));
const out = new Float32Array(n * 3);
const mag = (o, i) => Math.hypot(o[i * 3], o[i * 3 + 1], o[i * 3 + 2]);
const allZero = (o) => o.every((v) => v === 0);
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

describe('detonationPush', () => {
  it('moves only spheres within 0.45 layout radii of COVID-19, outward along their ray', () => {
    const c = positions[covidIdx];
    detonationPush(positions, covidIdx, DET.peakT, out);
    let moved = 0;
    for (let i = 0; i < n; i++) {
      const d = dist(positions[i], c);
      if (i === covidIdx || d >= DET.reach * layoutR) {
        expect(mag(out, i)).toBe(0);
        continue;
      }
      if (mag(out, i) === 0) continue;
      moved++;
      // Outward: the offset points the same way as the ray from COVID-19.
      const dot = (out[i * 3] * (positions[i][0] - c[0]) + out[i * 3 + 1] * (positions[i][1] - c[1]) +
        out[i * 3 + 2] * (positions[i][2] - c[2])) / (mag(out, i) * d);
      expect(dot).toBeGreaterThan(0.999);
      expect(mag(out, i)).toBeLessThanOrEqual(DET.push * layoutR + 1e-6);
    }
    expect(moved).toBeGreaterThan(0);
  });

  it('falls off linearly with distance: 0.12 R (1 - d / reach) at the peak', () => {
    const c = positions[covidIdx];
    detonationPush(positions, covidIdx, DET.peakT, out);
    for (let i = 0; i < n; i++) {
      if (i === covidIdx) continue;
      const d = dist(positions[i], c);
      const want = d < DET.reach * layoutR ? DET.push * layoutR * (1 - d / (DET.reach * layoutR)) : 0;
      expect(mag(out, i)).toBeCloseTo(want, 3);
    }
  });

  it('falls off with distance', () => {
    const c = positions[covidIdx];
    detonationPush(positions, covidIdx, DET.peakT, out);
    const moved = [];
    for (let i = 0; i < n; i++) if (mag(out, i) > 0) moved.push([dist(positions[i], c), mag(out, i)]);
    moved.sort((a, b) => a[0] - b[0]);
    for (let k = 1; k < moved.length; k++) expect(moved[k][1]).toBeLessThanOrEqual(moved[k - 1][1] + 1e-6);
  });

  it('peaks at up to 0.12 of the layout radius', () => {
    // A sphere almost on top of COVID-19 takes the full push at the peak.
    const pos = positions.map((p) => p.slice());
    const c = pos[covidIdx];
    const j = covidIdx === 0 ? 1 : 0;
    pos[j] = [c[0] + 1e-3, c[1], c[2]];
    const o = new Float32Array(n * 3);
    detonationPush(pos, covidIdx, DET.peakT, o);
    const R = Math.max(...pos.map((p) => Math.hypot(p[0], p[1], p[2])));
    expect(mag(o, j)).toBeCloseTo(DET.push * R, 0);
    expect(detonationSpring(DET.peakT)).toBeCloseTo(1, 6);
  });

  it('springs back: within 0.5 units from 1.4 s, exactly 0 from 1.6 s', () => {
    for (let t = 0; t < 1.4; t += 0.005) {
      detonationPush(positions, covidIdx, t, out);
      for (let i = 0; i < n; i++) expect(Number.isFinite(out[i * 3])).toBe(true);
    }
    for (let t = 1.4; t < 1.6; t += 0.002) {
      detonationPush(positions, covidIdx, t, out);
      for (let i = 0; i < n; i++) expect(mag(out, i)).toBeLessThanOrEqual(0.5);
    }
    for (const t of [1.6, 1.61, 2, 10, 1e6]) {
      out.fill(7);
      detonationPush(positions, covidIdx, t, out);
      expect(allZero(out)).toBe(true);
    }
  });

  it('rebounds inward after the peak (a spring, not a fade)', () => {
    let minS = 1;
    for (let t = DET.peakT; t < 1.4; t += 0.005) minS = Math.min(minS, detonationSpring(t));
    expect(minS).toBeLessThan(0);
  });

  it('a skip, a scrub or an exit (no clock) returns exact zeros, at any moment', () => {
    for (const t of [null, undefined, NaN, -0.001, -5]) {
      out.fill(3);
      detonationPush(positions, covidIdx, t, out);
      expect(allZero(out)).toBe(true);
    }
    out.fill(3);
    detonationPush(positions, -1, DET.peakT, out);
    expect(allZero(out)).toBe(true);
  });

  it('allocates nothing: writes into the array it is given and returns it', () => {
    expect(detonationPush(positions, covidIdx, 0.3, out)).toBe(out);
  });
});

describe('the detonation sits inside the 2020 hold', () => {
  it('the push is over before the hold ends and the tour end is unchanged', () => {
    const data = buildTimeMachineData(diseases);
    const tl = buildTourTimeline(data, data.nYears - 1);
    const cue = tl.cues.find((c) => c.kind === 'shockwave');
    const i = tl.pauses.findIndex((p) => p.kind === 'detonation');
    expect(cue.t).toBeCloseTo(tl.pauseAt[i], 9);
    expect(DET.end).toBeLessThan(tl.pauses[i].hold);
    expect(BURST.dur).toBeLessThan(tl.pauses[i].hold);
    expect(tl.end).toBeCloseTo(30.30, 6);
  });
});

describe('burstCount', () => {
  it('is one mote per PAPERS_PER_MOTE papers, rounded', () => {
    const covid = diseases[covidIdx];
    const papers2020 = covid.yearlyPapers[2020 - covid.yearStart];
    expect(burstCount(papers2020)).toBe(Math.round(papers2020 / PAPERS_PER_MOTE));
    expect(burstCount(0)).toBe(0);
    expect(burstCount(499)).toBe(0);
    expect(burstCount(1500)).toBe(2);
    expect(burstCount(NaN)).toBe(0);
    expect(burstCount(-10)).toBe(0);
  });

  it('seeds are repeatable and in [0, 1)', () => {
    const a = burstSeeds(40);
    const b = burstSeeds(40);
    expect(a.length).toBe(160);
    expect(Array.from(a)).toEqual(Array.from(b));
    for (const v of a) { expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThan(1); }
  });

  it('flies out over 1.2 s', () => {
    expect(BURST.dur).toBe(1.2);
  });
});

describe('the flash', () => {
  it('is timed in milliseconds: 200 ms, zero outside it', () => {
    expect(FLASH.ms).toBe(200);
    expect(flashAt(-1)).toBe(0);
    expect(flashAt(200)).toBe(0);
    expect(flashAt(1000)).toBe(0);
    expect(flashAt(NaN)).toBe(0);
    let peak = 0;
    for (let ms = 0; ms < 200; ms += 1) peak = Math.max(peak, flashAt(ms));
    expect(peak).toBeCloseTo(FLASH.opacity, 2);
    expect(peak).toBeLessThanOrEqual(1);
  });

  it('is twice the size it was (1.4 radii and a floor of 2, doubled)', () => {
    expect(FLASH.radii).toBeCloseTo(2.8, 9);
    expect(FLASH.minScale).toBe(4);
  });

  it('keeps its colour under the bloom threshold, with room for the sphere under it', () => {
    const c = flashColor();
    const lum = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
    expect(lum).toBeLessThanOrEqual(FLASH.lum + 1e-9);
    expect(lum).toBeLessThan(0.85);
    // Normal blending: the result is a mix of the flash and what is under it,
    // so with everything under it at 0.85 or less nothing reaches 1.0.
    const under = 0.85;
    expect(FLASH.opacity * lum + (1 - FLASH.opacity) * under).toBeLessThan(0.9);
    // Still warm white: red leads blue.
    expect(c[0]).toBeGreaterThan(c[2]);
  });
});
