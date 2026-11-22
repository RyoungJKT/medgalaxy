import React, { useEffect, useRef, useState } from 'react';
import useStore from '../../store';
import { isMob } from '../../utils/helpers';
import Odometer from './Odometer';
import { DUR } from '../../utils/motion';

const IN_MS = 300;               // entrances
const EXIT_MS = DUR.ui;          // exit fade
// The shade: three stops, no visible edge. 0.86 at the bottom edge; 0.66 at
// 76 percent of its height. The shade is 38 percent of the frame tall so it
// stays below the ignited sphere (which ends at about 61.5 percent from the top
// on a desktop); the top of the tallest caption block sits at about 74 percent
// of it (1440 by 900) and 73 percent (390 by 844), so 0.66 holds there.
// Clear at the top.
const SHADE = 'linear-gradient(to top, rgba(3, 4, 9, 0.86) 0%, rgba(3, 4, 9, 0.66) 76%, rgba(3, 4, 9, 0) 100%)';
// A glow of the stage colour around the glyphs, not a box.
const GLOW = '0 0 3px rgba(3, 4, 9, 0.9), 0 0 14px rgba(3, 4, 9, 0.85)';
const LEAD_SIZE = 'clamp(22px, 3vw, 40px)';
const EARLIER_SIZE = 'clamp(16px, 2vw, 24px)';
const DATA_SIZE = 'clamp(12px, 1.2vw, 15px)';

// Drives Odometer through overtureCaption.odometer's from -> to values once,
// on mount. The parent keys it by the odometer's own values, so a caption with
// a different counter restarts the roll and one with the same counter keeps it.
function OdometerAnimated({ odometer }) {
  const { from, fromUnit, to, toUnit } = odometer;
  const [state, setState] = useState({ value: from, unit: fromUnit });

  useEffect(() => {
    const t = setTimeout(() => setState({ value: to, unit: toUnit }), 50);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return <Odometer value={state.value} unit={state.unit} />;
}

// The film's words. No box: the sentence sits straight on the frame, over a
// soft shade at the bottom edge (one full-width element, a vertical gradient,
// no edge) that carries the contrast. Renders from overtureActive /
// overtureCaption only; no beat logic lives here, that belongs to the FSM that
// drives these store fields.
// At most two sentence lines and one data line (the counter or the data line,
// never both) are drawn, whatever the caption object holds.
// A number stays with the word after it ("11 million", "3 seconds", "153
// diseases"): the space between them becomes a no-break space. Pure; a number
// followed by punctuation, or inside a word (H100), is left alone.
export function joinNumberUnit(text) {
  return typeof text === 'string' ? text.replace(/(^|[^\w])(\d[\d,.]*) +(?=[A-Za-z])/g, '$1$2\u00a0') : text;
}

export default function OvertureCaption() {
  const overtureActive = useStore((s) => s.overtureActive ?? false);
  const overtureCaption = useStore((s) => s.overtureCaption ?? null);
  const active = overtureActive && !!overtureCaption;

  // Hold the last caption briefly after it goes inactive so the exit can
  // play a plain fade instead of an instant unmount (exit is a 200 ms fade,
  // no rise). While active the caption is read straight from the store, so a
  // changed caption is on screen in the same render.
  const lastRef = useRef(null);
  const [, bump] = useState(0);
  const timerRef = useRef(null);
  if (active) lastRef.current = overtureCaption;

  useEffect(() => {
    clearTimeout(timerRef.current);
    if (!active && lastRef.current) {
      timerRef.current = setTimeout(() => { lastRef.current = null; bump((n) => n + 1); }, EXIT_MS);
    }
    return () => clearTimeout(timerRef.current);
  }, [active]);

  // While inactive the last caption stays drawn, at opacity 0, until the exit
  // timer clears it, so the fade has something to fade.
  const rendered = active ? overtureCaption : lastRef.current;
  if (!rendered) return null;
  const visible = active;
  const mob = isMob();
  const { lines: allLines = [], data, odometer } = rendered;
  const lines = allLines.slice(-2);
  const fade = visible ? 'none' : `opacity ${EXIT_MS}ms ease`;

  return (
    <>
      {/* The shade: no edge, clear at its top, fading in and out with the caption. */}
      <div
        data-mg-overture-shade=""
        aria-hidden="true"
        className="mg-overture-shade"
        style={{
          position: 'absolute', left: 0, right: 0, bottom: 0, height: '38%',
          zIndex: 45, pointerEvents: 'none',
          background: SHADE,
          opacity: visible ? 1 : 0,
          transition: fade,
        }}
      />
      <div
        // Marked so the in-world micro-labels can measure the words and stay
        // clear of them (OvertureMicroLabels).
        data-mg-overture-caption=""
        style={{
          position: 'absolute', bottom: mob ? 90 : 110, left: '50%', transform: 'translateX(-50%)',
          zIndex: 46,
          // Chromium's shrink-to-fit width for an absolutely positioned,
          // auto-width box anchored by `left:50%` resolves to roughly half its
          // containing block, not the content's natural width: invisible at
          // 1440px (half is still wider than any caption line) but at 375px
          // half is 187.5px, well under a line's own 85vw allowance, so the
          // block clamped itself and wrapped short sentences to three lines
          // (mobile sweep, mob-film-caption: "Where the world's attention
          // goes." wrapped 1 word per line). max-content sizes the block to
          // its content; the lines' own maxWidth below still caps genuinely
          // long captions.
          width: 'max-content',
          fontFamily: "'IBM Plex Mono', monospace", textAlign: 'center',
          opacity: visible ? 1 : 0,
          transition: fade,
        }}
      >
        {lines.map((line, i) => {
          // The newest sentence (the last line) leads. Keyed by text, not
          // index: a line that survives a caption change keeps its DOM node,
          // so it does not replay its entrance; it changes size and colour over
          // DUR.ui instead.
          const lead = i === lines.length - 1;
          return (
            <div
              key={line}
              className="mg-overture-line"
              style={{
                fontSize: lead ? LEAD_SIZE : EARLIER_SIZE,
                fontWeight: lead ? 500 : 400,
                color: lead ? '#f1f5f9' : '#cbd5e1',
                textShadow: GLOW, textWrap: 'balance', lineHeight: 1.25, whiteSpace: mob ? 'normal' : 'nowrap', maxWidth: mob ? '85vw' : 'none',
                marginBottom: lead ? 0 : 6,
                transition: `font-size ${DUR.ui}ms ease, color ${DUR.ui}ms ease`,
                animation: visible ? `overtureLineIn ${IN_MS}ms ease ${i * 90}ms both` : 'none',
              }}
            >
              {joinNumberUnit(line)}
            </div>
          );
        })}
        {odometer ? (
          <div style={{ marginTop: 12 }}>
            {/* Keyed by its own values, not by the lines: the counter is kept when the
              second sentence arrives, and does not roll again. */}
            <OdometerAnimated key={`${odometer.from}:${odometer.to}`} odometer={odometer} />
          </div>
        ) : data ? (
          <div
            className="mg-overture-line"
            style={{
              fontSize: DATA_SIZE, color: '#cbd5e1', marginTop: 10, textShadow: GLOW,
              animation: visible ? `overtureLineIn ${IN_MS}ms ease ${lines.length * 90}ms both` : 'none',
            }}
          >
            {joinNumberUnit(data)}
          </div>
        ) : null}
        <style>{`
          @keyframes overtureLineIn {
            from { opacity: 0; transform: translateY(8px); }
            to   { opacity: 1; transform: translateY(0); }
          }
          @keyframes overtureLineFade { from { opacity: 0; } to { opacity: 1; } }
          @keyframes overtureShadeIn  { from { opacity: 0; } to { opacity: 1; } }
          .mg-overture-shade { animation: overtureShadeIn ${IN_MS}ms ease backwards; }
          @media (prefers-reduced-motion: reduce) {
            .mg-overture-line { animation-name: overtureLineFade !important; }
          }
        `}</style>
      </div>
    </>
  );
}
