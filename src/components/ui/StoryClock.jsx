import React from 'react';
import { useMinute } from '../../minuteStore';
import { isMob } from '../../utils/helpers';
import { EMBER_RED } from '../../utils/igniteColor';

// The clock of "One minute": the story's own time as m:ss, top centre, and
// under it what has been shown so far ("deaths 37 · papers 1"), the word
// deaths in ember red (a flash is one death) and papers in white (a spark is
// one new paper). Drawn only while the story plays. It re-renders when the
// store's whole second or tally changes, never per frame, and reads no layout.

/** @param {number} sec whole seconds, 0..60 @returns {string} m:ss */
export function formatClock(sec) {
  const s = Math.max(0, Math.floor(Number(sec) || 0));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${r < 10 ? '0' : ''}${r}`;
}

const GLOW = '0 0 3px rgba(3, 4, 9, 0.9), 0 0 14px rgba(3, 4, 9, 0.85)';

export default function StoryClock() {
  const active = useMinute((s) => s.active);
  const clock = useMinute((s) => s.clock);
  const deaths = useMinute((s) => s.tally.deaths);
  const papers = useMinute((s) => s.tally.papers);
  if (!active) return null;
  const mob = isMob();
  return (
    <div
      data-mg-story-clock=""
      role="timer"
      aria-live="off"
      style={{
        position: 'absolute', top: mob ? 56 : 64, left: '50%', transform: 'translateX(-50%)',
        zIndex: 46, pointerEvents: 'none', textAlign: 'center', width: 'max-content',
        fontFamily: "'IBM Plex Mono', monospace", textShadow: GLOW,
      }}
    >
      <div style={{ fontSize: 13, color: '#f1f5f9', fontVariantNumeric: 'tabular-nums', letterSpacing: 1 }}>{formatClock(clock)}</div>
      <div style={{ fontSize: 11, marginTop: 4, color: '#cbd5e1', fontVariantNumeric: 'tabular-nums' }}>
        <span style={{ color: EMBER_RED }}>deaths</span> {deaths} &middot; <span style={{ color: '#ffffff' }}>papers</span> {papers}
      </div>
    </div>
  );
}
