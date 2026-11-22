// The look's per-disease meaning, pure (no three): which kind of papers ring a
// disease gets, how many motes and embers it carries, when its ring shows and
// how large it is to the pointer. Rings mean papers, motes mean papers, embers
// mean deaths (design 5.6).
import { isNoGlobalEstimate } from './mortalityLabel';

export const PAPERS_PER_MOTE = 1000;
export const DEATHS_PER_EMBER = 10000;

// GLOBAL: a global death estimate above 0. NOT_GLOBAL: a death figure that is
// not a global estimate. NO_FIGURE: no global estimate and no figure.
// ZERO_DEATHS: a global estimate of zero deaths.
export const GROUP = { GLOBAL: 0, NOT_GLOBAL: 1, NO_FIGURE: 2, ZERO_DEATHS: 3 };

export function ringGroup(disease) {
  const no = isNoGlobalEstimate(disease.mortalitySource);
  if (disease.mortality > 0) return no ? GROUP.NOT_GLOBAL : GROUP.GLOBAL;
  return no ? GROUP.NO_FIGURE : GROUP.ZERO_DEATHS;
}

export function ringDashed(group) {
  return group === GROUP.NOT_GLOBAL || group === GROUP.NO_FIGURE;
}

export function hasSphere(group) {
  return group === GROUP.GLOBAL || group === GROUP.NOT_GLOBAL;
}

export function moteCount(disease) {
  return Math.round(disease.papers / PAPERS_PER_MOTE);
}

export function emberCount(disease) {
  return ringGroup(disease) === GROUP.GLOBAL ? Math.round(disease.mortality / DEATHS_PER_EMBER) : 0;
}

// The ring shows once the sphere has moved off its papers radius: 0 within 2
// percent of it, 1 beyond 10 percent.
export function ringVisibility(r, ringR) {
  if (!(ringR > 0)) return 0;
  const x = Math.abs(r - ringR) / ringR;
  const t = (x - 0.02) / (0.10 - 0.02);
  const c = t < 0 ? 0 : t > 1 ? 1 : t;
  return c * c * (3 - 2 * c);
}

// The ring line's alpha, solid and dashed, and the faintest line the ring
// shader draws: ring.frag.glsl discards a fragment whose line alpha times
// ring * show * dim (before haze) is under RING_LINE_MIN. Rings.jsx hands all
// three to the shader, so the pick below and the drawing share one copy.
export const RING_ALPHA_SOLID = 0.42;
export const RING_ALPHA_DASHED = 0.36;
export const RING_LINE_MIN = 0.035;

// Whether the ring shader draws a ring at this ring * show * dim.
export function ringDrawn(a, group) {
  return a * (ringDashed(group) ? RING_ALPHA_DASHED : RING_ALPHA_SOLID) >= RING_LINE_MIN;
}

// A ring with no sphere is pickable across its disc while it shows. `ringVis`
// is ring * show; `dim` is the highlight factor. A ring the shader does not
// draw (a category switched off dims it to 5 percent) is not picked.
export function pickRadius(drawnR, ringR, ringVis, group, dim = 1) {
  if (hasSphere(group)) return drawnR;
  const ring = ringDrawn(ringVis * dim, group) ? ringR * ringVis : 0;
  return drawnR > ring ? drawnR : ring;
}

// Papers and deaths per drawn particle at a load level; null draws none.
export function perParticle(level) {
  if (level <= 0) return { papers: PAPERS_PER_MOTE, deaths: DEATHS_PER_EMBER };
  if (level === 1) return { papers: PAPERS_PER_MOTE * 2, deaths: DEATHS_PER_EMBER * 2 };
  return null;
}
