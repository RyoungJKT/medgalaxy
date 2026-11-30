// Page flags read from the address, for measurement and for pinning quality.
//   ?fps=1     show the frame-rate readout (read by a later stage)
//   ?level=N   pin the load level to N (exactly 0, 1 or 2); the governor is
//              then not sampled, so a run measures one fixed level
//   ?film=1    play the opening even when the test harness's home switch is
//              set (src/utils/filmSeen.js); every visitor's load plays it
//   ?hold=1    harness only: the fly-in does not start by itself once the
//              scene is ready; it waits for a click or a tool
//   ?light=1   light the spheres from the galaxy's centre (exactly 1); without
//              it they keep the fixed key light, which is the default
//   ?links=1   draw every link at a faint standing alpha at rest (exactly 1)
//   ?dofres=X  depth-of-field buffer scale, a number from 0.25 to 1
//   ?opening=film  the 25 second film plays after the title page in place of
//              the opening story (src/utils/opening.js); any other value
//              reads as null
// A flag is on only when its value is exactly 1. Anything else for `level`
// (empty, 9, 1.5, 01) reads as null: not pinned.
const LEVELS = { 0: 0, 1: 1, 2: 2 };

function readDofres(raw) {
  if (raw === null || raw.trim() === '') return null;
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0.25 && n <= 1 ? n : null;
}

export function readFlags(search) {
  const p = new URLSearchParams(search || '');
  const raw = p.get('level');
  return {
    fps: p.get('fps') === '1',
    level: raw !== null && Object.prototype.hasOwnProperty.call(LEVELS, raw) ? LEVELS[raw] : null,
    film: p.get('film') === '1',
    light: p.get('light') === '1' ? 1 : null,
    links: p.get('links') === '1' ? 1 : null,
    dofres: readDofres(p.get('dofres')),
    hold: p.get('hold') === '1',
    opening: p.get('opening') === 'film' ? 'film' : null,
  };
}

// The flags of the current page; all off outside a browser.
export const FLAGS = readFlags(
  typeof window !== 'undefined' && window.location ? window.location.search : ''
);
