// "Fly to the edge v2": the clock, the words, the grade and the effect
// channels. Every expectation is computed from data/diseases.json by the same
// rule, never typed in, so the weekly refresh cannot break it.
import { describe, it, expect } from 'vitest';
import useStore from '../src/store';
import { sceneRefs } from '../src/sceneRefs';
import { edgeStops, edgeRanking, edgeTimeline } from '../src/utils/edgeStory';
import {
  EDGE2, EDGE2_WORDS, edge2Timeline, edge2Fx, CINE_REST, edge2Cine, edge2Data, edge2WaveProgress, settleCine, restInto,
  edge2Release, waveHandoffStep, waveHandoffEase, WAVE_HANDOFF,
} from '../src/utils/edgeStory2';
import { shockAlpha, shockRadius, streakTravel } from '../src/utils/cineFlight';
import { PROLOGUE } from '../src/utils/minuteStory';
import { readMs } from '../src/utils/storyTiming';
import { plainName, plainSource } from '../src/content/plainWords';
import { fmtFull, fmtWord } from '../src/utils/captions';

const diseases = useStore.getState().diseases;
const N = diseases.length;
const readS = (s) => readMs(s) / 1000;
const stops = edgeStops(diseases);
const { captions, T } = edge2Timeline(diseases, stops);
const data = edge2Data(diseases, stops, T);
const DEG = Math.PI / 180;
const TIMES = Array.from({ length: 400 }, (_, k) => (k / 399) * T.end);

// The cine fields a play writes (every one but `on`).
const FIELDS = Object.keys(CINE_REST).filter((k) => k !== 'on');
const rest = () => { const o = { ...CINE_REST }; delete o.on; return o; };
const pick = (o) => Object.fromEntries(FIELDS.map((k) => [k, o[k]]));

describe('the v2 clock', () => {
  it('runs about half of version 1: between 36 and 47 s', () => {
    expect(T.end).toBeGreaterThan(36);
    expect(T.end).toBeLessThan(47);
    expect(T.end).toBeLessThan(edgeTimeline(diseases, stops).T.end * 0.6);
  });

  it("has every field version 1's has, finite and in order", () => {
    const v1 = edgeTimeline(diseases, stops).T;
    // Plus the opening's own four (dip1, hero0, hero1, heroI), at rest for v2.
    const own = ['dip1', 'hero0', 'hero1', 'heroI'];
    expect(Object.keys(T).filter((k) => !own.includes(k)).sort()).toEqual(Object.keys(v1).sort());
    for (const [k, v] of Object.entries(T)) {
      for (const x of [].concat(v)) expect(Number.isFinite(x), k).toBe(true);
    }
    const seq = [T.open1];
    for (let k = 0; k < stops.length; k++) {
      if (k > 0) {
        expect(T.legs[k]).toBeGreaterThanOrEqual(T.outs[k - 1]);
        seq.push(T.legs[k]);
      }
      seq.push(T.seats[k], T.outs[k]);
    }
    for (let k = 1; k < seq.length; k++) expect(seq[k]).toBeGreaterThanOrEqual(seq[k - 1]);
    expect(T.open1).toBeLessThan(T.seats[0]);
    for (let k = 0; k < stops.length; k++) expect(T.seats[k]).toBeLessThan(T.outs[k]);
    expect(T.outs[stops.length - 1]).toBeLessThanOrEqual(T.look0);
    expect(T.look0).toBeLessThan(T.lookSeat);
    expect(T.lookSeat).toBeLessThanOrEqual(T.morph0);
    expect(T.morph0).toBeLessThan(T.morph1);
    expect(T.morph1).toBeLessThanOrEqual(T.pull0);
    expect(T.pull0).toBeLessThan(T.pull1);
    expect(T.pull1).toBeLessThanOrEqual(T.end);
    expect(T.legs[0]).toBe(T.open1);
    expect(T.acts).toEqual([0, ...T.legs, T.look0, T.pull0]);
    const distance = captions.find((c) => c.id === 'distance');
    expect(T.pull0).toBeCloseTo(Math.max(distance.t + EDGE2.PULL_AFTER, T.morph1), 9);
    expect(T.end).toBeCloseTo(Math.max(T.pull1 + EDGE2.TAIL, distance.end + EDGE2.GAP), 9);
  });
});

describe('the v2 words', () => {
  const byId = Object.fromEntries(captions.map((c) => [c.id, c]));
  const stopOf = (role) => stops.find((s) => s.role === role);

  it('read as the Words table says', () => {
    expect(captions.map((c) => c.id)).toEqual(['centre', ...stops.slice(1).map((s) => s.role), 'deaths', 'distance']);
    expect(byId.centre.t).toBe(EDGE2.LINE0);
    expect(byId.centre.lines).toEqual([EDGE2_WORDS.centre, EDGE2_WORDS.edge]);
    expect(byId.centre.data).toBeUndefined();
    for (const role of ['inner', 'outer'].filter(stopOf)) {
      const k = stops.indexOf(stopOf(role));
      const d = diseases[stopOf(role).i];
      expect(byId[role].t).toBe(T.seats[k]);
      expect(byId[role].lines).toEqual([`${plainName(d)} kills ${fmtWord(d.mortality)} people a year.`]);
      expect(byId[role].data).toBe(`${plainSource(d).replace(/\.+$/, '')}.`);
      expect(byId[role].data.startsWith('Deaths: ')).toBe(true);
    }
    const e = diseases[stopOf('edge').i];
    expect(byId.edge.t).toBe(T.seats[stops.length - 1]);
    expect(byId.edge.lines).toEqual([`The least studied of all ${fmtFull(N)} diseases.`]);
    expect(byId.edge.data).toBe(`${plainSource(e).replace(/\.+$/, '')}.`);
    expect(byId.deaths.t).toBe(T.lookSeat);
    expect(byId.deaths.lines).toEqual([EDGE2_WORDS.deaths]);
    expect(byId.deaths.data).toBe(EDGE2_WORDS.deathsData);
    expect(byId.deaths.swap.data).toBe(PROLOGUE.noSphere);
    expect(byId.distance.lines).toEqual([EDGE2_WORDS.distance]);
    expect(byId.distance.data).toBeUndefined();
    // The last caption stays up while the flight home begins.
    expect(byId.distance.end).toBeGreaterThan(T.pull0);
  });

  it('keeps the reading rule: each line up for its reading time, no two captions at once', () => {
    for (const c of captions) {
      for (let k = 0; k < c.lines.length; k++) {
        const until = k + 1 < c.lines.length ? c.lineTimes[k + 1] : c.end;
        expect(until - c.lineTimes[k] + 1e-9, `${c.id} line ${k}`).toBeGreaterThanOrEqual(readS(c.lines[k]));
      }
      if (c.data) expect(c.end - c.lineTimes[c.dataFrom || 0] + 1e-9).toBeGreaterThanOrEqual(readS(c.data));
      if (c.swap) expect(c.end - c.swap.t + 1e-9).toBeGreaterThanOrEqual(readS(c.swap.data));
    }
    for (let k = 1; k < captions.length; k++) expect(captions[k].t).toBeGreaterThanOrEqual(captions[k - 1].end);
  });

  it('no em dash, no "ball", and every numeral is a data figure', () => {
    const allowed = new Set();
    const add = (s) => { for (const m of String(s).matchAll(/\d[\d,.]*/g)) allowed.add(m[0].replace(/[.,]$/, '')); };
    for (const s of stops) {
      const d = diseases[s.i];
      add(fmtFull(d.mortality)); add(fmtWord(d.mortality)); add(fmtFull(d.papers)); add(fmtWord(d.papers));
    }
    add(fmtFull(N));
    const sources = stops.map((s) => plainSource(diseases[s.i]).replace(/\.+$/, ''));
    for (const c of captions) {
      for (const text of [...c.lines, c.data, c.swap && c.swap.data].filter(Boolean)) {
        expect(text).not.toMatch(/—/);
        expect(text).not.toMatch(/\bball/i);
        let rest = text;
        for (const s of sources) rest = rest.split(s).join('');
        for (const m of rest.matchAll(/\d[\d,.]*/g)) expect(allowed.has(m[0].replace(/[.,]$/, '')), `${m[0]} in "${text}"`).toBe(true);
      }
    }
  });
});

describe('the v2 grade', () => {
  it('has the contract of edgeFx and a linear size change from morph0 to morph1', () => {
    const o = {};
    for (const t of TIMES) {
      edge2Fx(t, o, T, 0, false);
      expect(o.desat).toBe(0);
      expect(o.glowSuppress).toBe(0);
      expect(o.ember).toBe(1);
    }
    expect(edge2Fx(0, {}, T).morph).toBe(null);
    expect(edge2Fx(T.end, {}, T).morph).toBe(null);
    const mid = (T.morph0 + T.morph1) / 2;
    expect(edge2Fx(mid, {}, T).morph).toBeCloseTo(0.5, 9);
    expect(edge2Fx(T.morph0 + 0.25 * (T.morph1 - T.morph0), {}, T).morph).toBeCloseTo(0.25, 9);
    expect(edge2Fx(T.morph1, {}, T).morph).toBe(1);
    expect(edge2Fx((T.morph1 + T.unmorph0) / 2, {}, T).morph).toBe(1);
    expect(edge2Fx(T.unmorph1 + 0.01, {}, T).morph).toBe(null);
    // A visitor in the deaths sizes: from 1, back to 1.
    expect(edge2Fx(0.01, {}, T, 1).morph).toBeCloseTo(1, 2);
    expect(edge2Fx(T.unmorph1 - 1e-6, {}, T, 1).morph).toBeCloseTo(1, 4);
  });
});

describe('the v2 channels', () => {
  const o = {};
  const stopAt = (t) => { let k = -1; for (let j = 0; j < stops.length; j++) if (t >= T.seats[j]) k = j; return k; };

  it('are at rest before and after the play', () => {
    for (const t of [-1, 0, T.end, T.end + 3]) expect(pick(edge2Cine(t, o, T, data, false))).toEqual(rest());
    expect(pick(edge2Cine(0, o, T, data, true))).toEqual(rest());
  });

  it('at each seat the streaks, the bank and the wider view are 0', () => {
    for (const s of [...T.seats, T.lookSeat, T.pull1]) {
      edge2Cine(s, o, T, data, false);
      expect(Math.abs(o.warp)).toBeLessThan(1e-9);
      expect(Math.abs(o.roll)).toBeLessThan(1e-9);
      expect(Math.abs(o.fovAdd)).toBeLessThan(1e-9);
    }
  });

  it('the counter is whole at each hold, never goes back, and its papers are the data', () => {
    let last = 0;
    const times = [...TIMES];
    for (let k = 0; k < stops.length; k++) for (let j = 0; j <= 10; j++) times.push(T.seats[k] + (j / 10) * (T.outs[k] - T.seats[k]));
    times.sort((a, b) => a - b);
    for (const t of times) {
      edge2Cine(t, o, T, data, false);
      if (!(t > 0) || t >= T.end) continue;
      const k = stopAt(t);
      if (k >= 0 && t <= T.outs[k]) expect(o.rank).toBe(stops[k].rank);
      if (t < T.look0) { expect(o.rank).toBeGreaterThanOrEqual(last); last = o.rank; }
      expect(o.papers).toBe(diseases[data.rankOrder[Math.round(o.rank) - 1]].papers);
    }
  });

  it('every field is finite and inside its range, the flights do what they say', () => {
    const maxRoll = Math.max(EDGE2.ROLL_DEG, EDGE2.ROLL_LOOK_DEG) * DEG;
    const maxFov = Math.max(EDGE2.FOV_LAUNCH, EDGE2.FOV_LEG, EDGE2.FOV_PULL);
    let sawWarp = 0, sawRoll = 0, sawFov = 0, sawPush = 0, sawWave = 0, sawShock = false;
    for (const red of [false, true]) {
      for (const t of TIMES) {
        edge2Cine(t, o, T, data, red);
        for (const k of FIELDS) expect(Number.isFinite(o[k]), `${k} at ${t}`).toBe(true);
        for (const k of ['warp', 'push', 'bars', 'hud', 'land', 'rings', 'route', 'shockK']) {
          expect(o[k]).toBeGreaterThanOrEqual(0); expect(o[k]).toBeLessThanOrEqual(1);
        }
        expect(Math.abs(o.roll)).toBeLessThanOrEqual(maxRoll + 1e-12);
        expect(o.fovAdd).toBeGreaterThanOrEqual(0); expect(o.fovAdd).toBeLessThanOrEqual(maxFov + 1e-12);
        expect(o.rank).toBeGreaterThanOrEqual(1); expect(o.rank).toBeLessThanOrEqual(N);
        expect(o.ringRank).toBeGreaterThanOrEqual(0); expect(o.ringRank).toBeLessThanOrEqual(N);
        expect(o.shockI).toBeGreaterThanOrEqual(-1); expect(o.shockI).toBeLessThan(N);
        expect(o.wave === -1 || (o.wave >= 0 && o.wave <= 1)).toBe(true);
        if (!red) {
          sawWarp = Math.max(sawWarp, o.warp); sawRoll = Math.max(sawRoll, Math.abs(o.roll));
          sawFov = Math.max(sawFov, o.fovAdd); sawPush = Math.max(sawPush, o.push);
          sawWave = Math.max(sawWave, o.wave); if (o.shockI >= 0) sawShock = true;
        }
      }
    }
    expect(sawWarp).toBeGreaterThan(0.9);
    expect(sawRoll).toBeGreaterThan(0.9 * EDGE2.ROLL_DEG * DEG);
    expect(sawFov).toBeGreaterThan(0.9 * EDGE2.FOV_LEG);
    expect(sawPush).toBeGreaterThan(0.9);
    expect(sawWave).toBe(1);
    expect(sawShock).toBe(true);
  });

  it('the wider view is 0 from 85 percent of each flight on; the bank alternates leg to leg', () => {
    const m = stops.length;
    const flights = [[T.open1, T.seats[0]], ...stops.slice(1).map((s, k) => [T.legs[k + 1], T.seats[k + 1]]), [T.look0, T.lookSeat], [T.pull0, T.pull1]];
    expect(flights.length).toBe(m + 2);
    let prevSign = 0;
    flights.forEach(([a, b], f) => {
      for (let j = 0; j <= 20; j++) {
        const t = a + (0.85 + (0.15 * j) / 20) * (b - a);
        expect(edge2Cine(t, o, T, data, false).fovAdd).toBe(0);
      }
      const s = Math.sign(edge2Cine((a + b) / 2, o, T, data, false).roll);
      expect(s).not.toBe(0);
      if (f > 0) expect(s).toBe(-prevSign);
      prevSign = s;
      // Peaks early.
      const early = edge2Cine(a + 0.28 * (b - a), o, T, data, false).fovAdd;
      expect(early).toBeGreaterThan(edge2Cine(a + 0.7 * (b - a), o, T, data, false).fovAdd);
    });
  });

  it('the push in rises over each hold and is gone PUSH_OUT after it', () => {
    for (let k = 0; k < stops.length; k++) {
      expect(edge2Cine(T.seats[k], o, T, data, false).push).toBe(0);
      expect(edge2Cine(T.outs[k], o, T, data, false).push).toBeCloseTo(1, 9);
      expect(edge2Cine(T.outs[k] + EDGE2.PUSH_OUT, o, T, data, false).push).toBe(0);
    }
  });

  it('under reduced motion the route fades in whole over 0.6 s, never a jump', () => {
    const a = T.lookSeat - 0.4, b = a + 0.6;
    expect(edge2Cine(a, o, T, data, true).route).toBe(0);
    expect(edge2Cine(a + 0.3, o, T, data, true).route).toBeCloseTo(0.5, 9);
    expect(edge2Cine(b, o, T, data, true).route).toBeCloseTo(1, 9);
    let prev = 0;
    for (let t = a; t <= b + 1e-9; t += 1 / 60) {
      const v = edge2Cine(t, o, T, data, true).route;
      expect(v - prev).toBeLessThan(0.05);
      prev = v;
    }
  });

  it('the bars, the counter block, the rings, the route and the wave come and go on their times', () => {
    expect(edge2Cine(0.6, o, T, data, false).bars).toBeCloseTo(1, 9);
    expect(edge2Cine(T.end - 1, o, T, data, false).bars).toBeCloseTo(1, 9);
    expect(edge2Cine(T.seats[0], o, T, data, false).hud).toBeCloseTo(1, 9);
    expect(edge2Cine(T.look0 + 0.6, o, T, data, false).hud).toBe(0);
    expect(edge2Cine(T.legs[1] - 0.01, o, T, data, false).rings).toBe(0);
    expect(edge2Cine(T.seats[1], o, T, data, false).rings).toBeCloseTo(1, 9);
    expect(edge2Cine(T.pull0 + 1.2, o, T, data, false).rings).toBe(0);
    expect(edge2Cine(T.seats[stops.length - 1], o, T, data, false).ringRank).toBe(N);
    expect(edge2Cine(T.lookSeat - 0.4, o, T, data, false).route).toBe(0);
    expect(edge2Cine(T.lookSeat + 1.4, o, T, data, false).route).toBeCloseTo(1, 9);
    expect(edge2Cine(T.morph0 - 0.01, o, T, data, false).wave).toBe(-1);
    expect(edge2Cine((T.morph0 + T.morph1) / 2, o, T, data, false).wave).toBeCloseTo(0.5, 9);
    expect(edge2Cine((T.morph1 + T.unmorph0) / 2, o, T, data, false).wave).toBe(1);
    expect(edge2Cine(T.unmorph0, o, T, data, false).wave).toBe(-1);
    for (let k = 0; k < stops.length; k++) {
      edge2Cine(T.seats[k], o, T, data, false);
      expect(o.land).toBe(1);
      expect(o.shockI).toBe(stops[k].i);
      expect(o.shockK).toBe(0);
      edge2Cine(T.seats[k] + EDGE2.SHOCK + 1e-9, o, T, data, false);
      expect(o.shockI).toBe(-1);
      expect(o.land).toBe(0);
    }
  });

  it('reduced motion: no streaks, bank, wider view, push in, landing, shockwave or wave', () => {
    for (const t of TIMES) {
      edge2Cine(t, o, T, data, true);
      expect(o.warp).toBe(0); expect(o.roll).toBe(0); expect(o.fovAdd).toBe(0);
      expect(o.push).toBe(0); expect(o.land).toBe(0);
      expect(o.shockI).toBe(-1); expect(o.wave).toBe(-1);
      // The counter steps: always a stop's rank.
      expect(Number.isInteger(o.rank)).toBe(true);
    }
  });

  it('writes every field into the object it is given and returns that object', () => {
    const out = {};
    expect(edge2Cine(T.seats[1], out, T, data, false)).toBe(out);
    expect(Object.keys(out).sort()).toEqual([...FIELDS].sort());
  });
});

describe('the v2 data', () => {
  it('ranks, rings and their times', () => {
    expect(data.n).toBe(N);
    expect(data.rankOrder).toBeInstanceOf(Int16Array);
    expect([...data.rankOrder]).toEqual(edgeRanking(diseases));
    const want = [...new Set([...stops.map((s) => s.rank), ...Array.from({ length: Math.floor(N / 10) }, (_, k) => 10 * (k + 1))])].sort((a, b) => a - b);
    expect(data.ringRanks).toEqual(want);
    expect(data.ringTimes.length).toBe(want.length);
    const o = {};
    for (let k = 0; k < data.ringTimes.length; k++) {
      const t = data.ringTimes[k];
      expect(Number.isFinite(t)).toBe(true);
      if (k) expect(t).toBeGreaterThanOrEqual(data.ringTimes[k - 1]);
      const r = t > 0 ? edge2Cine(t, o, T, data, false).rank : 1;
      expect(Math.abs(r - data.ringRanks[k])).toBeLessThanOrEqual(0.5);
    }
    expect(data.T).toBe(T);
    expect(data.stops.map((s) => s.i)).toEqual(stops.map((s) => s.i));
  });

  it('under reduced motion the ring times are the seats the stepping counter reaches them at', () => {
    const dr = edge2Data(diseases, stops, T, true);
    expect(dr.ringRanks).toEqual(data.ringRanks);
    const o = {};
    for (let k = 0; k < dr.ringTimes.length; k++) {
      const t = dr.ringTimes[k];
      const R = dr.ringRanks[k];
      expect(t === 0 || T.seats.includes(t)).toBe(true);
      // The stepping counter has reached the rank at the ring's time and not
      // a frame before it.
      const at = t > 0 ? edge2Cine(t, o, T, dr, true).rank : stops[0].rank;
      expect(at).toBeGreaterThanOrEqual(R);
      if (t > 0) expect(edge2Cine(t - 1e-3, o, T, dr, true).rank).toBeLessThan(R);
    }
  });
});

describe('the v2 wave', () => {
  it('reaches each sphere by its distance from the centre', () => {
    expect(edge2WaveProgress(-1, 0.3)).toBe(-1);
    expect(edge2WaveProgress(0, 0.5)).toBe(0);
    for (const s of [0, 0.5, 1]) expect(edge2WaveProgress(1, s)).toBe(1);
    for (const s of [0, 0.2, 0.5, 0.8, 1]) {
      let prev = -Infinity;
      for (let w = 0; w <= 1.0001; w += 0.01) {
        const p = edge2WaveProgress(w, s);
        expect(p).toBeGreaterThanOrEqual(prev);
        prev = p;
      }
    }
  });
});

describe('the v2 release', () => {
  it('the arrival ring runs out and fades on a glide home: never brighter than at the release, at its last value at the end', () => {
    const tShock = T.seats[1] + 0.3 * EDGE2.SHOCK;
    const from = { ...edge2Cine(tShock, {}, T, data, false) };
    expect(from.shockK).toBeCloseTo(0.3, 9);
    const a0 = shockAlpha(from.shockK);
    const out = {};
    let prevR = -Infinity;
    for (let j = 0; j <= 100; j++) {
      edge2Release(from, out, j / 100, 0, data);
      expect(out.shockI).toBe(from.shockI);
      expect(shockAlpha(out.shockK)).toBeLessThanOrEqual(a0 + 1e-12);
      // And the ring runs on outward, never back onto the sphere.
      const R = shockRadius(out.shockK, 1);
      expect(R).toBeGreaterThanOrEqual(prevR - 1e-12);
      prevR = R;
    }
    edge2Release(from, out, 1, 0, data);
    expect(out.shockK).toBe(1);
    expect(shockAlpha(out.shockK)).toBe(shockAlpha(1));
  });

  it('the story clock runs on through the release by the time since it began, so the streaks keep moving as they fade', () => {
    const tFly = (T.legs[1] + T.seats[1]) / 2;
    const from = { ...edge2Cine(tFly, {}, T, data, false) };
    expect(from.warp).toBeGreaterThan(0);
    const out = {};
    edge2Release(from, out, 0, 0, data);
    expect(out.t).toBe(from.t);
    edge2Release(from, out, 0.4, 0, data, 0.5);
    expect(out.t).toBeCloseTo(tFly + 0.5, 12);
    expect(streakTravel(out.t)).not.toBe(streakTravel(from.t));
    edge2Release(from, out, 1, 0, data, 1.2);
    expect(out.t).toBeCloseTo(tFly + 1.2, 12);
  });
});

describe('the wave hand-off after a claim', () => {
  it('holds the eases drawn on the last wave frame, then lets go over WAVE_HANDOFF', () => {
    const h = { live: false, k: 0 };
    // The wave runs (cine on): no hold.
    expect(waveHandoffStep(h, 0.4, true, 1 / 60)).toBe(0);
    expect(waveHandoffStep(h, 0.5, true, 1 / 60)).toBe(0);
    // A claim: the wave gone with the channels off. The first frame is the held picture.
    expect(waveHandoffStep(h, -1, false, 1 / 60)).toBe(1);
    let prev = 1;
    let frames = 0;
    for (;;) {
      const w = waveHandoffStep(h, -1, false, 1 / 60);
      expect(w).toBeLessThanOrEqual(prev);
      // Each frame lets go of at most a small step.
      expect(prev - w).toBeLessThan(0.1);
      prev = w;
      frames++;
      if (w === 0) break;
      expect(frames).toBeLessThan(600);
    }
    expect(frames / 60).toBeCloseTo(WAVE_HANDOFF, 1);
  });

  it('the wave\'s own end inside a play (the channels on) holds nothing, so a held clock shows what a playing one does', () => {
    const h = { live: false, k: 0 };
    waveHandoffStep(h, 1, true, 1 / 60);
    expect(waveHandoffStep(h, -1, true, 1 / 60)).toBe(0);
    expect(waveHandoffStep(h, -1, false, 1 / 60)).toBe(0);
  });

  it('waveHandoffEase blends the held ease into the live one', () => {
    expect(waveHandoffEase(0.3, 0.9, 0)).toBe(0.3);
    expect(waveHandoffEase(0.3, 0.9, 1)).toBe(0.9);
    expect(waveHandoffEase(0.3, 0.9, 0.5)).toBeCloseTo(0.6, 12);
  });
});

describe('the rest', () => {
  it('sceneRefs.cine starts as CINE_REST and settleCine puts it and the data back', () => {
    expect({ ...sceneRefs.cine }).toEqual({ ...CINE_REST });
    expect(sceneRefs.cineData).toBe(null);
    Object.assign(sceneRefs.cine, { on: true, warp: 0.5, rank: 40, wave: 0.3, shockI: 2 });
    sceneRefs.cineData = data;
    settleCine();
    expect({ ...sceneRefs.cine }).toEqual({ ...CINE_REST });
    expect(sceneRefs.cineData).toBe(null);
  });

  it('restInto puts every field but on to CINE_REST', () => {
    const o = edge2Cine(T.seats[1] + 0.2, {}, T, data, false);
    o.on = true;
    expect(restInto(o)).toBe(o);
    expect(o).toEqual({ ...CINE_REST, on: true });
  });
});

describe('small data sets', () => {
  const noDeaths = diseases.map((d) => ({ ...d, mortality: 0, mortalitySource: 'No published count' }));
  const sets = { 'one disease': diseases.slice(0, 1), 'two': diseases.slice(0, 2), 'three': diseases.slice(0, 3), 'no worldwide death figure': noDeaths };
  for (const [name, ds] of Object.entries(sets)) {
    it(`${name}: nothing throws and every value is finite`, () => {
      const st = edgeStops(ds);
      const { captions: cs, T: t2 } = edge2Timeline(ds, st);
      for (const v of Object.values(t2)) for (const x of [].concat(v)) expect(Number.isFinite(x)).toBe(true);
      for (const c of cs) { expect(Number.isFinite(c.t)).toBe(true); expect(Number.isFinite(c.end)).toBe(true); }
      const dt = edge2Data(ds, st, t2);
      for (const x of dt.ringTimes) expect(Number.isFinite(x)).toBe(true);
      const o = {};
      for (let k = 0; k <= 200; k++) {
        for (const red of [false, true]) {
          edge2Cine((k / 200) * t2.end, o, t2, dt, red);
          for (const f of FIELDS) expect(Number.isFinite(o[f]), `${f}`).toBe(true);
        }
        const fx = edge2Fx((k / 200) * t2.end, {}, t2, 0, false);
        expect(fx.morph == null || Number.isFinite(fx.morph)).toBe(true);
      }
    });
  }
});
