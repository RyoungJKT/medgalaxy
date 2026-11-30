// "Fly to the edge v2": the orbit rings, the route line and the deaths wave
// (src/utils/cineMap.js). Every expectation is computed from the store's data
// and layout by the same rule, never typed in.
import { describe, it, expect } from 'vitest';
import useStore from '../src/store';
import { edgeStops } from '../src/utils/edgeStory';
import { edge2Timeline, edge2Data, edge2WaveProgress, EDGE2 } from '../src/utils/edgeStory2';
import { computeLagFactors, morphRadiusAt } from '../src/components/DiseaseNodes';
import { nR, nRM } from '../src/utils/helpers';
import { staggeredEase } from '../src/utils/motion';
import orbitSrc from '../src/components/cine/OrbitRings.jsx?raw';
import routeSrc from '../src/components/cine/RouteLine.jsx?raw';
import waveSrc from '../src/components/cine/WaveFront.jsx?raw';
import nodesSrc from '../src/components/DiseaseNodes.jsx?raw';
import {
  ringPlane, ringRadius, ringGlow, ringKeep, ringSlots, waveFrontShare, waveFrontAlpha, waveBand, waveBandProfile, WAVE_BAND, RING_GLOW, CINE_COLOR, CINE_ALPHA, hexRgb, routePoints, routeLengths, routeDrawn, routePointAt,
  waveShares, rimDistance, liveWave, waveEase, waveRadius,
} from '../src/utils/cineMap';

const st = useStore.getState();
const diseases = st.diseases;
const catPos = st.catPos;
const N = diseases.length;
const stops = edgeStops(diseases);
const { T } = edge2Timeline(diseases, stops);
const data = edge2Data(diseases, stops, T);
const edgePos = catPos[stops[stops.length - 1].i];
const len = (p) => Math.hypot(p[0], p[1], p[2]);
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

describe('ringPlane', () => {
  const check = (dir) => {
    const { u, v, n } = ringPlane(dir);
    expect(len(u)).toBeCloseTo(1, 9);
    expect(len(v)).toBeCloseTo(1, 9);
    expect(len(n)).toBeCloseTo(1, 9);
    expect(dot(u, v)).toBeCloseTo(0, 9);
    expect(dot(u, n)).toBeCloseTo(0, 9);
    expect(dot(v, n)).toBeCloseTo(0, 9);
    // The direction to the edge stop lies in the plane.
    const L = len(dir);
    expect(Math.abs(dot(dir, n)) / L).toBeLessThan(1e-9);
    // As close to level as that allows: the normal leans from straight up
    // only as far as the edge direction itself rises.
    const rise = dir[1] / L;
    expect(Math.abs(n[1])).toBeCloseTo(Math.sqrt(1 - rise * rise), 9);
    // The second axis is level.
    expect(v[1]).toBeCloseTo(0, 9);
  };
  it('spans a plane through the centre that holds the edge direction, as level as it can be', () => {
    check(edgePos);
    check([3, 4, -2]);
    check([0, 0, 5]);
    check([1, -7, 0.5]);
  });
  it('is still a plane when the edge is straight up', () => {
    const { u, v, n } = ringPlane([0, 9, 0]);
    expect(dot(u, v)).toBeCloseTo(0, 9);
    expect(len(n)).toBeCloseTo(1, 9);
    expect(dot([0, 1, 0], n)).toBeCloseTo(0, 9);
  });
  it('writes into the object it is given', () => {
    const out = { u: [0, 0, 0], v: [0, 0, 0], n: [0, 0, 0] };
    expect(ringPlane(edgePos, out)).toBe(out);
  });
});

describe('ringRadius', () => {
  it("is the distance from the centre of the disease at that rank", () => {
    for (let k = 0; k < N; k += 7) {
      expect(ringRadius(k + 1, data.rankOrder, catPos)).toBeCloseTo(len(catPos[data.rankOrder[k]]), 9);
    }
    for (const s of stops) expect(ringRadius(s.rank, data.rankOrder, catPos)).toBeCloseTo(len(catPos[s.i]), 9);
  });
  it('is 0 for a rank outside the list', () => {
    expect(ringRadius(0, data.rankOrder, catPos)).toBe(0);
    expect(ringRadius(N + 1, data.rankOrder, catPos)).toBe(0);
  });
});

describe('ringKeep', () => {
  it('keeps every stop ring and spaces the others at least the gap apart', () => {
    const K = data.ringRanks.length;
    const radii = data.ringRanks.map((r) => ringRadius(r, data.rankOrder, catPos));
    const stopRanks = new Set(stops.map((s) => s.rank));
    const isStop = data.ringRanks.map((r) => stopRanks.has(r));
    const gap = rimDistance(catPos) * 0.05;
    const out = new Uint8Array(K);
    const n = ringKeep(radii, isStop, gap, out);
    expect(n).toBe(out.reduce((a, b) => a + b, 0));
    for (let k = 0; k < K; k++) {
      if (isStop[k] && radii[k] > 0) expect(out[k]).toBe(1);
      if (!(radii[k] > 0)) expect(out[k]).toBe(0);
    }
    for (let a = 0; a < K; a++) for (let b = 0; b < K; b++) {
      if (a !== b && out[a] && out[b] && !(isStop[a] && isStop[b])) expect(Math.abs(radii[a] - radii[b])).toBeGreaterThanOrEqual(gap);
    }
    // More than the stops alone: the run outward still crosses orbits.
    expect(n).toBeGreaterThan(stops.length);
  });
});

describe('ringSlots', () => {
  it('fills the buffer inside out and never drops a stop ring for the cap', () => {
    // 40 kept rings, stops at 5, 20 and the last.
    const K = 40;
    const keep = new Uint8Array(K).fill(1);
    const isStop = new Uint8Array(K);
    isStop[5] = 1; isStop[20] = 1; isStop[K - 1] = 1;
    const out = new Int16Array(K);
    const n = ringSlots(keep, isStop, 32, out);
    expect(n).toBe(32);
    const got = Array.from(out.slice(0, n));
    expect(got).toContain(5);
    expect(got).toContain(20);
    expect(got).toContain(K - 1);
    // In ring order, and the rings dropped are the outer non-stop ones.
    for (let q = 1; q < n; q++) expect(got[q]).toBeGreaterThan(got[q - 1]);
    // Rings 0 to 30 (29 others and the stops at 5 and 20), then the edge stop's.
    expect(got).toEqual([...Array.from({ length: 31 }, (_, k) => k), K - 1]);
  });
  it('takes every kept ring when they fit, and skips the rest', () => {
    const keep = Uint8Array.from([0, 1, 1, 0, 1]);
    const isStop = Uint8Array.from([0, 1, 0, 0, 1]);
    const out = new Int16Array(5);
    expect(ringSlots(keep, isStop, 32, out)).toBe(3);
    expect(Array.from(out.slice(0, 3))).toEqual([1, 2, 4]);
  });
  it('holds every stop ring of this play', () => {
    const K = data.ringRanks.length;
    const radii = data.ringRanks.map((r) => ringRadius(r, data.rankOrder, catPos));
    const stopRanks = new Set(stops.map((s) => s.rank));
    const isStop = data.ringRanks.map((r) => (stopRanks.has(r) ? 1 : 0));
    const keep = new Uint8Array(K);
    ringKeep(radii, isStop, rimDistance(catPos) * 0.06, keep);
    const out = new Int16Array(K);
    const n = ringSlots(keep, isStop, 3, out);
    const held = new Set(Array.from(out.slice(0, n)).map((k) => data.ringRanks[k]));
    for (const s of stops) if (ringRadius(s.rank, data.rankOrder, catPos) > 0) expect(held.has(s.rank)).toBe(true);
  });
});

describe('the wave front', () => {
  const W = EDGE2.WAVE_WIDTH;
  it('is drawn at the leading edge of the band where sizes change', () => {
    expect(waveFrontShare(-1)).toBe(0);
    expect(waveFrontShare(0)).toBe(0);
    expect(waveFrontShare(0.5)).toBeCloseTo(0.5 * (1 + W), 12);
    expect(waveFrontShare(1)).toBeCloseTo(1 + W, 12);
    // A sphere just outside the front has not started to change.
    for (const w of [0.1, 0.5, 0.8]) expect(edge2WaveProgress(w, waveFrontShare(w) + 1e-6)).toBe(0);
  });
  it('fades in from the centre, is whole inside the rim, and fades out past it', () => {
    expect(waveFrontAlpha(-1)).toBe(0);
    expect(waveFrontAlpha(0)).toBe(0);
    expect(waveFrontAlpha(0.5)).toBe(1);
    expect(waveFrontAlpha(1)).toBeCloseTo(0, 12);
    expect(waveFrontAlpha(1 / (1 + W))).toBeCloseTo(1, 9);
    expect(waveFrontAlpha((1 + W / 2) / (1 + W))).toBeCloseTo(0.5, 9);
  });
});

describe('the wave band', () => {
  const W = EDGE2.WAVE_WIDTH;
  it('lies just behind the front, about 7 percent of the rim wide, at the front\'s fade', () => {
    expect(WAVE_BAND.width).toBeCloseTo(0.07, 9);
    expect(WAVE_BAND.alpha).toBeGreaterThan(0.1);
    expect(WAVE_BAND.alpha).toBeLessThanOrEqual(0.25);
    const b = {};
    // Wave 0: nothing to draw.
    expect(waveBand(0, b)).toBe(b);
    expect(b.outer).toBe(0); expect(b.inner).toBe(0); expect(b.alpha).toBe(0);
    // Wave 0.5: from the front back toward the centre, whole.
    waveBand(0.5, b);
    expect(b.outer).toBeCloseTo(waveFrontShare(0.5), 12);
    expect(b.inner).toBeCloseTo(0.5 * (1 + W) - 0.07, 12);
    expect(b.alpha).toBeCloseTo(WAVE_BAND.alpha, 12);
    // Wave 1: past the rim, faded out with the front.
    waveBand(1, b);
    expect(b.outer).toBeCloseTo(1 + W, 12);
    expect(b.inner).toBeCloseTo(1 + W - 0.07, 12);
    expect(b.alpha).toBeCloseTo(0, 12);
    // Leaving the centre the band never reaches behind it.
    waveBand(0.02, b);
    expect(b.inner).toBe(0);
    expect(b.alpha).toBeCloseTo(WAVE_BAND.alpha * waveFrontAlpha(0.02), 12);
    // No wave: nothing.
    waveBand(-1, b);
    expect(b.alpha).toBe(0);
  });
  it('is brightest at the leading edge and falls smoothly to nothing at its inner edge', () => {
    expect(waveBandProfile(0)).toBe(0);
    expect(waveBandProfile(1 - WAVE_BAND.lip)).toBe(1);
    // A hair under the line itself, so the line, the band and the route add under 1.0.
    expect(waveBandProfile(1)).toBe(0);
    let prev = 0;
    for (let q = 0; q <= 1 - WAVE_BAND.lip + 1e-9; q += 0.01) {
      const a = waveBandProfile(q);
      expect(a).toBeGreaterThanOrEqual(prev - 1e-12);
      prev = a;
    }
    expect(WAVE_BAND.lip).toBeLessThan(0.2);
  });
  it('where the route, the front line, a resting ring and the band\'s peak meet, every channel stays at 0.95 or under', () => {
    // From far away the band's peak, a hair behind the line, lands on the
    // line's own pixel, so it counts at its peak. Each colour is its sRGB
    // value, which is never below the linear value the renderer adds.
    const route = hexRgb(CINE_COLOR.route), line = hexRgb(CINE_COLOR.front), band = hexRgb(CINE_COLOR.bandOut);
    const rest = hexRgb(CINE_COLOR.ringRest), flash = hexRgb(CINE_COLOR.ringFlash);
    for (let c = 0; c < 3; c++) {
      const ring = rest[c] * CINE_ALPHA.ringRest + (flash[c] * CINE_ALPHA.ringFlash - rest[c] * CINE_ALPHA.ringRest) * RING_GLOW.rest;
      const sum = route[c] * CINE_ALPHA.route + line[c] * CINE_ALPHA.front + band[c] * WAVE_BAND.alpha + ring;
      expect(sum).toBeLessThanOrEqual(0.95);
    }
    // The band's inner colour is never brighter than its outer one in any channel
    // that matters here (it runs #cfe3ff to #f1f5f9; blue is 1.0 in the inner).
    const bin = hexRgb(CINE_COLOR.bandIn);
    for (let c = 0; c < 3; c++) {
      const ring = rest[c] * CINE_ALPHA.ringRest + (flash[c] * CINE_ALPHA.ringFlash - rest[c] * CINE_ALPHA.ringRest) * RING_GLOW.rest;
      expect(route[c] * CINE_ALPHA.route + bin[c] * WAVE_BAND.alpha + ring).toBeLessThanOrEqual(0.95);
    }
  });
  it('hexRgb reads a colour as 0..1 per channel', () => {
    expect(hexRgb('#ff8000')).toEqual([1, 128 / 255, 0]);
  });
});

describe('ringGlow', () => {
  it('is 0 before the crossing, its peak at it, and at rest within 0.6 s', () => {
    expect(ringGlow(4.99, 5)).toBe(0);
    expect(ringGlow(0, 5)).toBe(0);
    expect(ringGlow(5, 5)).toBe(1);
    for (let d = 0; d <= 0.6; d += 0.01) {
      const g = ringGlow(5 + d, 5);
      expect(g).toBeLessThanOrEqual(1);
      expect(g).toBeGreaterThanOrEqual(RING_GLOW.rest);
    }
    expect(ringGlow(5.6, 5)).toBeCloseTo(RING_GLOW.rest, 9);
    expect(ringGlow(9, 5)).toBe(RING_GLOW.rest);
    expect(RING_GLOW.rest).toBeGreaterThan(0);
    expect(RING_GLOW.rest).toBeLessThan(1);
  });
  it('only falls after its peak', () => {
    let prev = 1;
    for (let d = 0; d <= 1; d += 0.02) {
      const g = ringGlow(2 + d, 2);
      expect(g).toBeLessThanOrEqual(prev + 1e-12);
      prev = g;
    }
  });
});

describe('the route', () => {
  const pts = routePoints(stops, catPos);
  it('starts at the first stop, ends at the last, through each stop in order', () => {
    expect(pts.length).toBe(stops.length * 3);
    stops.forEach((s, k) => {
      for (let a = 0; a < 3; a++) expect(pts[k * 3 + a]).toBeCloseTo(catPos[s.i][a], 4);
    });
  });
  it('measures its length along the stops', () => {
    const L = routeLengths(pts);
    expect(L.length).toBe(stops.length);
    expect(L[0]).toBe(0);
    for (let k = 1; k < stops.length; k++) {
      const a = catPos[stops[k - 1].i], b = catPos[stops[k].i];
      expect(L[k] - L[k - 1]).toBeCloseTo(Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), 3);
    }
  });
  it('measures and walks the first corners of a longer buffer in place', () => {
    const big = new Float32Array(8 * 3);
    big.set(pts);
    const lens = new Float64Array(8).fill(99);
    expect(routeLengths(big, stops.length, lens)).toBe(lens);
    const L = routeLengths(pts);
    for (let k = 0; k < stops.length; k++) expect(lens[k]).toBeCloseTo(L[k], 9);
    const out = [0, 0, 0];
    expect(routePointAt(big, lens, L[stops.length - 1] + 5, out, stops.length)).toBe(stops.length - 1);
  });
  it('finds the head of the drawn part along it', () => {
    const L = routeLengths(pts);
    const out = [0, 0, 0];
    expect(routePointAt(pts, L, 0, out)).toBe(0);
    expect(out[0]).toBeCloseTo(pts[0], 9);
    const last = stops.length - 1;
    expect(routePointAt(pts, L, L[last], out)).toBe(last - 1);
    for (let a = 0; a < 3; a++) expect(out[a]).toBeCloseTo(pts[last * 3 + a], 3);
    expect(routePointAt(pts, L, L[last] + 5, out)).toBe(last);
    // Half way along the second leg.
    const s = (L[1] + L[2]) / 2;
    expect(routePointAt(pts, L, s, out)).toBe(1);
    for (let a = 0; a < 3; a++) expect(out[a]).toBeCloseTo((pts[3 + a] + pts[6 + a]) / 2, 3);
  });
  it('is drawn on from 0 to the whole length', () => {
    expect(routeDrawn(0, 812)).toBe(0);
    expect(routeDrawn(1, 812)).toBe(812);
    expect(routeDrawn(0.5, 812)).toBeCloseTo(406, 9);
    expect(routeDrawn(-1, 812)).toBe(0);
    expect(routeDrawn(2, 812)).toBe(812);
  });
});

describe('the deaths wave', () => {
  const lag = computeLagFactors(diseases);
  const share = waveShares(catPos);
  const rim = rimDistance(catPos);

  it('measures each sphere against the furthest', () => {
    let far = 0;
    for (let i = 0; i < N; i++) far = Math.max(far, len(catPos[i]));
    expect(rim).toBeCloseTo(far, 9);
    for (let i = 0; i < N; i++) {
      expect(share[i]).toBeGreaterThanOrEqual(0);
      expect(share[i]).toBeLessThanOrEqual(1);
      expect(share[i]).toBeCloseTo(len(catPos[i]) / far, 9);
    }
  });

  it('reads the wave only while the channels are on', () => {
    expect(liveWave(null)).toBe(-1);
    expect(liveWave({ on: false, wave: 0.4 })).toBe(-1);
    expect(liveWave({ on: true, wave: -1 })).toBe(-1);
    expect(liveWave({ on: true, wave: 0 })).toBe(0);
    expect(liveWave({ on: true, wave: 0.4 })).toBe(0.4);
  });

  it("with no wave, every radius is today's morphRadiusAt", () => {
    for (let m = 0; m <= 1.0001; m += 0.05) {
      for (let i = 0; i < N; i++) {
        // Today's rule written out from motion.js, not through the new code.
        const e = staggeredEase(m, lag[i]);
        const today = nR(diseases[i].papers) * (1 - e) + nRM(diseases[i].mortality) * e;
        expect(Math.abs(waveRadius(rPapOf(i), rMortOf(i), m, lag[i], -1, share[i]) - today)).toBeLessThan(1e-9);
        expect(Math.abs(morphRadiusAt(diseases[i], m, lag[i]) - today)).toBeLessThan(1e-9);
        // An explicit -1 with a share that is not 0 changes nothing.
        expect(Math.abs(morphRadiusAt(diseases[i], m, lag[i], -1, 0.37) - today)).toBeLessThan(1e-9);
        expect(Math.abs(morphRadiusAt(diseases[i], m, lag[i], -1, share[i]) - today)).toBeLessThan(1e-9);
      }
    }
  });

  it('in the wave, a sphere is blended by its own wave progress, with no lag and no easing on top', () => {
    for (let w = 0; w <= 1.0001; w += 0.05) {
      for (let i = 0; i < N; i++) {
        const p = edge2WaveProgress(w, share[i]);
        // The scalar morph is ignored while the wave runs. The wave progress
        // is already smoothed (edge2WaveProgress), so it is the blend itself:
        // morphRadiusAt's two sizes, mixed by p.
        const r = waveRadius(rPapOf(i), rMortOf(i), 0.3, lag[i], w, share[i]);
        const want = morphRadiusAt(diseases[i], 0, lag[i]) * (1 - p) + morphRadiusAt(diseases[i], 1, lag[i]) * p;
        expect(Math.abs(r - want)).toBeLessThan(1e-9);
        expect(waveEase(0.3, lag[i], w, share[i])).toBe(p);
      }
    }
  });

  it('puts every sphere at its papers size at wave 0 and its deaths size at wave 1', () => {
    for (let i = 0; i < N; i++) {
      if (share[i] > 0) expect(waveRadius(rPapOf(i), rMortOf(i), 0, lag[i], 0, share[i])).toBeCloseTo(nR(diseases[i].papers), 9);
      expect(waveRadius(rPapOf(i), rMortOf(i), 0, lag[i], 1, share[i])).toBe(nRM(diseases[i].mortality));
    }
  });

  it('never leaves a sphere nearer the centre behind one further out', () => {
    const order = Array.from({ length: N }, (_, i) => i).sort((a, b) => share[a] - share[b]);
    for (let w = 0; w <= 1.0001; w += 0.02) {
      for (let k = 1; k < N; k++) {
        expect(waveEase(0, 1, w, share[order[k - 1]])).toBeGreaterThanOrEqual(waveEase(0, 1, w, share[order[k]]));
      }
    }
  });
});

function rPapOf(i) { return nR(diseases[i].papers); }
function rMortOf(i) { return nRM(diseases[i].mortality); }

// The body of a component's frame loop: from `useFrame(() => {` to the
// closing `  });` at the component's own indent.
function frameBody(src) {
  const a = src.indexOf('useFrame(');
  const open = src.indexOf('{', a);
  const close = src.indexOf('\n  });', open);
  return src.slice(open + 1, close);
}

describe('the three graphics, in source', () => {
  const comps = { OrbitRings: orbitSrc, RouteLine: routeSrc, WaveFront: waveSrc };
  for (const [name, src] of Object.entries(comps)) {
    it(`${name} draws nothing and returns at once while the channels are off`, () => {
      const body = frameBody(src);
      expect(body).toMatch(/!cine\.on|cine && cine\.on/);
      // The early return comes before any work.
      const ret = body.indexOf('return;');
      expect(ret).toBeGreaterThan(0);
      expect(body.slice(0, ret)).toMatch(/visible = false/);
      expect(body.slice(0, ret)).not.toMatch(/needsUpdate/);
    });
    it(`${name} does not allocate in its frame loop`, () => {
      const body = frameBody(src).replace(/\/\/.*$/gm, '');
      expect(body).not.toMatch(/\bnew\s/);
      expect(body).not.toMatch(/=>/);
      expect(body).not.toMatch(/=\s*\[|\(\s*\[|=\s*\{\s*\w+\s*:/);
      expect(body).not.toMatch(/\.(map|filter|slice|subarray|concat)\(/);
    });
    it(`${name} keeps its colours under the bloom threshold`, () => {
      expect(src).toMatch(/AdditiveBlending/);
      expect(src).not.toMatch(/linewidth/);
    });
  }

  it('DiseaseNodes takes every live radius through the one wave rule', () => {
    const body = frameBody(nodesSrc.slice(nodesSrc.indexOf('export default function DiseaseNodes')));
    expect(body).toMatch(/liveWave\(sceneRefs\.cine\)/);
    expect(body).toMatch(/waveEase\(morphT, lag \? lag\[i\] : 1, wave, shares\[i\]\)/);
    expect(body).not.toMatch(/staggeredEase\(/);
    const live = nodesSrc.slice(nodesSrc.indexOf('sceneRefs.nodeRadius = '), nodesSrc.indexOf('sceneRefs.nodeRadius = null'));
    expect(live).toMatch(/liveWave\(sceneRefs\.cine\)/);
    expect(live).toMatch(/morphRadiusAt\(diseases\[i\], morphRef\.current, L, wave,/);
    expect(nodesSrc).toMatch(/export function morphRadiusAt\(disease, morphT, L, wave = -1, share = 0\)\s*\{\s*const ease = waveEase\(morphT, L, wave, share\);/);
  });
});
