// Screen-space label budget and collision culling for the DOM label layer.
//
// Both halves are pure so the rule that matters — a label never draws on top of
// a more important one — is testable without a scene (review gate round 2, P1
// #5: 26 overlapping label pairs measured at 375px during tour pauses).

// The label budget, scaled by how much frame there is to spend it in. The
// desktop number is unchanged on purpose: at 1440px this returns exactly the 40
// the Time Machine has always used, and it falls to the floor of 12 well before
// a phone (375/36 = 10.4 -> 12), which is the width the round-2 reviewer
// measured the pile-up at.
export const LABEL_CAP_MIN = 12;
export const LABEL_CAP_MAX = 40;
export function labelCap(viewportWidth) {
  const raw = Math.round((viewportWidth || 0) / 36);
  return raw < LABEL_CAP_MIN ? LABEL_CAP_MIN : raw > LABEL_CAP_MAX ? LABEL_CAP_MAX : raw;
}

// Rest's own budget for wide (non-narrow) frames (review gate round 3,
// finding 2). The tour keeps labelCap's 40 at desktop width on purpose: the
// tour's whole argument is a handful of nodes, and 153 names over it read as
// noise. Idle carries no such argument, so it gets more room; a 1440px rest
// frame measured 117 labels and 20 overlapping pairs before this, and the
// review's target for "well populated but readable" was 60-80. Narrow frames
// never call this: they keep labelCap (12-40) at rest exactly as they did at
// the tour, since a phone's floor is already tight enough that a second
// number would just be the same number.
export const REST_CAP_MIN = 60;
export const REST_CAP_MAX = 80;
export function restCap(viewportWidth) {
  const raw = Math.round((viewportWidth || 0) / 20);
  return raw < REST_CAP_MIN ? REST_CAP_MIN : raw > REST_CAP_MAX ? REST_CAP_MAX : raw;
}

// Monospace advance ratio: IBM Plex Mono's glyph box is 0.6em wide, and the
// label carries no letter-spacing, so a name's rendered width is its character
// count times 0.6 times its own font size. (A 22-character name at 12px is
// ~158px, which is 42 percent of a 375px frame — that is why two of them
// overlapping is the default outcome rather than bad luck.)
export const CHAR_W = 0.6;
// One text row plus the shadow's bleed, so two labels one row apart do not
// touch. Matches the 14px the round-2 measurement used at the mobile size, and
// covers the label container's own strut (its 7px font at Chromium's normal
// line-height measures 10.5px tall however small the name inside it is).
export const ROW_H = 14;
// Chromium's `normal` line-height for this stack, measured off the live layer:
// a 5px name renders a 10.5px box, a 12px name an 18px one. The rect that has
// to clear its neighbours is the line box, not the glyph.
export const LINE_H = 1.5;

/** Width in px of a label with `len` characters rendered at `fontSize`. */
export function labelWidth(len, fontSize) {
  return len * fontSize * CHAR_W;
}

/** Height in px of the line box a label at `fontSize` actually occupies. */
export function labelHeight(fontSize) {
  const h = fontSize * LINE_H;
  return h < ROW_H ? ROW_H : h;
}

/**
 * Do two label rects overlap? Rects are center-anchored horizontally (the DOM
 * layer draws them with translateX(-50%)) and top-anchored vertically.
 * @param {{x:number, top:number, w:number, h:number}} a
 * @param {{x:number, top:number, w:number, h:number}} b
 */
export function rectsOverlap(a, b) {
  return (
    Math.abs(a.x - b.x) < (a.w + b.w) / 2 &&
    a.top < b.top + b.h &&
    b.top < a.top + a.h
  );
}

/**
 * Greedy screen-space cull. Walks `cands` in the order given (callers sort by
 * priority, biggest first) and keeps a candidate only if its rect clears every
 * label already placed. `pinned` candidates — the frame's own subjects: hover,
 * selection, the finale's focus — are always placed and always collide against,
 * so the piece's subject never loses its name to an accident of ordering.
 *
 * @param {Array<{i:number, x:number, top:number, w:number, h:number, pinned?:boolean}>} cands
 * @param {number} [limit] maximum non-pinned labels to place (see labelCap)
 * @param {boolean} [collide] false applies the budget only, leaving overlaps
 *   alone — what a wide frame wants, where the cap is the whole discipline
 * @returns {number[]} the `i` of every candidate that survived, in placement order
 */
export function cullOverlaps(cands, limit = Infinity, collide = true) {
  const placed = [];
  const kept = [];
  let budget = limit;
  for (let k = 0; k < cands.length; k++) {
    const c = cands[k];
    if (!c.pinned) {
      if (budget <= 0) continue;
      if (collide) {
        let hit = false;
        for (let j = 0; j < placed.length; j++) {
          if (rectsOverlap(c, placed[j])) { hit = true; break; }
        }
        if (hit) continue;
      }
      budget -= 1;
    }
    placed.push(c);
    kept.push(c.i);
  }
  return kept;
}

// ── The Time Machine tour's labels (stage 4) ─────────────────────────────────
// The tour's argument is a handful of nodes changing size, so it draws at most
// 12 names whatever the frame's width, and the current pause's subject is
// always one of them. Nothing else may sit on the subject's disc (the frame is
// about that sphere) or on the caption card. The scrubber and home keep
// labelCap / restCap above.
export const TOUR_LABEL_CAP = 12;

/**
 * Does a label rect (centre-anchored in x, top-anchored in y) touch a disc?
 * @param {{x:number, top:number, w:number, h:number}} r
 * @param {{x:number, y:number, r:number}} d
 */
export function rectHitsDisc(r, d) {
  const left = r.x - r.w / 2, right = r.x + r.w / 2;
  const cx = d.x < left ? left : d.x > right ? right : d.x;
  const cy = d.y < r.top ? r.top : d.y > r.top + r.h ? r.top + r.h : d.y;
  const dx = d.x - cx, dy = d.y - cy;
  return dx * dx + dy * dy < d.r * d.r;
}

// The caption card's box (TimeRail.jsx TimeCaption): bottom 178 (150 on a
// phone), padding 16 x 28 (12 x 18), the hero line at clamp(16, 2.4vw, 26) and
// the others at clamp(13, 1.7vw, 18), line height 1.3, the data line at 11 px
// 8 below, the micro-line (tall frames only) at 10 px 6 below and up to 620 px
// wide, the card at most 76vw (90vw) wide. Text widths use the monospace
// advance, so this is the card's size to within a few pixels, then a margin.
const CAP_MARGIN = 8;
const clampN = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

/**
 * The caption card's rect for the label cull, or null when no caption is up.
 * @param {{lines?:string[], data?:string, micro?:string}|null} caption
 * @param {number} vw viewport width
 * @param {number} vh viewport height
 * @param {boolean} mob phone layout
 * @param {boolean} tall the micro-line is shown (viewport height >= 700)
 */
export function tourCaptionRect(caption, vw, vh, mob, tall) {
  if (!caption) return null;
  const lines = caption.lines || [];
  const bottom = vh - (mob ? 150 : 178);
  const padX = mob ? 18 : 28, padY = mob ? 12 : 16;
  const maxW = (mob ? 0.9 : 0.76) * vw;
  const avail = maxW - 2 * padX;
  let textW = 0;
  let h = 2 * padY + 2;
  for (let i = 0; i < lines.length; i++) {
    const fs = i === 0 ? clampN(0.024 * vw, 16, 26) : clampN(0.017 * vw, 13, 18);
    const w = labelWidth(lines[i].length, fs);
    // Desktop lines never wrap; a phone's wrap onto as many rows as they need.
    const rows = mob ? Math.max(1, Math.ceil(w / avail)) : 1;
    textW = Math.max(textW, mob ? Math.min(w, avail) : w);
    h += rows * fs * 1.3;
  }
  if (caption.data) {
    textW = Math.max(textW, Math.min(labelWidth(caption.data.length, 11), avail));
    h += 8 + 11 * LINE_H * Math.max(1, Math.ceil(labelWidth(caption.data.length, 11) / avail));
  }
  if (caption.micro && tall) {
    const mw = Math.min(mob ? 0.8 * vw : 620, avail);
    h += 6 + 10 * LINE_H * Math.max(1, Math.ceil(labelWidth(caption.micro.length, 10) / mw));
    textW = Math.max(textW, Math.min(labelWidth(caption.micro.length, 10), mw));
  }
  const w = Math.min(maxW, textW + 2 * padX + 2) + 2 * CAP_MARGIN;
  h += CAP_MARGIN;
  return { x: vw / 2, top: bottom - h, w, h };
}

/**
 * The tour's cull: at most `cap` labels in all, hover and selection counted in
 * it, the pause subject always kept (pinned), and no other label on the
 * subject's disc, on the caption card, or on another label.
 * @param {Array<{i:number, x:number, top:number, w:number, h:number, pinned?:boolean}>} cands
 *   sorted by priority, biggest first; mutated (pinned) for the subject
 * @param {number} cap
 * @param {number} subjectIdx -1 for none
 * @param {{x:number, y:number, r:number}|null} disc the subject's projected disc
 * @param {{x:number, top:number, w:number, h:number}|null} band the caption card
 * @returns {number[]}
 */
export function cullTourLabels(cands, cap, subjectIdx, disc, band) {
  let pinned = 0;
  let w = 0;
  for (let k = 0; k < cands.length; k++) {
    const c = cands[k];
    if (c.i === subjectIdx) c.pinned = true;
    if (!c.pinned) {
      if (disc && rectHitsDisc(c, disc)) continue;
      if (band && rectsOverlap(c, band)) continue;
    } else {
      pinned += 1;
    }
    cands[w++] = c;
  }
  cands.length = w;
  const budget = cap - pinned;
  return cullOverlaps(cands, budget > 0 ? budget : 0);
}

export default cullOverlaps;
