// The Time Machine's 2020 moment, pure: the push that shoves COVID-19's
// neighbours out and springs them back, the white-core flash's envelope, and
// the burst of motes that flies off it. The engine (src/components/
// TimeMachine.jsx) reads these from its clock; nothing here touches a scene.
import { PAPERS_PER_MOTE } from './lookState';
import { hashAt } from './assembly';

// ── The push ──
// Spheres within `reach` layout radii of COVID-19 move outward along their
// ray from it by `push` layout radii times a linear falloff (1 - d / reach),
// on a damped spring:
// out to the peak at `peakT`, a small inward rebound, back within half a unit
// by `settle` and exactly zero from `end`.
export const DET = {
  reach: 0.45,
  push: 0.12,
  decay: 5,                 // 1/s, the spring's damping
  omega: 2 * Math.PI,       // rad/s, one swing a second
  settle: 1.4,
  end: 1.6,
  peakT: 0,                 // set below, where the spring's first swing peaks
};
DET.peakT = Math.atan(DET.omega / DET.decay) / DET.omega;
const PEAK_RAW = Math.exp(-DET.decay * DET.peakT) * Math.sin(DET.omega * DET.peakT);

/**
 * The spring's shape at `t` seconds after the detonation: 0 at 0, 1 at the
 * peak, a small negative rebound, tapered to exactly 0 between `settle` and
 * `end`, and 0 outside [0, end).
 */
export function detonationSpring(t) {
  if (!(t >= 0) || t >= DET.end) return 0;
  let s = (Math.exp(-DET.decay * t) * Math.sin(DET.omega * t)) / PEAK_RAW;
  if (t > DET.settle) {
    const u = (t - DET.settle) / (DET.end - DET.settle);
    s *= 1 - u * u * (3 - 2 * u);
  }
  return s;
}

/**
 * Offsets (x, y, z per sphere) written into `out` for the push at `t` seconds
 * after the detonation. Any `t` outside [0, DET.end), or no clock at all (a
 * skip, a scrub, an exit), writes exact zeros. Allocates nothing.
 * @param {Array<ArrayLike<number>>} positions the live layout positions
 * @param {number} centreIdx COVID-19's index
 * @param {number} t seconds since the detonation
 * @param {Float32Array} out length >= positions.length * 3
 * @returns {Float32Array} out
 */
export function detonationPush(positions, centreIdx, t, out) {
  out.fill(0);
  const s = detonationSpring(t);
  if (s === 0 || !positions || centreIdx < 0 || centreIdx >= positions.length) return out;
  const c = positions[centreIdx];
  if (!c) return out;
  let R = 0;
  for (let i = 0; i < positions.length; i++) {
    const p = positions[i];
    if (!p) continue;
    const L = Math.hypot(p[0], p[1], p[2]);
    if (L > R) R = L;
  }
  if (R <= 1e-6) return out;
  const reach = DET.reach * R;
  const amp = DET.push * R * s;
  for (let i = 0; i < positions.length; i++) {
    if (i === centreIdx) continue;
    const p = positions[i];
    if (!p) continue;
    const dx = p[0] - c[0], dy = p[1] - c[1], dz = p[2] - c[2];
    const d = Math.hypot(dx, dy, dz);
    if (d < 1e-9 || d >= reach) continue;
    const k = (amp * (1 - d / reach)) / d; // linear falloff, along the unit ray
    out[i * 3] = dx * k;
    out[i * 3 + 1] = dy * k;
    out[i * 3 + 2] = dz * k;
  }
  return out;
}

// ── The flash ──
// Twice the size it was (1.4 radii with a floor of 2), timed in milliseconds
// on the clock rather than in rendered frames, so a 120 Hz display and a held
// frame show the same 200 ms. Its colour is the black-body white of 0xfff3e0
// scaled to luminance `lum`, drawn with normal blending at `opacity`, so the
// pixel is a mix of it and the sphere under it and never reaches the bloom
// threshold of 1.0.
export const FLASH = {
  ms: 200,
  rise: 30,
  radii: 2.8,
  minScale: 4,
  opacity: 0.85,
  lum: 0.8,
  hex: 0xfff3e0,
};

// The flash it replaces: max(2, 1.4 r), additive. Kept as data so the size
// rule ("twice today's") is checked against it rather than restated.
export const FLASH_BEFORE = { radii: 1.4, minScale: 2 };

/** The flash sphere's scale for a sphere drawn at radius `r`. */
export function flashScale(r) {
  const s = (r > 0 ? r : 0) * FLASH.radii;
  return s > FLASH.minScale ? s : FLASH.minScale;
}

/** The flash's opacity `ms` milliseconds after the detonation. */
export function flashAt(ms) {
  if (!(ms >= 0) || ms >= FLASH.ms) return 0;
  if (ms < FLASH.rise) return FLASH.opacity * (ms / FLASH.rise);
  const u = (ms - FLASH.rise) / (FLASH.ms - FLASH.rise);
  return FLASH.opacity * (1 - u) * (1 - u);
}

const toLinear = (c) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));

/** The flash's linear RGB, scaled down to luminance FLASH.lum. */
export function flashColor() {
  const r = toLinear(((FLASH.hex >> 16) & 255) / 255);
  const g = toLinear(((FLASH.hex >> 8) & 255) / 255);
  const b = toLinear((FLASH.hex & 255) / 255);
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const k = lum > FLASH.lum ? FLASH.lum / lum : 1;
  return [r * k, g * k, b * k];
}

// ── The burst ──
// One mote per PAPERS_PER_MOTE papers COVID-19 drew in 2020, flying out from
// its surface over `dur` seconds in the motes' own look.
export const BURST = {
  dur: 1.2,
  alpha: 0.6,     // the motes' 0.3, doubled while fresh, fading to 0
  inner: 1.05,    // starts on the motes' own inner band, times the radius
  reachMin: 1.5,  // flies out a further 1.5 to 4 radii
  reachSpan: 2.5,
};

/** How many motes the burst carries: round(papers / PAPERS_PER_MOTE). */
export function burstCount(papers) {
  if (!(papers > 0)) return 0;
  return Math.round(papers / PAPERS_PER_MOTE);
}

const BURST_SALT = 211;

/** Four repeatable seeds in [0, 1) per mote. */
export function burstSeeds(count) {
  const s = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    for (let k = 0; k < 4; k++) s[i * 4 + k] = hashAt(i, BURST_SALT + k);
  }
  return s;
}

/** The burst's progress, 0..1 over BURST.dur seconds after the detonation, else -1. */
export function burstProgress(detT) {
  if (!(detT >= 0) || detT >= BURST.dur) return -1;
  return detT / BURST.dur;
}

/**
 * The 2020 moment at tour time `tourT`, for a detonation cue at tour time
 * `detAt` (-1 when the timeline has none), written into `m` (no allocation):
 * `detT` seconds since the cue (-1 when there is no cue), the flash's opacity
 * and the burst's progress. All three come from the tour clock alone, so a
 * held (seeked) tour time is the same frame as playback at that time; the push
 * reads the same `detT` (detonationPush).
 * @param {number} tourT
 * @param {number} detAt
 * @param {{detT:number, flash:number, burst:number}} m
 */
export function detonationMoment(tourT, detAt, m) {
  if (!(detAt >= 0) || !Number.isFinite(tourT)) {
    m.detT = -1; m.flash = 0; m.burst = -1;
    return m;
  }
  const detT = tourT - detAt;
  m.detT = detT;
  m.flash = flashAt(detT * 1000);
  m.burst = burstProgress(detT);
  return m;
}
