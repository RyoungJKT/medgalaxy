// "To the edge": the stops, the words, the times and the grade. Every
// expectation is computed from data/diseases.json by the same rule, never
// typed in, so the weekly refresh cannot break it.
import { describe, it, expect } from 'vitest';
import diseasesRaw from '../data/diseases.json';
import useStore from '../src/store';
import {
  EDGE, EDGE_WORDS, edgeStops, edgeRanking, edgeTimeline, edgeCaptions, edgeCues, edgeFx, edgeLabelPlan, filmHero,
} from '../src/utils/edgeStory';
import { minuteSubjects, labelIndexAt } from '../src/utils/minuteStory';
import { ringGroup, GROUP } from '../src/utils/lookState';
import { readMs } from '../src/utils/storyTiming';
import { plainName, plainSource } from '../src/content/plainWords';
import { fmtFull, fmtWord } from '../src/utils/captions';

const diseases = useStore.getState().diseases;
const N = diseases.length;
const isGlobal = (d) => ringGroup(d) === GROUP.GLOBAL;
const readS = (s) => readMs(s) / 1000;
const papersWords = (n) => `${fmtFull(n)} research paper${n === 1 ? '' : 's'}`;
const noStop = (s) => s.replace(/\.+$/, '');

// The rule, written again plainly.
function expectedStops(ds, hero) {
  const order = ds.map((d, i) => i).sort((a, b) => ds[b].papers - ds[a].papers || a - b);
  const half = Math.floor(order.length / 2);
  const first = order[0], last = order[order.length - 1];
  const pick = (ranks, skip) => ranks.filter((i) => !skip.includes(i) && isGlobal(ds[i]))
    .sort((a, b) => ds[b].mortality - ds[a].mortality || order.indexOf(a) - order.indexOf(b))[0];
  const inner = pick(order.slice(0, half), [first, hero, last]);
  const outer = pick(order.slice(half), [first, inner, last]);
  return [first, inner, outer, last].filter((i) => i != null);
}

describe('the stops', () => {
  const stops = edgeStops(diseases);

  it('follow the rule on the data as it is: the centre, the inner half, the outer half, the rim', () => {
    expect(stops.map((s) => s.i)).toEqual(expectedStops(diseases, filmHero(diseases)));
    expect(stops.map((s) => s.role)).toEqual(['centre', 'inner', 'outer', 'edge']);
    const order = edgeRanking(diseases);
    for (const s of stops) expect(order[s.rank - 1]).toBe(s.i);
    expect(stops[0].rank).toBe(1);
    expect(stops[3].rank).toBe(N);
    expect(stops[1].rank).toBeLessThanOrEqual(Math.floor(N / 2));
    expect(stops[2].rank).toBeGreaterThan(Math.floor(N / 2));
    for (const s of stops.slice(1, 3)) expect(isGlobal(diseases[s.i])).toBe(true);
    expect(new Set(stops.map((s) => s.i)).size).toBe(4);
  });

  it('the ranking is the layout order: rank 1 sits at the centre, every later rank further out', () => {
    const cat = useStore.getState().catPos;
    const order = edgeRanking(diseases);
    expect(Math.hypot(...cat[order[0]])).toBeLessThan(1e-6);
    for (let k = 2; k < order.length; k++) {
      expect(Math.hypot(...cat[order[k]])).toBeGreaterThanOrEqual(Math.hypot(...cat[order[k - 1]]) - 1e-6);
    }
  });

  it("skips the opening film's hero for stop 2", () => {
    const hero = filmHero(diseases);
    expect(hero).toBe(minuteSubjects(diseases).hero);
    expect(stops.map((s) => s.i)).not.toContain(hero === stops[0].i ? -1 : hero);
    // Make the hero the inner half's top: it is still skipped.
    const order = edgeRanking(diseases);
    const innerTop = stops[1].i;
    const changed = edgeStops(diseases, innerTop);
    expect(changed[1].i).not.toBe(innerTop);
    expect(changed[1].i).toBe(expectedStops(diseases, innerTop)[1]);
    expect(order.indexOf(changed[1].i)).toBeLessThan(Math.floor(N / 2));
  });

  it('a half with no worldwide death count drops its stop, and the story is shorter', () => {
    const order = edgeRanking(diseases);
    const half = Math.floor(N / 2);
    const outerSet = new Set(order.slice(half));
    const copy = diseases.map((d, i) => (outerSet.has(i) ? { ...d, mortality: 0 } : d));
    const s2 = edgeStops(copy);
    expect(s2.map((s) => s.role)).toEqual(['centre', 'inner', 'edge']);
    const innerSet = new Set(order.slice(0, half));
    const copy2 = diseases.map((d, i) => (innerSet.has(i) ? { ...d, mortality: 0 } : d));
    expect(edgeStops(copy2).map((s) => s.role)).toEqual(['centre', 'outer', 'edge']);
    const full = edgeTimeline(diseases, stops).T.end;
    expect(edgeTimeline(copy, s2).T.end).toBeLessThan(full);
    expect(edgeStops([])).toEqual([]);
  });
});

describe('the words', () => {
  const stops = edgeStops(diseases);
  const { captions, T } = edgeTimeline(diseases, stops);
  const byId = Object.fromEntries(captions.map((c) => [c.id, c]));
  const d = (k) => diseases[stops[k].i];

  it('read as the script says, every number recomputed', () => {
    expect(captions.map((c) => c.id)).toEqual(['centre', 'outward', 'inner', 'outer', 'edge', 'far', 'deaths']);
    expect(byId.centre.lines).toEqual(['This map is arranged by attention.', 'At its centre: the disease the world studies most.']);
    expect(byId.centre.data).toBe(`${plainName(d(0))}: ${papersWords(d(0).papers)}.`);
    expect(byId.centre.dataFrom).toBe(1);
    expect(byId.outward.lines).toEqual(['The further from the centre, the less a disease is studied.']);
    expect(byId.outward.data).toBeUndefined();
    for (const [id, k] of [['inner', 1], ['outer', 2]]) {
      expect(byId[id].lines).toEqual([
        `${plainName(d(k))} is number ${stops[k].rank} of ${N} by research.`,
        `It kills ${fmtWord(d(k).mortality)} people a year.`,
      ]);
      expect(byId[id].data).toBe(`${papersWords(d(k).papers)}. ${noStop(plainSource(d(k)))}.`);
    }
    expect(byId.edge.lines).toEqual([`And at the very edge: ${plainName(d(3))}.`, `${papersWords(d(3).papers)}. Number ${N} of ${N}.`]);
    expect(byId.edge.data).toBe(`${noStop(plainSource(d(3)))}.`);
    expect(byId.far.lines).toEqual(['From out here, the centre is far away.']);
    expect(byId.deaths.lines).toEqual([
      'Now size every disease by the people it kills.',
      'Distance on this map is attention. It is not how many people a disease kills.',
    ]);
    expect(byId.deaths.data).toBe('Deaths: the latest worldwide estimate for each disease.');
    expect(byId.deaths.swap.data).toBe('The ring around each ball is its research.');
    expect(byId.deaths.swap.data).toBe(EDGE_WORDS.ring);
  });

  it('say "research paper" in full the first time, and carry no em dash, section sign or "papers per death"', () => {
    const all = captions.flatMap((c) => [...c.lines, c.data || '', c.swap ? c.swap.data : '']).join('\n');
    const first = all.search(/papers?\b/);
    expect(all.slice(first - 9, first)).toBe('research ');
    expect(all).not.toMatch(/[—§]/);
    expect(all).not.toMatch(/papers per death/i);
    expect(all).not.toMatch(/practise/);
  });

  it('every line is up for its reading time before the next, the small line and the swap too', () => {
    let prevEnd = -Infinity;
    for (const c of captions) {
      expect(c.t).toBeGreaterThanOrEqual(prevEnd);
      for (let k = 1; k < c.lines.length; k++) {
        expect(c.lineTimes[k] - c.lineTimes[k - 1]).toBeGreaterThanOrEqual(readS(c.lines[k - 1]) - 1e-9);
      }
      const lastLine = c.lineTimes[c.lines.length - 1];
      const swapT = c.swap ? c.swap.t : c.end;
      expect(swapT - lastLine).toBeGreaterThanOrEqual(readS(c.lines[c.lines.length - 1]) - 1e-9);
      if (c.data) expect(swapT - c.lineTimes[c.dataFrom || 0]).toBeGreaterThanOrEqual(readS(c.data) - 1e-9);
      if (c.swap) expect(c.end - c.swap.t).toBeGreaterThanOrEqual(readS(c.swap.data) - 1e-9);
      prevEnd = c.end;
    }
  });

  it('each caption sits in its shot: a stop line when the camera is there, the flight line during the flight', () => {
    expect(byId.centre.lineTimes[1]).toBeGreaterThanOrEqual(T.seats[0]);
    expect(byId.centre.lineTimes[0]).toBe(EDGE.LINE0);
    ['inner', 'outer', 'edge'].forEach((id, k) => {
      expect(byId[id].t).toBe(T.seats[k + 1]);
      expect(byId[id].end).toBeLessThanOrEqual(T.outs[k + 1]);
    });
    expect(byId.centre.end).toBeLessThanOrEqual(T.outs[0]);
    expect(byId.outward.t).toBeGreaterThan(T.outs[0]);
    expect(byId.outward.end).toBeLessThanOrEqual(T.seats[1]);
    expect(byId.far.t).toBe(T.lookSeat);
    expect(byId.deaths.end).toBeLessThanOrEqual(T.pull0);
    for (let k = 0; k < T.seats.length; k++) expect(T.outs[k] - T.seats[k]).toBeGreaterThanOrEqual(EDGE.HOLD_MIN - 1e-9);
    for (let k = 1; k < T.seats.length; k++) expect(T.seats[k] - T.outs[k - 1]).toBeGreaterThanOrEqual(EDGE.LEG - 1e-9);
    expect(T.lookSeat - T.look0).toBeGreaterThanOrEqual(EDGE.LOOK_TRAVEL - 1e-9);
    expect(T.pull1).toBeCloseTo(T.pull0 + EDGE.PULL, 9);
    expect(T.end).toBeCloseTo(T.pull1 + EDGE.TAIL, 9);
    expect(T.acts).toEqual([0, T.legs[1], T.legs[2], T.legs[3], T.look0, T.pull0]);
    expect(edgeCaptions(diseases, stops)).toEqual(captions);
  });
});

describe('the cues', () => {
  const stops = edgeStops(diseases);
  const { captions, T } = edgeTimeline(diseases, stops);
  const cues = edgeCues(captions, T.end);

  it('one per line, the swap, a clear at each end, and the end, in time order', () => {
    const lines = captions.reduce((n, c) => n + c.lines.length + (c.swap ? 1 : 0), 0);
    const caps = cues.filter((c) => c.id === 'caption' && c.caption);
    expect(caps.length).toBe(lines);
    expect(cues[cues.length - 1]).toEqual({ t: T.end, id: 'end' });
    for (let k = 1; k < cues.length; k++) expect(cues[k].t).toBeGreaterThanOrEqual(cues[k - 1].t);
    expect(edgeCues(captions)).toEqual(cues);
  });

  it("the centre's small line comes with its second line, not before", () => {
    const c = cues.filter((x) => x.caption && x.caption.lines[0] === EDGE_WORDS.attention);
    expect(c[0].caption).toEqual({ lines: [EDGE_WORDS.attention], data: undefined });
    expect(c[1].caption.lines).toEqual([EDGE_WORDS.attention, EDGE_WORDS.centre]);
    expect(c[1].caption.data).toBe(captions[0].data);
  });

  it('the last shot swaps its small line for the ring line once the lines are read', () => {
    const d = captions.find((c) => c.id === 'deaths');
    const swap = cues.find((x) => x.caption && x.caption.data === EDGE_WORDS.ring);
    expect(swap.t).toBe(d.swap.t);
    expect(swap.caption.lines).toEqual(d.lines);
  });
});

describe('the grade', () => {
  const stops = edgeStops(diseases);
  const { T } = edgeTimeline(diseases, stops);

  it('papers sizes until the last shot, deaths sizes in it, back before the end', () => {
    const o = {};
    for (let t = 0.01; t < T.morph0; t += 0.1) {
      expect(edgeFx(t, o, T).morph).toBe(0);
      expect(o).toMatchObject({ desat: 0, glowSuppress: 0, ember: 1 });
    }
    expect(edgeFx(T.morph1 + 0.01, o, T).morph).toBe(1);
    expect(edgeFx(T.pull0, o, T).morph).toBe(1);
    expect(edgeFx(T.unmorph1 + 0.01, o, T).morph).toBe(null);
    expect(T.unmorph1).toBeLessThan(T.end);
    expect(edgeFx(0, o, T).morph).toBe(null);
    expect(edgeFx(T.end, o, T).morph).toBe(null);
    // Rising steadily through the size change.
    let prev = -1;
    for (let t = T.morph0; t <= T.morph1; t += 0.1) { const m = edgeFx(t, o, T).morph; expect(m).toBeGreaterThanOrEqual(prev); prev = m; }
  });

  it('a visitor in the deaths sizes eases to papers first and ends in deaths sizes', () => {
    const o = {};
    expect(edgeFx(0.001, o, T, 1).morph).toBeCloseTo(1, 3);
    expect(edgeFx(EDGE.SIZE_IN + 0.01, o, T, 1).morph).toBe(0);
    expect(edgeFx(T.unmorph1 - 1e-6, o, T, 1).morph).toBeCloseTo(1, 3);
  });

  it('reduced motion: 300 ms dissolves', () => {
    const o = {};
    expect(edgeFx(T.morph0 + 0.3, o, T, 0, true).morph).toBe(1);
    expect(edgeFx(T.morph0 + 0.15, o, T, 0, true).morph).toBeCloseTo(0.5, 6);
    expect(edgeFx(T.unmorph0 + 0.31, o, T, 0, true).morph).toBe(null);
  });
});

describe('the names', () => {
  const stops = edgeStops(diseases);
  const { T } = edgeTimeline(diseases, stops);
  const plan = edgeLabelPlan(stops, T);

  it('each stop is the subject while the camera is on it, the look back names 20 (phone 8) with the stops pinned', () => {
    stops.forEach((s, k) => {
      const a = plan.acts[labelIndexAt(plan, T.seats[k])];
      expect(a).toMatchObject({ subject: s.i, cap: 6, capPhone: 2 });
      expect(plan.acts[labelIndexAt(plan, T.outs[k] - 0.01)].subject).toBe(s.i);
    });
    const look = plan.acts[labelIndexAt(plan, T.lookSeat)];
    expect(look).toMatchObject({ subject: -1, cap: 20, capPhone: 8 });
    expect(look.pinned).toEqual(stops.map((s) => s.i));
    expect(plan.acts[labelIndexAt(plan, T.pull0)]).toBe(null);
    for (let k = 1; k < plan.times.length; k++) expect(plan.times[k]).toBeGreaterThan(plan.times[k - 1]);
  });
});

it('the raw data file and the store agree on the count', () => {
  expect(diseasesRaw.length).toBe(N);
});
