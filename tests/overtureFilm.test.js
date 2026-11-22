// The opening film's pure half: the cue table, the grade channels as a
// function of film time, and the rule that decides what a skip does. The
// expectations are computed from the data and the film constants, never typed
// in, so a weekly data refresh cannot break them.
import { describe, it, expect } from 'vitest';
import diseases from '../data/diseases.json';
import { FILM, FILM_SKIP, everyLine, pulseTimes } from '../src/utils/filmTimeline';
import {
  filmCaptions, filmCues, filmFx, reducedFx, skipChoice, dueCues, dipAt,
} from '../src/components/OvertureSequence';

const sepsis = diseases.find((d) => d.id === 'sepsis');
const CAP = filmCaptions(diseases.length, sepsis);
const cues = filmCues(CAP);
const captionCues = cues.filter((c) => c.id === 'caption');

describe('the normal film: cue table', () => {
  it('is in time order, starts with beat 1 at 0 and ends with finish at END', () => {
    for (let i = 1; i < cues.length; i++) expect(cues[i].t).toBeGreaterThanOrEqual(cues[i - 1].t);
    expect(cues[0].t).toBe(0);
    expect(cues[0].id).toBe('beat1');
    const last = cues[cues.length - 1];
    expect(last.id).toBe('finish');
    expect(last.t).toBe(FILM.END);
  });

  it('holds exactly the caption states attention, none, dies, hero, every, explore, none', () => {
    expect(captionCues.map((c) => c.cap)).toEqual(['attention', null, 'dies', 'hero', 'every', 'explore', null]);
    expect(captionCues.map((c) => c.t)).toEqual([
      FILM.ATTENTION_IN, FILM.ATTENTION_OUT, FILM.DIES_IN, FILM.HERO, FILM.EVERY, FILM.EXPLORE_IN, FILM.EXPLORE_OUT,
    ]);
  });

  it('never has more than two sentence lines in one caption', () => {
    for (const c of captionCues) if (c.caption) expect(c.caption.lines.length).toBeLessThanOrEqual(2);
  });

  it('the hero state is two lines with the counter, the hero line marked', () => {
    const h = captionCues.find((c) => c.cap === 'hero').caption;
    expect(h.lines.length).toBe(2);
    expect(h.lines[0]).toBe('But this is who actually dies.');
    expect(h.lines[h.heroLine]).toMatch(new RegExp(`^${sepsis.label} kills .+ people a year\\.$`));
    expect(h.odometer).toEqual({ from: sepsis.papers, fromUnit: 'papers', to: sepsis.mortality, toUnit: 'deaths every year' });
  });

  it('at EVERY the first line of the hero state is gone and the counter stays', () => {
    const h = captionCues.find((c) => c.cap === 'hero').caption;
    const e = captionCues.find((c) => c.cap === 'every').caption;
    expect(e.lines.length).toBe(2);
    expect(e.lines).not.toContain(h.lines[0]);
    expect(e.lines[0]).toBe(h.lines[h.heroLine]);
    expect(e.lines[1]).toBe(everyLine(sepsis.mortality));
    expect(e.heroLine).toBe(0);
    expect(e.odometer).toEqual(h.odometer);
  });

  it('keeps the three sound calls on their cues', () => {
    expect(cues.find((c) => c.cap === 'hero').sound).toBe('ignition');
    expect(cues.find((c) => c.id === 'beat3').sound).toBe('release');
    expect(cues.find((c) => c.id === 'beat3').t).toBe(FILM.B3);
  });

  it('a hero with no deaths has no every state and no pulses', () => {
    const zero = { ...sepsis, mortality: 0 };
    const zc = filmCues(filmCaptions(diseases.length, zero));
    expect(zc.filter((c) => c.id === 'caption').map((c) => c.cap)).toEqual(['attention', null, 'dies', 'hero', 'explore', null]);
    expect(pulseTimes(0)).toEqual([]);
    const o = {};
    for (let t = FILM.EVERY; t < FILM.END; t += 0.05) {
      filmFx(t, o, pulseTimes(0));
      expect(o.pulse).toBe(0);
    }
  });
});

describe('the normal film: grade channels', () => {
  const pulses = pulseTimes(sepsis.mortality);
  const at = (t) => { const o = {}; filmFx(t, o, pulses); return o; };

  it('ignite is 0 before HERO and 1 at IGNITE_END', () => {
    for (let t = 0; t < FILM.HERO; t += 0.01) expect(at(t).ignite).toBe(0);
    expect(at(FILM.IGNITE_END).ignite).toBe(1);
  });

  it('morph is 0 before MORPH0, 1 from MORPH1 to UNMORPH0 and null at END', () => {
    for (let t = 0; t < FILM.MORPH0; t += 0.01) expect(at(t).morph).toBe(0);
    for (let t = FILM.MORPH1; t <= FILM.UNMORPH0; t += 0.01) expect(at(t).morph).toBe(1);
    expect(at(FILM.END).morph).toBe(null);
  });

  it('desat is 1 at 0, 0 at 1.0, 1 at DRAIN_END and 0 at B3 + GRADE', () => {
    expect(at(0).desat).toBe(1);
    expect(at(1.0).desat).toBe(0);
    expect(at(FILM.DRAIN_END).desat).toBe(1);
    expect(at(FILM.B3 + FILM.GRADE).desat).toBe(0);
  });

  it('the pulse is 0 outside the hold and follows the pulse times inside it', () => {
    for (let t = 0; t < FILM.EVERY; t += 0.01) expect(at(t).pulse).toBe(0);
    expect(pulses.length).toBeGreaterThan(0);
    for (const p of pulses) if (p + 0.18 < FILM.B3) expect(at(p + 0.18).pulse).toBeCloseTo(1, 6);
    expect(at(FILM.B3 + FILM.GRADE).pulse).toBe(0);
    expect(at(FILM.END).pulse).toBe(0);
  });

  it('reduced motion: the same channel times as 300 ms steps, pulse kept', () => {
    const r = (t) => { const o = {}; reducedFx(t, o, pulses); return o; };
    expect(r(0).desat).toBe(1);
    expect(r(0.3).desat).toBe(0);
    for (let t = 0; t < FILM.HERO; t += 0.01) expect(r(t).ignite).toBe(0);
    expect(r(FILM.HERO + 0.3).ignite).toBeCloseTo(1, 9);
    expect(r(FILM.MORPH0 + 0.3).morph).toBeCloseTo(1, 9);
    expect(r(FILM.END).morph).toBe(null);
    for (const p of pulses) if (p + 0.18 < FILM.B3) expect(r(p + 0.18).pulse).toBeCloseTo(1, 6);
  });

  it('reduced motion: the dip is opaque at its centre and clear 150 ms either side', () => {
    const c = [FILM.HERO, FILM.B3];
    for (const x of c) {
      expect(dipAt(x, c)).toBe(1);
      expect(dipAt(x - 0.15, c)).toBeCloseTo(0, 9);
      expect(dipAt(x + 0.15, c)).toBeCloseTo(0, 9);
      expect(dipAt(x - 0.075, c)).toBeGreaterThan(0);
    }
    expect(dipAt(3, c)).toBe(0);
  });
});

describe('the skip rule', () => {
  it('finishes at B3 and after', () => {
    expect(skipChoice(FILM.B3, 'normal')).toBe('finish');
    expect(skipChoice(FILM.B3 + 3, 'normal')).toBe('finish');
  });
  it('releases once the Sepsis line has been up THESIS_MIN', () => {
    expect(skipChoice(FILM.HERO + FILM_SKIP.THESIS_MIN, 'normal')).toBe('release');
    expect(skipChoice(FILM.B3 - 0.01, 'normal')).toBe('release');
    expect(skipChoice(FILM.HERO + FILM_SKIP.THESIS_MIN - 0.01, 'normal')).toBe('compressed-seat');
  });
  it('compresses to the wide seat before TRAVEL0 and to the Sepsis seat from it', () => {
    expect(skipChoice(0.7, 'normal')).toBe('compressed-wide');
    expect(skipChoice(FILM.TRAVEL0 - 0.01, 'normal')).toBe('compressed-wide');
    expect(skipChoice(FILM.TRAVEL0, 'normal')).toBe('compressed-seat');
    expect(skipChoice(FILM.HERO, 'normal')).toBe('compressed-seat');
  });
  it('the reduced film follows the same rule', () => {
    expect(skipChoice(2, 'reduced')).toBe('compressed-wide');
    expect(skipChoice(FILM.TRAVEL0, 'reduced')).toBe('compressed-seat');
    expect(skipChoice(FILM.HERO + FILM_SKIP.THESIS_MIN, 'reduced')).toBe('release');
    expect(skipChoice(FILM.B3, 'reduced')).toBe('finish');
  });
  it('a second skip inside the compressed thesis hold is ignored, after it finishes', () => {
    expect(skipChoice(0.1, 'compressed')).toBe('ignore');
    expect(skipChoice(FILM_SKIP.HOLD_END - 0.01, 'compressed')).toBe('ignore');
    expect(skipChoice(FILM_SKIP.HOLD_END, 'compressed')).toBe('finish');
  });
});

describe('a clock that jumps', () => {
  it('from 3.0 to 26.0 fires each remaining cue once, in order', () => {
    const fired = new Set();
    const first = dueCues(cues, fired, 3.0);
    first.forEach((i) => fired.add(i));
    expect(first.map((i) => cues[i].t).every((t) => t <= 3.0)).toBe(true);
    const rest = dueCues(cues, fired, 26.0);
    rest.forEach((i) => fired.add(i));
    const expected = cues.map((c, i) => i).filter((i) => cues[i].t > 3.0);
    expect(rest).toEqual(expected);
    for (let k = 1; k < rest.length; k++) expect(cues[rest[k]].t).toBeGreaterThanOrEqual(cues[rest[k - 1]].t);
    expect(cues[rest[rest.length - 1]].id).toBe('finish');
    expect(dueCues(cues, fired, 26.0)).toEqual([]);
    expect(fired.size).toBe(cues.length);
  });
});
