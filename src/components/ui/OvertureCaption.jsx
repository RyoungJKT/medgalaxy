import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import useStore from '../../store';
import { useMinute } from '../../minuteStore';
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

// Layout effects only where there is a DOM; the server render (and the tests'
// static markup) uses the plain effect.
const useIsoLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect;
const canMeasure = (el) => !!el && typeof el.getBoundingClientRect === 'function';

// The style of one sentence line, shared by the drawn lines and the copies of
// lines on their way out. A line wider than the frame (the minute's last
// caption at 1440 px) wraps, balanced, inside 92 percent of the width.
function lineStyle(lead, mob) {
  return {
    fontSize: lead ? LEAD_SIZE : EARLIER_SIZE,
    fontWeight: lead ? 500 : 400,
    color: lead ? '#f1f5f9' : '#cbd5e1',
    textShadow: GLOW, textWrap: 'balance', lineHeight: 1.25, whiteSpace: 'normal', maxWidth: mob ? '85vw' : '92vw',
    marginBottom: lead ? 0 : 6,
  };
}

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

// Whether a change of lines plays as motion (a line that stays slides to its
// new place, a line that goes fades out as a copy at its old one). Only on a
// block that was visible at the previous commit and still is: a caption that
// arrives while the block fades out (the stories space two captions by less
// than the exit fade) or after it has gone is a fresh entrance, its lines
// fade in and no line of the caption before it comes back. Pure.
export function lineChange(prevKey, linesKey, visible, wasVisible) {
  return prevKey !== null && prevKey !== linesKey && !!visible && !!wasVisible;
}

export default function OvertureCaption() {
  const overtureActive = useStore((s) => s.overtureActive ?? false);
  const overtureCaption = useStore((s) => s.overtureCaption ?? null);
  const minuteActive = useMinute((s) => s.active);
  const minuteCaption = useMinute((s) => s.caption);
  // The opening's caption while the opening plays; otherwise the caption of
  // "One minute" while that story plays. Same words, same shade, same sizes.
  const filmOn = overtureActive && !!overtureCaption;
  const caption = filmOn ? overtureCaption : (!overtureActive && minuteActive ? minuteCaption : null);
  const active = !!caption;

  // Hold the last caption briefly after it goes inactive so the exit can
  // play a plain fade instead of an instant unmount (exit is a 200 ms fade,
  // no rise). While active the caption is read straight from the store, so a
  // changed caption is on screen in the same render.
  const lastRef = useRef(null);
  const [, bump] = useState(0);
  const timerRef = useRef(null);
  if (active) lastRef.current = caption;

  useEffect(() => {
    clearTimeout(timerRef.current);
    if (!active && lastRef.current) {
      timerRef.current = setTimeout(() => { lastRef.current = null; bump((n) => n + 1); }, EXIT_MS);
    }
    return () => clearTimeout(timerRef.current);
  }, [active]);

  // While inactive the last caption stays drawn, at opacity 0, until the exit
  // timer clears it, so the fade has something to fade.
  const rendered = active ? caption : lastRef.current;
  const visible = active;
  const mob = isMob();
  const { lines: allLines = [], data, odometer } = rendered || {};
  const lines = allLines.slice(-2);
  const linesKey = lines.join('\n');
  const fade = visible ? 'none' : `opacity ${EXIT_MS}ms ease`;

  // A line change, played as motion rather than a jump. Positions are read
  // once per change of lines (and on a resize), never per frame: a line that
  // stays slides from where it was to where it is now with a transform
  // transition, and a line that leaves is kept as a copy at its old place and
  // fades out over DUR.ui, drifting with the lines that stay.
  const boxRef = useRef(null);
  const lineEls = useRef(new Map());   // text -> the line's slide wrapper
  const prevRef = useRef(new Map());   // text -> { top, bottom, lead } after the last commit
  const prevKeyRef = useRef(null);
  const wasVisibleRef = useRef(false); // the block visible at the previous commit
  const [leaving, setLeaving] = useState([]);
  const leaveTimer = useRef(null);
  const leaveId = useRef(0);

  const record = () => {
    const box = boxRef.current;
    const next = new Map();
    if (canMeasure(box)) {
      const b = box.getBoundingClientRect();
      lines.forEach((text, i) => {
        const el = lineEls.current.get(text);
        if (!canMeasure(el)) return;
        const r = el.getBoundingClientRect();
        next.set(text, { top: r.top, bottom: b.bottom - r.bottom, lead: i === lines.length - 1 });
      });
    }
    prevRef.current = next;
  };

  useIsoLayoutEffect(() => {
    const prevKey = prevKeyRef.current;
    const wasVisible = wasVisibleRef.current;
    prevKeyRef.current = linesKey;
    wasVisibleRef.current = visible;
    if (!lineChange(prevKey, linesKey, visible, wasVisible)) {
      // A fresh entrance: no copy of an earlier line still waiting to fade.
      if (visible && !wasVisible && leaving.length) { clearTimeout(leaveTimer.current); setLeaving([]); }
      record();
      return;
    }
    const prev = prevRef.current;
    let shift = 0;
    lines.forEach((text) => {
      const p = prev.get(text);
      const el = lineEls.current.get(text);
      if (!p || !canMeasure(el)) return;
      const dy = p.top - el.getBoundingClientRect().top;
      if (Math.abs(dy) < 0.5) return;
      shift = -dy;
      el.style.transition = 'none';
      el.style.transform = `translateY(${dy}px)`;
      el.getBoundingClientRect();        // commit the start before the transition
      el.style.transition = `transform ${DUR.ui}ms ease`;
      el.style.transform = '';
    });
    const gone = [];
    prev.forEach((p, text) => {
      if (!lines.includes(text)) gone.push({ id: ++leaveId.current, text, bottom: p.bottom, lead: p.lead, shift });
    });
    record();
    if (gone.length) {
      setLeaving(gone);
      clearTimeout(leaveTimer.current);
      leaveTimer.current = setTimeout(() => setLeaving([]), DUR.ui);
    }
  }, [linesKey, visible]);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.addEventListener) return undefined;
    const onResize = () => record();
    window.addEventListener('resize', onResize);
    return () => { window.removeEventListener('resize', onResize); clearTimeout(leaveTimer.current); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The whole caption gone: no copies of leaving lines either.
  if (!rendered) return null;

  return (
    <>
      {/* The shade: no edge, clear at its top, fading in and out with the caption.
        Its opacity always eases, so a caption that arrives during the exit
        fade brings it back up from where it stands; its first entrance is
        the overtureShadeIn keyframes. */}
      <div
        data-mg-overture-shade=""
        aria-hidden="true"
        className="mg-overture-shade"
        style={{
          position: 'absolute', left: 0, right: 0, bottom: 0, height: '38%',
          zIndex: 45, pointerEvents: 'none',
          background: SHADE,
          opacity: visible ? 1 : 0,
          transition: `opacity ${EXIT_MS}ms ease`,
        }}
      />
      <div
        // Marked so the in-world micro-labels can measure the words and stay
        // clear of them (OvertureMicroLabels).
        data-mg-overture-caption=""
        ref={boxRef}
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
        {/* Copies of the lines on their way out: at their old place (measured
          from the fixed bottom edge), fading over DUR.ui and drifting with the
          lines that stay. Out of the flow, so they move nothing. */}
        {visible && leaving.map((g) => (
          <div
            key={`out-${g.id}`}
            data-mg-overture-leaving=""
            aria-hidden="true"
            style={{ position: 'absolute', left: '50%', bottom: g.bottom, transform: 'translateX(-50%)', width: 'max-content', pointerEvents: 'none' }}
          >
            <div style={{ '--mg-shift': `${g.shift}px`, animation: `overtureLineOut ${DUR.ui}ms ease forwards` }}>
              <div style={{ ...lineStyle(g.lead, mob), marginBottom: 0 }}>{joinNumberUnit(g.text)}</div>
            </div>
          </div>
        ))}
        {lines.map((line, i) => {
          // The newest sentence (the last line) leads. Keyed by text, not
          // index: a line that survives a caption change keeps its DOM node,
          // so it does not replay its entrance; it changes size and colour over
          // DUR.ui instead, and its wrapper slides it from its old place.
          const lead = i === lines.length - 1;
          return (
            <div
              key={line}
              ref={(el) => { if (el) lineEls.current.set(line, el); else lineEls.current.delete(line); }}
            >
              <div
                className="mg-overture-line"
                style={{
                  ...lineStyle(lead, mob),
                  transition: `font-size ${DUR.ui}ms ease, color ${DUR.ui}ms ease`,
                  animation: visible ? `overtureLineIn ${IN_MS}ms ease ${i * 90}ms both` : 'none',
                }}
              >
                {joinNumberUnit(line)}
              </div>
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
              fontSize: DATA_SIZE, lineHeight: 1.3, color: '#cbd5e1', marginTop: 10, textShadow: GLOW,
              textWrap: 'balance', maxWidth: mob ? '85vw' : '92vw', marginLeft: 'auto', marginRight: 'auto',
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
          @keyframes overtureLineOut {
            from { opacity: 1; transform: translateY(0); }
            to   { opacity: 0; transform: translateY(var(--mg-shift, 0px)); }
          }
          @keyframes overtureShadeIn  { from { opacity: 0; } to { opacity: 1; } }
          .mg-overture-shade { animation: overtureShadeIn ${IN_MS}ms ease backwards; }
          @media (prefers-reduced-motion: reduce) {
            .mg-overture-line { animation-name: overtureLineFade !important; }
            [data-mg-overture-caption] > div { transition: none !important; }
            [data-mg-overture-leaving] > div { --mg-shift: 0px !important; }
          }
        `}</style>
      </div>
    </>
  );
}
