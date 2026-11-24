import React, { useEffect, useState } from 'react';
import useStore from '../../store';
import { CC, CL } from '../../utils/constants';
import { isMob } from '../../utils/helpers';
import { fmtFull } from '../../utils/captions';
import { trendOf } from '../../utils/cardPicture';
import { studiedWith } from '../../utils/panelWords';
import { SANS, MONO } from '../../utils/type';

// The box says what the card and the side panel say, in their words and their
// type: words in IBM Plex Sans, the count of research papers in IBM Plex Mono.
// On a computer it follows the pointer over a sphere. On a phone, where the
// card and the side panel do not show, it is the tap's only readout: a card
// across the foot of the screen, one size up.
const TYPE = {
  hover: { fontFamily: SANS, fontSize: 13, lineHeight: 1.45, name: 15, chip: 12 },
  phone: { fontFamily: SANS, fontSize: 14, lineHeight: 1.45, name: 16, chip: 12 },
};
const TREND = { 1: '#22c55e', '-1': '#ef4444', 0: '#94a3b8' };

// The phone card (CSS px). It used to sit beside the sphere, in the strip
// between the sphere and the edge of the screen, where it was squeezed to a
// few words a line and re-placed every frame. Now it keeps one place:
//   across the foot of the screen, above the key (the key is 43 px tall
//   on a 390 px wide phone), centred, the screen's width less a gutter each
//   side and never wider than PHONE_MAX_W;
//   in a wide, short window (a phone on its side) at the foot's left, no
//   wider than PHONE_SIDE_W, clear of the sphere in the middle;
//   near the top instead while something else has the foot of the screen
//   (the Time Machine's rail, or the Spotlight's or the Roulette's caption):
//   under the header and under the Time Machine's own button, which ends
//   100 px down.
export const PHONE_MAX_W = 420;
export const PHONE_SIDE_W = 340;
export const PHONE_GUTTER = 12;
export const PHONE_FOOT = 56;
export const PHONE_HEAD = 108;

export function phoneCardPlace({ landscape = false, footBusy = false } = {}) {
  const place = { position: 'fixed', width: `min(${landscape ? PHONE_SIDE_W : PHONE_MAX_W}px, calc(100vw - ${2 * PHONE_GUTTER}px))` };
  if (footBusy) place.top = `calc(${PHONE_HEAD}px + env(safe-area-inset-top, 0px))`;
  else place.bottom = `calc(${PHONE_FOOT}px + env(safe-area-inset-bottom, 0px))`;
  if (landscape) {
    place.left = `calc(${PHONE_GUTTER}px + env(safe-area-inset-left, 0px))`;
  } else {
    place.left = '50%';
    place.transform = 'translateX(-50%)';
  }
  return place;
}

function TooltipBox({ disease, connCount, style, type, phone }) {
  const c = CC[disease.category];
  const trend = trendOf(disease);
  const chip = (
    <span style={{ fontSize: type.chip, padding: '1px 6px', borderRadius: 4, background: c + '22', color: c, whiteSpace: 'nowrap' }}>
      {CL[disease.category]}
    </span>
  );

  return (
    <div style={style} data-mg-tapbox={phone ? '' : undefined}>
      {phone ? (
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', columnGap: 8, rowGap: 2, marginBottom: 4 }}>
          <span style={{ fontWeight: 600, fontSize: type.name }}>{disease.label}</span>
          {chip}
        </div>
      ) : (
        <>
          <div style={{ fontWeight: 600, fontSize: type.name, marginBottom: 3 }}>{disease.label}</div>
          {chip}
        </>
      )}
      <div style={{ color: '#94a3b8', marginTop: phone ? 0 : 4 }}>
        <span style={{ fontFamily: MONO }}>{fmtFull(disease.papers)}</span> research papers
      </div>
      {trend && <div style={{ color: TREND[trend.dir] }}>{trend.arrow} {trend.text}</div>}
      <div style={{ color: phone ? '#94a3b8' : '#64748b' }}>{studiedWith(connCount)}</div>
    </div>
  );
}

export default function Tooltip() {
  const hoveredNode = useStore(s => s.hoveredNode);
  const connCounts = useStore(s => s.connCounts);
  const selectedNode = useStore(s => s.selectedNode);
  // A story owns the frame: its caption and the name beside the sphere
  // already say who this is (plan 6), so the card stays away.
  const storyActive = useStore(s => s.storyActive);
  const tmPhase = useStore(s => s.tmPhase);
  const spotlightActive = useStore(s => s.spotlightActive);
  const roulettePhase = useStore(s => s.roulettePhase);

  const mob = isMob();
  const [mousePos, setMousePos] = useState({ x: 0, y: 0 });
  const [landscape, setLandscape] = useState(() => typeof window !== 'undefined' && window.innerWidth > window.innerHeight);

  // Track mouse for hover tooltip
  useEffect(() => {
    const onMove = (e) => setMousePos({ x: e.clientX, y: e.clientY });
    window.addEventListener('mousemove', onMove);
    return () => window.removeEventListener('mousemove', onMove);
  }, []);

  // The phone card moves to the foot's left when the phone is turned on its side.
  useEffect(() => {
    if (!mob) return undefined;
    const onSize = () => setLandscape(window.innerWidth > window.innerHeight);
    window.addEventListener('resize', onSize);
    return () => window.removeEventListener('resize', onSize);
  }, [mob]);

  const type = mob ? TYPE.phone : TYPE.hover;
  const baseStyle = {
    pointerEvents: 'none', zIndex: 100,
    background: 'rgba(10,16,30,0.94)', backdropFilter: 'blur(16px)',
    maxWidth: 276, border: '1px solid rgba(255,255,255,0.08)',
    borderRadius: 8, padding: '8px 12px',
    fontFamily: type.fontFamily, fontSize: type.fontSize, lineHeight: type.lineHeight, color: '#e2e8f0',
  };

  // Task 3 (2026-09-10 plan): on desktop the sidebar and the compare card
  // already say everything this box repeated an inch away (and it covered the
  // sidebar's Deaths value on a 1280 px laptop). The phone keeps it: there the
  // sidebar does not render, so this is the tap's only readout.
  if (storyActive) return null;

  // The phone's card for the selected disease. It stays under the header's
  // menu (the header is at 40) and over the names in the scene.
  if (selectedNode && mob) {
    const selDisease = selectedNode.disease;
    const selConnCount = connCounts.get(selectedNode.index) || 0;
    const footBusy = (tmPhase ?? 'idle') !== 'idle' || !!spotlightActive || (roulettePhase ?? 'idle') !== 'idle';

    return (
      <TooltipBox
        disease={selDisease}
        connCount={selConnCount}
        type={type}
        phone
        style={{
          ...baseStyle,
          ...phoneCardPlace({ landscape, footBusy }),
          zIndex: 39, maxWidth: 'none', boxSizing: 'border-box',
          borderRadius: 10, padding: '10px 14px',
          opacity: 0, animation: 'fadeIn 0.4s ease forwards',
        }}
      />
    );
  }

  // Standard hover tooltip
  const show = hoveredNode && !(selectedNode && hoveredNode.index === selectedNode.index);
  if (!show || !hoveredNode) return null;

  const disease = hoveredNode.disease;
  const connCount = connCounts.get(hoveredNode.index) || 0;

  return (
    <TooltipBox
      disease={disease}
      connCount={connCount}
      type={type}
      style={{
        ...baseStyle,
        position: 'fixed', left: mousePos.x + 15, top: mousePos.y + 15,
      }}
    />
  );
}
