import React, { useCallback, useEffect, useRef, useState } from 'react';
import useStore from '../../store';
import { useMinute } from '../../minuteStore';
import { isMob } from '../../utils/helpers';
import { DUR, EASE } from '../../utils/motion';
import StoryChips from './StoryChips';
import { markStarter, clearStarter, restoreStarter } from '../../utils/returnFocus';

// Home's bottom band: everything a visitor can play, in one row under one
// heading. "One minute" comes first, as the page's only filled button; the
// six stories follow as outlined chips (StoryChips.jsx lays the row out). On
// screen only on home: not during the title or the opening, a story, the
// Time Machine, the minute story, or while a disease is selected. The band
// has no button for the Time Machine's tour and none for "Fly to the edge":
// that flight is the opening story now.

// The copy on the filled button.
export function homeBandCopy() {
  return {
    minute: { label: 'Play one minute', line: 'Deaths and new research, as they happen' },
  };
}

// Home, with the chrome arrived (`uiRevealed`, and `hintsShown` once the
// film's release caption has left the band), the story row not handed to
// another owner (`storyVisible`), and nothing else running.
export function homeBandVisible(s, minuteActive) {
  return !s.overtureActive && !!s.uiRevealed && !!s.hintsShown && !!s.storyVisible &&
    !s.storyActive && s.selectedNode == null && (s.tmPhase ?? 'idle') === 'idle' && !minuteActive;
}

// Where the band sits: BAND_GAP px above the footer bar (Legend.jsx), which
// is measured, because the bar wraps to one, two or three lines with the
// window's width. Never lower than BAND_FLOOR, the place the band has over a
// two line bar. The band's top edge, as px above the page's bottom, is
// published as the CSS variable --home-band-top so the hint chips
// (HintChips.jsx) sit just above it at whatever height the band wraps to.
export const BAND_GAP = 7;
export const BAND_FLOOR = 50;
export function bandBottom(footerHeight) {
  const h = Number.isFinite(footerHeight) ? footerHeight : 0;
  return Math.max(BAND_FLOOR, Math.ceil(h) + BAND_GAP);
}

const BAND_VAR = '--home-band-top';
const footerBar = () => (typeof document === 'undefined' ? null : document.querySelector('[data-legend]'));

export const playMinute = () => useMinute.getState().start('minute');

const primaryStyle = {
  display: 'flex', flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
  borderRadius: 8, border: '1px solid #e2e8f0', background: '#e2e8f0', color: '#0a101e',
  cursor: 'pointer', fontFamily: "'IBM Plex Mono', monospace", textAlign: 'left',
  transition: `background ${DUR.fast}ms ${EASE.ui}, border-color ${DUR.fast}ms ${EASE.ui}`,
};

// The filled "One minute" button: a play mark, its name and one line on what
// it shows. On a computer narrower than 1250 px the second line is left out
// (.home-band-line, index.css) so the row still fits on one line; on a touch
// screen it keeps both lines, and a phone held upright gives it the row's
// full width.
function Primary({ copy, onClick, mob, start }) {
  return (
    <button
      className="home-band-primary"
      data-mg-start={start}
      title={copy.line}
      onClick={() => { markStarter(start); if (onClick() === false) clearStarter(); }}
      style={{
        ...primaryStyle, gap: mob ? 9 : 10,
        padding: mob ? '7px 12px' : '5px 16px 5px 14px',
        // A touch screen's row is a grid; where the button sits in it is set
        // by width in index.css (.home-band-touch).
        ...(mob ? { minWidth: 0 } : { flex: '0 0 auto' }),
      }}
    >
      <svg width="11" height="13" viewBox="0 0 11 13" aria-hidden="true" style={{ flex: '0 0 auto' }}>
        <path d="M0.5 0.6v11.8L10.5 6.5z" fill="currentColor" />
      </svg>
      <span style={{ display: 'flex', flexDirection: 'column', gap: 1, minWidth: 0 }}>
        <span style={{ fontSize: 13, fontWeight: 600, lineHeight: 1.2, whiteSpace: 'nowrap' }}>{copy.label}</span>
        <span className={mob ? undefined : 'home-band-line'} style={{ fontSize: mob ? 10 : 10.5, color: '#334155', lineHeight: 1.2 }}>{copy.line}</span>
      </span>
    </button>
  );
}

export default function HomeBand() {
  const shown = useStore((s) => homeBandVisible(s, false));
  const minuteActive = useMinute((s) => s.active);
  const copy = homeBandCopy();
  const mob = isMob();

  // The footer bar's height, followed while the page is open.
  const [bottom, setBottom] = useState(() => { const f = footerBar(); return bandBottom(f ? f.offsetHeight : 0); });
  useEffect(() => {
    const f = footerBar();
    if (!f) return undefined;
    const read = () => setBottom(bandBottom(f.offsetHeight));
    read();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const o = new ResizeObserver(read);
    o.observe(f);
    return () => o.disconnect();
  }, []);

  const ro = useRef(null);
  const bandRef = useCallback((el) => {
    if (ro.current) { ro.current.disconnect(); ro.current = null; }
    // The band left: no stale top edge for the hint chips to sit on.
    if (!el) { document.documentElement.style.removeProperty(BAND_VAR); return; }
    // Back after a story or the minute: focus to the control that
    // started it, when focus fell to the body meanwhile (returnFocus.js).
    restoreStarter(el);
    if (typeof ResizeObserver === 'undefined') return;
    const write = () => document.documentElement.style.setProperty(BAND_VAR, `${Math.round(el.offsetHeight + bottom)}px`);
    write();
    ro.current = new ResizeObserver(write);
    ro.current.observe(el);
  }, [bottom]);
  useEffect(() => () => { if (ro.current) ro.current.disconnect(); }, []);

  if (!shown || minuteActive) return null;

  return (
    <div
      ref={bandRef}
      className="home-band"
      style={{
        position: 'absolute', bottom, zIndex: 45,
        ...(mob
          ? { left: 16, right: 16 }
          // Centred without a transform, so the entrance keyframe owns it.
          : { left: 0, right: 0, margin: '0 auto', width: 'max-content', maxWidth: 'calc(100% - 32px)' }),
        display: 'flex', flexDirection: 'column', alignItems: 'center', gap: mob ? 6 : 8,
        fontFamily: "'IBM Plex Mono', monospace", pointerEvents: 'auto',
        animation: `homeBandIn ${DUR.slow}ms ${EASE.ui} both`,
      }}
    >
      <div style={{
        fontSize: mob ? 9 : 10, color: '#94a3b8', letterSpacing: '0.08em',
        textTransform: 'uppercase',
      }}>Stories in the data</div>
      <StoryChips mob={mob} lead={<Primary copy={copy.minute} onClick={playMinute} mob={mob} start="minute" />} />
    </div>
  );
}
