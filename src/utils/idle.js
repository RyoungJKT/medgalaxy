// The idle of a sphere at rest (components/IdleDrift.jsx): it wanders about
// its resting place, a sine along each world axis, each on its own clock.

// How far along each world axis, in world units.
export const IDLE_AMP = [12, 12, 10];
// The furthest the idle can carry a sphere from its resting place in any one
// direction, in world units.
export const IDLE_REACH = Math.hypot(IDLE_AMP[0], IDLE_AMP[1], IDLE_AMP[2]);

// Whether a sphere at `cur` is no further from its resting place `rest` than
// its idle carries it: it is idling there, not flying to another layout.
export function withinIdle(cur, rest) {
  if (!cur || !rest) return false;
  const dx = cur[0] - rest[0];
  const dy = cur[1] - rest[1];
  const dz = cur[2] - rest[2];
  const far = IDLE_REACH + 1;
  return dx * dx + dy * dy + dz * dz <= far * far;
}
