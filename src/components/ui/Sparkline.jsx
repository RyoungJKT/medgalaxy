import React from 'react';

// Draws in a w by h box and scales to the width of its container.
export default function Sparkline({ data, color, w = 320, h = 72, yearStart = 2015, yearEnd = 2024 }) {
  if (!data || !data.length) return null;

  const mx = Math.max(...data);
  const mn = Math.min(...data);
  const rng = mx - mn || 1;
  // Room under the line for the year labels.
  const base = h - 16;

  const pts = data
    .map((v, i) => `${(i / (data.length - 1)) * w},${base - ((v - mn) / rng) * (base - 4)}`)
    .join(' ');

  const gid = 'sp' + color.replace('#', '');

  return (
    <svg viewBox={`0 0 ${w} ${h}`} width="100%" className="block" role="img" aria-label={`Research papers published each year, ${yearStart} to ${yearEnd}`}>
      <defs>
        <linearGradient id={gid} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.3" />
          <stop offset="100%" stopColor={color} stopOpacity="0.02" />
        </linearGradient>
      </defs>
      <polygon points={`0,${base} ${pts} ${w},${base}`} fill={`url(#${gid})`} />
      <polyline points={pts} fill="none" stroke={color} strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
      <text x="0" y={h - 2} fill="#64748b" fontSize="11" fontFamily="IBM Plex Mono">
        {yearStart}
      </text>
      <text x={w} y={h - 2} fill="#64748b" fontSize="11" fontFamily="IBM Plex Mono" textAnchor="end">
        {yearEnd}
      </text>
    </svg>
  );
}
