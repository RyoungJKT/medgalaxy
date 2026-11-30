import React, { useEffect } from 'react';
import useStore from '../../store';
import { isMob } from '../../utils/helpers';
import { sceneRefs } from '../../sceneRefs';
import { TM_EXIT, exitDelay } from '../../utils/motion';
import { useMinute } from '../../minuteStore';

const HINTS = [
  { key: 'orbit', label: 'Drag to orbit' },
  { key: 'select', label: 'Click any disease' },
];

// Bottom-center hint row shown above the home band (HomeBand.jsx) once
// hintsShown flips on. Each chip disappears when its key enters
// hintsDismissed: on the interaction it teaches (first orbit drag, first
// selection), or on a click of the chip itself. The Time Machine has its own
// primary button in the band, so it has no hint chip.
export default function HintChips() {
  const hintsShown = useStore((s) => s.hintsShown ?? false);
  const hintsDismissed = useStore((s) => s.hintsDismissed ?? null);
  const hintDismiss = useStore((s) => s.hintDismiss);
  const overtureActive = useStore((s) => s.overtureActive ?? false);
  const uiRevealed = useStore((s) => s.uiRevealed ?? true);
  const storyActive = useStore((s) => s.storyActive ?? null);
  // The band's own gate (HomeBand.jsx): the story row handed to another
  // owner, as through a Time Machine exit until its chrome beat.
  const storyVisible = useStore((s) => s.storyVisible ?? true);
  const selectedNode = useStore((s) => s.selectedNode ?? null);
  const minuteActive = useMinute((s) => s.active);
  // The Time Machine owns bottom center while it is up; the chips that are
  // still standing step aside for it and come back when it closes.
  const tmPhase = useStore((s) => s.tmPhase ?? 'idle');
  // The exit's hint channel (ADDENDUM 1 section 1, t = 1.60): orbit and select
  // return if undismissed.
  const tmExitAt = useStore((s) => s.tmExitAt ?? 0);
  const tmExitMode = useStore((s) => s.tmExitMode ?? null);

  // "Drag to orbit" — first controls interaction. The controls instance is
  // published by CameraRig, which may mount after this component.
  useEffect(() => {
    if (!hintsShown) return;
    let controls = null;
    let raf = 0;
    const onStart = () => useStore.getState().hintDismiss('orbit');
    const attach = () => {
      controls = sceneRefs.controls;
      if (controls && controls.addEventListener) controls.addEventListener('start', onStart);
      else raf = requestAnimationFrame(attach);
    };
    attach();
    return () => {
      cancelAnimationFrame(raf);
      if (controls && controls.removeEventListener) controls.removeEventListener('start', onStart);
    };
  }, [hintsShown]);

  // "Click any disease" — first selection.
  useEffect(() => {
    if (!hintsShown) return;
    const unsubSel = useStore.subscribe(
      (s) => s.selectedNode,
      (sel) => { if (sel) useStore.getState().hintDismiss('select'); }
    );
    return () => { unsubSel(); };
  }, [hintsShown]);

  // Each chip teaches a gesture it cannot perform for you, so dismissal is
  // all a click does.
  const onChip = (key) => {
    if (hintDismiss) hintDismiss(key);
  };

  const visibleHints = HINTS.filter((h) => !(hintsDismissed && hintsDismissed.has(h.key)));

  // Home only, like the band under it.
  if (!hintsShown || visibleHints.length === 0 || tmPhase !== 'idle' || overtureActive ||
      !uiRevealed || !storyVisible || storyActive || selectedNode || minuteActive) return null;

  const mob = isMob();
  // Recomputed against the live clock on every render rather than baked in
  // once: a re-render mid-exit (a chip dismissed, a hint fired) must not
  // restart a delay that has already elapsed and make the row disappear again.
  // A skipped exit re-seats tmExitAt into the past, so this collapses to 0.
  const exitStage = tmExitMode === 'reduced' ? 0 : exitDelay(tmExitAt, TM_EXIT.hints.at);

  return (
    <div
      data-hint-chips=""
      style={{
        // Just above the home band, whatever height it wraps to (HomeBand.jsx
        // publishes its top edge as --home-band-top).
        position: 'absolute', bottom: `calc(var(--home-band-top, ${mob ? 230 : 180}px) + ${mob ? 8 : 12}px)`,
        left: '50%', transform: 'translateX(-50%)',
        zIndex: 45, display: 'flex', gap: mob ? 3 : 10,
        // Chromium's shrink-to-fit width for an absolutely positioned flex
        // container anchored by `left:50%` (no explicit width) resolves to
        // roughly half its containing block, not its content's natural
        // width. Invisible on the 1440px desktop harness (half of that is
        // still wider than three short chip labels), but at 375px half is
        // 187.5px, well under the ~350px the three chips need, so each
        // chip's own text wrapped to 2-3 lines instead of staying a single
        // pill (Task 17 mobile sweep, mob-hints). max-content sizes the row
        // to its actual content instead of that artificial half-viewport cap
        // (verified live: 187.5px -> 348px, chip height 52.5px -> 25.5px).
        width: 'max-content',
        fontFamily: "'IBM Plex Mono', monospace", pointerEvents: 'none',
      }}
    >
      {visibleHints.map((h, i) => (
        <div
          key={h.key}
          onClick={() => onChip(h.key)}
          style={{
            // Padding and gap (above) trimmed on mobile to make room for the
            // finding-7 font bump without pushing the row past the 375px
            // viewport: 348px wide at 9px font/10px padding/6px gap (fit,
            // ~13.5px margin each side); 408px, overflowing both edges, at
            // 11px font with padding/gap left unchanged; 372px, fit again,
            // with padding trimmed to 5px and gap to 3px.
            padding: mob ? '5px 5px' : '6px 14px', borderRadius: 999,
            background: 'rgba(10,16,30,0.85)', border: '1px solid rgba(255,255,255,0.1)',
            // Round 3 (finding 7): 9px at mobile measured as the first30
            // review's held-back legibility reason. 11px plus the lighter
            // #cbd5e1 (was #94a3b8, the same slate the desktop chip keeps)
            // is the contrast floor the review set for the mobile chip text.
            color: mob ? '#cbd5e1' : '#94a3b8', fontSize: mob ? 11 : 10,
            pointerEvents: 'auto', cursor: 'pointer',
            opacity: 0, animation: `hintChipIn 300ms ease ${exitStage + i * 300}ms forwards`,
          }}
        >
          {h.label}
        </div>
      ))}
      <style>{`
        @keyframes hintChipIn {
          from { opacity: 0; transform: translateY(6px); }
          to   { opacity: 1; transform: translateY(0); }
        }
      `}</style>
    </div>
  );
}
