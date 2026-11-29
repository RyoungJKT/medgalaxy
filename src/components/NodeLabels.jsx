import { useRef, useEffect } from 'react';
import * as THREE from 'three';
import useStore from '../store';
import { CC } from '../utils/constants';
import { nR, isMob, neglectColor } from '../utils/helpers';
import { sceneRefs } from '../sceneRefs';
import { useMinute } from '../minuteStore';
import { DUR } from '../utils/motion';
import {
  labelCap, restCap, labelWidth, labelHeight, cullOverlaps,
  TOUR_LABEL_CAP, tourCaptionRect, cullTourLabels, rectsOverlap,
  labelBlockHeight, storyLabelPlan, storyKeepOut,
  captionHasGloss, captionNextRect, subjectGate,
} from '../utils/labelLayout';
import { glossOf, plainName } from '../content/plainWords';
import { isShortName } from '../content/shortNames';
import { captionBlockPx, CAPTION_CSS } from './MinuteStory';
import { ringGroup, ringDrawn } from '../utils/lookState';
import { railBandHeight } from './ui/TimeRail';

const pv = new THREE.Vector3();

// The top of the frame a name may use. At home and in the Time Machine the
// header band is kept clear (HEADER_ZONE once the header is revealed). In a
// story's name mode (a self-playing story, the film's hero) the header is
// faded out and the clock's keep-out rectangle guards the top, so only the
// bezel is kept (plan 6, round 2).
export function labelTopLimit(storyMode, uiRevealed) {
  if (storyMode) return PRE_HEADER_ZONE;
  return uiRevealed ? HEADER_ZONE : PRE_HEADER_ZONE;
}

// The tangent of half the drawn camera's field of view, which a name's offset
// from its sphere is measured in. The camera's own fov (v2 widens it in its
// flights); 60 degrees, the scene's, when there is none. Written as
// (fov / 60) * (PI / 6) so a camera at 60 gives Math.tan(Math.PI / 6) exactly,
// the value used before.
export function tanHalfFovOf(camera) {
  const fov = camera && typeof camera.fov === 'number' && camera.fov > 0 ? camera.fov : 60;
  return Math.tan((fov / 60) * (Math.PI / 6));
}

// The radius a two-line name sits above: the sphere as drawn this frame, or
// its papers ring when the ring is drawn and is the larger (plan 6, round 2).
// `ring`, `show` and `dim` are the node frame's values (row 1); the ring is
// drawn by the same rule the ring shader and the pick use.
export function labelEdgeR(drawnR, papersR, ring, show, dim, group) {
  if (!ringDrawn(ring * show * dim, group)) return drawnR;
  return papersR > drawnR ? papersR : drawnR;
}

// ─── Label discipline (review gate F5) ───────────────────────────────────────
// The header band. Labels never draw into it once the header is revealed: at
// 1440x900 the header row bottoms out at 44px and the filter bar under it at
// 78px, so 90 clears both with a margin, and the mobile search sheet drops to
// 86px when it is open. A label whose node sits below the line rides down to
// it; a label whose node is inside the band is dropped entirely.
const HEADER_ZONE = 90;
const PRE_HEADER_ZONE = 8; // before the reveal there is nothing to clear but the bezel
// The rail's band at the bottom of the frame, mirroring the header clamp above
// (review gate round 2, P3 #10). A label whose node sits above the rail rides
// up to the line; a label whose node is inside the band stands down entirely,
// exactly the header's rule turned upside down. The 8px is the same kind of
// margin the header zone carries over its own two rows.
const RAIL_MARGIN = 8;
// The Time Machine's ceiling. The tour's whole argument is a handful of nodes
// changing size, and 153 names over it read as noise (rg1-25, rg1-30); the
// biggest on screen carry the frame and the rest stand down for the years.
// The number is now the frame's, not the desktop's: labelCap() still returns
// exactly 40 at 1440px and falls to 12 on a 375px phone, where the round-2
// craft review measured 26 overlapping label pairs at the tour's pauses
// (P1 #5).
// Round 3 (finding 2): the cull is no longer gated to the tour or to narrow
// frames. A 1440px rest frame measured 117 labels and 20 overlapping pairs,
// the same clutter the tour's pauses had before round 2; idle was never
// actually exempt from the problem, only from the fix. Every phase x width
// combination now runs the same greedy cull every frame; only the cap
// differs (labelCap for the tour and for any narrow frame, the roomier
// restCap for wide frames at rest).
const NARROW = 768;
// The finale's isolation reaches the label layer too. HighlightSystem dims the
// instances and TimeMachine dims the halos; without this the names stayed at
// full strength and diluted the one node the closing shot is about.
const TM_DIM = 0.25;
// The selected disease's plain description, on a second line under its name
// (plan 6): 11 px on desktop and phone, never on hover, never in the Time
// Machine, except under the tour's pause subject when its card does not
// print that description (whole review I1), in the same style.
const SEL_GLOSS = 11;
// The finale reticle's radius in px (TimeRail.jsx: a 56 px ring centred on
// the focus sphere).
const RETICLE_R = 28;
// A cinematic story's names (sceneRefs.storyLabels, plan 6). The subject: its
// name at 16 px weight 700 and its plain description under it at 12 px
// (phone 14 and 11); a pinned name 12 px (phone 10); any further name 11 px
// (phone 10) at opacity 0.9.
// A pinned name that is a bare abbreviation (isShortName) carries its plain
// description under it at 11 px (phone 10) (whole review M10).
const STORY_FS = {
  subject: { desk: 16, mob: 14 }, gloss: { desk: 12, mob: 11 },
  pinned: { desk: 12, mob: 10 }, rest: { desk: 11, mob: 10 },
  pinGloss: { desk: 11, mob: 10 },
};
const STORY_REST_OP = 0.9;
// The dark halo of a name and its description while the description shows,
// and of every name while the layer is in a story's name mode (the layer
// carries data-story-names, set when that mode starts and ends):
// layered shadows in the page's background colour, so the words read over
// neighbouring spheres and edge lines. A static rule; nothing per frame.
const HALO = '#06080d';
const HALO_CSS = `[data-hl] .lbl-name, [data-hl] .lbl-gloss, [data-story-names] .lbl-name { text-shadow: 0 0 1px ${HALO}, 0 0 1px ${HALO}, 0 0 2px ${HALO}, 0 0 2px ${HALO}, 0 0 3px ${HALO}, 0 0 5px ${HALO}, 0 0 9px ${HALO}; }`;
const NO_PINS = [];
// A sphere whose flash or spark is above this is named beyond the cap.
const LIVE_MIN = 0.2;
// A two-line label sits this far above its sphere's drawn edge.
const BLOCK_GAP = 6;
// A sphere drawn at least this large on screen (radius, px) hides any other
// sphere's name that would fall on it: such a name reads as this sphere's.
const DISC_MIN_R = 6;
// A label block never runs closer than this to the frame's left or right.
const EDGE_PAD = 8;
// When the caption's words are settled after a change: OvertureCaption's
// entrance is 300 ms, staggered 90 ms per line over at most two lines and a
// data line, and its exit fade is DUR.ui. The caption block is measured then;
// until then the previous rectangle (or the shade's band) is kept clear.
const CAPTION_SETTLE_MS = 300 + 2 * 90 + 60;
// The clock is measured this long after it appears or its paper line changes
// (one React commit), and on a resize.
const CLOCK_SETTLE_MS = 60;
// The clock's block before it is first measured: the top of the frame.
const CLOCK_DEFAULT_H = 120;

/**
 * Renders disease-name labels as DOM elements positioned via 3D-to-2D
 * projection. Lives outside the R3F Canvas in HtmlOverlay.
 * Uses a requestAnimationFrame loop reading from sceneRefs.camera.
 */
export default function NodeLabels() {
  const diseases = useStore(s => s.diseases);
  const neglectMode = useStore(s => s.neglectMode);
  const containerRef = useRef(null);
  const mob = isMob();

  useEffect(() => {
    let running = true;
    // "One minute" owns the frame: the labels fade out and stay out (no
    // layout work) while it plays, and fade back in when it ends.
    let minuteHid = false;
    // During a cinematic story with sceneRefs.storyLabels set, the layer
    // stays up and names what the story says (storyFrame below).

    // Scratch, allocated once per mount rather than per frame. The pass is
    // split in two because the Time Machine's cap is a comparison across the
    // whole field: nothing can be drawn until every node's screen radius for
    // this frame is known.
    const n = diseases.length;
    const sxA = new Float32Array(n);
    const topA = new Float32Array(n);
    const rA = new Float32Array(n);
    const fsA = new Float32Array(n);
    const showA = new Uint8Array(n);
    // The unclamped screen centre, for the tour subject's disc.
    const sxRawA = new Float32Array(n);
    const syA = new Float32Array(n);
    // The tour's exclusions (stage 4): the subject's projected disc, reused,
    // and the caption card's rect, rebuilt only when the caption or the frame
    // size changes.
    const disc = { x: 0, y: 0, r: 0 };
    const band = { caption: undefined, w: 0, h: 0, rect: null, gCap: undefined, gSubj: -2, gIdx: -1 };
    // Candidate rects for the budget/collision pass, allocated once and
    // refilled in place: the pass runs every frame and must not allocate.
    const nameLen = diseases.map((d) => { const t = plainName(d); return t ? t.length : 0; });
    // Each disease's papers ring (world radius) and ring group, for labelEdgeR.
    const papersRA = Float32Array.from(diseases, (d) => nR(d.papers));
    const groupA = Uint8Array.from(diseases, (d) => ringGroup(d));
    // The outer edge of sphere i this frame (see labelEdgeR), read from the
    // node frame when there is one.
    const edgeR = (i, drawnR) => {
      const nf = sceneRefs.nodeFrame;
      if (!nf || nf.count < n) return drawnR;
      const d = nf.data, c = nf.count;
      const o1 = (c + i) * 4;
      return labelEdgeR(drawnR, papersRA[i], d[o1 + 1], d[o1 + 2], d[o1 + 3], groupA[i]);
    };
    const glossText = diseases.map((d) => glossOf(d) || '');
    const glossLen = glossText.map((t) => t.length);
    // The names a story pins with their description under them.
    const shortA = Uint8Array.from(diseases, (d) => (isShortName(d) ? 1 : 0));
    // The subject waits for its sphere to enter the frame (subjectGate).
    const gate = { key: null, subject: -1, seen: false };
    // The gloss line's font size this frame (0: hidden) and the size last
    // written to its element, so its style is written only when it changes.
    const gfsA = new Float32Array(n);
    const glossWritten = new Float32Array(n);
    // The story pass: each label's role (0 rest, 1 pinned, 2 subject), the
    // pinned marks, the live list, the boxes handed to storyLabelPlan and its
    // output, all reused frame to frame.
    const roleA = new Uint8Array(n);
    const pinMark = new Uint8Array(n);
    const live = [];
    const boxes = new Array(n).fill(null);
    const planOut = [];
    const discPool = [];
    for (let i = 0; i < n; i++) discPool.push({ i, x: 0, y: 0, r: 0 });
    const discs = [];
    const plan = { subject: -1, pinned: NO_PINS, cap: 0, live, radii: rA, boxes, keepOut: [], limits: { top: 0, bottom: 0 }, out: planOut, discs, frame: null, holdSubject: false };
    const pool = [];
    for (let i = 0; i < n; i++) pool.push({ i, x: 0, top: 0, w: 0, h: 0, pri: 0, pinned: false, ax: 0, ay: 0, below: 0 });
    const cands = [];
    const byPriority = (a, b) => b.pri - a.pri;

    // The canvas rectangle, measured when the canvas first appears and again
    // whenever it or the window resizes, not every frame: only its width and
    // height are read below, and getBoundingClientRect in a 60 fps loop is a
    // forced layout on every frame.
    const rc = { width: 0, height: 0 };
    plan.frame = rc;
    let measured = null;
    let ro = null;
    const measure = () => {
      if (!measured) return;
      const r = measured.getBoundingClientRect();
      rc.width = r.width;
      rc.height = r.height;
    };
    const watch = (canvas) => {
      if (ro) ro.disconnect();
      measured = canvas;
      measure();
      if (typeof ResizeObserver !== 'undefined') {
        ro = new ResizeObserver(measure);
        ro.observe(canvas);
      }
    };
    window.addEventListener('resize', measure);

    // The caption block and the clock block of a cinematic story, as rects in
    // this layer's coordinates, measured when the caption's words change (once
    // they have settled), when the clock appears or its paper line changes,
    // and on a resize. Never per frame. `cap` undefined: not measured yet.
    // `next`: where a caption that changed will stand, kept clear (with the
    // last caption measured) until it is measured; between captions the last
    // rectangle stays kept (whole review M4).
    const keep = { cap: undefined, next: null, clock: undefined, rects: [], w: -1, h: -1, capTimer: 0, clockTimer: 0 };
    const layerRect = (el) => {
      const r = el.getBoundingClientRect();
      const box = containerRef.current;
      const o = box ? box.getBoundingClientRect() : { left: 0, top: 0 };
      return { left: r.left - o.left, top: r.top - o.top, width: r.width, height: r.height };
    };
    const rebuildKeep = () => {
      keep.w = rc.width;
      keep.h = rc.height;
      const clock = keep.clock === undefined
        ? { left: 0, top: 0, width: rc.width, height: CLOCK_DEFAULT_H }
        : keep.clock;
      keep.rects = storyKeepOut({ width: rc.width, height: rc.height, captionRect: keep.cap, captionNext: keep.next, clockRect: clock });
      plan.keepOut = keep.rects;
    };
    const measureCaption = () => {
      keep.capTimer = 0;
      if (typeof document === 'undefined') return;
      const el = document.querySelector('[data-mg-overture-caption]');
      // No caption on screen: the last one's rectangle (or the shade's band,
      // before any) stays kept, so no name waits where the next one comes in.
      if (el) keep.cap = layerRect(el);
      keep.next = null;
      rebuildKeep();
    };
    const measureClock = () => {
      keep.clockTimer = 0;
      if (typeof document === 'undefined') return;
      const el = document.querySelector('[data-mg-story-clock]');
      keep.clock = el ? layerRect(el) : null;
      rebuildKeep();
    };
    const soon = (which) => {
      if (which === 'cap') {
        clearTimeout(keep.capTimer);
        keep.capTimer = setTimeout(measureCaption, CAPTION_SETTLE_MS);
      } else {
        clearTimeout(keep.clockTimer);
        keep.clockTimer = setTimeout(measureClock, CLOCK_SETTLE_MS);
      }
    };
    const captionKey = (c) => (c ? (c.lines || []).join('\n') + '\n' + (c.data || '') : '');
    // A caption that changed, before it is measured: its place from its words
    // (the band arithmetic MinuteStory frames its shots with).
    const predictCaption = (c) => {
      if (!c || !Array.isArray(c.lines) || !c.lines.length || !(rc.width > 0)) return null;
      return captionNextRect({
        width: rc.width, height: rc.height,
        bottom: mob ? CAPTION_CSS.bottom.mobile : CAPTION_CSS.bottom.desktop,
        blockH: captionBlockPx(c, rc.width, mob),
        maxW: rc.width * (mob ? CAPTION_CSS.width.mobile : CAPTION_CSS.width.desktop),
      });
    };
    // The tally's width in digits: the clock block widens when a count gains
    // a digit, so it is measured again then (rare), not on every tick.
    const digits = (v) => { let d = 1; let x = Math.abs(Math.floor(Number(v) || 0)); while (x >= 10) { x = Math.floor(x / 10); d += 1; } return d; };
    const tallyLen = (t) => (t ? digits(t.deaths) + digits(t.papers) : 0);
    const unsubMinute = useMinute.subscribe((st, prev) => {
      if (st.active !== prev.active) {
        // A new story: nothing measured yet, so the shade's band and the top
        // band are kept clear until the blocks are measured.
        keep.cap = undefined;
        keep.next = null;
        keep.clock = undefined;
        rebuildKeep();
        if (st.active) { soon('cap'); soon('clock'); }
      }
      if (!st.active) return;
      // Keys are built only when the caption object itself changed (the store
      // writes on every tally tick).
      if (st.caption !== prev.caption && captionKey(st.caption) !== captionKey(prev.caption)) {
        keep.next = predictCaption(st.caption);
        rebuildKeep();
        soon('cap');
      }
      const pk = st.paper ? st.paper.k : null;
      const ppk = prev.paper ? prev.paper.k : null;
      if (pk !== ppk) soon('clock');
      else if (st.tally !== prev.tally && tallyLen(st.tally) !== tallyLen(prev.tally)) soon('clock');
    });
    const onResizeKeep = () => {
      if (!useMinute.getState().active) return;
      soon('cap');
      soon('clock');
    };
    window.addEventListener('resize', onResizeKeep);

    // The layer's story name mode, written only when it changes.
    let storyOnNow = false;
    const storyMode = (el, on) => {
      if (on === storyOnNow) return;
      storyOnNow = on;
      if (on) el.setAttribute('data-story-names', '');
      else el.removeAttribute('data-story-names');
    };

    // Show the gloss line of label i at `gfs` px (0 hides it), writing only
    // when it changes.
    const setGloss = (el, i, gfs) => {
      if (glossWritten[i] === gfs) return;
      glossWritten[i] = gfs;
      // A label with its description showing (selected, or a story's
      // subject) gets the dark halo (HALO_CSS); written only on a change.
      if (gfs > 0) el.setAttribute('data-hl', '');
      else el.removeAttribute('data-hl');
      const g = el.children[1];
      if (!g) return;
      if (gfs > 0) {
        g.style.fontSize = gfs + 'px';
        g.style.display = 'block';
      } else {
        g.style.display = 'none';
      }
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

      const storeState = useStore.getState();

      // The overture owns the frame: no label layer over the film (the beat
      // board calls for in-world micro-labels only, and DOM labels keep their
      // category color through the palette suppression).
      // The film may name its own subject through sceneRefs.storyLabels (plan
      // 6): then the story-mode pass runs, and nothing else shows.
      if (storeState.overtureActive) {
        const sl = sceneRefs.storyLabels;
        if (!sl) {
          if (container.style.visibility !== 'hidden') container.style.visibility = 'hidden';
        } else {
          if (container.style.visibility === 'hidden') container.style.visibility = '';
          if (canvas !== measured) watch(canvas);
          storyMode(container, true);
          storyFrame(sl, camera, container.children, storeState);
        }
        requestAnimationFrame(update);
        return;
      }
      if (container.style.visibility === 'hidden') container.style.visibility = '';
      if (useMinute.getState().active) {
        const sl = sceneRefs.storyLabels;
        if (!sl) {
          // No names asked for: the layer fades out and does no layout work.
          if (!minuteHid) {
            minuteHid = true;
            container.style.transition = `opacity ${DUR.ui}ms ease`;
            container.style.opacity = '0';
          }
        } else {
          if (minuteHid) {
            minuteHid = false;
            container.style.transition = `opacity ${DUR.ui}ms ease`;
            container.style.opacity = '';
          }
          if (canvas !== measured) watch(canvas);
          storyMode(container, true);
          storyFrame(sl, camera, container.children, storeState);
        }
        requestAnimationFrame(update);
        return;
      }
      storyMode(container, false);
      if (minuteHid) {
        minuteHid = false;
        container.style.transition = `opacity ${DUR.slow}ms ease`;
        container.style.opacity = '';
      }

      const curPos = storeState.curPos;
      const hovIdx = storeState.hoveredNode?.index ?? -1;
      const selIdx = storeState.selectedNode?.index ?? -1;
      const rPhase = storeState.roulettePhase;
      const ringNodes = storeState.rouletteRingNodes;
      const rouletteActive = rPhase !== 'idle';
      const ringSet = rouletteActive && ringNodes.length > 0 ? new Set(ringNodes) : null;
      const introScales = sceneRefs.introScales;
      if (canvas !== measured) watch(canvas);
      const kids = container.children;
      const tmActive = storeState.tmPhase !== 'idle';
      // Round 3 (finding 1): while the Time Machine is up, the node itself
      // draws at tm.radiusAt(i) (DiseaseNodes.jsx's own render loop reads it
      // the same way), the per-year interpolated radius, not the all-time
      // nR(papers) below. Ranking priority off the wrong radius is why
      // COVID's label used to dominate the empty 1996 frame: its all-time
      // paper count made it "big" on every tour frame, including years
      // before it existed.
      const tm = tmActive ? sceneRefs.tm : null;
      const focusIdx = storeState.tmFocusIdx;
      const topLimit = labelTopLimit(false, storeState.uiRevealed);
      const nfHome = sceneRefs.nodeFrame;
      const fdHome = nfHome && nfHome.count >= n ? nfHome.data : null;
      // The rail only exists while the Time Machine is up, so its band is only
      // excluded then; the rest of the time the frame runs to the bezel.
      const bottomLimit = tmActive
        ? rc.height - railBandHeight(mob) - RAIL_MARGIN
        : rc.height;
      const narrow = rc.width < NARROW;
      // The tour (not the scrubber, not home) caps its labels at 12 and always
      // names the current pause's subject (stage 4).
      const tour = storeState.tmPhase === 'tour';
      const subjIdx = tour && tm && tm.subjectIdx != null ? tm.subjectIdx : -1;
      if (tour) {
        const cap = storeState.tmCaption;
        if (cap !== band.caption || rc.width !== band.w || rc.height !== band.h) {
          band.caption = cap;
          band.w = rc.width;
          band.h = rc.height;
          band.rect = tourCaptionRect(cap, rc.width, rc.height, mob, rc.height >= 700);
        }
      }
      // The tour's pause subject carries its plain description under its name
      // while its card is up and does not print it (whole review I1). Decided
      // when the card or the subject changes, not per frame.
      if (!tour) {
        band.gIdx = -1;
        band.gCap = undefined;
        band.gSubj = -2;
      } else if (band.caption !== band.gCap || subjIdx !== band.gSubj) {
        band.gCap = band.caption;
        band.gSubj = subjIdx;
        const c = band.caption;
        band.gIdx = subjIdx >= 0 && c && !c.handover && glossLen[subjIdx] > 0 && !captionHasGloss(c, glossText[subjIdx]) ? subjIdx : -1;
      }
      const tourGloss = band.gIdx;
      // The 2020 push (sceneRefs.nodeOffset): labels ride with their spheres.
      const nodeOff = sceneRefs.nodeOffset;
      const offOk = !!(nodeOff && nodeOff.length >= n * 3);

      const tanHalfFov = tanHalfFovOf(camera);

      // The font each label will actually be written at (pass 2 below), needed
      // here because a label's width, and therefore whether it collides, is
      // its character count times this size.
      const fontFor = (i, screenR) =>
        i === selIdx || i === tourGloss
          ? (mob ? Math.max(i === tourGloss ? 12 : 10, Math.min(18, screenR * 1.2)) : 15)
          : i === hovIdx
            ? (mob ? Math.max(9, Math.min(14, screenR * 1.0)) : 11)
            : (mob ? Math.max(5, Math.min(12, screenR * 0.8)) : 9);

      // ── Pass 1: project, and decide what could be drawn ──
      for (let i = 0; i < diseases.length; i++) {
        showA[i] = 0;
        if (!kids[i]) continue;

        pv.set(curPos[i][0], curPos[i][1], curPos[i][2]);
        if (offOk) {
          pv.x += nodeOff[i * 3];
          pv.y += nodeOff[i * 3 + 1];
          pv.z += nodeOff[i * 3 + 2];
        }

        // Distance from camera to this specific node
        const nodeDist = pv.distanceTo(camera.position);

        pv.project(camera);

        // Behind camera or off-screen
        if (pv.z > 1 || pv.z < -1) continue;

        let sx = (pv.x * 0.5 + 0.5) * rc.width;
        const sy = (-pv.y * 0.5 + 0.5) * rc.height;
        sxRawA[i] = sx;
        syA[i] = sy;

        // Clamp so labels don't get cut off at screen edges
        sx = Math.max(40, Math.min(rc.width - 40, sx));

        const nodeR = tm && tm.radiusAt ? tm.radiusAt(i) : nR(diseases[i].papers);
        const screenR = nodeR * rc.height / (2 * nodeDist * tanHalfFov);

        // Hide labels for nodes not yet revealed during intro
        if (introScales && introScales[i] < 0.1) continue;

        // A story owns the frame: only its subject keeps a name (Task 3,
        // 2026-09-10 plan). Seventy other labels under a supernova reveal read
        // as a debugger, not a film.
        if (storeState.storyActive && i !== selIdx) continue;

        // Hide all labels during spin (motion too fast for labels to read)
        // Hide non-ring-node labels during other roulette phases
        if (rPhase === 'spinup') continue;
        if (ringSet && !ringSet.has(i)) continue;

        // Hide very tiny labels when zoomed out. The finale's isolated node is
        // exempt: it is small precisely because it never surged, and the whole
        // closing shot is about reading its name.
        if (screenR < 0.3 && i !== hovIdx && i !== focusIdx && i !== subjIdx) continue;

        // Header/search exclusion zone: a label that would ride up into the
        // chrome is pushed back down to the line, and one whose node is itself
        // inside the band stands down altogether — the header wins its strip.
        const fs = fontFor(i, screenR);
        // The selected name carries its plain description on a second line
        // (not on hover, not in the Time Machine, where only the tour's pause
        // subject does, when its card does not print it). The two-line block
        // sits wholly above the sphere's edge.
        const gfs = (i === selIdx && !tmActive) || i === tourGloss ? SEL_GLOSS : 0;
        gfsA[i] = gfs;
        const h = labelBlockHeight(fs, gfs);
        // The two-line block sits above the sphere or its drawn ring,
        // whichever is larger this frame.
        const edgeS = gfs > 0 && !tm
          ? edgeR(i, (fdHome ? fdHome[i * 4 + 3] : nodeR)) * rc.height / (2 * nodeDist * tanHalfFov)
          : screenR;
        // The finale's focus wears TimeRail's reticle (a 28 px ring): its
        // name sits above the ring, not on it.
        const clearR = i === focusIdx ? RETICLE_R : 3;
        // A short story draws no ring (storyRings.js), so there the block
        // sits above the sphere as it is drawn, not above its size by
        // research papers, which for a disease with few deaths is far wider.
        const blockR = storeState.storyActive ? edgeS : Math.max(screenR, edgeS);
        let top = gfs > 0
          ? sy - Math.max(blockR * 1.1, clearR) - BLOCK_GAP - h
          : sy - Math.max(screenR * 1.1, clearR) - 10;
        if (top < topLimit) {
          if (sy < topLimit) continue;
          top = topLimit;
        }
        if (gfs > 0) {
          const half = Math.max(labelWidth(nameLen[i], fs), labelWidth(glossLen[i], gfs)) / 2 + EDGE_PAD;
          sx = half * 2 >= rc.width ? rc.width / 2 : Math.max(half, Math.min(rc.width - half, sxRawA[i]));
        }
        // The rail's band, the header rule mirrored: ride up to the line, or
        // stand down if the node itself is down in the rail.
        if (top + h > bottomLimit) {
          if (sy > bottomLimit) continue;
          top = bottomLimit - h;
        }
        // The tour subject's name never sits on the caption card: it rides up
        // above the card. Everyone else is culled off the card below.
        if (i === subjIdx && band.rect) {
          const c = pool[i];
          c.x = sx; c.top = top; c.h = h;
          c.w = gfs > 0 ? Math.max(labelWidth(nameLen[i], fs), labelWidth(glossLen[i], gfs)) : labelWidth(nameLen[i], fs);
          if (rectsOverlap(c, band.rect)) {
            const up = band.rect.top - h;
            if (up >= topLimit) top = up;
          }
        }

        sxA[i] = sx;
        topA[i] = top;
        rA[i] = screenR;
        fsA[i] = fs;
        showA[i] = 1;
      }

      // ── The budget and the collision cull, every frame, every viewport ──
      // Round 3 (finding 2): idle used to be exempt (only the tour, or a
      // narrow frame, ran this pass); a 1440px rest frame measured 117
      // labels with 20 overlapping pairs, the clutter round 2 already fixed
      // for the tour and for narrow frames. Every combination of phase and
      // width runs the same greedy cull now; only the cap differs. The tour
      // keeps its narrative-driven 40 at desktop width (labelCap, unchanged
      // since round 2); rest gets the roomier restCap (~60-80 at desktop
      // widths), since idle has no story to compress attention to a handful
      // of names; narrow keeps labelCap either way, its own 12-40 floor
      // already tight enough that a separate rest number would be the same
      // number.
      const cap = tour
        ? TOUR_LABEL_CAP
        : narrow ? labelCap(rc.width) : (tmActive ? labelCap(rc.width) : restCap(rc.width));
      cands.length = 0;
      for (let i = 0; i < diseases.length; i++) {
        if (!showA[i]) continue;
        const c = pool[i];
        c.x = sxA[i];
        c.top = topA[i];
        c.w = gfsA[i] > 0
          ? Math.max(labelWidth(nameLen[i], fsA[i]), labelWidth(glossLen[i], gfsA[i]))
          : labelWidth(nameLen[i], fsA[i]);
        c.h = labelBlockHeight(fsA[i], gfsA[i]);
        c.pri = rA[i];
        // The frame's own subjects survive both the budget and the cull.
        c.pinned = i === hovIdx || i === selIdx || i === focusIdx;
        cands.push(c);
      }
      cands.sort(byPriority);
      let keep;
      if (tour) {
        let d = null;
        if (subjIdx >= 0 && showA[subjIdx]) {
          disc.x = sxRawA[subjIdx];
          disc.y = syA[subjIdx];
          disc.r = rA[subjIdx];
          d = disc;
        }
        keep = cullTourLabels(cands, cap, subjIdx, d, band.rect);
      } else {
        keep = cullOverlaps(cands, cap);
      }
      for (let i = 0; i < diseases.length; i++) if (showA[i]) showA[i] = 0;
      for (let k = 0; k < keep.length; k++) showA[keep[k]] = 1;

      // ── Pass 2: write the DOM ──
      for (let i = 0; i < diseases.length; i++) {
        const el = kids[i];
        if (!el) continue;
        if (!showA[i]) {
          if (el.style.display !== 'none') el.style.display = 'none';
          continue;
        }

        el.style.display = '';
        // Placed by transform from a fixed left 0 / top 0, so moving a label
        // is a composite-only change, not a layout. The trailing
        // translateX(-50%) is the centring the element always carried; with
        // width max-content the box is the same size at any left, so this
        // lays out exactly where left: sx / top: top did.
        el.style.transform = 'translate(' + sxA[i] + 'px,' + topA[i] + 'px) translateX(-50%)';

        let op = i === hovIdx || i === selIdx || i === tourGloss ? 1 : 0.75;
        // Finale isolation: everything that is not the subject steps back.
        if (focusIdx >= 0) op = i === focusIdx ? 1 : op * TM_DIM;
        el.style.opacity = String(op);

        // fsA is the same size the collision pass measured this label at, so
        // the rect that cleared its neighbours is the rect that gets drawn.
        const nameEl = el.firstChild;
        nameEl.style.fontSize = fsA[i] + 'px';
        if (i === selIdx || i === tourGloss) {
          nameEl.style.fontWeight = '700';
          nameEl.style.color = '#f1f5f9';
        } else if (i === hovIdx) {
          nameEl.style.fontWeight = '600';
          nameEl.style.color = '#e2e8f0';
        } else {
          nameEl.style.fontWeight = '400';
          nameEl.style.color = '';
        }
        setGloss(el, i, gfsA[i]);
      }

      requestAnimationFrame(update);
    }

    // ── A cinematic story's names (plan 6) ──
    // The same two passes as home: project and measure, then write. The
    // radius is the one drawn this frame (node frame row 0: the deaths size
    // during these stories), for priority and for the label's height above
    // its sphere. Which names show is storyLabelPlan's: the subject, the
    // pinned, the live, then the largest up to the cap, none on the caption,
    // the clock or each other.
    function storyFrame(sl, camera, kids, storeState) {
      const curPos = storeState.curPos;
      const introScales = sceneRefs.introScales;
      const nf = sceneRefs.nodeFrame;
      const fd = nf && nf.count >= n ? nf.data : null;
      const story = sceneRefs.story;
      const liveOn = !!(story && story.on);
      const fl = liveOn ? story.flash : null;
      const sp = liveOn ? story.spark : null;
      const nodeOff = sceneRefs.nodeOffset;
      const offOk = !!(nodeOff && nodeOff.length >= n * 3);
      const tanHalfFov = tanHalfFovOf(camera);
      const topLimit = labelTopLimit(true, storeState.uiRevealed);
      const k = mob ? 'mob' : 'desk';
      const subject = sl.subject != null && sl.subject >= 0 && sl.subject < n ? sl.subject : -1;
      const pinned = Array.isArray(sl.pinned) ? sl.pinned : NO_PINS;
      if (rc.width !== keep.w || rc.height !== keep.h) rebuildKeep();

      for (let p = 0; p < pinned.length; p++) if (pinned[p] >= 0 && pinned[p] < n) pinMark[pinned[p]] = 1;
      live.length = 0;
      discs.length = 0;

      for (let i = 0; i < n; i++) {
        boxes[i] = null;
        showA[i] = 0;
        if (!kids[i]) continue;
        if (introScales && introScales[i] < 0.1) continue;
        pv.set(curPos[i][0], curPos[i][1], curPos[i][2]);
        if (offOk) {
          pv.x += nodeOff[i * 3];
          pv.y += nodeOff[i * 3 + 1];
          pv.z += nodeOff[i * 3 + 2];
        }
        const nodeDist = pv.distanceTo(camera.position);
        pv.project(camera);
        if (pv.z > 1 || pv.z < -1) continue;
        const sxRaw = (pv.x * 0.5 + 0.5) * rc.width;
        const sy = (-pv.y * 0.5 + 0.5) * rc.height;
        const nodeR = fd ? fd[i * 4 + 3] : nR(diseases[i].papers);
        const screenR = nodeR * rc.height / (2 * nodeDist * tanHalfFov);
        if (screenR >= DISC_MIN_R) {
          const d = discPool[i];
          d.x = sxRaw; d.y = sy; d.r = screenR;
          discs.push(d);
        }
        const role = i === subject ? 2 : pinMark[i] ? 1 : 0;
        if (screenR < 0.3 && role === 0) continue;

        const fs = role === 2 ? STORY_FS.subject[k] : role === 1 ? STORY_FS.pinned[k] : STORY_FS.rest[k];
        const gfs = role === 2 ? STORY_FS.gloss[k] : role === 1 && shortA[i] ? STORY_FS.pinGloss[k] : 0;
        const w = gfs > 0
          ? Math.max(labelWidth(nameLen[i], fs), labelWidth(glossLen[i], gfs))
          : labelWidth(nameLen[i], fs);
        const h = labelBlockHeight(fs, gfs);
        // The subject's two lines sit above its sphere or its drawn ring,
        // whichever is larger this frame.
        const edgeS = role === 2 ? edgeR(i, nodeR) * rc.height / (2 * nodeDist * tanHalfFov) : screenR;
        let top = sy - Math.max(Math.max(screenR, edgeS) * 1.1, 3) - BLOCK_GAP - h;
        if (top < topLimit) {
          if (sy < topLimit) continue;
          top = topLimit;
        }
        if (top + h > rc.height) {
          if (sy > rc.height) continue;
          top = rc.height - h;
        }
        const half = w / 2 + EDGE_PAD;
        const sx = half * 2 >= rc.width ? rc.width / 2 : Math.max(half, Math.min(rc.width - half, sxRaw));

        const c = pool[i];
        c.x = sx; c.top = top; c.w = w; c.h = h;
        // The sphere's centre (the planner drops a name whose sphere is out
        // of the frame, the subject's excepted) and the top of the name's
        // place below its sphere (where a pinned name goes when its usual
        // place lies on another sphere).
        c.ax = sxRaw; c.ay = sy;
        c.below = sy + Math.max(screenR * 1.1, 3) + BLOCK_GAP;
        boxes[i] = c;
        rA[i] = screenR;
        fsA[i] = fs;
        gfsA[i] = gfs;
        roleA[i] = role;
        if (liveOn && ((fl[i] || 0) > LIVE_MIN || (sp[i] || 0) > LIVE_MIN)) live.push(i);
      }
      for (let p = 0; p < pinned.length; p++) if (pinned[p] >= 0 && pinned[p] < n) pinMark[pinned[p]] = 0;

      plan.subject = subject;
      plan.holdSubject = subject >= 0 && !subjectGate(gate, sl, subject, boxes[subject], rc);
      plan.pinned = pinned;
      plan.cap = mob ? (sl.capPhone ?? sl.cap ?? 0) : (sl.cap ?? 0);
      plan.limits.top = topLimit;
      plan.limits.bottom = rc.height;
      storyLabelPlan(plan);
      for (let q = 0; q < planOut.length; q++) showA[planOut[q]] = 1;

      for (let i = 0; i < n; i++) {
        const el = kids[i];
        if (!el) continue;
        if (!showA[i]) {
          if (el.style.display !== 'none') el.style.display = 'none';
          continue;
        }
        const c = pool[i];
        el.style.display = '';
        el.style.transform = 'translate(' + c.x + 'px,' + c.top + 'px) translateX(-50%)';
        const role = roleA[i];
        el.style.opacity = role === 0 ? String(STORY_REST_OP) : '1';
        const nameEl = el.firstChild;
        nameEl.style.fontSize = fsA[i] + 'px';
        if (role === 2) {
          nameEl.style.fontWeight = '700';
          nameEl.style.color = '#f1f5f9';
        } else if (role === 1) {
          nameEl.style.fontWeight = '600';
          nameEl.style.color = '';
        } else {
          nameEl.style.fontWeight = '400';
          nameEl.style.color = '';
        }
        setGloss(el, i, gfsA[i]);
      }
    }

    requestAnimationFrame(update);
    return () => {
      running = false;
      window.removeEventListener('resize', measure);
      window.removeEventListener('resize', onResizeKeep);
      unsubMinute();
      clearTimeout(keep.capTimer);
      clearTimeout(keep.clockTimer);
      if (ro) ro.disconnect();
    };
  }, [diseases, mob]);

  return (
    <>
      {/* Outside the label container: its children are indexed by disease. */}
      <style>{HALO_CSS}</style>
      <div
        ref={containerRef}
        className="absolute inset-0 pointer-events-none z-30 overflow-hidden"
      >
        {diseases.map((d) => (
          <div
            key={d.id}
            className="absolute"
            style={{
              left: 0,
              top: 0,
              transform: 'translateX(-50%)',
              // Same shrink-to-fit width bug as HintChips/OvertureCaption/
              // TimeRail (Task 17 report section 2). Labels now sit at left 0
              // and move by transform, but max-content stays: it is what makes
              // the box the same at any offset. Originally `el.style.left` set
              // a per-node pixel offset (not the literal `50%` the other fixed
              // components use), but the mechanism is identical — an
              // absolutely positioned box with `width` auto and `right` auto
              // resolves its Chromium shrink-to-fit width against the space
              // remaining between `left` and the containing block's right edge,
              // not the label's natural width. A label anchored anywhere right
              // of center (`sx` clamped up to `rc.width - 40`, i.e. as little
              // as 40px of "available width" at the clamp) wrapped its disease
              // name one word per line. max-content sizes each label to its
              // own text.
              width: 'max-content',
              fontFamily: "'IBM Plex Mono', monospace",
              fontSize: mob ? 7 : 9,
              color: neglectMode
                ? neglectColor(d.mortality > 0 ? d.papers / d.mortality : 0)
                : CC[d.category],
              textAlign: 'center',
              whiteSpace: 'nowrap',
              textShadow:
                '0 0 4px rgba(0,0,0,0.8), 0 1px 2px rgba(0,0,0,0.9)',
            }}
          >
            <span className="lbl-name">{plainName(d)}</span>
            {/* The plain description, a second line shown by style only: under
              the selected name, and under a cinematic story's subject. */}
            <span className="lbl-gloss" style={{ display: 'none', opacity: 0.85, fontWeight: 400, color: '#cbd5e1' }}>{glossOf(d)}</span>
          </div>
        ))}
      </div>
    </>
  );
}
