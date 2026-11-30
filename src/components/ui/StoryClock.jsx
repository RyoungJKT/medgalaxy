import React, { useEffect, useRef } from 'react';
import { useMinute } from '../../minuteStore';
import { isMob } from '../../utils/helpers';
import { EMBER_RED } from '../../utils/igniteColor';
import { DUR } from '../../utils/motion';
import { MINUTE_CAM } from '../MinuteStory';

// The clock of "One minute" (never drawn for "To the edge", which has no
// clock): the story's own time as m:ss, top centre, and
// under it what has been shown so far ("deaths 37 · new research papers 1"),
// the word deaths in ember red (a flash is one death) and the papers in white
// (a spark is one new research paper). Through the prologue it holds at 0:00
// with both counts at 0. Drawn only while the story plays, at the very top:
// the header is faded out for the story, and the wide shot keeps its lit
// spheres below this block. It re-renders when the store's whole second or
// tally changes, never per frame, and reads no layout.
// A new paper is rare (about two a minute), so its count pulses once when it
// rises (mg-paper-pulse in src/index.css, keyed on the value); the deaths
// count ticks every few seconds and stays steady.
// Under the tally, the paper just counted is named ("+1 research paper:
// <name>") for PAPER_LINE seconds from its spark, written by the engine with
// the tally's rise (the same moment as the pulse). It fades in and out over
// DUR.mid and slides up 4 px on the way in (reduced motion: opacity only). A
// held seek holds it where the seeked time puts it. The line is always one
// line (a name too long for the frame ends in an ellipsis), and its space is
// kept when no paper is named, so the block (which the story's names keep
// clear of, measured only when it changes) never grows or shrinks.

/** @param {number} sec whole seconds, 0..60 @returns {string} m:ss */
export function formatClock(sec) {
  const s = Math.max(0, Math.floor(Number(sec) || 0));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${r < 10 ? '0' : ''}${r}`;
}

const GLOW = '0 0 3px rgba(3, 4, 9, 0.9), 0 0 14px rgba(3, 4, 9, 0.85)';

function prefersReduced() {
  try {
    return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  } catch (e) {
    return false;
  }
}

// The paper line's box, kept empty when no paper is named: one line at its
// line height, never wrapped (an ellipsis where it cannot fit).
const lineStyle = (mob) => ({
  fontSize: mob ? 12 : 14, lineHeight: 1.35, height: `${1.35 * (mob ? 12 : 14)}px`, marginTop: 4,
  maxWidth: '90vw', marginLeft: 'auto', marginRight: 'auto',
  whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
});

function PaperLine({ paper, mob }) {
  const ref = useRef(null);
  const { k, since, held } = paper;
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof el.animate !== 'function') return undefined;
    const total = MINUTE_CAM.PAPER_LINE * 1000;
    const edge = DUR.mid / total;
    const slide = !prefersReduced();
    const off = slide ? 'translateY(4px)' : 'none';
    const anim = el.animate([
      { opacity: 0, transform: off, offset: 0 },
      { opacity: 1, transform: 'none', offset: edge },
      { opacity: 1, transform: 'none', offset: 1 - edge },
      { opacity: 0, transform: 'none', offset: 1 },
    ], { duration: total, easing: 'linear', fill: 'both' });
    anim.currentTime = Math.max(0, Math.min(total, (since || 0) * 1000));
    if (held) anim.pause();
    return () => anim.cancel();
  }, [k, since, held]);
  return (
    <div
      ref={ref}
      data-mg-paper-line=""
      style={{ ...lineStyle(mob), color: '#ffffff' }}
    >
      +1 research paper: {paper.label}
    </div>
  );
}

export default function StoryClock() {
  const active = useMinute((s) => s.active);
  const clock = useMinute((s) => s.clock);
  const deaths = useMinute((s) => s.tally.deaths);
  const papers = useMinute((s) => s.tally.papers);
  const paper = useMinute((s) => s.paper);
  // Only "One minute" has a clock; "To the edge" (kind 'edge'), its v2
  // (kind 'edge2') and the opening built on v2 (kind 'intro') have none.
  const kind = useMinute((s) => s.kind);
  if (!active || kind === 'edge' || kind === 'edge2' || kind === 'intro') return null;
  const mob = isMob();
  return (
    <div
      data-mg-story-clock=""
      role="timer"
      aria-live="off"
      style={{
        position: 'absolute', top: mob ? 16 : 20, left: '50%', transform: 'translateX(-50%)',
        zIndex: 46, pointerEvents: 'none', textAlign: 'center', width: 'max-content',
        fontFamily: "'IBM Plex Mono', monospace", textShadow: GLOW,
      }}
    >
      <div style={{ fontSize: mob ? 22 : 28, lineHeight: 1.1, fontWeight: 500, color: '#f1f5f9', fontVariantNumeric: 'tabular-nums', letterSpacing: 1 }}>{formatClock(clock)}</div>
      <div style={{ fontSize: mob ? 12 : 14, marginTop: 4, lineHeight: 1.3, color: '#cbd5e1', fontVariantNumeric: 'tabular-nums' }}>
        <span style={{ color: EMBER_RED }}>deaths</span> {deaths} &middot;{' '}
        <span key={papers} className={papers > 0 ? 'mg-paper-pulse' : undefined} style={{ display: 'inline-block', color: '#ffffff' }}>new research papers {papers}</span>
      </div>
      {paper ? <PaperLine key={paper.k} paper={paper} mob={mob} /> : <div data-mg-paper-space="" aria-hidden="true" style={lineStyle(mob)} />}
    </div>
  );
}
