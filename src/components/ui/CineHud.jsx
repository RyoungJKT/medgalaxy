import React, { useCallback, useEffect, useRef } from 'react';
import { sceneRefs } from '../../sceneRefs';
import { isMob } from '../../utils/helpers';
import { HUD, hudRank, hudPapers, hudTop } from '../../utils/cineHud';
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
// top of the frame, so it never covers the sphere being shown.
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
// Wide enough for the longest place ("153rd") and paper line, so the block
// keeps its width while the numbers spin.
const RANK_CH = 5;
const LINE_CH = 25;

function blockStyle(mob) {
  const K = mob ? HUD.mobile : HUD.desktop;
  return {
    position: 'absolute', zIndex: Z, pointerEvents: 'none',
    top: hudTop(typeof window !== 'undefined' ? window.innerHeight : 900, mob),
    ...(mob
      ? { left: '50%', display: 'flex', alignItems: 'center', gap: 10, height: K.rowPx, transformOrigin: '50% 50%' }
      : { left: K.left, transformOrigin: '0 0' }),
    transform: mob ? 'translateX(-50%)' : 'none',
    opacity: 0, fontFamily: FONT, textShadow: GLOW, whiteSpace: 'nowrap',
    fontVariantNumeric: 'tabular-nums', willChange: 'opacity, transform',
  };
}

export default function CineHud() {
  const { mounted, settle } = useCineLive();
  const boxRef = useRef(null);
  const rankRef = useRef(null);
  const ofRef = useRef(null);
  const papersRef = useRef(null);
  // What is on the elements now, so a frame writes only what changed.
  const shown = useRef({ op: -1, sc: -1, place: -1, n: -1, papers: -1 });
  const mobRef = useRef(false);

  // The top edge from the frame's height: on mount and on a resize.
  useEffect(() => {
    if (!mounted) return undefined;
    const place = () => {
      mobRef.current = isMob();
      if (boxRef.current) boxRef.current.style.top = `${hudTop(window.innerHeight, mobRef.current)}px`;
    };
    place();
    window.addEventListener('resize', place);
    return () => window.removeEventListener('resize', place);
  }, [mounted]);

  const draw = useCallback((cine) => {
    const el = boxRef.current;
    if (!el) return;
    const S = shown.current;
    const op = Math.min(1, Math.max(0, cine.hud || 0));
    if (op !== S.op) { S.op = op; el.style.opacity = String(op); }
    const sc = 1 + HUD.punch * Math.min(1, Math.max(0, cine.land || 0));
    if (sc !== S.sc) {
      S.sc = sc;
      el.style.transform = mobRef.current ? `translateX(-50%) scale(${sc})` : `scale(${sc})`;
    }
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
    if (!mounted) shown.current = { op: -1, sc: -1, place: -1, n: -1, papers: -1 };
  }, [mounted]);

  if (!mounted) return null;
  const mob = isMob();
  const K = mob ? HUD.mobile : HUD.desktop;
  return (
    <div ref={boxRef} data-mg-cine-hud="" aria-hidden="true" style={blockStyle(mob)}>
      <div
        ref={rankRef}
        style={{
          fontSize: K.rank, lineHeight: HUD.rankLineHeight, fontWeight: 500, color: BIG,
          minWidth: `${RANK_CH}ch`, textAlign: mob ? 'right' : 'left',
        }}
      />
      <div style={{ minWidth: `${(LINE_CH * 0.6 * K.line1).toFixed(0)}px`, marginTop: mob ? 0 : 8 }}>
        <div ref={ofRef} style={{ fontSize: K.line1, lineHeight: HUD.lineHeight, color: SMALL }} />
        <div ref={papersRef} style={{ fontSize: K.line2, lineHeight: HUD.lineHeight, color: SMALL, marginTop: 2 }} />
      </div>
    </div>
  );
}
