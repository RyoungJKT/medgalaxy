import React, { useEffect, useRef } from 'react';
import useStore from '../../store';
import { sceneRefs } from '../../sceneRefs';
import { nR, isMob } from '../../utils/helpers';
import { storySubject, ringLabelPlace, nameKeepOut, RING_LABEL } from '../../utils/storyRings';

// The words beside the one white ring a short story shows (utils/storyRings):
// a thin leader from the ring and "Ring = its research papers". It is up
// once the disease's name is up and its ring is drawn, and it follows the
// ring. It runs a frame loop only while a story plays.
const RING_COLOR = '219,226,234';   // the ring's own line colour (Rings.jsx)
const HALO = '#06080d';
const SHADOW = `0 0 1px ${HALO}, 0 0 2px ${HALO}, 0 0 3px ${HALO}, 0 0 5px ${HALO}, 0 0 9px ${HALO}`;
// The ring's strength (ring x presence x dim in the node frame) from which
// the label shows.
const RING_UP = 0.6;
// The header and the filter row, CSS px: the label stays under them.
const TOP_DESK = 84;
const TOP_MOB = 60;
const CAPTION_EVERY_MS = 400;

export default function RingLabel() {
  const rootRef = useRef(null);
  const lineRef = useRef(null);
  const textRef = useRef(null);

  useEffect(() => {
    const root = rootRef.current, line = lineRef.current, text = textRef.current;
    if (!root || !line || !text) return undefined;
    const mob = isMob();
    let raf = 0;
    let shown = false;
    let side = null;
    const box = { w: 0, h: 0 };
    const frame = { width: 0, height: 0 };
    const cap = { rect: null, at: -1e9 };
    const keepOut = [null, null];

    const size = () => {
      const p = root.parentElement;
      frame.width = p ? p.clientWidth : window.innerWidth;
      frame.height = p ? p.clientHeight : window.innerHeight;
      box.w = text.offsetWidth;
      box.h = text.offsetHeight;
    };
    const hide = () => {
      if (!shown) return;
      shown = false;
      side = null;
      root.style.opacity = '0';
    };

    const tick = (now) => {
      raf = requestAnimationFrame(tick);
      const s = useStore.getState();
      const i = storySubject(s);
      const cam = sceneRefs.camera;
      const nf = sceneRefs.nodeFrame;
      const named = s.supernovaPhase === 'idle' || s.supernovaPhase === 'complete';
      if (i < 0 || !cam || !nf || i >= nf.count || !named) { hide(); return; }
      const d = nf.data;
      const o1 = (nf.count + i) * 4;
      if (d[o1 + 1] * d[o1 + 2] * d[o1 + 3] < RING_UP) { hide(); return; }
      if (!(box.w > 0) || !(frame.width > 0)) size();

      // The ring's centre and the two radii on screen.
      const e = cam.matrixWorldInverse.elements, pe = cam.projectionMatrix.elements;
      const px = d[i * 4], py = d[i * 4 + 1], pz = d[i * 4 + 2];
      const x = e[0] * px + e[4] * py + e[8] * pz + e[12];
      const y = e[1] * px + e[5] * py + e[9] * pz + e[13];
      const z = e[2] * px + e[6] * py + e[10] * pz + e[14];
      if (!(z < -1e-3)) { hide(); return; }
      const cx = (0.5 + 0.5 * (pe[0] * x) / -z) * frame.width;
      const cy = (0.5 - 0.5 * (pe[5] * y) / -z) * frame.height;
      const perUnit = (pe[5] / -z) * 0.5 * frame.height;
      const geom = { cx, cy, ringPx: nR(s.diseases[i].papers) * perUnit, ballPx: d[i * 4 + 3] * perUnit, w: box.w, h: box.h };

      // The story's caption, measured a few times a second, never per frame.
      if (now - cap.at > CAPTION_EVERY_MS) {
        cap.at = now;
        const el = document.querySelector('[data-story-caption]');
        if (el) {
          const r = el.getBoundingClientRect();
          const p = root.parentElement ? root.parentElement.getBoundingClientRect() : { left: 0, top: 0 };
          cap.rect = { left: r.left - p.left - 8, top: r.top - p.top - 8, width: r.width + 16, height: r.height + 16 };
        } else cap.rect = null;
      }
      keepOut[0] = cap.rect;
      keepOut[1] = nameKeepOut(geom);
      const place = ringLabelPlace(geom, { frame, keepOut, topLimit: mob ? TOP_MOB : TOP_DESK, prefer: side });
      if (!place) { hide(); return; }
      side = place.side;

      const dx = place.x2 - place.x1, dy = place.y2 - place.y1;
      line.style.width = `${Math.hypot(dx, dy).toFixed(1)}px`;
      line.style.transform = `translate(${place.x1.toFixed(1)}px, ${place.y1.toFixed(1)}px) rotate(${Math.atan2(dy, dx).toFixed(4)}rad)`;
      text.style.transform = `translate(${Math.round(place.left)}px, ${Math.round(place.top)}px)`;
      if (!shown) { shown = true; root.style.opacity = '1'; }
    };

    const start = () => { if (!raf) { size(); raf = requestAnimationFrame(tick); } };
    const stop = () => { if (raf) cancelAnimationFrame(raf); raf = 0; hide(); };
    const onSize = () => { box.w = 0; frame.width = 0; };
    window.addEventListener('resize', onSize);
    if (useStore.getState().storyActive) start();
    const unsub = useStore.subscribe((s) => s.storyActive, (on) => (on ? start() : stop()));
    return () => { unsub(); stop(); window.removeEventListener('resize', onSize); };
  }, []);

  return (
    <div
      ref={rootRef}
      data-mg-ring-label=""
      aria-hidden="true"
      style={{ position: 'absolute', left: 0, top: 0, pointerEvents: 'none', opacity: 0, transition: 'opacity 400ms ease', zIndex: 3 }}
    >
      <div
        ref={lineRef}
        style={{ position: 'absolute', left: 0, top: 0, width: 0, height: 1, transformOrigin: '0 50%', background: `rgba(${RING_COLOR},0.6)` }}
      />
      <div
        ref={textRef}
        style={{
          position: 'absolute', left: 0, top: 0, whiteSpace: 'nowrap',
          fontSize: isMob() ? 11 : 12, lineHeight: '16px', color: `rgb(${RING_COLOR})`, textShadow: SHADOW,
        }}
      >
        {RING_LABEL}
      </div>
    </div>
  );
}
