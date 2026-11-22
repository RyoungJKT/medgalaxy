// The phone tier's ignition colour (TIER === 'LOW'). Phones draw the spheres
// with a stock MeshPhongMaterial, one flat colour per instance, so the plasma
// shader's radial rim-to-core ramp is flattened here to a single colour.
//
// Only the hero ignites: the node whose ignite weight is at least HERO_W, the
// same rule both fragment shaders use (step(0.999, vIgnite)). Every other node
// returns its colour unchanged at any ignite amount.
//
// The hero rests at an effective burn of IG_REST (the coral of the film's
// 12.0 s frame, the same IG_REST the shaders rest at) and each pulse lifts it
// part of the way toward the full burn, to the same IG_PEAK as the shaders:
// igEff = ig * (IG_REST + (IG_PEAK - IG_REST) * pulse), a warm brightening of
// the coral rather than a turn to cream. With
// igEff it lerps toward ember red, then toward the shader's white-hot core on
// its temp^3 curve (core = 1: a flat colour has no rim). Phones have no bloom,
// so the pulse also carries brightness: at full ignite the hero sits at
// HERO_REST of that colour between pulses and at the full colour at pulse 1.
// At ignite 0 nothing moves, and the first rise (pulse 0) climbs straight to
// the resting colour without passing it.

export const HERO_W = 0.999; // ignite weights are normalized: the hero alone hits 1.0
export const IG_REST = 0.74;
export const IG_PEAK = 0.79;
// 0.7: with IG_REST 0.74 the resting hero is the 12.0 s frame's colour
// (ignite 0.742 at the old 0.6 rest gave a scale of 0.70). Measured on the
// phone close-up (2026-11-23), with IG_PEAK 0.79: the disc's mean screen
// luminance between pulses is 0.828 of its value at a pulse peak (145.5
// against 175.7; the rule: at most 0.88).
export const HERO_REST = 0.7;
export const EMBER_RED = '#ff4d1a';
export const WHITE_HOT = '#fff3e0';

// The sRGB transfer function, inverted. The instance colours this is mixed
// with are linear (three's colour management: THREE.Color.set(hex) converts),
// so the two targets are converted the same way before any lerp.
export const srgbToLinear = (c) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
export const hexToLinear = (h) => ({
  r: srgbToLinear(parseInt(h.slice(1, 3), 16) / 255),
  g: srgbToLinear(parseInt(h.slice(3, 5), 16) / 255),
  b: srgbToLinear(parseInt(h.slice(5, 7), 16) / 255),
});
const EMBER = hexToLinear(EMBER_RED);
const WHITE = hexToLinear(WHITE_HOT);

// 0..1, with NaN read as 0, so no input can push a channel out of 0..1.
const unit = (v) => (v > 0 ? (v < 1 ? v : 1) : 0);
const lerp = (a, b, t) => a + (b - a) * t;

/**
 * @param {{r:number,g:number,b:number}} c  the node's colour before ignition (0..1 channels)
 * @param {number} weight  the node's ignite weight (igniteWeights)
 * @param {number} ignite  sceneRefs.fx.ignite
 * @param {number} pulse   sceneRefs.fx.pulse
 * @param {{r:number,g:number,b:number}} [out]  written and returned (defaults to a new object)
 */
export function igniteColor(c, weight, ignite, pulse, out = { r: 0, g: 0, b: 0 }) {
  const ig = unit(ignite);
  if (!(weight >= HERO_W) || ig <= 0.001) {
    out.r = c.r; out.g = c.g; out.b = c.b;
    return out;
  }
  const p = unit(pulse);
  const igEff = ig * (IG_REST + (IG_PEAK - IG_REST) * p);
  const w = igEff * igEff * igEff;
  // Between pulses the ignited hero rests at HERO_REST; the scale is 1 at ignite 0.
  const k = 1 - (1 - HERO_REST) * (1 - p) * ig;
  for (const ch of ['r', 'g', 'b']) {
    const ember = lerp(unit(c[ch]), EMBER[ch], igEff);
    out[ch] = lerp(ember, WHITE[ch], w) * k;
  }
  return out;
}
