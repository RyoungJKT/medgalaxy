// The opening story (kind 'intro'): the thin ring drawn around its hero's
// sphere while the named fact is up. Pure sizes and strengths of
// sceneRefs.cine.mark (0..1); src/components/cine/HeroMark.jsx draws what
// these give.

// SCALE: the ring's radius as a multiple of the sphere's drawn radius.
// FLOOR: the least ring radius in world units, so a small hero's ring still
// reads from the look back's distance (the whole map about a third of a
// computer frame wide). DRAW: the share of mark's rise over which the circle
// is drawn on; the rest of the rise holds it whole. FADE: the share of mark's
// rise over which it comes up to full strength. WIDTH: the line's width as a
// share of the ring's radius (the component keeps it at least a few pixels).
export const MARK = Object.freeze({ SCALE: 1.6, FLOOR: 30, DRAW: 1, FADE: 0.45, WIDTH: 0.035 });

// Additive, like the other map graphics (src/utils/cineMap.js): this colour
// at MARK_ALPHA, added to the route line and one settled orbit ring on the
// same pixel, stays at 0.95 or under in every channel (the bloom threshold is
// 1.0, PostFX.jsx).
export const MARK_COLOR = '#f1f5f9';
export const MARK_ALPHA = 0.46;

const clamp01 = (x) => (x > 0 ? (x < 1 ? x : 1) : 0); // NaN reads as 0
const smooth01 = (x) => { const u = clamp01(x); return u * u * (3 - 2 * u); };

/** The ring's radius around a sphere drawn at radius `r`. */
export function markRadius(r) {
  const R = r > 0 ? r * MARK.SCALE : 0;
  return R > MARK.FLOOR ? R : MARK.FLOOR;
}

/**
 * The share of the circle drawn, 0..1, from the top, at mark `m`. Reduced
 * motion: the whole circle at any mark above 0, so the ring fades in whole
 * (markAlpha alone rises).
 */
export function markDrawn(m, reduced = false) {
  if (reduced) return clamp01(m) > 0 ? 1 : 0;
  return smooth01(clamp01(m) / MARK.DRAW);
}

/** The ring's opacity at mark `m`, peak MARK_ALPHA. */
export function markAlpha(m) {
  return MARK_ALPHA * smooth01(clamp01(m) / MARK.FADE);
}
