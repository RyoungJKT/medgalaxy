import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import useStore from '../../store';
import { sceneRefs } from '../../sceneRefs';
import { nR, isMob } from '../../utils/helpers';
import { fmtFull } from '../../utils/captions';

// ─── The film's in-world micro-labels ────────────────────────────────────────
// DIRECTION section 2, beat 1: "Two micro-labels fade in beside the giants,
// 11px, sub-line style". They name the two nodes the morph is about to argue
// with, while the galaxy is still sized by papers. Both values are read from
// the live data at render time, never baked into a string.
//
// Overture-owned: the general NodeLabels layer hides itself for the whole film
// (its category-colored ink survives the palette suppression, which the grade
// cannot allow), so these two labels are projected here instead, on the same
// math, and only for the beat that asks for them.
//
// Beat 1's pair is desktop only: on mobile the caption sheet owns the lower
// frame and two 11px labels beside two giants do not survive the reflow.
//
// Beat 2's single label ships everywhere (review gate round 2, P1 #6). On the
// LOW-tier phone path the thesis frame read as two similar red dots, and the
// name of the one the sentence is about was the missing half of the fix (the
// white-hot instance color is the other half, HighlightSystem). It goes out
// smaller, and it is held above the caption sheet's measured top edge, so the
// one thing the phone frame cannot afford, a label over the sentence, cannot
// happen.
//
// Beat 2 has one of its own (review gate F4). The ignition lights more than one
// node — sepsis at weight 1.0 and COPD at 0.895 both flare, and the frame never
// said which one the hero caption was talking about (rg1-07). This label names
// it, in frame, beside the node itself, arriving with the hero caption. Its
// data line is papers, the same figure its beat-1 siblings carry: the caption
// is already saying 11 million deaths, so the label completing the sentence
// with the attention side of the ratio is the argument, not a repeat of it.
// Beat 2's Sepsis label is gone (stage fix round): the hero caption already
// names Sepsis and the counter carries the papers figure, and the design allows
// two sentence lines and one data line on screen, so no micro-label is shown
// while a caption with the hero line is up. Only beat 1's pair remains, and
// only on a desktop.
const MICRO = [
  { id: 'heart-disease', beat: 1, metric: 'papers' },
  { id: 'breast-cancer', beat: 1, metric: 'papers' },
];
const FADE_MS = 300;
const GAP = 12;                              // px between node rim and label
const ROW = 16;                              // px of vertical nudge on collision
const MOB_FONT = 9;                          // the phone's beat-2 label
const CAPTION_GAP = 10;                      // px kept clear above the caption sheet
// Fallback when the caption sheet has not rendered yet (its top edge is
// measured live below): the mobile sheet sits at bottom 90 and the thesis
// frame's three lines plus the odometer run about 200px tall.
const MOB_CAPTION_BAND = 290;
const pv = new THREE.Vector3();
const tanHalfFov = Math.tan(Math.PI / 6);    // fov 60 → half 30 degrees

// Rect overlap against an already-placed label (single text row, ROW tall).
function hits(p, x, y, w) {
  return Math.abs(p.y - y) < ROW && x < p.x + p.w + GAP && p.x < x + w + GAP;
}

export default function OvertureMicroLabels() {
  const diseases = useStore((s) => s.diseases);
  const idMap = useStore((s) => s.idMap);
  const containerRef = useRef(null);
  const mob = isMob();

  const entries = (mob ? [] : MICRO)
    .map((m) => ({ ...m, idx: idMap && idMap[m.id] }))
    .filter((m) => m.idx !== undefined);
  const idxKey = entries.map((m) => `${m.idx}:${m.beat}`).join(',');

  useEffect(() => {
    if (!idxKey) return undefined;
    const spec = idxKey.split(',').map((s) => {
      const [i, b] = s.split(':').map(Number);
      return { i, beat: b };
    });
    const nodes = spec.map((s) => s.i);
    let running = true;
    // Side hysteresis (Task 11 review): latched the first time each label is
    // actually shown, so lateral camera drift crossing the frame midline mid-
    // beat does not flip which side it reads on. null = not yet latched.
    const sides = new Array(nodes.length).fill(null);
    // The caption sheet's live top edge, measured rather than assumed: the
    // thesis frame's card grows a line and an odometer as it lands, so a
    // constant would either float the label too high all beat or let it sit on
    // the sentence at the one moment that matters. Cached until the node goes
    // away (the caption unmounts between beats).
    let capEl = null;
    let capRect = null;
    let capLookedAt = -1e9;
    // Each label's width, read once when its text is set (and again when the
    // fonts land), never per frame.
    const widths = new Array(nodes.length).fill(200);
    const measure = () => {
      const kids0 = containerRef.current && containerRef.current.children;
      if (!kids0) return;
      for (let k = 0; k < nodes.length; k++) {
        const el = kids0[k];
        if (!el) continue;
        const d = el.style.display, v = el.style.visibility;
        el.style.display = ''; el.style.visibility = 'hidden';
        widths[k] = el.offsetWidth || 200;
        el.style.display = d; el.style.visibility = v;
      }
    };
    measure();
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { if (running) measure(); });
    // Beat 1 is the only beat with anything to place. Once it has ended and the
    // fade-out has run, nothing is read or written until it comes round again.
    let idleSince = null;
    // Returns the caption block's top edge in canvas coordinates, or null when
    // no block is up (desktop). On a phone with no block yet, the fallback band.
    const captionTop = (rc, phone) => {
      capRect = null;
      if ((!capEl || !capEl.isConnected) && performance.now() - capLookedAt > 250) {
        capLookedAt = performance.now();
        capEl = document.querySelector('[data-mg-overture-caption]');
      }
      if (capEl) {
        const r = capEl.getBoundingClientRect();
        if (r.height > 0) { capRect = r; return r.top - rc.top; }
      }
      return phone ? rc.height - MOB_CAPTION_BAND : null;
    };

    function update() {
      if (!running) return;
      const camera = sceneRefs.camera;
      const canvas = sceneRefs.canvasElement;
      const container = containerRef.current;
      if (!camera || !canvas || !container) {
        requestAnimationFrame(update);
        return;
      }

      const st = useStore.getState();
      // Beat 1's pair reads while the galaxy is still sized by papers.
      const beatOn = (b) => st.overtureActive && b === 1 && st.overtureBeat === 1;
      const live = st.overtureActive && st.overtureBeat === 1;

      // Nothing to place outside beat 1 (the wait on the title and the fly-in
      // are beat 0; the hold and the release have no label). Fade whatever is
      // up out once, keep projecting for the 300 ms fade, then idle.
      if (!live) {
        const now = performance.now();
        if (idleSince === null) {
          idleSince = now;
          for (let k = 0; k < nodes.length; k++) {
            const el = container.children[k];
            if (el && el.style.opacity !== '0') el.style.opacity = '0';
          }
        }
        if (now - idleSince > FADE_MS + 100) {
          requestAnimationFrame(update);
          return;
        }
      } else {
        idleSince = null;
      }

      const curPos = st.curPos;
      const rc = canvas.getBoundingClientRect();
      const kids = container.children;
      const placed = [];
      // The caption block is measured once per frame, before any label's style
      // is written, so the loop below never forces a second layout.
      const capTop = captionTop(rc, mob);

      for (let k = 0; k < nodes.length; k++) {
        const el = kids[k];
        const i = nodes[k];
        if (!el || !curPos || !curPos[i]) continue;
        const on = beatOn(spec[k].beat);
        const want = on ? '1' : '0';
        if (el.style.opacity !== want) el.style.opacity = want;

        pv.set(curPos[i][0], curPos[i][1], curPos[i][2]);
        const nodeDist = pv.distanceTo(camera.position);
        pv.project(camera);

        if (pv.z > 1 || pv.z < -1) {
          el.style.display = 'none';
          continue;
        }

        const sx = (pv.x * 0.5 + 0.5) * rc.width;
        const sy = (-pv.y * 0.5 + 0.5) * rc.height;
        // The radius the sphere is drawn with this frame (nodeFrame row 0), so
        // the label clears a sphere that has grown to its deaths size. The
        // papers radius is only the fallback before the sphere pass has
        // written a frame.
        const nf = sceneRefs.nodeFrame;
        const drawn = nf && nf.data ? nf.data[i * 4 + 3] : 0;
        const worldR = drawn > 0 ? drawn : nR(diseases[i].papers);
        const screenR = worldR * rc.height / (2 * nodeDist * tanHalfFov);
        const w = widths[k];

        // Sit beside the giant, reading outward from the middle of the frame:
        // two labels near the galactic core would otherwise run into each other
        // as one line of text. Outward first, inward as the fallback, and a
        // one-line vertical nudge if both sides are taken. Which side counts as
        // "outward" is latched on first placement (once the label is actually
        // visible) so the beat's lateral camera drift never flips it mid-beat.
        if (on && sides[k] === null) sides[k] = sx < rc.width / 2;
        // Only a label that is actually up can crowd another one: a beat-1
        // label fading out must not push beat 2's off its own node.
        const preferLeft = sides[k] === null ? sx < rc.width / 2 : sides[k];
        const outward = preferLeft
          ? [sx - screenR - GAP - w, sx + screenR + GAP]
          : [sx + screenR + GAP, sx - screenR - GAP - w];
        let left = null;
        for (const c of outward) {
          if (c < 12 || c + w > rc.width - 12) continue;
          if (!placed.some((p) => hits(p, c, sy, w))) { left = c; break; }
        }
        let top = sy - 7;
        // Where the label would sit if it moved off the side: centred above the
        // sphere, or below it when above would leave the frame.
        const centreX = Math.max(12, Math.min(rc.width - 12 - w, sx - w / 2));
        const aboveTop = sy - screenR - GAP - ROW;
        const belowTop = sy + screenR + GAP;
        // "No room" beside the sphere: both sides run past the frame's edge
        // margin or onto another label. (The sides are outside the drawn disc by
        // construction.) The label then goes above the sphere, centred.
        if (left === null) {
          left = centreX;
          top = aboveTop >= 12 ? aboveTop : belowTop;
        }
        // Never on the words: where the label would touch the caption block
        // (the sentence or the counter), it moves above its sphere, then below
        // it, and if the sphere itself sits behind the words, up to the block's
        // top edge.
        if (capTop !== null) {
          const cr = capRect;
          const clash = (t, l) => cr
            ? (l < cr.right - rc.left + GAP && l + w > cr.left - rc.left - GAP
              && t + ROW > cr.top - rc.top - CAPTION_GAP && t < cr.bottom - rc.top)
            : t + ROW > capTop - CAPTION_GAP;
          if (clash(top, left)) {
            left = centreX;
            top = aboveTop;
            if (top < 12 || clash(top, left)) top = belowTop;
            if (top + ROW > rc.height - 12 || clash(top, left)) top = capTop - CAPTION_GAP - ROW;
          }
        }
        // A label that was moved is checked again against the labels already
        // placed; if it still collides, it is hidden for this frame.
        if (placed.some((p) => hits(p, left, top, w))) {
          el.style.display = 'none';
          continue;
        }

        if (on) placed.push({ x: left, y: top, w });
        el.style.display = '';
        el.style.left = left + 'px';
        el.style.top = top + 'px';
      }

      requestAnimationFrame(update);
    }

    requestAnimationFrame(update);
    return () => { running = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idxKey, diseases]);

  if (!idxKey) return null;

  return (
    <div
      ref={containerRef}
      style={{
        position: 'absolute', inset: 0, pointerEvents: 'none', zIndex: 30,
        overflow: 'hidden',
      }}
    >
      {/* Opacity lives per label, not on the container: beat 1's pair and beat
          2's hero label are on at different times now, so one shared fade
          cannot serve both. */}
      {entries.map((m) => (
        <div
          key={diseases[m.idx].id}
          style={{
            position: 'absolute', display: 'none', whiteSpace: 'nowrap',
            fontFamily: "'IBM Plex Mono', monospace", fontSize: mob ? MOB_FONT : 11,
            color: '#94a3b8',
            textShadow: '0 0 6px rgba(0,0,0,0.9), 0 1px 2px rgba(0,0,0,0.9)',
            opacity: 0, transition: `opacity ${FADE_MS}ms ease`,
          }}
        >
          {`${diseases[m.idx].label} · ${fmtFull(diseases[m.idx].papers)} papers`}
        </div>
      ))}
    </div>
  );
}
