import React, { useEffect, useState } from 'react';
import { FLAGS } from '../../utils/urlFlags';
import { sceneRefs } from '../../sceneRefs';
import { TIER } from '../../utils/tiers';

// The frame readout, shown only when the address has ?fps=1. The numbers live
// in plain mutable objects, so the line re-reads them once a second.
export function fpsLine() {
  const f = sceneRefs.frame || { fps: 0, ms: 0, worstMs: 0 };
  const l = sceneRefs.load || { level: 0, capped: false };
  const level = l.level === 0 && l.capped ? 'level 0 (display capped)' : `level ${l.level}`;
  const c = sceneRefs.canvasElement;
  const size = c ? `${c.width} x ${c.height}` : '0 x 0';
  return `${Math.round(f.fps)} fps · ${f.ms.toFixed(1)} ms · worst ${f.worstMs.toFixed(1)} ms · ${level} · ${size} · ${TIER}`;
}

export default function FpsMeter() {
  const [text, setText] = useState(() => (FLAGS.fps ? fpsLine() : ''));
  useEffect(() => {
    if (!FLAGS.fps) return undefined;
    const id = setInterval(() => setText(fpsLine()), 1000);
    return () => clearInterval(id);
  }, []);
  if (!FLAGS.fps) return null;
  return (
    <div
      data-fps-meter
      style={{
        position: 'absolute', top: 96, left: 20, zIndex: 41,
        fontFamily: "'IBM Plex Mono', monospace", fontSize: 11, lineHeight: 1.4,
        color: '#94a3b8', whiteSpace: 'nowrap', pointerEvents: 'none',
        textShadow: '0 0 4px rgba(0,0,0,0.9)',
      }}
    >
      {text}
    </div>
  );
}
