// The opening film's pure half: the cue table, the grade channels as a
// function of film time, and the rule that decides what a skip does. The
// expectations are computed from the data and the film constants, never typed
// in, so a weekly data refresh cannot break them.
import { describe, it, expect, afterEach, afterAll } from 'vitest';
import diseases from '../data/diseases.json';
import { FILM, FILM_SKIP, everyLine, pulseTimes } from '../src/utils/filmTimeline';
import {
  filmCaptions, filmCues, filmFx, reducedFx, skipChoice, dueCues, dipAt,
  compressedCues, compressedPreFired, beginOverture, finishCamera, frameCamera,
  validSeat, pickSeat, buildNormal, SEAT, seatPos, shapeChanged, cancelAfterFrame, glideCentre,
} from '../src/components/OvertureSequence';
import { sceneRefs } from '../src/sceneRefs';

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

// A store stand-in that records what the cues call.
function fakeStore() {
  const calls = [];
  const rec = (name) => (...a) => calls.push([name, ...a]);
  return {
    calls,
    setOvertureBeat: rec('beat'), setOvertureCaption: rec('caption'), setUiRevealed: rec('ui'),
    finishOverture: rec('finish'), startOverture: rec('start'),
  };
}

describe('sound calls (the engine is called, not just named)', () => {
  const played = [];
  const g = globalThis;
  const hadWindow = 'window' in g;
  const prev = g.window;
  g.window = g.window || {};
  g.window.__mgAudio = { play: (name) => played.push(name) };
  afterEach(() => { played.length = 0; });

  it("the fly-in's first frame calls 'assembly'", () => {
    const st = fakeStore();
    beginOverture(st);
    expect(st.calls[0][0]).toBe('start');
    expect(played).toEqual(['assembly']);
  });
  it("the hero cue calls 'ignition' and beat 3 calls 'release'", () => {
    cues.find((c) => c.cap === 'hero').run(fakeStore());
    cues.find((c) => c.id === 'beat3').run(fakeStore());
    expect(played).toEqual(['ignition', 'release']);
  });
  it("a skip after the hero cue does not call 'ignition' again (F4)", () => {
    const cc = compressedCues(CAP);
    const pre = new Set(compressedPreFired(cc, true));
    expect(pre.size).toBe(1);
    for (const i of dueCues(cc, pre, FILM_SKIP.HOLD_END - 0.01)) cc[i].run(fakeStore());
    expect(played).toEqual([]);
    // Before the hero cue, the compressed film fires it once.
    const none = new Set(compressedPreFired(cc, false));
    const st = fakeStore();
    for (const i of dueCues(cc, none, FILM_SKIP.HOLD_END - 0.01)) cc[i].run(st);
    expect(played).toEqual(['ignition']);
    expect(st.calls.filter((c) => c[0] === 'caption').length).toBe(1);
  });
  afterAll(() => { if (hadWindow) g.window = prev; else delete g.window; });
});

describe('the end state', () => {
  const ctx = { camDist: 1120 };
  const tl = buildNormal(CAP, sepsis, ctx, seatPos(1120, SEAT.attention0), false);
  const rest = seatPos(1120, SEAT.rest);

  it('a clock that jumps past END: pulse 0, the finish clears pulse and dip, the rest seat about the origin', () => {
    const o = {};
    filmFx(26, o, pulseTimes(sepsis.mortality));
    expect(o.pulse).toBe(0);
    expect(o.ignite).toBe(0);
    expect(o.desat).toBe(0);
    expect(o.morph).toBe(null);
    sceneRefs.fx.pulse = 0.7;
    sceneRefs.filmDip.a = 0.4;
    cues.find((c) => c.id === 'finish').run(fakeStore());
    expect(sceneRefs.fx.pulse).toBe(0);
    expect(sceneRefs.filmDip.a).toBe(0);
    expect(frameCamera(26, 3.0, FILM.PULL1, FILM.END, false)).toBe('rest');
    const p = tl.pose(FILM.PULL1, { pos: [0, 0, 0], target: [0, 0, 0] });
    expect(p.pos).toEqual(rest);
    expect(p.target).toEqual([0, 0, 0]);
  });

  it('frame camera: curve before the end, turned on the crossing frame, nothing after', () => {
    expect(frameCamera(FILM.PULL1 - 0.01, FILM.PULL1 - 0.03, FILM.PULL1, FILM.END, false)).toBe('curve');
    expect(frameCamera(FILM.PULL1 + 0.01, FILM.PULL1 - 0.01, FILM.PULL1, FILM.END, false)).toBe('turned');
    expect(frameCamera(FILM.PULL1 + 0.01, FILM.PULL1 - 0.01, FILM.PULL1, FILM.END, true)).toBe('rest');
    expect(frameCamera(FILM.PULL1 + 0.5, FILM.PULL1 + 0.48, FILM.PULL1, FILM.END, false)).toBe('none');
  });

  it('a finishing skip after a clock that jumped over the pull-back lands on the rest seat (F3)', () => {
    const base = { pullT1: FILM.PULL1, reduced: false, lastDipPlaced: true };
    expect(finishCamera({ ...base, tNow: 25.8, prevT: 15, cancelled: false })).toEqual({ pose: 'rest', tail: false });
    expect(finishCamera({ ...base, tNow: 25.8, prevT: 15, cancelled: true })).toEqual({ pose: 'rest', tail: false });
    expect(finishCamera({ ...base, tNow: 23.9, prevT: 15, cancelled: false })).toEqual({ pose: 'rest', tail: true });
    // During the pull-back: the tail carries on, unless a hand is on the controls (F1).
    expect(finishCamera({ ...base, tNow: 21, prevT: 20.98, cancelled: false })).toEqual({ pose: 'curve', tail: true });
    expect(finishCamera({ ...base, tNow: 21, prevT: 20.98, cancelled: true })).toEqual({ pose: null, tail: false });
    // Already past the end: only the handover carries on.
    expect(finishCamera({ ...base, tNow: 23.9, prevT: 23.88, cancelled: false })).toEqual({ pose: null, tail: true });
    expect(finishCamera({ ...base, tNow: 24.9, prevT: 24.88, cancelled: false })).toEqual({ pose: null, tail: false });
    // Reduced: the rest seat when the last dip has not placed it yet.
    expect(finishCamera({ ...base, reduced: true, lastDipPlaced: false, tNow: 20.2, prevT: 15, cancelled: false })).toEqual({ pose: 'rest', tail: false });
    expect(finishCamera({ ...base, reduced: true, lastDipPlaced: true, tNow: 21, prevT: 20.98, cancelled: false })).toEqual({ pose: null, tail: false });
  });
});

describe('the seat fallback', () => {
  const good = { pos: [1, 2, 3], target: [4, 5, 6], dist: 300, blockers: [] };
  const wide = { pos: [0, 0, 1600], target: [0, 0, 0], dist: 1600, blockers: [], fallback: true };
  it('keeps a clear, finite seat', () => {
    expect(validSeat(good)).toBe(true);
    expect(pickSeat(good, wide)).toBe(good);
  });
  it('falls back for a blocked seat, a non-finite number or no seat', () => {
    expect(pickSeat({ ...good, blockers: [7] }, wide)).toBe(wide);
    expect(pickSeat({ ...good, pos: [1, NaN, 3] }, wide)).toBe(wide);
    expect(pickSeat({ ...good, target: [Infinity, 0, 0] }, wide)).toBe(wide);
    expect(pickSeat({ ...good, dist: NaN }, wide)).toBe(wide);
    expect(pickSeat(null, wide)).toBe(wide);
    expect(pickSeat({ ...good, backClearance: NaN }, wide)).toBe(wide);
    expect(pickSeat({ ...good, backClearance: 75 }, wide).fallback).toBeUndefined();
  });
  it('is rebuilt for a new frame shape: portrait flipped or aspect off by more than 5 percent', () => {
    const land = { portrait: false, aspect: 1440 / 900 };
    expect(shapeChanged(land, { portrait: false, aspect: 1.6 * 1.04 })).toBe(false);
    expect(shapeChanged(land, { portrait: false, aspect: 1.6 * 1.06 })).toBe(true);
    expect(shapeChanged(land, { portrait: false, aspect: 600 / 900 })).toBe(true);
    expect(shapeChanged(land, { portrait: true, aspect: 1.6 })).toBe(true);
  });
});

describe('a hand on the controls counts only when it has the camera (R2-1)', () => {
  it('click at 8, drag inside the compressed hold, key during the compressed pull-back: the pull-back carries on', () => {
    const S = FILM_SKIP;
    const pullT0 = S.HOLD_END, pullT1 = S.HOLD_END + (FILM.PULL1 - FILM.PULL0);
    let cancelled = false;
    // Click at 8: OrbitControls' onStart cancels, the skip compresses (the
    // compressed build clears it) and the film writes its curve.
    cancelled = true;
    expect(skipChoice(8, 'normal')).toBe('compressed-seat');
    cancelled = false;
    // A drag inside the hold: the skip is ignored and onStart cancels again.
    cancelled = true;
    expect(skipChoice(1.0, 'compressed')).toBe('ignore');
    // That frame (and every frame of the hold and the pull-back) the film
    // writes its pose, so the hand never had the camera.
    cancelled = cancelAfterFrame(cancelled, true);
    expect(cancelled).toBe(false);
    // A key during the compressed pull-back finishes the film.
    const tKey = pullT0 + 1.0;
    expect(skipChoice(tKey, 'compressed')).toBe('finish');
    expect(finishCamera({ tNow: tKey, prevT: tKey - 0.016, pullT1, cancelled, reduced: false, lastDipPlaced: true }))
      .toEqual({ pose: 'curve', tail: true });
  });
  it('a drag that itself skips is still fresh on its own frame', () => {
    // No pose has been written since the drag arrived.
    const cancelled = true;
    expect(finishCamera({ tNow: 21, prevT: 20.98, pullT1: FILM.PULL1, cancelled, reduced: false, lastDipPlaced: true }))
      .toEqual({ pose: null, tail: false });
    expect(cancelAfterFrame(true, false)).toBe(true);
  });
});

describe('the orbit centre after a hand takes the camera mid-pull (R2-4)', () => {
  const ctx = { camDist: 1120 };
  const tl = buildNormal(CAP, sepsis, ctx, seatPos(1120, SEAT.attention0), false);
  // A hand-made pull-back stands in for the seat search (no store here).
  tl.seat = { pos: [100, 50, -250], target: [130, -90, -510], dist: 290, path: null };
  const out = [0, 0, 0];
  it('follows the pull-back\'s own centre, moving toward the origin', () => {
    const c0 = [...glideCentre(tl, FILM.PULL0, out)];
    expect(c0).toEqual(tl.seat.target);
    let prev = Math.hypot(...c0);
    for (let t = FILM.PULL0 + 0.1; t < FILM.PULL1; t += 0.1) {
      const r = Math.hypot(...glideCentre(tl, t, out));
      expect(r).toBeLessThanOrEqual(prev + 1e-9);
      prev = r;
    }
  });
  it('ends exactly on the origin when the pull-back would have ended', () => {
    expect(glideCentre(tl, FILM.PULL1, out)).toEqual([0, 0, 0]);
    expect(glideCentre(tl, FILM.PULL1 + 2, out)).toEqual([0, 0, 0]);
  });
});
