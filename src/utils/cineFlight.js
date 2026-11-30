// "Fly to the edge v2": the sizes and strengths of the star streaks drawn in
// flight (WarpStreaks.jsx) and of the shockwave ring of an arrival
// (ArrivalShock.jsx). Pure: plain numbers, no allocation in the per frame
// helpers. Every value is a function of the story's channels
// (sceneRefs.cine), so a held clock shows what a playing one shows.
//
// The streaks live in the camera's own space: a volume in front of the
// camera that moves with it. Each streak keeps a seeded place across the view
// axis and travels toward the viewer along it, so on screen they fan out from
// the middle of the frame. Their depth comes from the story clock, their
// length and brightness from the warp alone.

export const STREAKS = {
  COUNT: 1100,          // a computer
  COUNT_MEDIUM: 800,    // a small computer or a tablet
  COUNT_PHONE: 450,     // the phone tier
  PEAK: 0.45,           // the strongest a streak's head is drawn, at warp 1
  BRIGHT_MAX: 1,        // a streak's own brightness share, seeded 0.45..1
  NEAR: 6,              // the volume, in view depth (world units, camera space)
  FAR: 240,
  SPEED: 150,           // world units a second toward the viewer
  LEN_MAX: 40,          // a streak's length along the view axis at warp 1
  CLEAR: 0.2,           // the clear middle: a share of the frame's half height at the far end
  SPREAD: 1.9,          // the outermost streak: a share of the half height at the far end
  SPREAD_PHONE: 1.25,   // tighter on the phone tier: a tall narrow frame loses most of a wide disc
  FOV_DEG: 60,          // the resting field of view the clear radius is set for
  // Cool whites of the site, from the bluest to the most neutral.
  COLORS: ['#cfe3ff', '#dbe8ff', '#e6eefc', '#f1f5f9'],
  SEED: 0x5eed2,
};

export const SHOCK = {
  REACH: 3.2,     // the ring's radius at the end, in sphere radii
  PEAK: 0.6,      // its opacity as it leaves the rim
  WIDTH_K: 0.035, // its width, a share of the sphere's radius
  LIGHTEN: 0.45,  // the category colour mixed this far toward white
};

const clamp01 = (x) => (x > 0 ? (x < 1 ? x : 1) : 0); // NaN reads as 0

/** How many streaks a tier draws: `tier` is TIER from src/utils/tiers.js. */
export function streakCount(tier) {
  if (tier === 'LOW') return STREAKS.COUNT_PHONE;
  if (tier === 'MEDIUM') return STREAKS.COUNT_MEDIUM;
  return STREAKS.COUNT;
}

/** How far out the streaks are spread on a tier (see streakSeeds). */
export function streakSpread(tier) {
  return tier === 'LOW' ? STREAKS.SPREAD_PHONE : STREAKS.SPREAD;
}

/** A streak head's opacity at this warp (0..1): 0 at rest, PEAK at full warp. */
export function streakAlpha(warp) {
  const w = clamp01(warp);
  return STREAKS.PEAK * w * (2 - w) * w; // eases in, full at 1
}

/** A streak's length along the view axis at this warp, capped at LEN_MAX. */
export function streakLength(warp) {
  const w = clamp01(warp);
  return STREAKS.LEN_MAX * w * w * (3 - 2 * w);
}

// A small fixed-seed generator, so every load draws the same streaks.
function mulberry32(a) {
  return function next() {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * The streaks' seeded places, built once: Float32Array(count * 4) of
 * (x, y, z0, bright) per streak. x, y are camera space across the view axis,
 * never nearer the axis than the clear radius at the far end (so no streak
 * draws across the middle of the frame, where the sphere being flown to
 * sits), spread evenly over the area out to `spread` half heights; z0 is the depth offset,
 * 0..FAR - NEAR; bright is 0.45..BRIGHT_MAX.
 */
export function streakSeeds(count, seed = STREAKS.SEED, spread = STREAKS.SPREAD) {
  const rnd = mulberry32(seed);
  const out = new Float32Array(count * 4);
  const tanHalf = Math.tan((STREAKS.FOV_DEG / 2) * Math.PI / 180);
  const r0 = STREAKS.CLEAR * tanHalf * STREAKS.FAR;
  const r1 = spread * tanHalf * STREAKS.FAR;
  const depth = STREAKS.FAR - STREAKS.NEAR;
  for (let s = 0; s < count; s++) {
    const a = rnd() * Math.PI * 2;
    const r = Math.sqrt(r0 * r0 + rnd() * (r1 * r1 - r0 * r0));
    out[s * 4] = Math.cos(a) * r;
    out[s * 4 + 1] = Math.sin(a) * r;
    out[s * 4 + 2] = Math.min(rnd() * depth, depth - 1e-3);
    out[s * 4 + 3] = 0.45 + rnd() * (STREAKS.BRIGHT_MAX - 0.45);
  }
  return out;
}

/** How far the streaks have travelled at story time t, wrapped to the volume. */
export function streakTravel(t) {
  const depth = STREAKS.FAR - STREAKS.NEAR;
  const d = (STREAKS.SPEED * (t > 0 ? t : 0)) % depth;
  return d;
}

/**
 * A streak head's view depth at story time t (NEAR..FAR, positive in front
 * of the camera), from its seeded offset z0. The shader does the same sum
 * with streakTravel(t) as its uniform.
 */
export function streakDepth(z0, t) {
  const depth = STREAKS.FAR - STREAKS.NEAR;
  let u = (z0 + streakTravel(t)) % depth;
  if (u < 0) u += depth;
  return STREAKS.FAR - u;
}

/** The shockwave ring's inner radius at progress k (0..1): r to REACH * r. */
export function shockRadius(k, r) {
  const q = clamp01(k);
  const e = 1 - (1 - q) * (1 - q) * (1 - q);
  return r * (1 + (SHOCK.REACH - 1) * e);
}

/** The ring's opacity at progress k: PEAK as it leaves the rim, 0 at the end. */
export function shockAlpha(k) {
  if (!(k >= 0) || k >= 1) return 0;
  return SHOCK.PEAK * Math.pow(1 - k, 1.6);
}

/** The ring's width at progress k: thin, thinning as it runs. */
export function shockWidth(k, r) {
  return r * SHOCK.WIDTH_K * (1 - 0.5 * clamp01(k));
}

/**
 * '#rrggbb' mixed `k` of the way toward white, written as 0..1 channels into
 * `out` (an array of 3). Built once per disease, not per frame.
 */
export function lightenInto(hex, k, out) {
  const v = parseInt(String(hex).replace('#', ''), 16) || 0;
  const r = ((v >> 16) & 255) / 255, g = ((v >> 8) & 255) / 255, b = (v & 255) / 255;
  out[0] = r + (1 - r) * k; out[1] = g + (1 - g) * k; out[2] = b + (1 - b) * k;
  return out;
}
