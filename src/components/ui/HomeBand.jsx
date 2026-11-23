import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import useStore from '../../store';
import { useMinute } from '../../minuteStore';
import { isMob } from '../../utils/helpers';
import { DUR, EASE } from '../../utils/motion';
import { buildTimeMachineData } from '../../utils/timeMachineData';
import { buildTourTimeline, buildTourCaptions, tourExtraHolds } from '../TimeMachine';
import StoryChips from './StoryChips';
import { markStarter, clearStarter, restoreStarter } from '../../utils/returnFocus';

// Home's bottom band: the page's three primary actions (the Time Machine's
// self-playing tour, the "One minute" story and "To the edge"), then the story row under its
// heading. On screen only on home: not during the title or the opening film,
// a story, the Time Machine, the minute story, or while a disease is selected.

// The copy on the three buttons. The years and their count come from the
// Time Machine's year table, the seconds from the end of the tour as it plays
// (its timeline with the extra holds its captions ask for, built the way the
// running tour builds it), rounded to the nearest 5, so a data refresh or a
// retimed tour carries through. `reduced`: the visitor asks for less motion,
// and the tour plays its stepped holds (TimeMachine.jsx reads the same query).
export function homeBandCopy(diseases, idMap, reduced = false) {
  const data = buildTimeMachineData(diseases);
  const first = data.yearStart;
  const last = data.yearStart + data.nYears - 1;
  const ids = idMap || Object.fromEntries(diseases.map((d, i) => [d.id, i]));
  const tl = buildTourTimeline(data, data.nYears - 1, !!reduced, tourExtraHolds(buildTourCaptions(diseases, ids, data)));
  const secs = Math.round(tl.end / 5) * 5;
  return {
    tour: { label: `Play ${first} to ${last}`, line: `${data.nYears} years of research in ${secs} seconds` },
    minute: { label: 'Play one minute', line: 'Deaths and new research, as they happen' },
    edge: { label: 'Fly to the edge', line: 'From the most studied disease to the least' },
  };
}

// Home, with the chrome arrived (`uiRevealed`, and `hintsShown` once the
// film's release caption has left the band), the story row not handed to
// another owner (`storyVisible`), and nothing else running.
export function homeBandVisible(s, minuteActive) {
  return !s.overtureActive && !!s.uiRevealed && !!s.hintsShown && !!s.storyVisible &&
    !s.storyActive && s.selectedNode == null && (s.tmPhase ?? 'idle') === 'idle' && !minuteActive;
}

// The band's top edge, as px above the page's bottom, published as the CSS
// variable --home-band-top so the hint chips (HintChips.jsx) sit just above
// it at whatever height the band wraps to. Written on a size change only.
// On a phone the band sits above the footer's two lines ("Tap to explore",
// the data line) with at least 6 px between the band and the footer bar.
export const BAND_BOTTOM = { desktop: 50, mobile: 50 };

// prefers-reduced-motion, the query TimeMachine.jsx decides the tour by.
const REDUCED_QUERY = '(prefers-reduced-motion: reduce)';
const reducedQuery = () => (typeof window !== 'undefined' && window.matchMedia ? window.matchMedia(REDUCED_QUERY) : null);
const BAND_VAR = '--home-band-top';

export const playTour = () => {
  const s = useStore.getState();
  if (s.startTimeMachine) s.startTimeMachine(true);
};
export const playMinute = () => useMinute.getState().start('minute');
export const playEdge = () => useMinute.getState().start('edge');

const primaryStyle = {
  display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2,
  borderRadius: 8, border: '1px solid #e2e8f0', background: '#e2e8f0', color: '#0a101e',
  cursor: 'pointer', fontFamily: "'IBM Plex Mono', monospace",
  transition: `background ${DUR.fast}ms ${EASE.ui}, border-color ${DUR.fast}ms ${EASE.ui}`,
};

// On a phone the tour's button takes the whole row and the two story buttons
// share the next one, half each (`half`): their second line wraps, centred.
function Primary({ copy, onClick, mob, start, half = false }) {
  const size = !mob ? {} : half
    ? { flex: '1 1 0', minWidth: 0, padding: '5px 8px', justifyContent: 'center' }
    : { width: '100%', flex: '0 0 100%', padding: '5px 12px' };
  return (
    <button
      className="home-band-primary"
      data-mg-start={start}
      onClick={() => { markStarter(start); if (onClick() === false) clearStarter(); }}
      style={{ ...primaryStyle, padding: '9px 22px', ...size, textAlign: 'center' }}
    >
      <span style={{ fontSize: mob ? 13 : 14, fontWeight: 600, lineHeight: 1.2 }}>{copy.label}</span>
      <span style={{ fontSize: mob ? 10 : 11, color: '#334155', lineHeight: 1.2 }}>{copy.line}</span>
    </button>
  );
}

export default function HomeBand() {
  const diseases = useStore((s) => s.diseases);
  const idMap = useStore((s) => s.idMap);
  const shown = useStore((s) => homeBandVisible(s, false));
  const minuteActive = useMinute((s) => s.active);
  // Read once at render and again on the query's change event, never per frame.
  const [reduced, setReduced] = useState(() => { const mq = reducedQuery(); return !!(mq && mq.matches); });
  useEffect(() => {
    const mq = reducedQuery();
    if (!mq || !mq.addEventListener) return undefined;
    const onChange = () => setReduced(!!mq.matches);
    mq.addEventListener('change', onChange);
    onChange();
    return () => mq.removeEventListener('change', onChange);
  }, []);
  const copy = useMemo(() => homeBandCopy(diseases, idMap, reduced), [diseases, idMap, reduced]);
  const mob = isMob();
  const bottom = mob ? BAND_BOTTOM.mobile : BAND_BOTTOM.desktop;

  const ro = useRef(null);
  const bandRef = useCallback((el) => {
    if (ro.current) { ro.current.disconnect(); ro.current = null; }
    // The band left: no stale top edge for the hint chips to sit on.
    if (!el) { document.documentElement.style.removeProperty(BAND_VAR); return; }
    // Back after a story, the tour or the minute: focus to the control that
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
        display: 'flex', flexDirection: 'row', flexWrap: mob ? 'wrap' : 'nowrap', gap: mob ? 6 : 12,
        width: mob ? '100%' : undefined,
      }}>
        <Primary copy={copy.tour} onClick={playTour} mob={mob} start="tour" />
        <Primary copy={copy.minute} onClick={playMinute} mob={mob} start="minute" half />
        <Primary copy={copy.edge} onClick={playEdge} mob={mob} start="edge" half />
      </div>
      <div style={{
        fontSize: mob ? 9 : 10, color: '#94a3b8', letterSpacing: '0.08em',
        textTransform: 'uppercase', marginTop: mob ? 2 : 4,
      }}>Stories in the data</div>
      <StoryChips mob={mob} />
    </div>
  );
}
