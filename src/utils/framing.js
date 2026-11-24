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
import { MN } from './constants';
import { ringVisibility } from './lookState';
import { sceneRefs } from '../sceneRefs';

export const FRAME_RADII = 8;
export const FRAME_RADII_MOBILE = 12;
export const RING_FRAC = 0.84;

// The smallest drawn radius worth framing. MN (0.3) is the floor of both size
// scales: every disease with a figure above zero is drawn at least this big.
// A disease with no death figure, or a figure of zero, is drawn in the
// Mortality view as a 0.06 placeholder dot (nRM), which 8 or 12 radii would
// frame from about half a world unit: inside the orbit controls' minimum
// distance, with nothing on screen. Below this, the camera frames the papers
// radius instead, so the visitor sees where the disease is.
export const MIN_DRAWN_R = MN;

// `papersR` is the disease's papers radius, nR(papers): framed instead of a
// drawn radius under MIN_DRAWN_R.
export function frameDistance({ rDrawn, ringR = 0, papersR = 0, mobile = false, fovDeg = FOV_DEG }) {
  let r = rDrawn > 0 ? rDrawn : 0;
  if (r < MIN_DRAWN_R && papersR > r) r = papersR;
  const bySphere = r * (mobile ? FRAME_RADII_MOBILE : FRAME_RADII);
  const byRing = ringR > 0 ? seatDistance(ringR, RING_FRAC, fovDeg) : 0;
  return Math.max(bySphere, byRing);
}

// The drawn radius at rest in the view the page is in (`sceneRefs.nodeRadius`,
// falling back to the papers radius) and the papers ring's radius when the
// ring is drawn: the ring layer draws every ring at nR(papers), shown where
// the node frame's ring channel is up, which follows ringVisibility of the
// drawn radius against that ring. The resting radius is read rather than the
// frame's, which can still be mid-morph. `ring: false` leaves the ring out:
// a short story draws no ring (storyRings.js), and framing one it does not
// draw would only make the sphere small.
export function selectionFrame(idx, disease, { ring = true } = {}) {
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
  return { rDrawn, ringR: ring && ringOn ? ringFull : 0, papersR: ringFull };
}

// The camera's distance from a selected disease: selectDisease and the story
// reveal's prefocus both come here.
export function selectionDistance(idx, disease, mobile, opts) {
  const { rDrawn, ringR, papersR } = selectionFrame(idx, disease, opts);
  return frameDistance({ rDrawn, ringR, papersR, mobile });
}
