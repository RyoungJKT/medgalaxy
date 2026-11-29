// The links of a selected disease stay sharp while the depth of field blurs
// everything out of focus (EdgeNetwork.jsx draws a second, sharp copy of the
// lit links over the finished frame). This says how the links are shared
// between the scene's copy and the sharp one, and holds the vignette's numbers
// both PostFX.jsx and the sharp copy use.

// The vignette of the effects chain (PostFX.jsx). The sharp copy is drawn
// after the effects, so it darkens itself toward the frame's edges by the
// same rule.
export const VIGNETTE = { offset: 0.28, darkness: 0.62 };

// The depth of field's strength (its bokeh scale, 0 at rest, 2 or 3 at full)
// at which the sharp copy has taken over completely. Small, so the hand-over
// happens while the blur is still slight.
export const SHARP_FULL = 0.5;

// The sharp copy's share of the links, 0..1, for a bokeh scale: 0 with no
// blur, 1 from SHARP_FULL up, eased between. The scene's copy has the rest.
export function sharpShare(bokeh) {
  const b = Number.isFinite(bokeh) ? bokeh : 0;
  const x = Math.min(Math.max(b / SHARP_FULL, 0), 1);
  return x * x * (3 - 2 * x);
}

// When the links are drawn as sharp lines: one disease selected, with no
// story and no Spotlight running (the cases where the depth of field comes
// in, PostFX.jsx; a hand on the map only holds the blur off for a moment and
// changes nothing here). While this holds, the ribbons are turned to face
// the camera and kept at least MIN_PX wide on screen (EdgeNetwork.jsx): a
// flat ribbon seen from its edge breaks into dots once nothing blurs it.
export function sharpWanted(s) {
  return !!s && s.selectedNode != null && !s.storyActive && !s.spotlightActive;
}

// The least width of a sharp link on screen, in CSS px.
export const MIN_PX = 1.3;

// The world size of one CSS px at distance 1 from a camera with this vertical
// field of view (degrees) in a viewport this many CSS px tall.
export function worldPerPx(fovDeg, viewportHeight) {
  const h = viewportHeight > 0 ? viewportHeight : 1;
  return (2 * Math.tan((fovDeg * Math.PI) / 360)) / h;
}

// A ribbon's half width at `dist` from the camera: its own, or half of MIN_PX
// on screen when that is wider.
export function sharpHalfWidth(halfW, dist, perPx) {
  const least = 0.5 * MIN_PX * dist * perPx;
  return least > halfW ? least : halfW;
}
