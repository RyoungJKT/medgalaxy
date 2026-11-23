// How far the camera sits from a selected disease. Pure, except
// `selectionFrame`, which reads the scene's published radii.
//
// Desktop: the larger of 8 times the radius the sphere is drawn with in the
// current view (about 0.22 of the frame height at a 60 degree field of view)
// and the distance at which the papers ring spans RING_FRAC of the frame
// height, so a ring larger than its sphere (a disease shown by deaths whose
// papers ring is wider) stays inside the frame. Phone: 12 times the drawn
// radius, with the same ring rule.
import { seatDistance, FOV_DEG } from './filmCamera';
import { nR } from './helpers';
import { ringVisibility } from './lookState';
import { sceneRefs } from '../sceneRefs';

export const FRAME_RADII = 8;
export const FRAME_RADII_MOBILE = 12;
export const RING_FRAC = 0.84;

export function frameDistance({ rDrawn, ringR = 0, mobile = false, fovDeg = FOV_DEG }) {
  const r = rDrawn > 0 ? rDrawn : 0;
  const bySphere = r * (mobile ? FRAME_RADII_MOBILE : FRAME_RADII);
  const byRing = ringR > 0 ? seatDistance(ringR, RING_FRAC, fovDeg) : 0;
  return Math.max(bySphere, byRing);
}

// The drawn radius at rest in the view the page is in (`sceneRefs.nodeRadius`,
// falling back to the papers radius) and the papers ring's radius when the
// ring is drawn: the ring layer draws every ring at nR(papers), shown where
// the node frame's ring channel is up, which follows ringVisibility of the
// drawn radius against that ring. The resting radius is read rather than the
// frame's, which can still be mid-morph.
export function selectionFrame(idx, disease) {
  const fn = sceneRefs.nodeRadius;
  let rDrawn = 0;
  if (fn) rDrawn = fn(idx, true) || 0;
  if (!(rDrawn > 0)) rDrawn = nR(disease.papers);
  const ringFull = nR(disease.papers);
  let ringOn = ringVisibility(rDrawn, ringFull) > 0;
  const frame = sceneRefs.nodeFrame;
  if (!ringOn && frame && idx >= 0 && idx < frame.count) {
    ringOn = frame.data[(frame.count + idx) * 4 + 1] > 0.002;
  }
  return { rDrawn, ringR: ringOn ? ringFull : 0 };
}
