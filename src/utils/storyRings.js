// The white rings in the six short stories (the row at the foot of the page),
// pure. A ring is the size the disease's sphere has by research papers; it
// shows wherever spheres are sized by deaths. On the home view that is one
// more thing to read on every sphere, and a story never said what it was. So
// a story shows one ring, on the disease it is talking about, with a label
// beside it; every other sphere loses its ring for as long as the story
// plays. A disease with no sphere in the deaths sizes (no death count, or a
// count of zero) is drawn as its ring alone, so it keeps that ring, faint,
// rather than leaving the map.
//
// "One minute" and "To the edge" are not these stories: their own words say
// what the rings are as the rings come on, and they are left as they were.

// How strongly a ring with no sphere is drawn while a story plays.
export const RING_REST_FAINT = 0.4;
// Seconds a ring takes to fade out or back in.
export const RING_GATE_S = 0.4;

// The disease a story is on: the one being revealed, else the one selected.
// -1: none (the story is leaving).
export function storySubject(state) {
  if (!state || !state.storyActive) return -1;
  if (state.supernovaTargetIdx >= 0) return state.supernovaTargetIdx;
  return state.selectedNode ? state.selectedNode.index : -1;
}

// What a disease's ring is multiplied by: 1 outside a story.
export function ringGateTarget(inStory, isSubject, hasBall) {
  if (!inStory || isSubject) return 1;
  return hasBall ? 0 : RING_REST_FAINT;
}

// One frame of the fade toward `target`.
export function gateStep(value, target, dt, seconds = RING_GATE_S) {
  if (value === target) return target;
  const step = seconds > 0 ? dt / seconds : 1;
  return value < target ? Math.min(target, value + step) : Math.max(target, value - step);
}

// ─── The label ───────────────────────────────────────────────────────────────
export const RING_LABEL = 'Ring = its research papers';
// The leader runs from the ring to this far past the larger of the ring and
// the sphere; the words start this far from the leader's end.
export const LABEL_LEAD = 14;
export const LABEL_GAP = 6;
const DIAG = Math.SQRT1_2;

const clear = (b, rects) => {
  for (const k of rects) {
    if (!k) continue;
    if (b.left < k.left + k.width && b.left + b.w > k.left && b.top < k.top + k.height && b.top + b.h > k.top) return false;
  }
  return true;
};

// The places the label may take, in order of preference. Each gives the
// leader (x1, y1 on the ring to x2, y2) and the words' box (left, top).
// `ringPx` and `ballPx` are the ring's and the sphere's radii on screen.
export const LABEL_SIDES = ['right', 'upper-right', 'left', 'inside', 'inside-foot', 'below'];
export function labelCandidate(side, { cx, cy, ringPx, ballPx, w, h }) {
  const out = Math.max(ringPx, ballPx) + LABEL_LEAD;
  if (side === 'right') {
    return { side, x1: cx + ringPx, y1: cy, x2: cx + out, y2: cy, left: cx + out + LABEL_GAP, top: cy - h / 2, w, h };
  }
  if (side === 'upper-right') {
    const x2 = cx + out * DIAG, y2 = cy - out * DIAG;
    return { side, x1: cx + ringPx * DIAG, y1: cy - ringPx * DIAG, x2, y2, left: x2 + LABEL_GAP, top: y2 - h / 2, w, h };
  }
  if (side === 'left') {
    return { side, x1: cx - ringPx, y1: cy, x2: cx - out, y2: cy, left: cx - out - LABEL_GAP - w, top: cy - h / 2, w, h };
  }
  if (side === 'inside') {
    // Between the sphere and a ring larger than it, on the right.
    const x2 = cx + ringPx - LABEL_LEAD;
    const left = x2 - LABEL_GAP - w;
    if (left < cx + ballPx + LABEL_GAP) return null;
    return { side, x1: cx + ringPx, y1: cy, x2, y2: cy, left, top: cy - h / 2, w, h };
  }
  if (side === 'inside-foot') {
    // Inside a ring that fills a narrow screen (a phone): at its foot, under
    // the sphere, where the ring is still wide enough to hold the words.
    const y2 = cy + ringPx - LABEL_LEAD;
    const top = y2 - LABEL_GAP - h;
    const dy = top - cy;
    if (top < cy + ballPx + LABEL_GAP) return null;
    if (ringPx * ringPx - dy * dy < (w / 2 + 4) * (w / 2 + 4)) return null;
    return { side, x1: cx, y1: cy + ringPx, x2: cx, y2, left: cx - w / 2, top, w, h };
  }
  if (side === 'below') {
    return { side, x1: cx, y1: cy + ringPx, x2: cx, y2: cy + out, left: cx - w / 2, top: cy + out + LABEL_GAP, w, h };
  }
  return null;
}

// The first place that is inside the frame and clear of `keepOut` (rects of
// { left, top, width, height }: the story's caption, the disease's name).
// `prefer` is tried first: the place the label had last frame, so it does not
// jump between two places that both fit. null: nowhere fits, no label.
export function ringLabelPlace(geom, { frame, keepOut = [], margin = 12, topLimit = 0, prefer = null } = {}) {
  if (!frame || !(geom.ringPx > 0)) return null;
  const order = prefer && LABEL_SIDES.includes(prefer) ? [prefer, ...LABEL_SIDES.filter((s) => s !== prefer)] : LABEL_SIDES;
  for (const side of order) {
    const c = labelCandidate(side, geom);
    if (!c) continue;
    if (c.left < margin || c.left + c.w > frame.width - margin) continue;
    if (c.top < topLimit + margin || c.top + c.h > frame.height - margin) continue;
    if (!clear(c, keepOut)) continue;
    return c;
  }
  return null;
}

// Roughly where the disease's name and its description stand: centred above
// the larger of the sphere and the ring.
export function nameKeepOut({ cx, cy, ringPx, ballPx }) {
  const out = Math.max(ringPx, ballPx);
  return { left: cx - 190, top: cy - out - 64, width: 380, height: 62 };
}
