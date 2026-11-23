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
  skipGesture, SKIP_WHEEL_GAP, SKIP_TOUCH_PAIR, SKIP_DOUBLE, cueClock, beat1Tangent, REDUCED_DIP,
  filmClockAt, lateBy, CUE_DT_MAX, filmLabelsOff,
} from '../src/components/OvertureSequence';
import { handStartsAt, handMoved } from '../src/components/CameraRig';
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

describe('the hero named beside its sphere (plan 6)', () => {
  const idMap = Object.fromEntries(diseases.map((d, i) => [d.id, i]));
  const store = () => ({ ...fakeStore(), idMap });
  afterEach(() => { sceneRefs.storyLabels = null; });

  const run = (list, upTo) => { const st = store(); for (const i of dueCues(list, new Set(), upTo)) list[i].run(st); };

  it('names nothing before the hero cue', () => {
    run(cues, FILM.HERO - 0.01);
    expect(sceneRefs.storyLabels).toBeNull();
  });

  it('names the hero, alone, from the hero cue to beat 3', () => {
    run(cues, FILM.HERO);
    expect(sceneRefs.storyLabels).toEqual({ subject: idMap.sepsis, pinned: [], cap: 0, capPhone: 0 });
    const held = sceneRefs.storyLabels;
    run(cues, FILM.B3 - 0.01);
    expect(sceneRefs.storyLabels).toBe(held);
    run(cues, FILM.B3);
    expect(sceneRefs.storyLabels).toBeNull();
  });

  it('the compressed (skipped) film names the hero too, and clears at its beat 3 and finish', () => {
    const cc = compressedCues(CAP);
    run(cc, FILM_SKIP.SUPPRESS);
    expect(sceneRefs.storyLabels.subject).toBe(idMap.sepsis);
    run(cc, FILM_SKIP.HOLD_END);
    expect(sceneRefs.storyLabels).toBeNull();
    run(cc, FILM_SKIP.SUPPRESS);
    run(cc, FILM_SKIP.HOLD_END + FILM_SKIP.RELEASE);
    expect(sceneRefs.storyLabels).toBeNull();
  });

  it('the finish clears it, and never clears names another story set', () => {
    run(cues, FILM.HERO);
    cues.find((c) => c.id === 'finish').run(store());
    expect(sceneRefs.storyLabels).toBeNull();
    const other = { subject: 3, pinned: [], cap: 4, capPhone: 2 };
    sceneRefs.storyLabels = other;
    filmLabelsOff();
    cues.find((c) => c.id === 'beat3').run(store());
    expect(sceneRefs.storyLabels).toBe(other);
  });

  it('the reduced film carries the same hero cue', () => {
    const red = buildNormal(CAP, sepsis, { camDist: 1120 }, seatPos(1120, SEAT.attention0), true);
    run(red.cues, FILM.HERO);
    expect(sceneRefs.storyLabels.subject).toBe(idMap.sepsis);
  });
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

describe('one gesture is one skip (I4a)', () => {
  const key = (k, repeat = false) => ({ type: 'keydown', key: k, repeat });
  it('a held key counts once and a bare modifier never', () => {
    const st = {};
    expect(skipGesture(key('Enter'), st, 0)).toBe(true);
    for (let i = 1; i < 30; i++) expect(skipGesture(key('Enter', true), st, i * 33)).toBe(false);
    for (const m of ['Shift', 'Control', 'Alt', 'Meta']) expect(skipGesture(key(m), st, 2000)).toBe(false);
    expect(skipGesture(key('a'), st, 2100)).toBe(true);
  });
  it('a wheel stream counts once; a wheel after a gap counts again', () => {
    const st = {};
    expect(skipGesture({ type: 'wheel' }, st, 0)).toBe(true);
    let last = 0;
    for (let t = 16; t < 1500; t += 16) { expect(skipGesture({ type: 'wheel' }, st, t)).toBe(false); last = t; }
    expect(skipGesture({ type: 'wheel' }, st, last + SKIP_WHEEL_GAP)).toBe(true);
  });
  it('a touch seen as pointerdown then touchstart (or the reverse) counts once', () => {
    let st = {};
    expect(skipGesture({ type: 'pointerdown', pointerType: 'touch', clientX: 5, clientY: 5 }, st, 0)).toBe(true);
    expect(skipGesture({ type: 'touchstart' }, st, 4)).toBe(false);
    st = {};
    expect(skipGesture({ type: 'touchstart' }, st, 0)).toBe(true);
    expect(skipGesture({ type: 'pointerdown', pointerType: 'touch', clientX: 5, clientY: 5 }, st, 3)).toBe(false);
    // A second tap well after the first counts.
    expect(skipGesture({ type: 'touchstart' }, st, SKIP_TOUCH_PAIR + 400)).toBe(true);
  });
  it('a double click counts once; two clicks far apart in time or space count twice', () => {
    const down = (x, y) => ({ type: 'pointerdown', pointerType: 'mouse', clientX: x, clientY: y });
    let st = {};
    expect(skipGesture(down(100, 100), st, 0)).toBe(true);
    expect(skipGesture(down(101, 100), st, 120)).toBe(false);
    st = {};
    expect(skipGesture(down(100, 100), st, 0)).toBe(true);
    expect(skipGesture(down(100, 100), st, SKIP_DOUBLE.ms + 1)).toBe(true);
    expect(skipGesture(down(300, 100), st, SKIP_DOUBLE.ms + 50)).toBe(true);
  });
});

describe('the hand takes the camera on a move or a wheel (I4b)', () => {
  it('a wheel in the same dispatch starts the hand at once; a press waits for its move', () => {
    expect(handStartsAt(1000, 1000.4)).toBe(true);
    expect(handStartsAt(-Infinity, 1000)).toBe(false);
    expect(handStartsAt(1000, 1400)).toBe(false);
  });
  it('a plain click during the pull-back finishes into the tail, not into the hand', () => {
    // No move: cancelled stays false, so the pull-back carries on.
    expect(finishCamera({ tNow: 21, prevT: 20.98, pullT1: FILM.PULL1, cancelled: false, reduced: false, lastDipPlaced: true }))
      .toEqual({ pose: 'curve', tail: true });
  });
});

describe('the film ends at FILM.END on the wall (M1)', () => {
  for (const dt of [1 / 60, 0.0167, 0.033, 1 / 30]) {
    it(`with ${(dt * 1000).toFixed(1)} ms frames the finish frame is at or before END`, () => {
      const finish = cues.findIndex((c) => c.id === 'finish');
      let fired = null;
      for (let k = 0; k < 2000 && fired == null; k++) {
        const t = k * dt;
        if (dueCues(cues, new Set(), cueClock(t, dt, FILM.END)).includes(finish)) fired = t;
      }
      expect(fired).not.toBeNull();
      expect(fired).toBeLessThanOrEqual(FILM.END);
      // It is the first frame whose successor would pass END, not earlier.
      expect(fired + dt).toBeGreaterThanOrEqual(FILM.END);
      expect(fired - dt + dt).toBeLessThan(FILM.END);
      expect((fired - dt) + dt).toBeGreaterThan(FILM.END - dt - 1e-9);
    });
  }
  it('no other cue moves', () => {
    for (const c of cues) if (c.id !== 'finish') expect(cueClock(c.t, 0.033, FILM.END)).toBe(c.t);
  });
  it('reads the click stamp in the r3f clock', () => {
    const clock = { running: true, startTime: 1000 };
    expect(filmClockAt(3500, clock)).toBeCloseTo(2.5, 12);
    expect(filmClockAt(0, clock)).toBeNull();
    expect(filmClockAt(3500, { running: false, startTime: 1000 })).toBeNull();
  });
});

describe('the reduced film\'s seat dip (M2)', () => {
  const ctx = { camDist: 1120 };
  const tl = buildNormal(CAP, sepsis, ctx, seatPos(1120, SEAT.attention0), true);
  it('three positions: two dips, the seat one opaque at TRAVEL1 and clear before HERO', () => {
    expect(tl.dipAts).toEqual([FILM.TRAVEL1, FILM.B3]);
    expect(dipAt(FILM.TRAVEL1, tl.dipAts)).toBe(1);
    expect(FILM.TRAVEL1 + REDUCED_DIP).toBeLessThanOrEqual(FILM.HERO);
    expect(dipAt(FILM.HERO, tl.dipAts)).toBe(0);
  });
  it('the thesis caption and the ignition still start at HERO', () => {
    const hero = tl.cues.find((c) => c.cap === 'hero');
    expect(hero.t).toBe(FILM.HERO);
    const o = {};
    reducedFx(FILM.HERO - 0.001, o, []);
    expect(o.ignite).toBe(0);
    reducedFx(FILM.HERO + 0.1, o, []);
    expect(o.ignite).toBeGreaterThan(0);
  });
});

describe('a click that cuts the fly-in short (I3b)', () => {
  const ctx = { camDist: 1120 };
  const p0 = [300, 400, 2600];
  const v = [-20, -30, -260];
  const tl = buildNormal(CAP, sepsis, ctx, p0, false, v);
  const P = { pos: [0, 0, 0], target: [0, 0, 0] };
  it('starts where the fly-in was, at its speed, and lands on the beat 1 seat', () => {
    expect(tl.pose(0, P).pos).toEqual(p0);
    const h = 1e-4;
    const a = [...tl.pose(0, P).pos];
    const b = [...tl.pose(h, P).pos];
    for (let k = 0; k < 3; k++) expect((b[k] - a[k]) / h).toBeCloseTo(v[k], 0);
    const end = tl.pose(FILM.B2 - 1e-9, P).pos;
    for (let k = 0; k < 3; k++) expect(end[k]).toBeCloseTo(tl.a1[k], 3);
  });
  it('a start from the title sway keeps the expo ease', () => {
    const t2 = buildNormal(CAP, sepsis, ctx, p0, false);
    expect(t2.startVel).toBeNull();
  });
  it('the tangent is held so the curve cannot overshoot the seat', () => {
    const m = beat1Tangent([0, 0, 0], [1000, 0, 0], [10, 0, 0]);
    expect(Math.hypot(...m)).toBeCloseTo(30, 9);
  });
});

describe('a long seat build (the phone)', () => {
  it('costs nothing inside one frame and whole frames past it', () => {
    expect(lateBy(0.010, 1 / 60)).toBe(0);
    expect(lateBy(0.051, 1 / 60)).toBeCloseTo(3 / 60, 12);
    expect(lateBy(0.051, 1 / 30)).toBeCloseTo(1 / 30, 12);
  });
});

describe('wave re-review patches', () => {
  it('P1: a press only becomes the hand past its slop (touch 10 px, mouse 4 px); a wheel at once', () => {
    expect(handMoved(2, 0, 'touch')).toBe(false);
    expect(handMoved(0, 12, 'touch')).toBe(true);
    expect(handMoved(3, 0, 'mouse')).toBe(false);
    expect(handMoved(5, 0, 'mouse')).toBe(true);
    expect(handMoved(2, 2, 'pen')).toBe(false);
    expect(handStartsAt(5000, 5000)).toBe(true);
  });
  const finish = cues.findIndex((c) => c.id === 'finish');
  const fires = (t, dt) => dueCues(cues, new Set(), cueClock(t, dt, FILM.END)).includes(finish);
  it('P3: a 150 ms frame at 24.80 does not finish the film', () => {
    expect(fires(24.80, Math.min(0.150, CUE_DT_MAX))).toBe(false);
    // The frame after the stall still ends it (at or past END - one 30 fps frame).
    expect(fires(24.97, Math.min(0.150, CUE_DT_MAX))).toBe(true);
  });
  it('P3: the finish is never more than one 30 fps frame early, and late by at most the frame that crosses END', () => {
    for (let t = 24; t < 25.5; t += 0.001) {
      if (fires(t, CUE_DT_MAX)) expect(t).toBeGreaterThanOrEqual(FILM.END - CUE_DT_MAX - 1e-9);
      if (t >= FILM.END) expect(fires(t, 0)).toBe(true);
    }
  });
  it('P4: a held clock (dt 0) never fires the finish before END', () => {
    expect(fires(FILM.END - 0.001, 0)).toBe(false);
    expect(fires(FILM.END - 0.016, 0)).toBe(false);
  });
});
