// How far the scene is moved up the screen while a short story's caption is
// up, CSS px. A story's camera looks straight at its disease, so the sphere
// sits at the middle of the screen, and the caption stands at the foot. A
// caption that carries a picture (storyPicture.js) is tall: on a phone it
// reached up over the lower half of the sphere. The scene moves up by just
// enough to put the sphere, with a margin, above the caption; with room to
// spare it does not move at all. Pure.
import { fracAt } from './filmCamera';
import { FRAME_RADII, FRAME_RADII_MOBILE } from './framing';

// A story frames its sphere from this many radii (framing.js), so the sphere
// fills this share of the frame's height from its centre to its edge.
export function storySphereShare(mobile) {
  return fracAt(1, mobile ? FRAME_RADII_MOBILE : FRAME_RADII) / 2;
}

// The dots that sit on and around a sphere reach a little past its edge.
export const LIFT_HALO = 1.12;
export const LIFT_MARGIN = 16;
// Never more than this share of the frame's height: the disease's name stands
// above the sphere and must stay under the header.
export const LIFT_MAX = 0.22;

// `captionTop`: the caption's top edge from the top of the frame, or a value
// at or under 0 when no caption is up.
export function storyLiftFor({ height, captionTop, mobile = false }) {
  if (!(height > 0) || !(captionTop > 0)) return 0;
  const edge = height / 2 + storySphereShare(mobile) * height * LIFT_HALO + LIFT_MARGIN;
  const need = edge - captionTop;
  if (need <= 0) return 0;
  return Math.min(need, LIFT_MAX * height);
}

// One frame of the move toward `target`: an ease with no overshoot that lands
// exactly.
export const LIFT_RATE = 3.2;
export function liftStep(value, target, dt) {
  if (value === target) return target;
  const next = value + (target - value) * (1 - Math.exp(-dt * LIFT_RATE));
  return Math.abs(target - next) < 0.25 ? target : next;
}
