import React, { useEffect, useRef } from 'react';
import { useMinute } from '../minuteStore';
import { DUR } from '../utils/motion';
import NodeLabels from './NodeLabels';
import Header from './ui/Header';
import FilterBar from './ui/FilterBar';
import Legend from './ui/Legend';
import Tooltip from './ui/Tooltip';
import Sidebar from './ui/Sidebar';
import HomeBand from './ui/HomeBand';
import StoryCaption from './ui/StoryCaption';
import SpotlightCaption from './ui/SpotlightCaption';
import RouletteCaption from './ui/RouletteCaption';
import ExplodeOverlay from './ui/ExplodeOverlay';
import ConnectionsOverlay from './ui/ConnectionsOverlay';
import VelocityOverlay from './ui/VelocityOverlay';
import MethodologyPanel from './ui/MethodologyPanel';
import LandingOverlay from './ui/LandingOverlay';
import CompareCards from './ui/CompareCards';
import SupernovaOverlay from './ui/SupernovaOverlay';
import OvertureCaption from './ui/OvertureCaption';
import CineBars from './ui/CineBars';
import CineHud from './ui/CineHud';
import StoryClock from './ui/StoryClock';
import FilmDip from './ui/FilmDip';
import OvertureMicroLabels from './ui/OvertureMicroLabels';
import SkipPill from './ui/SkipPill';
import HintChips from './ui/HintChips';
import TimeRail from './ui/TimeRail';
import TourSparkline from './ui/TourSparkline';
import MoverLabel from './ui/MoverLabel';
import FpsMeter from './ui/FpsMeter';

// "One minute" takes the frame the way the opening film does: the chrome
// (header, home band, filter bar, legend) fades out as the field drains and
// back in when the story ends, over DUR.slow, and cannot be reached while it
// is out (inert). The home band unmounts itself when the story starts, so a
// copy of it, taken on the same store change before React removes it, fades
// out with the rest; so does a copy of the hint chips above it.
function useMinuteChrome(ref) {
  useEffect(() => {
    const apply = (on) => {
      const el = ref.current;
      if (!el) return;
      el.style.opacity = on ? '0' : '';
      el.inert = !!on;
      if (on) {
        // The band and the hint chips above it (outside the chrome, beside
        // it in the overlay) both unmount on this change; their copies fade
        // inside the chrome. The chips sit on the band's published top edge,
        // which goes with the band, so their copy keeps the place it had.
        const root = el.parentNode || el;
        for (const node of root.querySelectorAll('.home-band, [data-hint-chips]')) {
          const bottom = node.hasAttribute('data-hint-chips') ? getComputedStyle(node).bottom : null;
          const copy = node.cloneNode(true);
          copy.setAttribute('aria-hidden', 'true');
          copy.setAttribute('data-mg-leaving', '');
          copy.removeAttribute('data-hint-chips');
          copy.style.pointerEvents = 'none';
          if (bottom) copy.style.bottom = bottom;
          // The copy stands as the original stood and only fades with the
          // chrome: no entrance keyframe (homeBandIn, hintChipIn, both from
          // opacity 0) may replay in it, on it or on a child.
          const from = [node, ...node.querySelectorAll('*')];
          const to = [copy, ...copy.querySelectorAll('*')];
          for (let i = 0; i < to.length; i++) {
            if (i > 0 && !from[i].style.animation) continue;
            if (i > 0) to[i].style.opacity = getComputedStyle(from[i]).opacity;
            to[i].style.animation = 'none';
          }
          el.appendChild(copy);
          setTimeout(() => { if (copy.parentNode) copy.parentNode.removeChild(copy); }, DUR.slow + 60);
        }
      }
    };
    apply(useMinute.getState().active);
    return useMinute.subscribe((s, p) => { if (s.active !== p.active) apply(s.active); });
  }, [ref]);
}

export default function HtmlOverlay() {
  const chromeRef = useRef(null);
  useMinuteChrome(chromeRef);
  return (
    <div
      style={{
        position: 'absolute', inset: 0, pointerEvents: 'none', zIndex: 10,
        overflow: 'hidden', fontFamily: "'IBM Plex Mono', monospace",
      }}
    >
      <NodeLabels />
      <div
        ref={chromeRef}
        data-mg-chrome=""
        style={{ position: 'absolute', inset: 0, pointerEvents: 'none', transition: `opacity ${DUR.slow}ms ease` }}
      >
        <Header />
        {/* Right after the header: its two buttons are next in the tab order. */}
        <HomeBand />
        <FilterBar />
        <Legend />
      </div>
      <Tooltip />
      <CompareCards />
      <Sidebar />
      <StoryCaption />
      <SpotlightCaption />
      <RouletteCaption />
      <ExplodeOverlay />
      <ConnectionsOverlay />
      <VelocityOverlay />
      <MethodologyPanel />
      <LandingOverlay />
      <SupernovaOverlay />
      <FilmDip />
      <OvertureMicroLabels />
      <CineBars />
      <OvertureCaption />
      <CineHud />
      <StoryClock />
      <SkipPill />
      <HintChips />
      <TimeRail />
      <MoverLabel />
      <TourSparkline />
      <FpsMeter />
      <style>{`
        @keyframes pulse{0%,100%{opacity:1}50%{opacity:0.4}}
        @keyframes slideDown{to{transform:translateY(0)}}
        @keyframes slideUp{to{transform:translateY(0)}}
        @keyframes fadeIn{to{opacity:1}}
        @keyframes chipPulse{0%,100%{box-shadow:0 0 0 0 rgba(34,197,94,0.4)}50%{box-shadow:0 0 12px 4px rgba(34,197,94,0.15)}}
      `}</style>
    </div>
  );
}
