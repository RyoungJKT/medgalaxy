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
 * Does a tour card already print the subject's plain description (in a line,
 * its small line or its micro line)? The name layer draws the description
 * under the subject's name only when it does not (whole review I1). Compared
 * without case, since a card may start the description with a capital.
 * @param {{lines?:string[], data?:string, micro?:string}|null} caption
 * @param {string} gloss the subject's plain description (glossOf)
 */
export function captionHasGloss(caption, gloss) {
  if (!caption || !gloss) return false;
  const g = gloss.toLowerCase();
  const lines = caption.lines || [];
  for (let k = 0; k < lines.length; k++) if (lines[k] && lines[k].toLowerCase().includes(g)) return true;
  if (caption.data && caption.data.toLowerCase().includes(g)) return true;
  if (caption.micro && caption.micro.toLowerCase().includes(g)) return true;
  return false;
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

// ── A name with its plain description under it (plan 6) ─────────────────────
/**
 * Height in px of a label block: the name's line box, plus the gloss line's
 * under it when `glossFs` is above 0.
 */
export function labelBlockHeight(fs, glossFs = 0) {
  return glossFs > 0 ? labelHeight(fs) + labelHeight(glossFs) : labelHeight(fs);
}

// ── The cinematic stories' labels (plan 6) ──────────────────────────────────
// A cinematic story ("One minute" and the ones after it) says which disease
// is the subject (drawn large, its plain description under it), which others
// must be named, and how many more may show. No name may touch the caption
// block or the clock block: each is grown by STORY_KEEP_MARGIN on every side.
export const STORY_KEEP_MARGIN = 8;
// The caption's shade is the bottom 38 percent of the frame (OvertureCaption):
// until the caption block has been measured, that whole band is kept clear.
export const CAPTION_SHADE_FRAC = 0.38;

// A rect given as { left, top, width, height } or { left, top, right, bottom }
// (a DOMRect has both), grown by the margin, as a centre-anchored label rect.
function grown(r, m) {
  const w = r.width != null ? r.width : r.right - r.left;
  const h = r.height != null ? r.height : r.bottom - r.top;
  return { x: r.left + w / 2, top: r.top - m, w: w + 2 * m, h: h + 2 * m };
}

/**
 * The rectangles a story's names stay clear of, each grown by 8 px.
 * @param {{width:number, height:number,
 *   captionRect?: {left:number, top:number, width?:number, height?:number, right?:number, bottom?:number}|null,
 *   captionNext?: {left:number, top:number, width:number, height:number}|null,
 *   clockRect?: {left:number, top:number, width?:number, height?:number, right?:number, bottom?:number}|null}} p
 *   captionRect `undefined` means not measured yet (the shade's band is kept
 *   clear), `null` means no caption on screen; captionNext, when given, is
 *   where a caption that changed but is not measured yet will stand
 *   (captionNextRect), kept clear beside the last one measured; clockRect
 *   `null` or missing means no clock.
 * @returns {Array<{x:number, top:number, w:number, h:number}>}
 */
export function storyKeepOut({ width, height, captionRect, captionNext = null, clockRect }) {
  const m = STORY_KEEP_MARGIN;
  const out = [];
  if (captionRect === undefined) {
    const top = height * (1 - CAPTION_SHADE_FRAC);
    out.push(grown({ left: 0, top, width, height: height - top }, m));
  } else if (captionRect) {
    out.push(grown(captionRect, m));
  }
  if (captionNext) out.push(grown(captionNext, m));
  if (clockRect) out.push(grown(clockRect, m));
  return out;
}

/**
 * Where a caption will stand before it can be measured: its block (`blockH`,
 * from its words) above the caption's fixed bottom edge (`bottom` px), centred,
 * as wide as a line may run (`maxW`). null for an empty block.
 */
export function captionNextRect({ width, height, bottom, blockH, maxW }) {
  if (!(blockH > 0)) return null;
  const w = Math.min(width, maxW);
  return { left: (width - w) / 2, top: height - bottom - blockH, width: w, height: blockH };
}

/**
 * Whether a story's subject may be drawn yet (whole review M3): not until its
 * sphere's centre (the box's ax, ay) has been inside the frame once for this
 * names object and this subject; from then on it is drawn as before, also off
 * the frame. `gate` is the caller's own object, reset when the names object
 * or the subject changes. Allocation-free.
 * @param {{key?:object, subject?:number, seen?:boolean}} gate
 * @param {object} key the names object (sceneRefs.storyLabels)
 * @param {number} subject -1 for none
 * @param {{ax?:number, ay?:number}|null} box the subject's box this frame
 * @param {{width:number, height:number}|null} frame
 */
export function subjectGate(gate, key, subject, box, frame) {
  if (gate.key !== key || gate.subject !== subject) {
    gate.key = key;
    gate.subject = subject;
    gate.seen = false;
  }
  if (subject < 0) return true;
  if (!gate.seen && box && box.ax != null && box.ay != null && (!frame || !offFrame(box, frame))) gate.seen = true;
  return gate.seen;
}

function hitsAny(box, rects) {
  for (let k = 0; k < rects.length; k++) if (rectsOverlap(box, rects[k])) return true;
  return false;
}

// Reused between calls: which indices this call has already considered.
let seen = new Uint8Array(0);

function hitsDisc(b, i, discs) {
  if (!discs) return false;
  for (let k = 0; k < discs.length; k++) {
    const d = discs[k];
    if (d.i !== i && rectHitsDisc(b, d)) return true;
  }
  return false;
}

function hitsPlaced(b, boxes, res) {
  for (let k = 0; k < res.length; k++) if (rectsOverlap(b, boxes[res[k]])) return true;
  return false;
}

// Is the sphere of box b outside the frame? Only when a frame is given and
// the box carries its sphere's centre (ax, ay).
function offFrame(b, frame) {
  return !!frame && b.ax != null && b.ay != null &&
    (b.ax < 0 || b.ax > frame.width || b.ay < 0 || b.ay > frame.height);
}

// Place index i unless it was considered already, has no box, its sphere is
// out of the frame, or it touches a keep-out rectangle or a name placed
// before it. A further name (pin false) is also dropped on another sphere's
// disc. A pinned name on another sphere's disc or on an earlier name is tried
// below its own sphere (`below`) first; failing that it keeps its usual place
// on the disc, or is dropped on the name. Marks it considered; may move a
// pinned box's `top`.
function placeClear(i, boxes, keepOut, res, discs, frame, pin, lo, hi) {
  if (i < 0 || i >= boxes.length || seen[i]) return;
  seen[i] = 1;
  const b = boxes[i];
  if (!b || offFrame(b, frame) || hitsAny(b, keepOut)) return;
  const onName = hitsPlaced(b, boxes, res);
  if (!pin) {
    if (onName || hitsDisc(b, i, discs)) return;
    res.push(i);
    return;
  }
  // A pinned name: when its usual place is on a name already placed or on
  // another sphere, below its own sphere is tried. Below is taken when it is
  // clear of the caption, the clock, the names placed and the other spheres;
  // a name that would otherwise be dropped (its usual place is on a name)
  // also takes it when it is clear of all but the spheres. Failing that, a
  // name on a sphere keeps its usual place and a name on a name is dropped.
  if (onName || hitsDisc(b, i, discs)) {
    const below = b.below;
    let moved = false;
    if (below != null && below === below && below >= lo && below + b.h <= hi) {
      const from = b.top;
      b.top = below;
      moved = !(hitsAny(b, keepOut) || hitsPlaced(b, boxes, res)) && (onName || !hitsDisc(b, i, discs));
      if (!moved) b.top = from;
    }
    if (!moved && onName) return;
  }
  res.push(i);
}

/**
 * Which names a cinematic story shows this frame, in priority order: the
 * subject, the pinned, the live (a flash or a spark above 0.2 this frame),
 * then the rest by the radius drawn this frame, at most `cap` of those.
 *
 * Rules, in order:
 * - Any name but the subject's is dropped when its own sphere is outside the
 *   frame (`frame`, with the sphere's centre `ax, ay` on the box). The
 *   subject is not drawn while `holdSubject` is true (the caller's
 *   subjectGate: its sphere has not entered the frame yet).
 * - The subject's box, when it touches a keep-out rectangle (the caption or
 *   the clock), is moved to the nearest clear place above or below that
 *   rectangle inside `limits`, and dropped only if none is left.
 * - Every other box that touches a keep-out rectangle is dropped, and so is
 *   one that touches a name placed before it (a pinned name first tries the
 *   place below its own sphere, as below).
 * - The disc rule: a live or further name that lies on another sphere's disc
 *   (`discs`, the spheres drawn large enough to hide a name; a name on another
 *   sphere reads as that sphere's) is dropped. A pinned name is never dropped
 *   for that: it is first tried below its own sphere (the box's `below`, its
 *   top there), taken when that place is inside `limits` and clear of the
 *   keep-out rectangles, the names already placed and the other discs;
 *   otherwise it keeps its usual place on the disc. A pinned name whose usual
 *   place is on a name already placed tries the same place below, and takes
 *   it even on another disc (being named beats being dropped); if it is not
 *   clear of the keep-out rectangles and the names, the pinned name is dropped.
 *
 * Not pure in two respects: it writes `top` of the subject's box and of a
 * pinned box it moves below its sphere (so the caller draws each name where
 * it was placed), and it reuses a module-level Uint8Array between calls. It
 * fills `out` (when given) in place and returns it; nothing else is written.
 *
 * @param {{subject:number, pinned:number[], cap:number, live:number[],
 *   radii:ArrayLike<number>,
 *   boxes:Array<{x:number, top:number, w:number, h:number, ax?:number, ay?:number, below?:number}|null>,
 *   keepOut:Array<{x:number, top:number, w:number, h:number}>,
 *   limits?:{top:number, bottom:number}, out?:number[],
 *   discs?:Array<{i:number, x:number, y:number, r:number}>,
 *   frame?:{width:number, height:number}, holdSubject?:boolean}} p
 *   boxes[i] null: index i has no name this frame (behind the camera, not shown).
 *   out: an array to fill in place (no allocation), returned.
 * @returns {number[]}
 */
export function storyLabelPlan({ subject, pinned, cap, live, radii, boxes, keepOut, limits, out, discs, frame, holdSubject = false }) {
  const res = out || [];
  res.length = 0;
  const n = boxes.length;
  if (seen.length < n) seen = new Uint8Array(n);
  seen.fill(0, 0, n);
  const lo = limits ? limits.top : 0;
  const hi = limits ? limits.bottom : Infinity;

  // The subject: moved off a keep-out rectangle to the nearest clear place.
  // Held (subjectGate): not drawn yet, and not one of the rest either.
  if (subject >= 0 && subject < n) {
    const b = boxes[subject];
    seen[subject] = 1;
    if (b && !holdSubject) {
      if (hitsAny(b, keepOut)) {
        const from = b.top;
        let best = NaN;
        for (let k = 0; k < keepOut.length; k++) {
          const r = keepOut[k];
          for (let s = 0; s < 2; s++) {
            const top = s === 0 ? r.top - b.h : r.top + r.h;
            if (top < lo || top + b.h > hi) continue;
            b.top = top;
            if (hitsAny(b, keepOut)) continue;
            if (best !== best || Math.abs(top - from) < Math.abs(best - from)) best = top;
          }
        }
        b.top = best === best ? best : from;
        if (best === best) res.push(subject);
      } else {
        res.push(subject);
      }
    }
  }
  // Everyone else.
  for (let k = 0; k < pinned.length; k++) placeClear(pinned[k], boxes, keepOut, res, discs, frame, true, lo, hi);
  for (let k = 0; k < live.length; k++) placeClear(live[k], boxes, keepOut, res, discs, frame, false, lo, hi);
  // The rest by radius, biggest first, until `cap` more are placed. A scan
  // for the largest not yet seen, so nothing is sorted or allocated.
  let budget = cap > 0 ? cap : 0;
  while (budget > 0) {
    let pick = -1;
    let pr = -Infinity;
    for (let i = 0; i < n; i++) {
      if (seen[i] || !boxes[i]) continue;
      const r = radii[i];
      if (r > pr) { pr = r; pick = i; }
    }
    if (pick < 0) break;
    const before = res.length;
    placeClear(pick, boxes, keepOut, res, discs, frame, false, lo, hi);
    if (res.length > before) budget -= 1;
  }
  return res;
}

export default cullOverlaps;
