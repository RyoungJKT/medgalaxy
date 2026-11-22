import React, { useEffect, useRef } from 'react';
import { addAfterEffect } from '@react-three/fiber';
import { sceneRefs } from '../../sceneRefs';

// The reduced-motion film's dip: a full-frame sheet in the stage colour, over
// the canvas and under every caption, whose opacity follows
// sceneRefs.filmDip.a. It is written after each rendered frame, in the same
// tick as the canvas, so the frame the camera is placed on is the frame the
// sheet is opaque on.
const hex = (n) => `#${(n >>> 0).toString(16).padStart(6, '0')}`;

export default function FilmDip() {
  const el = useRef(null);
  useEffect(() => {
    let lastA = -1;
    let lastG = -1;
    return addAfterEffect(() => {
      const d = el.current;
      if (!d) return;
      const a = sceneRefs.filmDip ? sceneRefs.filmDip.a : 0;
      if (a !== lastA) {
        d.style.opacity = String(a);
        d.style.visibility = a > 0 ? 'visible' : 'hidden';
        lastA = a;
      }
      const g = sceneRefs.fx.ground;
      if (a > 0 && g !== lastG) {
        d.style.background = hex(g);
        lastG = g;
      }
    });
  }, []);
  return (
    <div
      ref={el}
      data-mg-film-dip=""
      aria-hidden="true"
      style={{
        position: 'absolute', inset: 0, zIndex: 44, pointerEvents: 'none',
        // The first paint already carries the sheet a film visit opens under.
        opacity: sceneRefs.filmDip.a, visibility: sceneRefs.filmDip.a > 0 ? 'visible' : 'hidden',
        background: hex(sceneRefs.fx.ground),
      }}
    />
  );
}
