import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useMinute } from '../../minuteStore';
import { sceneRefs } from '../../sceneRefs';
import { isMob } from '../../utils/helpers';
import { barHeight } from '../../utils/cineHud';

// "Fly to the edge v2" and the opening story built on it (kind 'intro'): two dark bars that slide in from the top and bottom
// edges of the frame by sceneRefs.cine.bars (0 out of the frame, 1 all the
// way in). Over the canvas, under the caption, the counter block and the
// skip control (their order in HtmlOverlay.jsx: the bars before the caption,
// at the caption shade's z-index, so the shade and the words draw over them).
// They take no pointer events and carry no words. Their colour is the
// caption shade's own (rgb 3, 4, 9), not pure black: the shade lies over the
// bottom bar, and any opacity of a colour over itself is that colour, so the
// two bars show the same dark on screen.
// Mounted while a v2 story plays and after it, until its channels are back
// at rest. A stop in mid story (Escape, skip story) eases the channels out
// over the glide home, and the bars and the block follow them out; a claim
// (something else taking the scene) puts every channel at rest at once, so
// both then leave in one frame. One frame loop
// writes the two transforms straight to the elements; nothing renders per
// frame, and everything drawn comes from the channels, so a held clock shows
// what a playing one shows.

const Z = 45;
const BAR = 'rgb(3, 4, 9)';

const atRest = (c) => !c.on && c.bars === 0 && c.hud === 0;
// The stories that draw these layers: v2 and the opening built on it.
const cineKind = (k) => k === 'edge2' || k === 'intro';

/**
 * Whether a v2 story's layer should be in the page: true while one plays,
 * and after it ends until `settle` is called (once, by the frame loop, when
 * the channels are at rest). Shared by CineBars and CineHud.
 */
export function useCineLive() {
  const playing = useMinute((s) => s.active && cineKind(s.kind));
  const [linger, setLinger] = useState(false);
  const [was, setWas] = useState(playing);
  if (was !== playing) {
    setWas(playing);
    setLinger(!playing);
  }
  const settle = useCallback(() => setLinger(false), []);
  return { mounted: playing || linger, settle };
}

/**
 * Runs `draw(cine)` every animation frame while mounted; when no v2 story
 * plays and the channels are at rest it draws once more and calls `settle`,
 * which unmounts the layer. Shared by CineBars and CineHud.
 */
export function useCineLoop(mounted, draw, settle) {
  useEffect(() => {
    if (!mounted) return undefined;
    let raf = 0;
    const tick = () => {
      const cine = sceneRefs.cine;
      draw(cine);
      const s = useMinute.getState();
      if (!(s.active && cineKind(s.kind)) && atRest(cine)) {
        raf = 0;
        settle();
        return;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => { if (raf) cancelAnimationFrame(raf); };
  }, [mounted, draw, settle]);
}

const barStyle = (top) => ({
  position: 'absolute', left: 0, right: 0, [top ? 'top' : 'bottom']: 0,
  background: BAR, pointerEvents: 'none', zIndex: Z,
  transform: top ? 'translateY(-100%)' : 'translateY(100%)',
  willChange: 'transform',
});

export default function CineBars() {
  const { mounted, settle } = useCineLive();
  const topRef = useRef(null);
  const botRef = useRef(null);
  const last = useRef(-1);

  // Whole pixels, from the frame's height; again on a resize, never per frame.
  useEffect(() => {
    if (!mounted) return undefined;
    const size = () => {
      const h = `${barHeight(window.innerHeight, isMob())}px`;
      if (topRef.current) topRef.current.style.height = h;
      if (botRef.current) botRef.current.style.height = h;
    };
    size();
    window.addEventListener('resize', size);
    return () => window.removeEventListener('resize', size);
  }, [mounted]);

  const draw = useCallback((cine) => {
    const b = Math.min(1, Math.max(0, cine.bars || 0));
    if (b === last.current) return;
    last.current = b;
    const off = (1 - b) * 100;
    if (topRef.current) topRef.current.style.transform = `translateY(${-off}%)`;
    if (botRef.current) botRef.current.style.transform = `translateY(${off}%)`;
  }, []);

  useCineLoop(mounted, draw, settle);
  useEffect(() => { if (!mounted) last.current = -1; }, [mounted]);

  if (!mounted) return null;
  return (
    <>
      <div ref={topRef} data-mg-cine-bar="top" aria-hidden="true" style={barStyle(true)} />
      <div ref={botRef} data-mg-cine-bar="bottom" aria-hidden="true" style={barStyle(false)} />
    </>
  );
}
