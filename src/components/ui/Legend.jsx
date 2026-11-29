import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import useStore from '../../store';
import { isMob } from '../../utils/helpers';
import { TM_EXIT } from '../../utils/motion';
import { legendKey } from '../../utils/legendKey';
import { TIER } from '../../utils/tiers';
import { replayOpening } from '../../utils/replay';
import meta from '../../../data/meta.json';

// How long after the exit begins the rail is off the frame, taken from the
// rail's own line in the exit script rather than restated: 100ms delay plus a
// 240ms slide. It also covers the fast (240ms) and reduced (300ms) exits, both
// of which run with no delay.
const RAIL_GONE_MS = TM_EXIT.rail.at + TM_EXIT.rail.dur;

// Inside one key item every space is a no-break space, so an item is never
// split.
const NBSP = '\u00a0';
const whole = (item) => item.replace(/ /g, NBSP);

// On a computer the bar is one line at every width. What does not fit is left
// out, least needed first, in this order: the two lesser controls, the deaths
// sources, the counts, the words around the refresh date ("refreshed" and
// "latest:"), the date itself, the key's later items, the replay link, the
// two main controls. The date outlasts the counts: it is the one thing in the
// bar that changes every week, and the Methodology panel carries the counts
// at every width. What always stays: the key's first item, the Methodology
// link, the author credit and "Data: PubMed, weekly". Step k of the list is
// hidden by the class legend-d<k> on the bar (index.css).
export const LEGEND_DROPS = [
  'legend-ctl-more', 'legend-src-more', 'legend-counts', 'legend-date-word',
  'legend-date', 'legend-key-more', 'legend-replay', 'legend-ctl',
];

// Leaves out as few steps as make the bar's content fit its width, and says
// how many. Run again whenever the width, the view or the font changes.
export function fitLegend(el) {
  // Nothing to fit without an element of the page (a test renderer's node).
  if (!el || !el.classList) return 0;
  const n = LEGEND_DROPS.length;
  for (let d = 0; d <= n; d++) {
    for (let k = 1; k <= n; k++) el.classList.toggle(`legend-d${k}`, k <= d);
    if (el.scrollWidth <= el.clientWidth) return d;
  }
  return n;
}

// The fit is measured before the frame is painted; no layout effect on the
// server, where there is nothing to measure.
const useFitEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect;

export default function Legend() {
  const sizeMode = useStore(s => s.sizeMode);
  const uiRevealed = useStore(s => s.uiRevealed);
  const diseases = useStore(s => s.diseases);
  const displayEdges = useStore(s => s.displayEdges);
  const setMethodologyOpen = useStore(s => s.setMethodologyOpen);
  const tmPhase = useStore(s => s.tmPhase);
  const tmExitAt = useStore(s => s.tmExitAt);
  const storyView = useStore(s => s.storyView);
  const loadLevel = useStore(s => s.loadLevel);
  const mob = isMob();

  // tmPhase goes idle on the exit's first frame while the rail is still
  // sliding out, so the link waits out the rail's own leg of the script rather
  // than popping back in underneath it.
  const [railLeaving, setRailLeaving] = useState(false);
  useEffect(() => {
    if (!tmExitAt) return undefined;
    setRailLeaving(true);
    const t = setTimeout(() => setRailLeaving(false), RAIL_GONE_MS);
    return () => clearTimeout(t);
  }, [tmExitAt]);
  const railUp = tmPhase !== 'idle' || railLeaving;

  // The key follows the view: the rail's own meaning while the rail is up
  // (the same gate as the Methodology link), else the story view when one is
  // set, else the size toggle. Items after the first hide under 1280px
  // (index.css) so the row keeps the height it was tuned at. The phone tier
  // mounts no particles from load, whatever the window is widened to later,
  // so its key counts as level 2: no mote or ember item.
  const view = railUp ? 'tm' : (storyView || (sizeMode === 'papers' ? 'papers' : 'deaths'));
  const keyItems = legendKey({ view, level: TIER === 'LOW' ? 2 : loadLevel }).map(whole);

  // The bar's type is 11 px. While the Time Machine's rail is up the bar
  // keeps the 9 px the rail's place above it was tuned against. The home band
  // follows the bar's measured height (HomeBand.jsx).
  const fontSize = railUp ? 9 : 11;

  // A computer's bar is fitted to one line: on mount, when what it shows
  // changes, when its width changes and when the font has loaded.
  const barRef = useRef(null);
  const shows = `${view}|${keyItems.join('|')}|${railUp}|${fontSize}|${diseases.length}|${displayEdges.length}`;
  useFitEffect(() => {
    const el = barRef.current;
    if (!el || mob) return undefined;
    const run = () => fitLegend(el);
    run();
    let ro = null;
    if (typeof ResizeObserver !== 'undefined') { ro = new ResizeObserver(run); ro.observe(el); }
    if (typeof document !== 'undefined' && document.fonts && document.fonts.ready) document.fonts.ready.then(run, () => {});
    return () => { if (ro) ro.disconnect(); };
  }, [mob, shows]);

  return (
    <div data-legend ref={barRef} style={{
      position: 'absolute', bottom: 0, left: 0, right: 0, zIndex: 40,
      padding: mob ? '8px 12px' : '8px 16px', display: 'flex', gap: mob ? 8 : 16,
      fontFamily: 'IBM Plex Mono,monospace', fontSize, color: '#cbd5e1',
      // A computer: one line, whatever is left out to make it fit (fitLegend).
      ...(mob ? null : { whiteSpace: 'nowrap', overflow: 'hidden' }),
      background: 'linear-gradient(0deg,rgba(6,8,13,0.85) 0%,rgba(6,8,13,0) 100%)',
      pointerEvents: 'none', transform: 'translateY(100%)', animation: uiRevealed ? 'slideUp 0.5s ease 0.4s forwards' : 'none',
    }}>
      {mob ? (
        // Two short lines beside the credit's two, each kept whole, so the
        // bar is two lines tall on every phone from 330 px wide.
        <span style={{ whiteSpace: 'nowrap' }}>Tap to explore<br />Pinch to zoom</span>
      ) : (
        <>
          <span>
            {keyItems[0]}
            {keyItems.slice(1).map(item => (
              <span key={item} className="legend-key-more"> &middot; {item}</span>
            ))}
          </span>
          {/* The two lesser controls are the first thing left out when the
              line does not fit (LEGEND_DROPS). */}
          <span className="legend-ctl">
            {whole('Drag to rotate')} &middot; {whole('Scroll to zoom')}
            <span className="legend-ctl-more"> &middot; {whole('Right-drag to pan')} &middot; {whole('Double-click to re-center')}</span>
          </span>
        </>
      )}
      {/* Header hides its count below 1539px, so the bar carries it on a
          computer where the line has room for it (LEGEND_DROPS). A phone's
          bar has no room; the Methodology panel carries the counts there. */}
      {!mob && (
        <span className="legend-counts">{whole(`${diseases.length} diseases`)} &middot; {whole(`${displayEdges.length} connections`)}</span>
      )}
      {/* A route into the Methodology panel from the credit line, for
          readers who look here for the sourcing. The legend root is
          pointerEvents: none, so the button re-enables it for itself. A real
          button (reachable by Tab, announced as one), styled as a text link
          by .mg-textlink. Not shown while the Time Machine's rail is up: the
          rail owns the bottom of the frame then, and the panel is one click
          away in the header the whole time. */}
      {!mob && !railUp && (
        <button
          type="button"
          className="mg-textlink"
          onClick={() => setMethodologyOpen(true)}
          style={{ pointerEvents: 'auto', cursor: 'pointer', color: '#94a3b8', textDecoration: 'underline', textUnderlineOffset: 2 }}
        >Methodology</button>
      )}
      {/* Same style and the same gate as Methodology. Left out where the
          line has no room for it (LEGEND_DROPS); the panel's foot carries the
          same link at every width. */}
      {!mob && !railUp && (
        <button
          type="button"
          className="mg-textlink legend-replay"
          onClick={replayOpening}
          style={{ pointerEvents: 'auto', color: '#94a3b8' }}
        >Replay the opening</button>
      )}
      {/* The author credit comes first, to the left of the data line (on a
          phone, on the line above it). A phone gets the short data line; the
          full citation is one tap away in the Methodology panel. */}
      {/* The name is the link, underlined. On a computer the data line reads
          "Data: PubMed, refreshed weekly (latest: DATE) · deaths: per-disease
          sources" where it fits. The fit leaves out the deaths sources first,
          then the words around the date ("Data: PubMed, weekly (DATE)"), then
          the date; what stays reads "Data: PubMed, weekly". The date is
          data/meta.json's pubmedLastRefresh, which the refresh script
          rewrites on every run. */}
      <span style={{ marginLeft: 'auto', whiteSpace: mob ? 'nowrap' : undefined }}>
        Created by <a href="https://www.russellyoung.id/" target="_blank" rel="noopener noreferrer" style={{ pointerEvents: 'auto', color: 'inherit', textDecoration: 'underline', textUnderlineOffset: 2 }}>Russell James Young</a>
        {mob ? <br /> : ' · '}
        {mob ? 'Data: PubMed, weekly · sourced' : (
          <>
            Data: PubMed, <span className="legend-date-word">refreshed </span>weekly
            <span className="legend-date"> (<span className="legend-date-word">latest: </span>{meta.pubmedLastRefresh})</span>
            <span className="legend-src-more"> · deaths: per-disease sources</span>
          </>
        )}
      </span>
    </div>
  );
}
