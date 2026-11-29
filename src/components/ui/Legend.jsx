import React, { useEffect, useState } from 'react';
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

// Inside one key item every space is a no-break space, so an item moves to the
// next line whole; the separators between items stay breakable.
const NBSP = '\u00a0';
const whole = (item) => item.replace(/ /g, NBSP);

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

  return (
    <div data-legend style={{
      position: 'absolute', bottom: 0, left: 0, right: 0, zIndex: 40,
      padding: mob ? '8px 12px' : '8px 16px', display: 'flex', gap: mob ? 8 : 16,
      fontFamily: 'IBM Plex Mono,monospace', fontSize, color: '#cbd5e1',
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
          {/* Each control is kept whole. The two lesser ones are left out
              under 1280px (index.css), where the bar would otherwise run to
              three lines at this type size. */}
          <span>
            {whole('Drag to rotate')} &middot; {whole('Scroll to zoom')}
            <span className="legend-ctl-more"> &middot; {whole('Right-drag to pan')} &middot; {whole('Double-click to re-center')}</span>
          </span>
        </>
      )}
      {/* Header hides its count below 1539px with nothing standing in for it
          (Task 13 review finding 10), so the legend footer carries it on
          desktop. On mobile this pushed the legend to a second line (43px ->
          57px at 390px width), eating the TimeRail's tuned gutter above it
          (Task 17: rail clearance went to -4px). The stat is still reachable
          on mobile through the Methodology panel's own disease/connection
          counts, so it is scoped out here rather than duplicated. */}
      {!mob && (
        <span>{whole(`${diseases.length} diseases`)} &middot; {whole(`${displayEdges.length} connections`)}</span>
      )}
      {/* The Methodology panel is otherwise reachable only from the header's
          own button; desktop readers who scroll to the credit line for the
          sourcing get a route straight into it from here. The legend root is
          pointerEvents: none, so the button re-enables it for itself. A real button
          (reachable by Tab, announced as one), styled as a text link by .mg-textlink.
          Gated on the rail being down for the same reason the counts span is
          scoped out of mobile: this row does not wrap, so an eleventh item plus
          its 16px gap makes the credit span wrap its own text earlier and takes
          the row 43px to 57px at 768-820px, 8px into the gutter the TimeRail's
          bottom offset is tuned against. While the rail owns the bottom of the
          frame the legend stays the height the rail was tuned against; the
          panel is still one click away in the header the whole time. The rail's
          store phase is the gate rather than a width read because this
          component has no resize listener, so a width would be stale the moment
          the window changed. */}
      {!mob && !railUp && (
        <button
          type="button"
          className="mg-textlink"
          onClick={() => setMethodologyOpen(true)}
          style={{ pointerEvents: 'auto', cursor: 'pointer', color: '#94a3b8', textDecoration: 'underline', textUnderlineOffset: 2 }}
        >Methodology</button>
      )}
      {/* Same style and the same gate as Methodology. Where the extra item
          would take the bar to a third line (1059px and narrower), a width
          rule in index.css (.legend-replay) leaves it out; the
          panel's foot carries the same link at every width. A real button
          (keyboard and role), styled as a text link by .mg-textlink. */}
      {!mob && !railUp && (
        <button
          type="button"
          className="mg-textlink legend-replay"
          onClick={replayOpening}
          style={{ pointerEvents: 'auto', color: '#94a3b8' }}
        >Replay the opening</button>
      )}
      {/* The full desktop credit line (with the refresh date, both source
          names and the author credit) is well over 100 characters — even
          alone, at 375px it wraps to multiple lines and the row grows past
          the rail's tuned gutter regardless of the counts span above (Task
          17 measured this live: removing only the counts span still left an
          18px overlap with the rail's hit target). Mobile gets the same
          shortened shape Header.jsx already uses for its own responsive
          breakpoints: the essential claim (source, cadence) survives here;
          the full citation (exact date, WHO source name, author credit) is
          one tap away in the Methodology panel. The author credit comes
          first, to the left of the data line (on a phone, on the line above
          it). */}
      <span style={{ marginLeft: 'auto', whiteSpace: mob ? 'nowrap' : undefined }}>
        <a href="https://www.russellyoung.id/" target="_blank" rel="noopener noreferrer" style={{ pointerEvents: 'auto', color: 'inherit', textUnderlineOffset: 2 }}>Created by Russell James Young</a>
        {mob ? <br /> : ' · '}
        {mob ? 'Data: PubMed, weekly · sourced' : `Data: PubMed, refreshed weekly (latest: ${meta.pubmedLastRefresh}) · deaths: per-disease sources`}
      </span>
    </div>
  );
}
