import React, { useState, useEffect, useRef, useCallback } from 'react';
import useStore from '../../store';
import { isMob } from '../../utils/helpers';
import { PLAY_FILM } from '../../utils/filmSeen';
import { DUR } from '../../utils/motion';

// The title screen. The comet fly-in plays behind it from the moment the scene
// is ready; a click or tap anywhere, or Enter or Space, starts the film.
//
// There is no full-frame backdrop: a scrim behind the text block alone keeps
// the three lines legible over the fly-in, and the canvas shows through
// everywhere else. The root still covers the frame, so the whole screen is the
// click target, and it keeps z-index 200 (the harness finds it by that).
//
// A returning visitor (PLAY_FILM false) and reduced motion never see it. Both
// are decided in the first render's state initialiser, not in an effect, so
// the title cannot paint for one frame and vanish.

const reducedMotion = () =>
  typeof window !== 'undefined' && typeof window.matchMedia === 'function' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// The scrim's colour is the stage colour behind the fly-in. Its alpha falls
// from SCRIM_CORE at the centre of the ellipse to nothing at the ellipse's own
// edge along a smooth curve (no step, so no visible edge). The words sit
// inside the flat core of the curve. Measured in task 6 against the fly-in.
const SCRIM_RGB = '4,6,10';
const SCRIM_CORE = 0.9;
const SCRIM_STOPS = [
  [0, 1], [40, 1], [52, 0.96], [62, 0.86], [70, 0.72], [77, 0.56],
  [83, 0.4], [88, 0.26], [92, 0.15], [96, 0.06], [100, 0],
];
const SCRIM = `radial-gradient(closest-side, ${SCRIM_STOPS
  .map(([at, k]) => `rgba(${SCRIM_RGB},${+(SCRIM_CORE * k).toFixed(3)}) ${at}%`)
  .join(', ')})`;

export default function LandingOverlay() {
  const [up] = useState(() => PLAY_FILM && !reducedMotion());
  const filmStarted = useStore(s => s.filmStarted);
  const overtureDone = useStore(s => s.overtureDone);
  const [exiting, setExiting] = useState(false);
  const [gone, setGone] = useState(false);
  const pressed = useRef(false);
  const mob = isMob();

  // Reduced motion: no title and no fly-in; the film starts at once (in its
  // own reduced form).
  useEffect(() => {
    if (!reducedMotion()) return;
    const s = useStore.getState();
    s.skipIntro();
    s.startFilm();
  }, []);

  // The film can also start without this click (a tool calling startFilm,
  // finishOverture); the title leaves the same way then.
  const leaving = exiting || !!filmStarted || !!overtureDone;

  const begin = useCallback(() => {
    if (pressed.current) return;
    pressed.current = true;
    setExiting(true);
    useStore.getState().startFilm();
  }, []);

  useEffect(() => {
    if (!up || leaving) return undefined;
    const onKey = (e) => {
      if (e.key === 'Enter' || e.key === ' ' || e.code === 'Space') {
        if (typeof e.preventDefault === 'function') e.preventDefault();
        begin();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [up, leaving, begin]);

  // Unmount once the fade has run.
  useEffect(() => {
    if (!up || !leaving) return undefined;
    const t = setTimeout(() => setGone(true), DUR.mid + 60);
    return () => clearTimeout(t);
  }, [up, leaving]);

  if (!up || gone) return null;

  return (
    <div
      onClick={begin}
      style={{
        position: 'absolute', inset: 0, zIndex: 200,
        cursor: leaving ? 'default' : 'pointer',
        transition: `opacity ${DUR.mid}ms ease`,
        opacity: leaving ? 0 : 1,
        pointerEvents: leaving ? 'none' : 'auto',
      }}
    >
      <div style={{
        position: 'absolute',
        left: mob ? '6vw' : '8vw',
        top: '50%',
        transform: 'translateY(-54%)',
        maxWidth: mob ? '88vw' : 560,
      }}>
        {/* Scrim: behind the text block only, darkest behind the words. */}
        <div
          data-title-scrim=""
          aria-hidden="true"
          style={{
            position: 'absolute',
            left: mob ? '-40vw' : -300, right: mob ? '-40vw' : -300,
            top: mob ? -150 : -210, bottom: mob ? -150 : -210,
            background: SCRIM,
            pointerEvents: 'none',
          }}
        />

        {/* Title */}
        <h1 style={{
          position: 'relative',
          fontFamily: "'IBM Plex Mono', monospace",
          fontSize: mob ? 28 : 48,
          fontWeight: 300,
          lineHeight: 1.15,
          color: '#f1f5f9',
          letterSpacing: '-0.02em',
          margin: 0,
          opacity: 0,
          animation: 'landingFadeUp 1.2s ease 0.3s forwards',
        }}>
          The Cartography<br />of Human Disease
        </h1>

        {/* Subtitle */}
        <p style={{
          position: 'relative',
          fontFamily: "'IBM Plex Mono', monospace",
          fontSize: mob ? 12 : 15,
          fontWeight: 400,
          color: 'rgba(148,163,184,0.85)',
          letterSpacing: '0.04em',
          margin: 0,
          marginTop: mob ? 20 : 28,
          opacity: 0,
          animation: 'landingFadeUp 1.0s ease 1.0s forwards',
        }}>
          Papers, deaths, and what the world overlooks
        </p>

        {/* Prompt. Its pulse trough is set so the line holds 4.5 to 1 over
            the scrim at the dimmest point. */}
        <p style={{
          position: 'relative',
          fontFamily: "'IBM Plex Mono', monospace",
          fontSize: mob ? 10 : 12,
          fontWeight: 400,
          color: 'rgb(176,188,204)',
          letterSpacing: '0.06em',
          margin: 0,
          marginTop: mob ? 36 : 52,
          opacity: 0,
          animation: 'landingFadeUp 0.8s ease 1.8s forwards, landingPulse 4s ease-in-out 3.0s infinite',
        }}>
          {mob ? 'Tap anywhere to begin' : 'Click anywhere to begin'}
        </p>
      </div>

      <style>{`
        @keyframes landingFadeUp {
          from { opacity: 0; transform: translateY(12px); }
          to   { opacity: 1; transform: translateY(0); }
        }
        @keyframes landingPulse {
          0%, 100% { opacity: 1; }
          50% { opacity: 0.8; }
        }
      `}</style>
    </div>
  );
}
