import { describe, it, expect } from 'vitest';
import diseases from '../data/diseases.json';
import {
  FILM, FILM_SKIP, REDUCED_DISSOLVE, beatAt, SECONDS_PER_YEAR,
  secondsPerDeath, everyLine, pulseTimes, PULSE, pulseAt,
} from '../src/utils/filmTimeline';

const sepsis = diseases.find((d) => d.id === 'sepsis');

describe('film clock', () => {
  it('the beats tile 0 to END and the film is at most 25 s', () => {
    expect(FILM.B1).toBe(0);
    expect(FILM.B1).toBeLessThan(FILM.B2);
    expect(FILM.B2).toBeLessThan(FILM.B3);
    expect(FILM.B3).toBeLessThan(FILM.END);
    expect(FILM.END).toBeLessThanOrEqual(25);
    expect(beatAt(0)).toBe(1);
    expect(beatAt(FILM.B2 - 1e-6)).toBe(1);
    expect(beatAt(FILM.B2)).toBe(2);
    expect(beatAt(FILM.B3 - 1e-6)).toBe(2);
    expect(beatAt(FILM.B3)).toBe(3);
    expect(beatAt(FILM.END)).toBe(3);
  });

  it('the camera is still before the ignition lands', () => {
    expect(FILM.TRAVEL1).toBeLessThan(FILM.HERO);
  });

  it('the hero line has its minimum time before the every line', () => {
    expect(FILM.HERO + FILM_SKIP.THESIS_MIN).toBeLessThan(FILM.EVERY);
  });

  it('the pull back ends before the film does', () => {
    expect(FILM.PULL1).toBeLessThan(FILM.END);
  });

  it('skip release is the length of beat 3; reduced dissolve is 300 ms', () => {
    const end = FILM.END;
    const b3 = FILM.B3;
    const lastBeat = end - b3;
    expect(FILM_SKIP.RELEASE).toBeGreaterThan(0);
    expect(FILM_SKIP.RELEASE).toBeCloseTo(lastBeat, 12);
    expect(FILM_SKIP.RELEASE).toBeLessThanOrEqual(5.0);
    expect(REDUCED_DISSOLVE).toBe(0.3);
  });
});

describe('deaths per second from the data', () => {
  it('secondsPerDeath and everyLine for Sepsis follow the data', () => {
    const expected = (365.25 * 24 * 3600) / sepsis.mortality;
    expect(secondsPerDeath(sepsis.mortality)).toBeCloseTo(expected, 9);
    const line = everyLine(sepsis.mortality);
    expect(line).toMatch(/^That is one person every \d+ seconds\.$/);
    expect(line).toBe(`That is one person every ${Math.round(expected)} seconds.`);
  });

  it('one death a second reads "every second."', () => {
    expect(everyLine(SECONDS_PER_YEAR)).toBe('That is one person every second.');
  });

  it('no deaths gives no line and an endless interval', () => {
    expect(everyLine(0)).toBeNull();
    expect(everyLine(-5)).toBeNull();
    expect(secondsPerDeath(0)).toBe(Infinity);
    expect(everyLine(SECONDS_PER_YEAR * 10)).toBeNull(); // n rounds to 0
  });
});

describe('pulses', () => {
  const step = secondsPerDeath(sepsis.mortality);
  const times = pulseTimes(sepsis.mortality);

  it('Sepsis pulses start at EVERY, one per death, all inside beat 2', () => {
    expect(times[0]).toBe(FILM.EVERY);
    for (let i = 1; i < times.length; i++) expect(times[i] - times[i - 1]).toBeCloseTo(step, 9);
    for (const t of times) expect(t).toBeLessThan(FILM.B3);
    expect(times.length).toBe(Math.ceil((FILM.B3 - FILM.EVERY) / step));
  });

  it('no pulses when the interval is endless or under 0.5 s', () => {
    expect(pulseTimes(0)).toEqual([]);
    expect(pulseTimes(SECONDS_PER_YEAR * 3)).toEqual([]);
  });

  it('pulseAt: 0 before, 1 at rise, 0 after rise + fall, never above 1', () => {
    expect(pulseAt(times[0] - 0.01, times)).toBe(0);
    expect(pulseAt(0, times)).toBe(0);
    for (const p of times) {
      expect(pulseAt(p + PULSE.rise, times)).toBeCloseTo(1, 9);
      expect(pulseAt(p + PULSE.rise + PULSE.fall, times)).toBe(0);
    }
    expect(pulseAt(5, [])).toBe(0);
    let max = 0;
    for (let t = 0; t <= FILM.END; t += 0.001) {
      const v = pulseAt(t, times);
      expect(v).toBeGreaterThanOrEqual(0);
      max = Math.max(max, v);
    }
    expect(max).toBeLessThanOrEqual(1);
  });
});
