// Where the depth of field focuses while one disease is selected.
//
// The library (postprocessing's DepthOfFieldEffect) blurs by distance from the
// camera: blur = smoothstep(0, focusRange, |distance - focusDistance|), in world
// units, 0 exactly at the focus distance and full a whole range away. There is
// no flat sharp zone, so the range has to be wide next to the subject for the
// subject to stay sharp.
//
// The focus distance sits halfway between the nearest point of the drawn
// sphere and the plane through its centre, which is about where its limb is.
// The range is FOCUS_RANGE_K radii of the larger of the drawn sphere and its
// papers ring. With K = 6 the visible sphere and its ring carry at most 2
// percent of the full blur, the dust around them a little more with distance,
// and anything 6 radii in front of or behind the subject is fully blurred.
export const FOCUS_RANGE_K = 6;
const RANGE_FLOOR = 1; // world units: the shader divides by the range

// The library's rule, for tests and for checks that read it back.
export function blurAt(distance, focus, range) {
  const x = Math.min(Math.max(Math.abs(distance - focus) / range, 0), 1);
  return x * x * (3 - 2 * x);
}

// camDist: camera to the disease's centre. rDrawn: the radius the sphere is
// drawn with this frame. rRing: its papers radius (the ring's radius).
export function focusFor(camDist, rDrawn, rRing, out = {}) {
  const r = rDrawn > 0 ? rDrawn : 0;
  const ring = rRing > 0 ? rRing : 0;
  const d = camDist > 0 ? camDist : 0;
  out.distance = Math.max(d - 0.5 * r, 0);
  out.range = Math.max(FOCUS_RANGE_K * Math.max(r, ring), RANGE_FLOOR);
  return out;
}
