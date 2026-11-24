// "To the edge": the stops, the words, the times and the grade. Every
// expectation is computed from data/diseases.json by the same rule, never
// typed in, so the weekly refresh cannot break it.
import { describe, it, expect } from 'vitest';
import diseasesRaw from '../data/diseases.json';
import useStore from '../src/store';
import {
  EDGE, EDGE_WORDS, edgeStops, edgeRanking, edgeTimeline, edgeCaptions, edgeCues, edgeFx, edgeLabelPlan, filmHero, ordinal,
} from '../src/utils/edgeStory';
import { FILM_HERO_ID } from '../src/utils/filmTimeline';
import { FILM_HERO_ID as FILM_HERO_REEXPORT } from '../src/components/OvertureSequence';
import { readFileSync } from 'node:fs';
import { minuteSubjects, labelIndexAt, PROLOGUE } from '../src/utils/minuteStory';
import { ringGroup, hasSphere, GROUP } from '../src/utils/lookState';
import { readMs } from '../src/utils/storyTiming';
import { plainName, plainSource } from '../src/content/plainWords';
import { fmtFull, fmtWord } from '../src/utils/captions';

const diseases = useStore.getState().diseases;
const N = diseases.length;
const isGlobal = (d) => ringGroup(d) === GROUP.GLOBAL;
const readS = (s) => readMs(s) / 1000;
const papersWords = (n) => `${fmtFull(n)} research paper${n === 1 ? '' : 's'}`;
const noStop = (s) => s.replace(/\.+$/, '');

// The rule, written again plainly: the stops with their roles, in order (a
// half with no disease that has a worldwide death count has no stop).
function expectedStopRoles(ds, hero) {
  const order = ds.map((d, i) => i).sort((a, b) => ds[b].papers - ds[a].papers || a - b);
  const half = Math.floor(order.length / 2);
  const first = order[0], last = order[order.length - 1];
  const pick = (ranks, skip) => ranks.filter((i) => !skip.includes(i) && isGlobal(ds[i]))
    .sort((a, b) => ds[b].mortality - ds[a].mortality || order.indexOf(a) - order.indexOf(b))[0];
  const inner = pick(order.slice(0, half), [first, hero, last]);
  const outer = pick(order.slice(half), [first, inner, last]);
  return [[first, 'centre'], [inner, 'inner'], [outer, 'outer'], [last, 'edge']]
    .filter(([i]) => i != null).map(([i, role]) => ({ i, role }));
}
const expectedStops = (ds, hero) => expectedStopRoles(ds, hero).map((s) => s.i);

describe('the stops', () => {
  const stops = edgeStops(diseases);

  it('follow the rule on the data as it is: the centre, the inner half, the outer half, the rim', () => {
    const want = expectedStopRoles(diseases, filmHero(diseases));
    expect(stops.map((s) => s.i)).toEqual(want.map((s) => s.i));
    expect(stops.map((s) => s.role)).toEqual(want.map((s) => s.role));
    const order = edgeRanking(diseases);
    for (const s of stops) expect(order[s.rank - 1]).toBe(s.i);
    const role = (r) => stops.find((s) => s.role === r);
    expect(role('centre').rank).toBe(1);
    if (role('edge')) expect(role('edge').rank).toBe(N);
    if (role('inner')) expect(role('inner').rank).toBeLessThanOrEqual(Math.floor(N / 2));
    if (role('outer')) expect(role('outer').rank).toBeGreaterThan(Math.floor(N / 2));
    for (const s of stops.filter((x) => x.role === 'inner' || x.role === 'outer')) expect(isGlobal(diseases[s.i])).toBe(true);
    expect(new Set(stops.map((s) => s.i)).size).toBe(stops.length);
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
    // The film's own id, read through the id map.
    expect(hero).toBe(useStore.getState().idMap[FILM_HERO_ID]);
    expect(diseases[hero].id).toBe(FILM_HERO_ID);
    expect(filmHero(diseases, useStore.getState().idMap)).toBe(hero);
    // Data without that id: the rule the hero answers to.
    const without = diseases.map((d) => (d.id === FILM_HERO_ID ? { ...d, id: `${d.id}-gone` } : d));
    expect(filmHero(without)).toBe(minuteSubjects(without).hero);
    expect(stops.map((s) => s.i)).not.toContain(hero === stops[0].i ? -1 : hero);
    // Make the hero the inner half's top: it is still skipped.
    const order = edgeRanking(diseases);
    const inner = stops.find((s) => s.role === 'inner');
    if (!inner) return;
    const innerTop = inner.i;
    const changed = edgeStops(diseases, innerTop);
    const want = expectedStopRoles(diseases, innerTop);
    expect(changed.map((s) => s.i)).toEqual(want.map((s) => s.i));
    expect(changed.map((s) => s.i)).not.toContain(innerTop);
    const ci = changed.find((s) => s.role === 'inner');
    if (ci) expect(order.indexOf(ci.i)).toBeLessThan(Math.floor(N / 2));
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

describe('the ordinal', () => {
  it('1st to 23rd, 101st, 111th to 113th, 121st', () => {
    const want = ['1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th', '9th', '10th', '11th', '12th', '13th',
      '14th', '15th', '16th', '17th', '18th', '19th', '20th', '21st', '22nd', '23rd'];
    expect(Array.from({ length: 23 }, (_, k) => ordinal(k + 1))).toEqual(want);
    expect([101, 111, 112, 113, 121].map(ordinal)).toEqual(['101st', '111th', '112th', '113th', '121st']);
    expect([94, 153, 102, 103, 211, 1000].map(ordinal)).toEqual(['94th', '153rd', '102nd', '103rd', '211th', '1000th']);
  });
});

describe('the words', () => {
  const stops = edgeStops(diseases);
  const { captions, T } = edgeTimeline(diseases, stops);
  const byId = Object.fromEntries(captions.map((c) => [c.id, c]));
  // By role, so a data set with a stop left out reads the same way.
  const stopOf = (role) => stops.find((s) => s.role === role);
  const d = (role) => diseases[stopOf(role).i];
  const roles = stops.map((s) => s.role);

  it('read as the script says, every number recomputed', () => {
    const ids = [roles[0], ...(roles.length > 1 ? ['outward'] : []), ...roles.slice(1), 'far', 'deaths', 'distance'];
    expect(captions.map((c) => c.id)).toEqual(ids);
    expect(byId.centre.lines).toEqual(['This map is arranged by how much each disease is studied.', 'At its centre: the disease the world studies most.']);
    expect(byId.centre.data).toBe(`${plainName(d('centre'))}: ${papersWords(d('centre').papers)}.`);
    expect(byId.centre.dataFrom).toBe(1);
    expect(byId.outward.lines).toEqual(['The further from the centre, the less a disease is studied.']);
    expect(byId.outward.data).toBeUndefined();
    for (const id of ['inner', 'outer'].filter((x) => stopOf(x))) {
      expect(byId[id].lines).toEqual([
        `${plainName(d(id))} is the ${ordinal(stopOf(id).rank)} most studied of ${N} diseases.`,
        `It kills ${fmtWord(d(id).mortality)} people a year.`,
      ]);
      expect(byId[id].data).toBe(`${papersWords(d(id).papers)}. ${noStop(plainSource(d(id)))}.`);
    }
    if (stopOf('edge')) {
      expect(byId.edge.lines).toEqual([`And at the very edge: ${plainName(d('edge'))}.`, `${papersWords(d('edge').papers)}. The least studied of all ${N}.`]);
      expect(byId.edge.data).toBe(`${noStop(plainSource(d('edge')))}.`);
    }
    expect(byId.far.lines).toEqual(['From out here, the centre of the map is far away.']);
    // The look back in two captions: where the death figures come from and
    // what a faint circle with no ball means, then what distance means.
    expect(byId.deaths.lines).toEqual(['Now size every disease by the people it kills.']);
    expect(byId.deaths.data).toBe('Deaths: the latest worldwide estimate for each disease.');
    expect(byId.deaths.data).toBe(EDGE_WORDS.deathsData);
    expect(byId.deaths.dataFrom).toBeUndefined();
    expect(byId.deaths.swap.data).toBe('A faint circle with no ball: a disease with no deaths to show.');
    expect(byId.deaths.swap.data).toBe(EDGE_WORDS.noBall);
    expect(EDGE_WORDS.noBall).toBe(PROLOGUE.noBall);
    expect(byId.distance.lines).toEqual([
      'Distance from the centre shows how little a disease is studied.',
      'It is not how many people it kills.',
    ]);
    expect(byId.distance.data).toBeUndefined();
    expect(byId.distance.swap).toBeUndefined();
    // No sphere wears a ring in this story: no line speaks of one.
    for (const c of captions) {
      for (const text of [...c.lines, c.data, c.swap && c.swap.data]) expect(String(text || '')).not.toMatch(/\bring/i);
    }
  });

  it('the rim stop says the truth about its deaths figure: none counted, no figure, or the source', () => {
    if (!stopOf('edge')) return;
    const e = d('edge');
    const g = ringGroup(e);
    const want = g === GROUP.ZERO_DEATHS ? 'Deaths: none counted under this disease worldwide.'
      : g === GROUP.GLOBAL ? `${noStop(plainSource(e))}.` : 'No worldwide death count.';
    expect(byId.edge.data).toBe(want);
    // The same stop made a zero row and a no-figure row.
    const zeroSrc = diseases.find((r) => ringGroup(r) === GROUP.ZERO_DEATHS).mortalitySource;
    const noneSrc = diseases.find((r) => ringGroup(r) === GROUP.NO_FIGURE).mortalitySource;
    const at = stopOf('edge').i;
    for (const [src, text] of [[zeroSrc, 'Deaths: none counted under this disease worldwide.'], [noneSrc, 'No worldwide death count.']]) {
      const rows = diseases.map((r, i) => (i === at ? { ...r, mortality: 0, mortalitySource: src } : r));
      expect(edgeCaptions(rows, stops).find((c) => c.id === 'edge').data).toBe(text);
    }
  });

  it('the deaths sizes are explained from the moment the sizes start to change', () => {
    expect(byId.deaths.t).toBeLessThanOrEqual(T.morph0);
    // Where the figures come from is the small line from the first line of the look back.
    const cues = edgeCues(captions, T.end);
    const first = cues.find((x) => x.t === byId.deaths.t && x.caption);
    expect(first.caption).toEqual({ lines: [EDGE_WORDS.deaths], data: EDGE_WORDS.deathsData });
    expect(byId.distance.t).toBeGreaterThanOrEqual(byId.deaths.end);
    expect(byId.distance.end).toBeLessThanOrEqual(T.pull0);
    expect(T.pull0).toBeCloseTo(Math.max(byId.distance.end + EDGE.GAP, T.morph1), 9);
  });

  it('say "research paper" in full the first time, and carry no em dash, section sign or "papers per death"', () => {
    const all = captions.flatMap((c) => [...c.lines, c.data || '', c.swap ? c.swap.data : '']).join('\n');
    const first = all.search(/papers?\b/);
    expect(all.slice(first - 9, first)).toBe('research ');
    expect(all).not.toMatch(/[—§]/);
    expect(all).not.toMatch(/papers per death/i);
    expect(all).not.toMatch(/practise/);
    expect(all).not.toMatch(/attention/i);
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
    roles.slice(1).forEach((id, k) => {
      expect(byId[id].t).toBe(T.seats[k + 1]);
      expect(byId[id].end).toBeLessThanOrEqual(T.outs[k + 1]);
    });
    expect(byId.centre.end).toBeLessThanOrEqual(T.outs[0]);
    expect(byId.outward.t).toBeGreaterThan(T.outs[0]);
    expect(byId.outward.end).toBeLessThanOrEqual(T.seats[1]);
    expect(byId.far.t).toBe(T.lookSeat);
    expect(byId.deaths.end).toBeLessThanOrEqual(T.pull0);
    expect(byId.distance.end).toBeLessThanOrEqual(T.pull0);
    for (let k = 0; k < T.seats.length; k++) expect(T.outs[k] - T.seats[k]).toBeGreaterThanOrEqual(EDGE.HOLD_MIN - 1e-9);
    for (let k = 1; k < T.seats.length; k++) expect(T.seats[k] - T.outs[k - 1]).toBeGreaterThanOrEqual(EDGE.LEG - 1e-9);
    expect(T.lookSeat - T.look0).toBeGreaterThanOrEqual(EDGE.LOOK_TRAVEL - 1e-9);
    expect(T.pull1).toBeCloseTo(T.pull0 + EDGE.PULL, 9);
    expect(T.end).toBeCloseTo(T.pull1 + EDGE.TAIL, 9);
    expect(T.acts).toEqual([0, T.open1, ...T.legs.slice(1), T.look0, T.pull0]);
    expect(T.legs[0]).toBe(T.open1);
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

  it('the look back swaps its small line for the faint circle line once it is read', () => {
    const d = captions.find((c) => c.id === 'deaths');
    expect(EDGE_WORDS.noBall).toBeTruthy();
    const swap = cues.find((x) => x.caption && x.caption.data === EDGE_WORDS.noBall);
    expect(swap.t).toBe(d.swap.t);
    expect(swap.caption.lines).toEqual(d.lines);
    expect(d.swap.t - d.t).toBeGreaterThanOrEqual(readS(EDGE_WORDS.deathsData) - 1e-9);
    // The faint circle line is up for its own reading time, and the sizes
    // have finished changing before it leaves.
    expect(d.end - d.swap.t).toBeGreaterThanOrEqual(readS(EDGE_WORDS.noBall) - 1e-9);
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

  it('allocates no function per frame', () => {
    const src = edgeFx.toString();
    expect(src).not.toMatch(/=>|function\s*\(/);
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
  const plan = edgeLabelPlan(stops, T, diseases);

  it('each stop is the subject while the camera is on it, the look back names 20 (phone 8) with the stops pinned', () => {
    stops.forEach((s, k) => {
      const a = plan.acts[labelIndexAt(plan, T.seats[k])];
      expect(a).toMatchObject({ subject: s.i, cap: 6, capPhone: 2 });
      expect(plan.acts[labelIndexAt(plan, T.outs[k] - 0.01)].subject).toBe(s.i);
    });
    const look = plan.acts[labelIndexAt(plan, T.lookSeat)];
    expect(plan.acts[labelIndexAt(plan, T.morph0 - 0.01)]).toBe(look);
    expect(look).toMatchObject({ subject: -1, cap: 20, capPhone: 8 });
    expect(look.pinned).toEqual(stops.map((s) => s.i));
    expect(plan.acts[labelIndexAt(plan, T.pull0)]).toBe(null);
    for (let k = 1; k < plan.times.length; k++) expect(plan.times[k]).toBeGreaterThan(plan.times[k - 1]);
  });

  it('in the deaths sizes only the stops that keep a sphere stay pinned, one array for the whole size change', () => {
    const look = plan.acts[labelIndexAt(plan, T.lookSeat)];
    const deaths = plan.acts[labelIndexAt(plan, T.morph0)];
    expect(deaths).not.toBe(look);
    expect(deaths).toMatchObject({ subject: -1, cap: 20, capPhone: 8 });
    const drawn = stops.filter((s) => hasSphere(ringGroup(diseases[s.i]))).map((s) => s.i);
    expect(deaths.pinned).toEqual(drawn);
    // The same act (and so the same array) from the size change to the flight home.
    for (let t = T.morph0; t < T.pull0; t += 0.25) expect(plan.acts[labelIndexAt(plan, t)]).toBe(deaths);
    // A stop with no sphere in those sizes is left out: make the edge stop one.
    const lastI = stops[stops.length - 1].i;
    const copy = diseases.map((d, i) => (i === lastI ? { ...d, mortality: 0 } : d));
    const p2 = edgeLabelPlan(stops, T, copy);
    expect(p2.acts[labelIndexAt(p2, T.morph0)].pinned).not.toContain(lastI);
    expect(p2.acts[labelIndexAt(p2, T.lookSeat)].pinned).toContain(lastI);
    // Without the data the plan is as before (no deaths act).
    expect(edgeLabelPlan(stops, T).acts.length).toBe(plan.acts.length - 1);
  });
});

it("the film's hero id is the film's own, and the story's imports reach no component, React or three", () => {
  expect(FILM_HERO_REEXPORT).toBe(FILM_HERO_ID);
  // Walk every relative import from edgeStory.js, as written in the sources.
  const root = new URL('../src/utils/', import.meta.url);
  const seen = new Set();
  const bad = [];
  const visit = (url) => {
    const key = url.href;
    if (seen.has(key)) return;
    seen.add(key);
    const src = readFileSync(url, 'utf8');
    for (const m of src.matchAll(/^\s*(?:import|export)\s[^'"]*?from\s+['"]([^'"]+)['"]/gm)) {
      const spec = m[1];
      if (!spec.startsWith('.')) { if (/^(react|three|@react-three|gsap|zustand)/.test(spec)) bad.push(`${key} -> ${spec}`); continue; }
      let next = new URL(spec, url);
      if (/\.jsx$/.test(next.pathname)) { bad.push(`${key} -> ${spec}`); continue; }
      if (!/\.(js|json)$/.test(next.pathname)) {
        try { readFileSync(new URL(`${next.href}.js`)); next = new URL(`${next.href}.js`); } catch (e) { bad.push(`${key} -> ${spec} (not a plain .js module)`); continue; }
      }
      if (next.pathname.endsWith('.json')) continue;
      visit(next);
    }
  };
  visit(new URL('edgeStory.js', root));
  expect(bad).toEqual([]);
  expect(seen.size).toBeGreaterThan(3);
});

it('the raw data file and the store agree on the count', () => {
  expect(diseasesRaw.length).toBe(N);
});
