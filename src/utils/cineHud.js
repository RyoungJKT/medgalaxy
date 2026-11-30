// "Fly to the edge v2": the words and sizes of the cinema bars and the
// counter block (src/components/ui/CineBars.jsx, src/components/ui/CineHud.jsx).
// Pure: plain numbers in, strings and whole pixels out, so the two
// components only read sceneRefs.cine and write what these give.
import { ordinal } from './edgeStory';
import { fmtFull } from './captions';

// The block's type and its place. On a computer: the rank above its two
// lines, at the top left under the top bar. On a phone: one row (the rank,
// the two lines stacked beside it), centred under the top bar, so it fits
// the band the camera keeps clear at the top of the frame (the band "One
// minute" keeps for its clock, clockBlockPx in MinuteStory.jsx).
export const HUD = {
  desktop: { rank: 56, line1: 13, line2: 11, gap: 16, left: 28 },
  mobile: { rank: 34, line1: 13, line2: 11, gap: 6, rowPx: 36 },
  rankLineHeight: 1,
  lineHeight: 1.25,
  // The punch when a counter lands: at most this much larger.
  punch: 0.06,
};

// Wide enough for the longest place ("153rd") and paper line, so the block
// keeps its width while the numbers spin.
const RANK_CH = 5;
const LINE_CH = 25;

/**
 * The block's whole layout for one kind of frame: `block` (everything on the
 * outer element but its top edge, opacity and transform, which follow the
 * frame height and the channels), `rank`, `col` (the two lines' column),
 * `line1`, `line2`, and `transform(scale)`, the outer element's transform.
 * The component applies all of it at render and again whenever the frame
 * flips between computer and phone (a resize, a turn of the phone).
 */
export function hudLayout(mob) {
  const K = mob ? HUD.mobile : HUD.desktop;
  return {
    block: mob
      ? { left: '50%', display: 'flex', alignItems: 'center', gap: '10px', height: `${K.rowPx}px`, transformOrigin: '50% 50%' }
      : { left: `${K.left}px`, display: 'block', alignItems: 'normal', gap: '0px', height: 'auto', transformOrigin: '0 0' },
    rank: { fontSize: `${K.rank}px`, textAlign: mob ? 'right' : 'left', minWidth: `${RANK_CH}ch` },
    col: { minWidth: `${Math.round(LINE_CH * 0.6 * K.line1)}px`, marginTop: mob ? '0px' : '8px' },
    line1: { fontSize: `${K.line1}px` },
    line2: { fontSize: `${K.line2}px` },
    transform: mob ? (s) => `translateX(-50%) scale(${s})` : (s) => `scale(${s})`,
  };
}

// The bars' share of the frame height.
const BAR = { desktop: 0.07, mobile: 0.045 };

/** The bar height in whole CSS pixels for a frame `vh` tall. */
export function barHeight(vh, mob) {
  return Math.round(Math.max(0, Number(vh) || 0) * (mob ? BAR.mobile : BAR.desktop));
}

/** The block's top edge in CSS pixels from the frame's top. */
export function hudTop(vh, mob) {
  return barHeight(vh, mob) + (mob ? HUD.mobile.gap : HUD.desktop.gap);
}

/**
 * The rank lines: `big` the place (rounded, so a spinning counter shows
 * whole places), `small` what it is out of.
 */
export function hudRank(rank, n) {
  const count = Math.max(1, Math.round(Number(n) || 1));
  const place = Math.min(count, Math.max(1, Math.round(Number(rank) || 1)));
  return { big: ordinal(place), small: `most studied of ${fmtFull(count)}` };
}

/** The research paper line for one disease. */
export function hudPapers(papers) {
  const p = Math.max(0, Math.round(Number(papers) || 0));
  return `${fmtFull(p)} research paper${p === 1 ? '' : 's'}`;
}
