// "Fly to the edge v2": the map graphics of the run outward and the look
// back, as plain numbers. The orbit rings (one thin circle per ring rank, at
// that disease's distance from the centre), the route line (through the four
// stops in order, drawn on from the centre) and the deaths wave (a front that
// leaves the centre; each sphere takes its deaths size as the front passes
// it). All three graphics lie in one plane, ringPlane, so from the look back
// they read as one set of orbits seen at an angle. Pure: the components in
// src/components/cine/ and DiseaseNodes.jsx read these.
import { staggeredEase } from './motion';
import { edge2WaveProgress, EDGE2 } from './edgeStory2';

const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);

/**
 * The plane of the rings: through the map's centre (the origin), holding the
 * direction to the edge stop, and as close to level as that allows. Into
 * `out` { u, v, n }: `u` the unit direction to the edge stop, `v` the level
 * unit axis across it, `n` the plane's unit normal (the one leaning least
 * from straight up). An edge straight above or below the centre gives the
 * plane through it and the z axis.
 */
export function ringPlane(edgePos, out = { u: [0, 0, 0], v: [0, 0, 0], n: [0, 0, 0] }) {
  const L = Math.hypot(edgePos[0], edgePos[1], edgePos[2]);
  const { u, v, n } = out;
  if (!(L > 0)) {
    u[0] = 1; u[1] = 0; u[2] = 0;
    v[0] = 0; v[1] = 0; v[2] = 1;
    n[0] = 0; n[1] = 1; n[2] = 0;
    return out;
  }
  u[0] = edgePos[0] / L; u[1] = edgePos[1] / L; u[2] = edgePos[2] / L;
  // v: level and across u, the normalised (up x u) turned into the plane.
  let vx = u[2], vz = -u[0];
  const h = Math.hypot(vx, vz);
  if (h < 1e-9) { vx = 0; vz = 1; } else { vx /= h; vz /= h; }
  v[0] = vx; v[1] = 0; v[2] = vz;
  // n = u x v.
  n[0] = u[1] * v[2] - u[2] * v[1];
  n[1] = u[2] * v[0] - u[0] * v[2];
  n[2] = u[0] * v[1] - u[1] * v[0];
  if (n[1] < 0) { n[0] = -n[0]; n[1] = -n[1]; n[2] = -n[2]; }
  return out;
}

/** The distance from the centre of the disease at `rank` (1 is the most studied); 0 off the list. */
export function ringRadius(rank, rankOrder, catPos) {
  const k = rank - 1;
  if (!(k >= 0 && k < rankOrder.length)) return 0;
  const p = catPos[rankOrder[k]];
  return p ? Math.hypot(p[0], p[1], p[2]) : 0;
}

/**
 * Which ring ranks get a circle, so the outer orbits (where the layout packs
 * the less studied diseases close together) do not crowd into a band: every
 * stop's ring, then each other ring at least `minGap` (same units as the
 * radii) from every ring already kept, innermost first. A radius of 0 (rank 1,
 * at the centre) gets none. Into `out` (1 keep, 0 not); returns the count kept.
 */
export function ringKeep(radii, isStop, minGap, out, K = radii.length) {
  let kept = 0;
  for (let k = 0; k < K; k++) {
    out[k] = isStop[k] && radii[k] > 0 ? 1 : 0;
    kept += out[k];
  }
  for (let k = 0; k < K; k++) {
    if (out[k] || !(radii[k] > 0)) continue;
    let ok = true;
    for (let j = 0; j < K && ok; j++) if (out[j] && Math.abs(radii[j] - radii[k]) < minGap) ok = false;
    if (ok) { out[k] = 1; kept++; }
  }
  return kept;
}

/**
 * The slots of the rings drawn, when the buffer holds `max`: every kept stop
 * ring first, then the other kept rings innermost first, so a cap drops
 * outer rings that are not a stop's, never a stop's. Into `out` the ring
 * indices, in ring order (inside out); returns how many.
 */
export function ringSlots(keep, isStop, max, out, K = keep.length) {
  let stopsKept = 0;
  for (let k = 0; k < K; k++) if (keep[k] && isStop[k]) stopsKept++;
  let room = max - stopsKept;
  let n = 0;
  for (let k = 0; k < K && n < max; k++) {
    if (!keep[k]) continue;
    if (isStop[k]) { out[n++] = k; continue; }
    if (room > 0) { out[n++] = k; room--; }
  }
  return n;
}

// A ring's glow: 0 before the counter crosses it, 1 at the crossing, falling
// to `rest` over `settle` seconds and staying there.
export const RING_GLOW = Object.freeze({ rest: 0.15, settle: 0.6 });

/** The glow of a ring crossed at story time `crossedAt`, at story time `t`. */
export function ringGlow(t, crossedAt) {
  const d = t - crossedAt;
  if (!(d >= 0)) return 0;
  if (d >= RING_GLOW.settle) return RING_GLOW.rest;
  const q = 1 - d / RING_GLOW.settle;
  return RING_GLOW.rest + (1 - RING_GLOW.rest) * q * q;
}

/** The route's corners: each stop's resting place, in order, flat (x, y, z per stop). */
export function routePoints(stops, catPos) {
  const out = new Float32Array(stops.length * 3);
  stops.forEach((s, k) => {
    const p = catPos[s.i];
    out[k * 3] = p[0]; out[k * 3 + 1] = p[1]; out[k * 3 + 2] = p[2];
  });
  return out;
}

/**
 * The distance along the route at each corner: 0 at the first stop, the
 * whole length at the last. The first `m` corners of `pts`, into `out`.
 */
export function routeLengths(pts, m = pts.length / 3, out = new Float64Array(m)) {
  if (m > 0) out[0] = 0;
  for (let k = 1; k < m; k++) {
    const dx = pts[k * 3] - pts[k * 3 - 3];
    const dy = pts[k * 3 + 1] - pts[k * 3 - 2];
    const dz = pts[k * 3 + 2] - pts[k * 3 - 1];
    out[k] = out[k - 1] + Math.hypot(dx, dy, dz);
  }
  return out;
}

/** How much of a route `total` long is drawn at `route` (0..1). */
export function routeDrawn(route, total) {
  return clamp01(route) * total;
}

/**
 * The point `s` along the route of `m` corners, into `out` (x, y, z);
 * returns the index of the corner it follows (the last corner when `s`
 * passes the end).
 */
export function routePointAt(pts, lengths, s, out, m = lengths.length) {
  if (!m) { out[0] = 0; out[1] = 0; out[2] = 0; return -1; }
  if (!(s > 0)) { out[0] = pts[0]; out[1] = pts[1]; out[2] = pts[2]; return 0; }
  for (let k = 1; k < m; k++) {
    if (s > lengths[k]) continue;
    const span = lengths[k] - lengths[k - 1];
    const f = span > 0 ? (s - lengths[k - 1]) / span : 1;
    for (let a = 0; a < 3; a++) out[a] = pts[(k - 1) * 3 + a] + (pts[k * 3 + a] - pts[(k - 1) * 3 + a]) * f;
    return k - 1;
  }
  const e = (m - 1) * 3;
  out[0] = pts[e]; out[1] = pts[e + 1]; out[2] = pts[e + 2];
  return m - 1;
}

/** The furthest resting distance from the centre: the rim. */
export function rimDistance(catPos) {
  let far = 0;
  for (let i = 0; i < catPos.length; i++) {
    const p = catPos[i];
    const d = Math.hypot(p[0], p[1], p[2]);
    if (d > far) far = d;
  }
  return far;
}

/** Each sphere's resting distance from the centre over the rim's (0..1), the share the wave reads. */
export function waveShares(catPos) {
  const far = rimDistance(catPos);
  const out = new Float64Array(catPos.length);
  for (let i = 0; i < catPos.length; i++) {
    const p = catPos[i];
    out[i] = far > 0 ? Math.hypot(p[0], p[1], p[2]) / far : 0;
  }
  return out;
}

/** The wave front from the channels (sceneRefs.cine): -1 unless a play is on and its wave runs. */
export function liveWave(cine) {
  return cine && cine.on && cine.wave >= 0 ? cine.wave : -1;
}

/**
 * A sphere's papers to deaths progress, 0..1: with no wave (`wave` -1) the
 * mass-lagged staggeredEase of the scalar morph, as always; in the wave its
 * own progress where the front stands, with no lag.
 */
export function waveEase(morphT, L, wave, share) {
  return wave >= 0 ? edge2WaveProgress(wave, share) : staggeredEase(morphT, L);
}

/** A sphere's radius from its two sizes by the rule above (morphRadiusAt's blend). */
export function waveRadius(rPap, rMort, morphT, L, wave, share) {
  const e = waveEase(morphT, L, wave, share);
  return rPap * (1 - e) + rMort * e;
}

// The wave front's fade in as it leaves the centre, a share of the wave.
export const FRONT_IN = 0.06;

/**
 * Where the wave's front is drawn, as a share of the rim's distance: the
 * leading edge of the band in which sizes change (edge2WaveProgress), so a
 * sphere starts to change only once the front has passed it. 0 with no wave.
 */
export function waveFrontShare(wave) {
  return wave >= 0 ? wave * (1 + EDGE2.WAVE_WIDTH) : 0;
}

/**
 * The front's opacity, 0..1 of its full value: 0 with no wave and at wave 0,
 * fading in over FRONT_IN, whole while inside the rim, fading out as it runs
 * on past the rim (share 1 to 1 + WAVE_WIDTH, the end of the wave).
 */
export function waveFrontAlpha(wave) {
  if (!(wave > 0)) return 0;
  const s = waveFrontShare(wave);
  const inA = wave < FRONT_IN ? wave / FRONT_IN : 1;
  const outA = s <= 1 ? 1 : Math.max(0, (1 + EDGE2.WAVE_WIDTH - s) / EDGE2.WAVE_WIDTH);
  return Math.min(inA, outA);
}

// The colours and opacities of the three map graphics, shared by their
// components and by the test that adds them where they cross. All are
// additive: where the route, the wave's front line, a resting orbit ring and
// the band's peak meet on one pixel (from far away the band's peak lands on
// the line's own pixel) every channel stays at 0.95 or under, below the bloom
// threshold of 1.0 (PostFX.jsx).
export const CINE_COLOR = Object.freeze({
  route: '#cfe3ff', front: '#f1f5f9', bandIn: '#cfe3ff', bandOut: '#f1f5f9', ringRest: '#94a3b8', ringFlash: '#f1f5f9',
});
export const CINE_ALPHA = Object.freeze({ route: 0.35, front: 0.32, ringRest: 0.1, ringFlash: 0.5 });

/** A '#rrggbb' colour as [r, g, b], 0..1 each (sRGB). */
export function hexRgb(hex) {
  const n = parseInt(String(hex).replace('#', ''), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

// The soft band of glow behind the wave's front (toward the centre), so the
// front reads as a wave sweeping outward: `width` its depth as a share of the
// rim's distance, `alpha` its peak opacity, `lip` the share of its depth over
// which it falls from its peak to 0 at the front's own line, so where the
// line, the band and the route cross the colours still add under 1.0.
export const WAVE_BAND = Object.freeze({ width: 0.07, alpha: 0.15, lip: 0.12 });

/**
 * The band at wave `wave`, into `out` { inner, outer, alpha }: its edges as
 * shares of the rim's distance (outer at the front, inner WAVE_BAND.width
 * behind it, never behind the centre) and its peak opacity, which fades in
 * and out with the front's (waveFrontAlpha). 0 opacity with no wave.
 */
export function waveBand(wave, out = { inner: 0, outer: 0, alpha: 0 }) {
  const s = waveFrontShare(wave);
  out.outer = s;
  out.inner = s > WAVE_BAND.width ? s - WAVE_BAND.width : 0;
  out.alpha = WAVE_BAND.alpha * waveFrontAlpha(wave);
  return out;
}

/**
 * The band's opacity across it, 0..1 of its peak, at `q` (0 its inner edge,
 * 1 the front): rising smoothly from 0 to its peak at 1 - lip, then down to 0
 * at the front's line.
 */
export function waveBandProfile(q) {
  const top = 1 - WAVE_BAND.lip;
  if (q <= 0) return 0;
  if (q >= 1) return 0;
  if (q >= top) return (1 - q) / WAVE_BAND.lip;
  const x = q / top;
  return x * x * (3 - 2 * x);
}
