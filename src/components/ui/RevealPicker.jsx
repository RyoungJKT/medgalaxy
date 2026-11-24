import React from 'react';
import useStore from '../../store';
import { isMob } from '../../utils/helpers';
import { FLAGS } from '../../utils/urlFlags';
import { REVEALS, REVEAL_KEYS, revealMs } from '../../utils/revealStyles';
import { SANS, MONO } from '../../utils/type';

// The reveal picker: shown only when the address carries ?reveal, for
// comparing the candidate ways a story reveals a disease
// (src/utils/revealStyles.js). Pick one, then start a story from the row at
// the bottom of the page. It stays up through a story, so the next stop can
// be watched in another style.
const seconds = (ms) => (ms / 1000).toFixed(1);

export default function RevealPicker() {
  const revealStyle = useStore((s) => s.revealStyle);
  const setRevealStyle = useStore((s) => s.setRevealStyle);
  const overtureActive = useStore((s) => s.overtureActive);
  if (!FLAGS.revealPick || isMob() || overtureActive) return null;

  return (
    <div
      data-reveal-picker=""
      role="group"
      aria-label="Story reveal to compare"
      style={{
        position: 'fixed', left: 16, top: 116, zIndex: 60, pointerEvents: 'auto',
        width: 232, padding: '12px 12px 10px', borderRadius: 10,
        background: 'rgba(10,16,30,0.94)', border: '1px solid rgba(255,255,255,0.10)',
        fontFamily: SANS, fontSize: 13, lineHeight: 1.4, color: '#cbd5e1',
      }}
    >
      <div style={{ fontSize: 14, fontWeight: 600, color: '#e2e8f0', marginBottom: 2 }}>Story reveal</div>
      <div style={{ color: '#94a3b8', marginBottom: 8 }}>Pick one, then start a story below.</div>
      {REVEAL_KEYS.map((key) => {
        const r = REVEALS[key];
        const on = key === revealStyle;
        return (
          <button
            key={key}
            type="button"
            aria-pressed={on}
            onClick={() => setRevealStyle(key)}
            style={{
              display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 8,
              width: '100%', margin: '0 0 4px', padding: '7px 10px', borderRadius: 7, cursor: 'pointer',
              border: `1px solid ${on ? 'rgba(226,232,240,0.55)' : 'rgba(255,255,255,0.10)'}`,
              background: on ? 'rgba(226,232,240,0.12)' : 'rgba(255,255,255,0.03)',
              color: on ? '#e2e8f0' : '#cbd5e1', fontFamily: 'inherit', fontSize: 13, fontWeight: on ? 600 : 400, textAlign: 'left',
            }}
          >
            <span>{r.n === 0 ? `Now: ${r.name}` : `${r.n}. ${r.name}`}</span>
            <span style={{ fontFamily: MONO, fontSize: 12, fontWeight: 400, color: '#94a3b8', whiteSpace: 'nowrap' }}>{seconds(revealMs(key))} s</span>
          </button>
        );
      })}
      <div style={{ color: '#94a3b8', marginTop: 6, fontSize: 12 }}>Seconds from the click to the name.</div>
    </div>
  );
}
