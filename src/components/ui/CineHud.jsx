import React, { useCallback, useEffect, useRef } from 'react';
import { sceneRefs } from '../../sceneRefs';
import { isMob } from '../../utils/helpers';
import { HUD, hudLayout, hudRank, hudPapers, hudTop } from '../../utils/cineHud';
import { useCineLive, useCineLoop } from './CineBars';

// "Fly to the edge v2": the counter block. The rank in large numerals
// ("7th"), under it what it is out of ("most studied of 153") and that
// disease's research papers, from sceneRefs.cine (rank, papers), with the
// count from sceneRefs.cineData (n). While the counter spins between two
// stops it shows the rounded rank and that disease's papers. Opacity from
// `hud`; a small scale punch from `land` (0 under reduced motion, so the
// block only follows the channels).
// On a computer: top left, under the top cinema bar. On a phone: one row,
// centred under the top bar, inside the band the camera keeps clear at the
// top of the frame, so it never covers the sphere being shown. The whole
// layout (hudLayout) is applied at render and again when a resize or a turn
// of the phone flips the frame between the two, so the block never mixes
// them.
// Above the caption, under the skip control (zIndex 46, after the caption
// and before the skip control in HtmlOverlay.jsx). aria-hidden: the captions
// and the names carry the words. No pointer events. One frame loop writes
// styles and text straight to the elements, text only when it changed;
// nothing renders per frame.

const Z = 46;
const FONT = "'IBM Plex Mono', monospace";
// A glow of the stage colour around the glyphs, not a box.
const GLOW = '0 0 3px rgba(3, 4, 9, 0.9), 0 0 14px rgba(3, 4, 9, 0.8)';
const BIG = '#f1f5f9';
const SMALL = '#94a3b8';

const SHOWN_REST = { op: -1, sc: -1, place: -1, n: -1, papers: -1 };

/** Writes a layout's styles onto the block's elements. */
function applyLayout(L, els) {
  const set = (el, st) => { if (el) for (const k in st) el.style[k] = st[k]; };
  set(els.box, L.block);
  set(els.rank, L.rank);
  set(els.col, L.col);
  set(els.line1, L.line1);
  set(els.line2, L.line2);
}

export default function CineHud() {
  const { mounted, settle } = useCineLive();
  const boxRef = useRef(null);
  const rankRef = useRef(null);
  const colRef = useRef(null);
  const ofRef = useRef(null);
  const papersRef = useRef(null);
  // What is on the elements now, so a frame writes only what changed.
  const shown = useRef({ ...SHOWN_REST });
  // The layout on the elements now (computer or phone).
  const mobRef = useRef(null);
  const layoutRef = useRef(hudLayout(false));

  // The layout and the top edge: on mount and on every resize. A flip between
  // computer and phone re-applies the whole layout and makes the next frame
  // rewrite the transform.
  useEffect(() => {
    if (!mounted) return undefined;
    const fit = () => {
      const mob = isMob();
      if (mob !== mobRef.current) {
        mobRef.current = mob;
        layoutRef.current = hudLayout(mob);
        applyLayout(layoutRef.current, {
          box: boxRef.current, rank: rankRef.current, col: colRef.current, line1: ofRef.current, line2: papersRef.current,
        });
        shown.current.sc = -1;
      }
      if (boxRef.current) boxRef.current.style.top = `${hudTop(window.innerHeight, mob)}px`;
    };
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, [mounted]);

  const draw = useCallback((cine) => {
    const el = boxRef.current;
    if (!el) return;
    const S = shown.current;
    const op = Math.min(1, Math.max(0, cine.hud || 0));
    if (op !== S.op) { S.op = op; el.style.opacity = String(op); }
    const sc = 1 + HUD.punch * Math.min(1, Math.max(0, cine.land || 0));
    if (sc !== S.sc) { S.sc = sc; el.style.transform = layoutRef.current.transform(sc); }
    const data = sceneRefs.cineData;
    const n = data && data.n ? data.n : 0;
    const place = Math.round(cine.rank || 1);
    if ((place !== S.place || n !== S.n) && n > 0) {
      S.place = place; S.n = n;
      const r = hudRank(place, n);
      if (rankRef.current) rankRef.current.textContent = r.big;
      if (ofRef.current) ofRef.current.textContent = r.small;
    }
    const papers = Math.round(cine.papers || 0);
    if (papers !== S.papers) {
      S.papers = papers;
      if (papersRef.current) papersRef.current.textContent = hudPapers(papers);
    }
  }, []);

  useCineLoop(mounted, draw, settle);
  useEffect(() => {
    if (!mounted) { shown.current = { ...SHOWN_REST }; mobRef.current = null; }
  }, [mounted]);

  if (!mounted) return null;
  // The first paint already has the right layout; the effect above keeps it.
  const mob = isMob();
  const L = hudLayout(mob);
  return (
    <div
      ref={boxRef}
      data-mg-cine-hud=""
      aria-hidden="true"
      style={{
        position: 'absolute', zIndex: Z, pointerEvents: 'none', opacity: 0,
        fontFamily: FONT, textShadow: GLOW, whiteSpace: 'nowrap',
        fontVariantNumeric: 'tabular-nums', willChange: 'opacity, transform',
        top: hudTop(typeof window !== 'undefined' ? window.innerHeight : 900, mob),
        ...L.block,
      }}
    >
      <div ref={rankRef} style={{ lineHeight: HUD.rankLineHeight, fontWeight: 500, color: BIG, ...L.rank }} />
      <div ref={colRef} style={L.col}>
        <div ref={ofRef} style={{ lineHeight: HUD.lineHeight, color: SMALL, ...L.line1 }} />
        <div ref={papersRef} style={{ lineHeight: HUD.lineHeight, color: SMALL, marginTop: 2, ...L.line2 }} />
      </div>
    </div>
  );
}
