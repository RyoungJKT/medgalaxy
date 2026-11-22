// Whether the link mesh can put a single pixel on screen this frame.
//
// The edge fragment shader discards wherever neither a link's own visibility
// (aVis) nor the film's standing net (uFilmAlpha) lights it, so with both at
// zero every fragment is thrown away. A standing rest alpha (the optional
// ?links=1 net) lights them too, so it counts as a third reason to draw. The mesh is also hidden until its
// fade-in opacity is past 0.01. Outside those cases rebuilding and drawing
// the ribbons is pure waste, and EdgeNetwork rests instead.
export function edgesLive({ opacity, filmAlpha, anyVisible, restAlpha = 0 }) {
  return opacity > 0.01 && (filmAlpha > 0 || restAlpha > 0 || !!anyVisible);
}
