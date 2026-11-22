// The phone tier's ignition colour (TIER === 'LOW'). Phones draw the spheres
// with a stock MeshPhongMaterial, one flat colour per instance, so the plasma
// shader's radial rim-to-core ramp is flattened here to a single colour.
//
// Only the hero ignites: the node whose ignite weight is at least HERO_W, the
// same rule both fragment shaders use (step(0.999, vIgnite)). Every other node
// returns its colour unchanged at any ignite amount.
//
// The hero lerps toward ember red by the ignite amount, then toward the
// shader's white-hot core on its temp^3 curve (core = 1: a flat colour has no
// rim). Phones have no bloom, so the pulse is carried by brightness alone:
// at full ignite the hero sits at HERO_REST of its ignited colour between
// pulses and rises to the full colour at pulse = 1. At ignite 0 nothing moves.

export const HERO_W = 0.999; // ignite weights are normalized: the hero alone hits 1.0
export const HERO_REST = 0.8;
export const EMBER_RED = '#ff4d1a';
export const WHITE_HOT = '#fff3e0';

const hex = (h) => ({
  r: parseInt(h.slice(1, 3), 16) / 255,
  g: parseInt(h.slice(3, 5), 16) / 255,
  b: parseInt(h.slice(5, 7), 16) / 255,
});
const EMBER = hex(EMBER_RED);
const WHITE = hex(WHITE_HOT);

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
  const w = ig * ig * ig;
  // Between pulses the ignited hero rests at HERO_REST; the scale is 1 at ignite 0.
  const k = 1 - (1 - HERO_REST) * (1 - unit(pulse)) * ig;
  for (const ch of ['r', 'g', 'b']) {
    const ember = lerp(unit(c[ch]), EMBER[ch], ig);
    out[ch] = lerp(ember, WHITE[ch], w) * k;
  }
  return out;
}
