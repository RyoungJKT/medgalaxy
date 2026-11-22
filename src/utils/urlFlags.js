// Page flags read from the address, for measurement and for pinning quality.
//   ?fps=1     show the frame-rate readout (read by a later stage)
//   ?level=N   pin the load level to N (exactly 0, 1 or 2); the governor is
//              then not sampled, so a run measures one fixed level
//   ?film=1    parsed here, used by a later stage
// A flag is on only when its value is exactly 1. Anything else for `level`
// (empty, 9, 1.5, 01) reads as null: not pinned.
const LEVELS = { 0: 0, 1: 1, 2: 2 };

export function readFlags(search) {
  const p = new URLSearchParams(search || '');
  const raw = p.get('level');
  return {
    fps: p.get('fps') === '1',
    level: raw !== null && Object.prototype.hasOwnProperty.call(LEVELS, raw) ? LEVELS[raw] : null,
    film: p.get('film') === '1',
  };
}

// The flags of the current page; all off outside a browser.
export const FLAGS = readFlags(
  typeof window !== 'undefined' && window.location ? window.location.search : ''
);
