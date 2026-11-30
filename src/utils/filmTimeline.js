// The opening film's clock and the numbers it derives from the data.
// Pure module: plain numbers only. Every time is in seconds on the film
// clock, which starts at the title click.

// The film's hero: the disease it flies to and captions, by its id in the
// data (OvertureSequence.jsx reads it through the id map; "To the edge"
// skips it for its second stop).
export const FILM_HERO_ID = 'sepsis';

export const FILM = {
  B1: 0,
  B2: 5.0,
  B3: 20.0,
  END: 25.0,
  ATTENTION_IN: 0.5,
  ATTENTION_OUT: 4.7,
  DRAIN_END: 6.2,
  DIES_IN: 6.4,
  MORPH0: 6.2,
  MORPH1: 9.4,
  TRAVEL0: 6.8,
  TRAVEL1: 10.6,
  HERO: 11.0,
  IGNITE_END: 12.4,
  EVERY: 14.0,
  GRADE: 1.5,
  PULL0: 20.0,
  PULL1: 23.4,
  UNMORPH0: 21.4,
  UNMORPH1: 22.6,
  EXPLORE_IN: 20.6,
  EXPLORE_OUT: 24.3,
  HINTS: 24.6,
};

// The compressed (skipped) path, relative to the skip.
export const FILM_SKIP = {
  SUPPRESS: 0.35,
  MORPH_END: 1.2,
  HOLD_END: 2.7,
  THESIS_MIN: 2.35,
  RELEASE: FILM.END - FILM.B3,
};

export const REDUCED_DISSOLVE = 0.3;

export function beatAt(t) {
  return t < FILM.B2 ? 1 : t < FILM.B3 ? 2 : 3;
}

export const SECONDS_PER_YEAR = 365.25 * 24 * 3600;

// Seconds between two deaths for a yearly death count.
export function secondsPerDeath(deathsPerYear) {
  if (!(deathsPerYear > 0)) return Infinity;
  return SECONDS_PER_YEAR / deathsPerYear;
}

// "That is one person every N seconds." with N from the data.
export function everyLine(deathsPerYear) {
  if (!(deathsPerYear > 0)) return null;
  const n = Math.round(secondsPerDeath(deathsPerYear));
  if (!(n >= 1)) return null;
  if (n === 1) return 'That is one person every second.';
  return `That is one person every ${n} seconds.`;
}

// One pulse per death, from `from` until (not including) `until`.
export function pulseTimes(deathsPerYear, from = FILM.EVERY, until = FILM.B3) {
  const step = secondsPerDeath(deathsPerYear);
  if (!Number.isFinite(step) || step < 0.5) return [];
  const out = [];
  for (let k = 0; ; k++) {
    const t = from + k * step;
    if (!(t < until)) break;
    out.push(t);
  }
  return out;
}

export const PULSE = { rise: 0.18, fall: 1.1 };

function smooth01(x) {
  const c = x < 0 ? 0 : x > 1 ? 1 : x;
  return c * c * (3 - 2 * c);
}

// Pulse envelope at time t for the latest pulse time at or before t.
export function pulseAt(t, times) {
  if (!times || times.length === 0 || t < times[0]) return 0;
  let p = times[0];
  for (let i = 1; i < times.length && times[i] <= t; i++) p = times[i];
  const x = t - p;
  if (x < PULSE.rise) return smooth01(x / PULSE.rise);
  const y = x - PULSE.rise;
  if (y < PULSE.fall) return 1 - smooth01(y / PULSE.fall);
  return 0;
}
