// "One minute": the pure numbers, the schedule and the captions. Every
// expectation that depends on the data is computed here from the same file by
// the same rule, never typed in: data/diseases.json is refreshed weekly.
import { describe, it, expect } from 'vitest';
import diseases from '../data/diseases.json';
import {
  MINUTE, MINUTE_ACTS, FLASH, SPARK,
  lastYear, deathInterval, paperInterval, intervalWords,
  minuteSubjects, flashSchedule, sparkSchedule, timesByDisease, minuteCounts,
  flashAt, sparkAt, litAt, minuteFx, minuteCaptions, minuteCues, dueMinuteCues,
  actAt, nextActTime, tallyAt, clockAt,
  PROLOGUE, RING_SMALL, exampleTimes, RING_CONTRAST, RING_NEAR, ringDrawnSmall, ringExampleOrder, exampleEvents,
  minuteLabelPlan, LABEL_CAPS, labelIndexAt,
} from '../src/utils/minuteStory';
import { readMs } from '../src/utils/storyTiming';
import { plainName, plainSource } from '../src/content/plainWords';
import { nR, nRM } from '../src/utils/helpers';
import { ringVisibility } from '../src/utils/lookState';
import { SECONDS_PER_YEAR } from '../src/utils/filmTimeline';
import { igniteWeights } from '../src/utils/igniteWeights';
import { ringGroup, GROUP } from '../src/utils/lookState';
import { fmtFull } from '../src/utils/captions';

const clone = () => diseases.map((d) => ({ ...d, yearlyPapers: [...d.yearlyPapers] }));
const lastPapers = (d) => d.yearlyPapers[d.yearlyPapers.length - 1];
const isGlobal = (d) => ringGroup(d) === GROUP.GLOBAL;
const ppd = (d) => d.papers / d.mortality;
const argBy = (list, score) => list.reduce((a, b) => (score(b) > score(a) ? b : a));

// The rules restated from the brief, independent of the module.
function expectSubjects(ds) {
  const idx = [...ds.keys()];
  const glob = idx.filter((i) => isGlobal(ds[i]));
  const hero = argBy(glob, (i) => ds[i].mortality);
  const a = argBy(idx, (i) => ds[i].papers);
  const b = argBy(glob.filter((i) => i !== hero && i !== a), (i) => -ppd(ds[i]));
  const { ember } = igniteWeights(ds);
  const lit = idx.filter((i) => ember[i] === 1).sort((x, y) => ppd(ds[x]) - ppd(ds[y]) || x - y);
  return { a, b, hero, lit };
}

describe('constants', () => {
  it('carries the agreed times, every time of the minute restated from PRE', () => {
    const P = MINUTE.PRE;
    expect(P).toBeGreaterThan(15);
    expect(P).toBeLessThan(40);
    // The ring caption holds its small line and its swap, each for its own
    // reading time (at least the 6.3 s it held before the swap was added),
    // rounded up to a tenth; the symbol caption and the minute follow it.
    const sec = (text) => readMs(text) / 1000;
    const ringHold = Math.max(6.3, Math.ceil((sec(PROLOGUE.ringData) + sec(PROLOGUE.ringSwap)) * 10 - 1e-6) / 10);
    const RING_OUT = 10.4 + ringHold;
    const near = (x) => Math.round(x * 1e6) / 1e6;
    expect(near(MINUTE.RING_OUT)).toBe(near(RING_OUT));
    expect(near(MINUTE.SYMBOL_LINE)).toBe(near(RING_OUT + 0.3));
    expect(near(MINUTE.SYMBOL_OUT)).toBe(near(RING_OUT + 8.5));
    expect(near(P)).toBe(near(RING_OUT + 8.8));
    expect(MINUTE).toEqual({
      PRE: P, CLOCK: 60, END: P + 68,
      NAMES_LINE: 0.5, NAMES_OUT: 4.6, SIZE_LINE: 4.9, SIZE_OUT: 10.1, RING_LINE: 10.4, RING_OUT: MINUTE.RING_OUT,
      SYMBOL_LINE: MINUTE.SYMBOL_LINE, SYMBOL_OUT: MINUTE.SYMBOL_OUT, APPROACH0: 10.4, APPROACH1: 14.4, EX_AFTER: 0.7,
      DRAIN_END: 2.0, MORPH0: 5.4, MORPH1: 8.9,
      OPEN_LINE: P + 0.2, A_TRAVEL0: P + 5.0, A_SEAT: P + 9.0, A_LINE: P + 9.0, A_OUT: P + 17.0,
      B_SEAT: P + 21.0, B_LINE: P + 21.0, B_OUT: P + 30.0, WIDE_SEAT: P + 36.0, WIDE_LINE: P + 36.4,
      WIDE_OUT: P + 49.0, LIT0: P + 49.5, LIT_STEP: 0.45, LIT_RISE: 1.2, LIT_LINE: P + 50.0,
      PULL0: P + 60.0, PULL1: P + 63.6, UNMORPH0: P + 61.2, UNMORPH1: P + 62.6, LAST_OUT: P + 67.3,
    });
    expect(MINUTE_ACTS).toEqual([0, P, P + 5.0, P + 17.0, P + 30.0, P + 49.5, P + 60.0]);
    expect(FLASH).toEqual({ rise: 0.18, fall: 1.1 });
    expect(SPARK).toEqual({ rise: 0.1, fall: 0.9 });
  });

  it('the prologue ends before the minute starts, the sizes change inside the size caption', () => {
    expect(MINUTE.SYMBOL_OUT).toBeLessThan(MINUTE.PRE);
    expect(MINUTE.MORPH0).toBeGreaterThan(MINUTE.SIZE_LINE);
    expect(MINUTE.MORPH1).toBeLessThan(MINUTE.SIZE_OUT);
    expect(MINUTE.APPROACH0).toBeGreaterThanOrEqual(MINUTE.RING_LINE);
    expect(MINUTE.APPROACH1).toBeLessThanOrEqual(MINUTE.RING_OUT);
  });
});

describe('intervals', () => {
  it('lastYear is the year of the last yearly papers value', () => {
    const d = diseases[0];
    expect(lastYear(diseases)).toBe(d.yearStart + d.yearlyPapers.length - 1);
  });

  it('deathInterval and paperInterval divide a year by the counts', () => {
    for (const d of diseases) {
      expect(deathInterval(d)).toBe(d.mortality > 0 ? SECONDS_PER_YEAR / d.mortality : Infinity);
      const p = lastPapers(d);
      expect(paperInterval(d)).toBe(p > 0 ? SECONDS_PER_YEAR / p : Infinity);
    }
    expect(deathInterval({ mortality: 0 })).toBe(Infinity);
    expect(paperInterval({ yearlyPapers: [3, 0] })).toBe(Infinity);
  });
});

describe('intervalWords', () => {
  const cases = [
    [3.5, '3.5 seconds'], [9.0, '9 seconds'], [84.6, '85 seconds'], [157.8, '3 minutes'],
    [468, '8 minutes'], [5574, '1 hour 33 minutes'], [7200, '2 hours'], [55560, '15 hours'],
    [57690, '16 hours'], [200000, '2 days'], [60, '60 seconds'], [1, '1 second'],
    [86400, '24 hours'], [129600, '2 days'],
    [3660, '61 minutes'], [5460, '1 hour 31 minutes'], [3600 * 2 + 60, '2 hours 1 minute'],
    [9.96, '10 seconds'], [0.5, '0.5 seconds'], [36000, '10 hours'], [400000, '5 days'],
  ];
  for (const [s, w] of cases) it(`${s} s reads "${w}"`, () => expect(intervalWords(s)).toBe(w));
  it('has no words for no interval', () => {
    expect(intervalWords(Infinity)).toBe(null);
    expect(intervalWords(NaN)).toBe(null);
  });
});

describe('minuteSubjects', () => {
  it('follows the rules on today\'s data', () => {
    expect(minuteSubjects(diseases)).toEqual(expectSubjects(diseases));
  });

  it('picks the hero the shader ignites (the full ignite weight)', () => {
    const { ignite } = igniteWeights(diseases);
    const { hero } = minuteSubjects(diseases);
    expect(ignite[hero]).toBeGreaterThanOrEqual(0.999);
  });

  it('a, b and hero are three different diseases and b has a global figure', () => {
    const s = minuteSubjects(diseases);
    expect(new Set([s.a, s.b, s.hero]).size).toBe(3);
    expect(isGlobal(diseases[s.b])).toBe(true);
    expect(isGlobal(diseases[s.hero])).toBe(true);
  });

  it('another disease given the most papers becomes a', () => {
    const ds = clone();
    const { a } = minuteSubjects(ds);
    const other = ds.findIndex((d, i) => i !== a && isGlobal(d) && d.mortality > 0);
    ds[other].papers = ds[a].papers + 1;
    const s = minuteSubjects(ds);
    expect(s.a).toBe(other);
    expect(s).toEqual(expectSubjects(ds));
  });

  it('a decile member losing its global figure leaves b and the flashes', () => {
    const ds = clone();
    const { b } = minuteSubjects(ds);
    ds[b].mortalitySource = 'No global estimate; national registries only';
    expect(ringGroup(ds[b])).toBe(GROUP.NOT_GLOBAL);
    const s = minuteSubjects(ds);
    expect(s.b).not.toBe(b);
    expect(s).toEqual(expectSubjects(ds));
    expect(flashSchedule(ds).some((e) => e.i === b)).toBe(false);
  });

  it('a decile member losing its figure entirely leaves the lit list', () => {
    const ds = clone();
    const { lit } = minuteSubjects(ds);
    const gone = lit[0];
    ds[gone].mortality = 0;
    const s = minuteSubjects(ds);
    expect(s.lit).not.toContain(gone);
    expect(s).toEqual(expectSubjects(ds));
  });

  it('lit is the ember decile ordered by papers per death', () => {
    const { lit } = minuteSubjects(diseases);
    const { ember } = igniteWeights(diseases);
    expect(lit.length).toBe([...ember].filter((e) => e === 1).length);
    for (let k = 1; k < lit.length; k++) {
      expect(ppd(diseases[lit[k]])).toBeGreaterThanOrEqual(ppd(diseases[lit[k - 1]]));
    }
  });
});

describe('flashSchedule', () => {
  const fl = flashSchedule(diseases);

  it('is sorted, inside the minute and only on global-figure diseases', () => {
    for (let k = 0; k < fl.length; k++) {
      expect(fl[k].t).toBeGreaterThanOrEqual(MINUTE.PRE);
      expect(fl[k].t).toBeLessThan(MINUTE.PRE + MINUTE.CLOCK);
      expect(isGlobal(diseases[fl[k].i])).toBe(true);
      if (k) expect(fl[k].t).toBeGreaterThanOrEqual(fl[k - 1].t);
    }
  });

  it('spaces each disease by its own death interval', () => {
    const by = timesByDisease(fl, diseases.length);
    for (let i = 0; i < diseases.length; i++) {
      const ts = by[i];
      if (!isGlobal(diseases[i])) { expect(ts.length).toBe(0); continue; }
      const step = deathInterval(diseases[i]);
      expect(ts.length).toBe(ts.length ? Math.floor((MINUTE.PRE + MINUTE.CLOCK - ts[0]) / step - 1e-9) + 1 : 0);
      if (ts.length) expect(ts[0] - MINUTE.PRE).toBeLessThan(step);
      for (let k = 1; k < ts.length; k++) expect(ts[k] - ts[k - 1]).toBeCloseTo(step, 9);
    }
  });

  it('totals about a minute of the global deaths', () => {
    const perMinute = diseases.filter(isGlobal).reduce((s, d) => s + d.mortality, 0) * 60 / SECONDS_PER_YEAR;
    const flooring = diseases.filter(isGlobal).length;
    expect(Math.abs(fl.length - perMinute)).toBeLessThanOrEqual(flooring);
  });

  it('all deaths halved: each disease flashes at half the rate', () => {
    const ds = clone();
    for (const d of ds) d.mortality /= 2;
    const by2 = timesByDisease(flashSchedule(ds), ds.length);
    const by1 = timesByDisease(fl, ds.length);
    for (let i = 0; i < ds.length; i++) {
      if (by2[i].length > 1) expect(by2[i][1] - by2[i][0]).toBeCloseTo(2 * deathInterval(diseases[i]), 6);
      expect(by2[i].length).toBeLessThanOrEqual(Math.ceil(by1[i].length / 2) + 1);
    }
  });

  it('is the same on every call', () => {
    expect(flashSchedule(diseases)).toEqual(fl);
  });
});

describe('sparkSchedule', () => {
  const sp = sparkSchedule(diseases);
  const total = diseases.reduce((s, d) => s + lastPapers(d), 0);
  const rate = total / SECONDS_PER_YEAR;

  it('falls at PRE + (k + 0.5) / rate inside the minute', () => {
    const n = Math.max(0, Math.ceil(MINUTE.CLOCK * rate - 0.5));
    expect(sp.length).toBe(n);
    sp.forEach((e, k) => expect(e.t).toBeCloseTo(MINUTE.PRE + (k + 0.5) / rate, 9));
  });

  it('lands only on diseases with papers in the last year', () => {
    for (const e of sp) expect(lastPapers(diseases[e.i])).toBeGreaterThan(0);
  });

  it('a disease with 0 papers last year never gets a spark', () => {
    const ds = clone();
    const hit = sp.length ? sp[0].i : 0;
    ds[hit].yearlyPapers[ds[hit].yearlyPapers.length - 1] = 0;
    expect(paperInterval(ds[hit])).toBe(Infinity);
    for (const e of sparkSchedule(ds)) expect(e.i).not.toBe(hit);
  });

  it('a pick is weighted by last year\'s papers', () => {
    // Many draws through the same pick: the share of the largest tracks its weight.
    const big = argBy([...diseases.keys()], (i) => lastPapers(diseases[i]));
    const ds = clone();
    const n = 4000;
    // Scale the year up so the minute holds n sparks.
    const scale = (n / 60) * SECONDS_PER_YEAR / total;
    for (const d of ds) d.yearlyPapers[d.yearlyPapers.length - 1] *= scale;
    const many = sparkSchedule(ds);
    const share = many.filter((e) => e.i === big).length / many.length;
    expect(share).toBeCloseTo(lastPapers(diseases[big]) / total, 1);
  });
});

describe('envelopes', () => {
  it('flashAt rises over 0.18 s and falls over 1.1 s, taking the largest', () => {
    expect(flashAt(0.9, [1])).toBe(0);
    expect(flashAt(1, [1])).toBe(0);
    expect(flashAt(1.18, [1])).toBeCloseTo(1, 9);
    expect(flashAt(1.18 + 1.1, [1])).toBe(0);
    expect(flashAt(1.18 + 0.55, [1])).toBeCloseTo(0.5, 6);
    // Two events close together: the newer one at its peak wins.
    expect(flashAt(1.5, [1, 1.32])).toBeCloseTo(1, 9);
    expect(flashAt(5, [])).toBe(0);
  });

  it('sparkAt rises over 0.1 s and falls over 0.9 s', () => {
    expect(sparkAt(2.1, [2])).toBeCloseTo(1, 9);
    expect(sparkAt(3.0, [2])).toBe(0);
    expect(sparkAt(2.55, [2])).toBeCloseTo(0.5, 6);
  });

  it('litAt ramps in order and leaves across the pull-back', () => {
    expect(litAt(MINUTE.LIT0 - 0.01, 0)).toBe(0);
    expect(litAt(MINUTE.LIT0 + MINUTE.LIT_RISE, 0)).toBeCloseTo(1, 9);
    const s2 = MINUTE.LIT0 + 2 * MINUTE.LIT_STEP;
    expect(litAt(s2, 2)).toBe(0);
    expect(litAt(s2 + MINUTE.LIT_RISE / 2, 2)).toBeCloseTo(0.5, 6);
    expect(litAt(MINUTE.PULL0, 0)).toBeCloseTo(1, 9);
    expect(litAt(MINUTE.UNMORPH1, 0)).toBe(0);
    expect(litAt(MINUTE.END, 0)).toBe(0);
    expect(litAt(55, -1)).toBe(0);
    expect(litAt(0, 0)).toBe(0);
  });
});

describe('minuteFx', () => {
  const at = (t) => minuteFx(t, {});

  it('is at rest at 0 and at END', () => {
    for (const t of [0, MINUTE.END, MINUTE.END + 5]) {
      expect(at(t)).toEqual({ desat: 0, morph: null, glowSuppress: 0, ember: 1 });
    }
  });

  it('is drained and in deaths sizes from MORPH1 to UNMORPH0', () => {
    for (let t = MINUTE.MORPH1; t <= MINUTE.UNMORPH0; t += 0.5) {
      expect(at(t)).toEqual({ desat: 1, morph: 1, glowSuppress: 1, ember: 0 });
    }
  });

  it('every channel stays within 0..1 and is continuous', () => {
    let prev = at(0);
    for (let t = 0.01; t <= MINUTE.END; t += 0.01) {
      const o = at(t);
      for (const k of ['desat', 'glowSuppress', 'ember']) {
        expect(o[k]).toBeGreaterThanOrEqual(0);
        expect(o[k]).toBeLessThanOrEqual(1);
        expect(Math.abs(o[k] - prev[k])).toBeLessThan(0.05);
      }
      if (o.morph != null && prev.morph != null) expect(Math.abs(o.morph - prev.morph)).toBeLessThan(0.05);
      prev = o;
    }
  });

  it('writes into the object it is given', () => {
    const o = {};
    expect(minuteFx(30, o)).toBe(o);
  });
});

describe('acts, clock and tally', () => {
  const P = MINUTE.PRE;
  it('actAt and nextActTime walk the act list, the prologue being act 0', () => {
    expect(actAt(0)).toBe(0);
    expect(actAt(P - 0.01)).toBe(0);
    expect(actAt(P)).toBe(1);
    expect(actAt(P + 5)).toBe(2);
    expect(actAt(P + 49.5)).toBe(5);
    expect(actAt(P + 64)).toBe(6);
    expect(nextActTime(0)).toBe(P);
    expect(nextActTime(P)).toBe(P + 5);
    expect(nextActTime(P + 31)).toBe(P + 49.5);
    expect(nextActTime(P + 60)).toBe(MINUTE.END);
  });

  it('clockAt holds 0:00 through the prologue, then whole seconds 0..60', () => {
    expect(clockAt(0)).toBe(0);
    expect(clockAt(P - 0.01)).toBe(0);
    expect(clockAt(P + 7.9)).toBe(7);
    expect(clockAt(P + 63)).toBe(60);
    expect(clockAt(MINUTE.END)).toBe(60);
  });

  it('tallyAt counts the events at or before t, from PRE', () => {
    const fl = flashSchedule(diseases);
    const sp = sparkSchedule(diseases);
    expect(tallyAt(-1, fl, sp)).toEqual({ deaths: 0, papers: 0 });
    expect(tallyAt(P - 0.001, fl, sp)).toEqual({ deaths: 0, papers: 0 });
    for (const t of [P + 3, P + 12.5, P + 30, P + 59.99]) {
      expect(tallyAt(t, fl, sp)).toEqual({
        deaths: fl.filter((e) => e.t <= t).length,
        papers: sp.filter((e) => e.t <= t).length,
      });
    }
    expect(tallyAt(MINUTE.END, fl, sp)).toEqual({ deaths: fl.length, papers: sp.length });
    if (fl.length) expect(tallyAt(fl[0].t, fl, sp).deaths).toBeGreaterThanOrEqual(1);
  });
});

describe('captions', () => {
  const subj = minuteSubjects(diseases);
  const fl = flashSchedule(diseases);
  const sp = sparkSchedule(diseases);
  const counts = minuteCounts(fl, sp);
  const caps = minuteCaptions(diseases, subj, counts);
  const year = lastYear(diseases);
  const P = MINUTE.PRE;
  const byId = Object.fromEntries(caps.map((c) => [c.id, c]));
  const sec = (text) => readMs(text) / 1000;

  function subjectLines(d, only) {
    return [
      `${plainName(d)} kills one person every ${intervalWords(deathInterval(d))}.`,
      `A new research paper on it appears ${only ? 'only ' : ''}every ${intervalWords(paperInterval(d))}.`,
    ];
  }
  const sourceLine = (d) => `${plainSource(d).replace(/\.+$/, '')}. Research papers: PubMed, ${year}.`;

  it('are ten, in order: the prologue, then the minute', () => {
    expect(caps.map((c) => c.id)).toEqual(['names', 'size', 'ring', 'symbol', 'open', 'a', 'b', 'wide', 'lit', 'total']);
    for (let k = 1; k < caps.length; k++) expect(caps[k].t).toBeGreaterThanOrEqual(caps[k - 1].end);
    // The prologue's four end before the clock starts; the minute's open is at 0:00.
    for (const id of ['names', 'size', 'ring', 'symbol']) expect(byId[id].end).toBeLessThanOrEqual(P);
    expect(byId.open.t).toBeGreaterThanOrEqual(P);
    expect(byId.open.t).toBeLessThan(P + 1);
    // Each close caption while its pass plays, the finale's during the
    // ignition, the last one after the minute and before the end.
    expect(byId.a.t).toBeGreaterThanOrEqual(MINUTE.A_SEAT);
    expect(byId.a.t).toBeLessThan(MINUTE.A_OUT);
    expect(byId.b.t).toBeGreaterThanOrEqual(MINUTE.B_SEAT);
    expect(byId.b.t).toBeLessThan(MINUTE.B_OUT);
    expect(byId.lit.t).toBeGreaterThanOrEqual(MINUTE.LIT0);
    expect(byId.total.t).toBe(MINUTE.PULL0);
    expect(byId.total.end).toBeLessThanOrEqual(MINUTE.END - 0.5);
  });

  it('each line is up for its reading time before the next comes, and the small line for its own', () => {
    for (const c of caps) {
      for (let k = 0; k + 1 < c.lines.length; k++) {
        expect(c.lineTimes[k + 1] - c.lineTimes[k], `${c.id} line ${k}`).toBeGreaterThanOrEqual(sec(c.lines[k]) - 1e-9);
      }
      const until = c.swap ? c.swap.t : c.end;
      const last = c.lines.length - 1;
      expect(until - c.lineTimes[last], `${c.id} last line`).toBeGreaterThanOrEqual(sec(c.lines[last]) - 1e-9);
      if (c.data) expect(until - c.lineTimes[c.dataFrom || 0], `${c.id} small line`).toBeGreaterThanOrEqual(sec(c.data) - 1e-9);
      if (c.swap) expect(c.end - c.swap.t, `${c.id} swapped line`).toBeGreaterThanOrEqual(sec(c.swap.data) - 1e-9);
    }
  });

  it('the prologue reads as the brief says', () => {
    expect(byId.names.lines).toEqual(['Every ball on this map is one disease.']);
    expect(byId.names.data).toBe(`${fmtFull(diseases.length)} diseases. The largest ones carry their names.`);
    expect(byId.size.lines).toEqual(["Now a ball's size shows how many people it kills each year."]);
    expect(byId.size.data).toBe('Deaths: the latest worldwide estimate for each disease.');
    expect(byId.ring.lines).toEqual(['The thin ring around a ball shows how much it is studied.']);
    expect(byId.ring.data).toBe('More research papers, a bigger ring. Counted in PubMed, the main index of medical research.');
    expect(byId.ring.swap.data).toBe('An empty ring: no deaths to show for that disease. A dashed ring: no worldwide death count.');
    expect(PROLOGUE.ringSwap).toBe(byId.ring.swap.data);
    // The swap comes once the small line has been read, and is read in turn
    // before the ring caption ends; all of it inside the prologue.
    expect(byId.ring.swap.t - byId.ring.t).toBeGreaterThanOrEqual(sec(byId.ring.data) - 1e-9);
    expect(byId.ring.end - byId.ring.swap.t).toBeGreaterThanOrEqual(sec(byId.ring.swap.data) - 1e-9);
    expect(byId.ring.end).toBeLessThanOrEqual(MINUTE.RING_OUT + 1e-9);
    expect(byId.symbol.lines).toEqual([
      'A red flash: one person has just died of that disease.',
      'A white spark on a ring: one new research paper.',
    ]);
    expect(byId.symbol.data).toBeUndefined();
    expect(PROLOGUE.flash).toBe(byId.symbol.lines[0]);
  });

  it('the example flash comes with its line and the spark with its own, both inside the prologue', () => {
    const c = byId.symbol;
    const ex = exampleTimes(caps);
    expect(ex.flash).toBeCloseTo(c.lineTimes[0] + MINUTE.EX_AFTER, 9);
    expect(ex.spark).toBeCloseTo(c.lineTimes[1] + MINUTE.EX_AFTER, 9);
    expect(ex.flash + FLASH.rise + FLASH.fall).toBeLessThanOrEqual(c.lineTimes[1]);
    expect(ex.spark + SPARK.rise + SPARK.fall).toBeLessThanOrEqual(c.end);
    expect(exampleTimes([])).toBe(null);
  });

  it('the minute reads as the brief says, every number recomputed', () => {
    expect(byId.open.lines).toEqual(['One real minute starts now.']);
    expect(byId.open.data).toBeUndefined();
    const a = diseases[subj.a], b = diseases[subj.b];
    expect(byId.a.lines).toEqual(subjectLines(a, false));
    expect(byId.a.data).toBe(sourceLine(a));
    expect(byId.b.lines).toEqual(subjectLines(b, true));
    if (ringDrawnSmall(b)) {
      expect(byId.b.data).toBe(RING_SMALL);
      expect(byId.b.swap.data).toBe(sourceLine(b));
    } else expect(byId.b.data).toBe(sourceLine(b));
    const nGlobal = diseases.filter(isGlobal).length;
    expect(byId.wide.lines).toEqual(['The same minute, for every disease on the map.']);
    expect(byId.wide.data).toBe(`Each flash is one death. ${fmtFull(nGlobal)} diseases have a worldwide death count.`);
    expect(byId.lit.lines).toEqual([`These ${fmtFull(subj.lit.length)} diseases get the least research for every death.`]);
    expect(byId.lit.data).toBe('They light up one by one, with their names.');
    expect(byId.total.data).toBe(`Some deaths are counted under more than one disease. Research papers: PubMed, ${year}.`);
  });

  it('a third cue explains a ring drawn smaller than its sphere, only then', () => {
    const b = diseases[subj.b];
    const small = nR(b.papers) < nRM(b.mortality) && ringVisibility(nRM(b.mortality), nR(b.papers)) > 0;
    expect(ringDrawnSmall(b)).toBe(small);
    if (small) {
      // The ring sentence is the small line from the second line on; the
      // source line is the swap.
      expect(byId.b.data).toBe(RING_SMALL);
      expect(byId.b.dataFrom).toBe(1);
      expect(byId.b.swap).toEqual({ t: expect.any(Number), data: sourceLine(b) });
    } else expect(byId.b.swap).toBeUndefined();
    expect(RING_SMALL).toBe('Its ring is small because it is studied so little.');
    expect(byId.a.swap).toBeUndefined();
    // B with its papers raised past its deaths size: no third cue.
    const ds = clone();
    ds[subj.b].papers = ds[subj.b].papers * 100;
    const c = minuteCaptions(ds, subj, counts).find((x) => x.id === 'b');
    expect(c.swap).toBeUndefined();
    expect(c.data).toBe(sourceLine(ds[subj.b]));
  });

  it('the ring sentence is on screen for its reading time while the camera still holds on B', () => {
    // Today's data and an altered copy where B's ring is drawn small.
    const ds = clone();
    if (!ringDrawnSmall(ds[subj.b])) ds[subj.b].papers = Math.max(1, Math.round(ds[subj.b].papers / 100));
    for (const rows of [diseases, ds]) {
      const s = minuteSubjects(rows);
      const b = rows[s.b];
      if (!ringDrawnSmall(b)) continue;
      const c = minuteCaptions(rows, s, minuteCounts(flashSchedule(rows), sparkSchedule(rows))).find((x) => x.id === 'b');
      const cues = minuteCues([c]);
      // From the cues: when the ring sentence first shows and when it leaves.
      const on = cues.find((x) => x.caption && x.caption.data === RING_SMALL);
      const off = cues.find((x) => x.t > on.t && (!x.caption || x.caption.data !== RING_SMALL));
      expect(on.t).toBe(c.lineTimes[1]);
      expect(Math.min(off.t, MINUTE.B_OUT) - on.t).toBeGreaterThanOrEqual(sec(RING_SMALL) - 1e-9);
    }
  });

  it('every count in the last caption equals the schedules', () => {
    const nd = new Set(fl.map((e) => e.i)).size;
    const papers = sp.length === 1 ? '1 new research paper' : `${fmtFull(sp.length)} new research papers`;
    const deaths = fl.length === 1 ? '1 death' : `${fmtFull(fl.length)} deaths`;
    const across = nd === 1 ? '1 disease' : `${fmtFull(nd)} diseases`;
    expect(byId.total.lines).toEqual([`In that minute: ${deaths}, across ${across}.`, `And ${papers}.`]);
    expect(counts).toEqual({ flashes: fl.length, sparks: sp.length, flashDiseases: nd });
  });

  it('says "1 new research paper" for one spark', () => {
    const c = minuteCaptions(diseases, subj, { flashes: 40, sparks: 1, flashDiseases: 9 });
    expect(c.find((x) => x.id === 'total').lines).toEqual(['In that minute: 40 deaths, across 9 diseases.', 'And 1 new research paper.']);
  });

  it('carries no em dash, no section sign, never "papers per death", and only recomputable numbers', () => {
    const allowed = new Set([
      String(year), fmtFull(fl.length), fmtFull(sp.length), fmtFull(counts.flashDiseases),
      fmtFull(diseases.filter(isGlobal).length), fmtFull(subj.lit.length), fmtFull(diseases.length),
    ]);
    for (const i of [subj.a, subj.b]) {
      const d = diseases[i];
      for (const w of [intervalWords(deathInterval(d)), intervalWords(paperInterval(d))]) {
        for (const n of w.match(/[\d.,]+/g)) allowed.add(n);
      }
      for (const n of plainSource(d).match(/\d[\d.,]*/g) || []) allowed.add(n.replace(/[.,]$/, ''));
    }
    for (const c of caps) {
      const text = [...c.lines, c.data || '', c.swap ? c.swap.data : ''].join(' ');
      expect(text).not.toMatch(/—|§/);
      expect(text).not.toMatch(/papers per death/i);
      for (const n of text.match(/\d[\d,]*(\.\d+)?/g) || []) expect(allowed, `${n} in "${text}"`).toContain(n);
    }
  });

  it('says "research paper" in full before it ever says "paper" alone', () => {
    const words = caps.flatMap((c) => [...c.lines, c.data || '', c.swap ? c.swap.data : '']).join(' ');
    const first = words.search(/paper/i);
    expect(words.slice(first - 9, first + 5).toLowerCase()).toBe('research paper');
  });

  it('degenerate data with no second subject (subjects.b is -1) drops that caption, no throw', () => {
    const ds = clone();
    const s0 = minuteSubjects(ds);
    // Only the highest death figure stays global: no other disease can be b.
    ds.forEach((d, i) => { if (i !== s0.hero) d.mortality = 0; });
    const s = minuteSubjects(ds);
    expect(s.b).toBe(-1);
    const c = minuteCaptions(ds, s, counts);
    expect(c.map((x) => x.id)).not.toContain('b');
    expect(c.map((x) => x.id)).toContain('a');
    expect(() => minuteCues(c)).not.toThrow();
    const none = minuteCaptions(ds, { ...s, a: -1 }, counts);
    expect(none.map((x) => x.id)).toEqual(['names', 'size', 'ring', 'symbol', 'open', 'wide', 'lit', 'total']);
  });

  it('a subject with no new papers last year or no worldwide count says so without a number', () => {
    const ds = clone();
    const s = minuteSubjects(ds);
    ds[s.a].yearlyPapers[ds[s.a].yearlyPapers.length - 1] = 0;
    ds[s.a].mortalitySource = 'No global estimate; national registries only';
    const c = minuteCaptions(ds, s, counts).find((x) => x.id === 'a');
    expect(c.lines).toEqual([`${plainName(ds[s.a])} has no worldwide death count.`, `No new research papers on it in ${lastYear(ds)}.`]);
    expect(c.data).toBe(`No worldwide death count. Research papers: PubMed, ${lastYear(ds)}.`);
  });

  it('a subject whose worldwide estimate is zero deaths says none are counted, not that there is no count', () => {
    const ds = clone();
    const s = minuteSubjects(ds);
    const zero = diseases.find((d) => ringGroup(d) === GROUP.ZERO_DEATHS);
    ds[s.a].mortality = 0;
    ds[s.a].mortalitySource = zero.mortalitySource;
    const c = minuteCaptions(ds, s, counts).find((x) => x.id === 'a');
    expect(c.lines[0]).toBe(`${plainName(ds[s.a])} has no deaths counted under it worldwide.`);
    expect(c.data).toBe(`Deaths: none counted under this disease worldwide. Research papers: PubMed, ${lastYear(ds)}.`);
  });
});

describe('cues', () => {
  const subj = minuteSubjects(diseases);
  const caps = minuteCaptions(diseases, subj, minuteCounts(flashSchedule(diseases), sparkSchedule(diseases)));
  const cues = minuteCues(caps);
  const shown = (t) => {
    let cap = null;
    for (const c of cues) if (c.t <= t && c.id === 'caption') cap = c.caption;
    return cap;
  };

  it('are sorted and end with the finish at END', () => {
    for (let k = 1; k < cues.length; k++) expect(cues[k].t).toBeGreaterThanOrEqual(cues[k - 1].t);
    expect(cues[cues.length - 1]).toMatchObject({ t: MINUTE.END, id: 'end' });
  });

  it('show one caption at a time, line by line, then clear it unless the next takes over', () => {
    expect(shown(caps[0].t - 0.01)).toBe(null);
    for (const c of caps) {
      c.lineTimes.forEach((lt, k) => {
        const mid = k + 1 < c.lineTimes.length ? (lt + c.lineTimes[k + 1]) / 2 : (lt + (c.swap ? c.swap.t : c.end)) / 2;
        expect(shown(mid).lines, `${c.id} ${k}`).toEqual(c.lines.slice(0, k + 1));
        expect(shown(mid).data).toBe(k >= (c.dataFrom || 0) ? c.data : undefined);
      });
      if (c.swap) {
        const s = shown((c.swap.t + c.end) / 2);
        expect(s.lines).toEqual(c.lines);
        expect(s.data).toBe(c.swap.data);
      }
    }
    // Between captions that do not meet, nothing.
    for (let k = 1; k < caps.length; k++) {
      if (caps[k].t > caps[k - 1].end) expect(shown((caps[k].t + caps[k - 1].end) / 2)).toBe(null);
    }
    expect(shown(MINUTE.END - 0.01)).toBe(null);
    // One caption change per instant.
    const at = new Map();
    for (const c of cues) if (c.id === 'caption') at.set(c.t, (at.get(c.t) || 0) + 1);
    for (const n of at.values()) expect(n).toBe(1);
  });

  it('each cue fires once even when the clock jumps', () => {
    const fired = new Set();
    const first = dueMinuteCues(cues, fired, MINUTE.PRE + 30);
    first.forEach((i) => fired.add(i));
    expect(first.length).toBe(cues.filter((c) => c.t <= MINUTE.PRE + 30).length);
    expect(dueMinuteCues(cues, fired, MINUTE.PRE + 30)).toEqual([]);
  });
});

describe('the prologue example', () => {
  const subj = minuteSubjects(diseases);

  it('candidates have a worldwide count, are not a close subject, and a ring clearly off the sphere; a ring near the ball first, then outside, then inside', () => {
    const order = ringExampleOrder(diseases, subj);
    expect(order.length).toBeGreaterThan(0);
    const want = [...diseases.keys()].filter((i) => isGlobal(diseases[i]) && i !== subj.a && i !== subj.b &&
      Math.abs(nR(diseases[i].papers) / nRM(diseases[i].mortality) - 1) >= RING_CONTRAST);
    expect([...order].sort((x, y) => x - y)).toEqual(want);
    const ratio = (i) => nR(diseases[i].papers) / nRM(diseases[i].mortality);
    const rank = (i) => (ratio(i) >= RING_NEAR.min && ratio(i) <= RING_NEAR.max ? 0 : ratio(i) > 1 ? 1 : 2);
    for (let k = 1; k < order.length; k++) {
      const a = order[k - 1], b = order[k];
      if (rank(a) === rank(b)) expect(nRM(diseases[a].mortality)).toBeGreaterThanOrEqual(nRM(diseases[b].mortality));
      else expect(rank(a)).toBeLessThan(rank(b));
    }
    expect(RING_NEAR).toEqual({ min: 1.4, max: 2.5 });
  });

  it('its flash and spark are not counted', () => {
    const caps = minuteCaptions(diseases, subj, minuteCounts(flashSchedule(diseases), sparkSchedule(diseases)));
    const i = ringExampleOrder(diseases, subj)[0];
    expect(exampleEvents(i, caps)).toEqual({ i, ...exampleTimes(caps) });
    const fl = flashSchedule(diseases), sp = sparkSchedule(diseases);
    expect(fl.some((e) => e.t < MINUTE.PRE)).toBe(false);
    expect(sp.some((e) => e.t < MINUTE.PRE)).toBe(false);
    expect(tallyAt(MINUTE.PRE - 0.001, fl, sp)).toEqual({ deaths: 0, papers: 0 });
    expect(minuteCounts(fl, sp)).toEqual({ flashes: fl.length, sparks: sp.length, flashDiseases: new Set(fl.map((e) => e.i)).size });
    expect(exampleEvents(-1, caps)).toBe(null);
  });
});

describe('names per act', () => {
  const subj = minuteSubjects(diseases);
  const caps = minuteCaptions(diseases, subj, minuteCounts(flashSchedule(diseases), sparkSchedule(diseases)));
  const ex = ringExampleOrder(diseases, subj)[0];
  const plan = minuteLabelPlan(subj, caps, ex);

  it('the brief\'s names for each act, null from the release on', () => {
    expect(plan.acts.length).toBe(8);
    expect(plan.acts[0]).toEqual({ subject: -1, pinned: [], cap: 14, capPhone: 6 });
    expect(plan.acts[1]).toEqual({ subject: ex, pinned: [], cap: 6, capPhone: 2 });
    expect(plan.acts[2]).toBe(plan.acts[0]);
    expect(plan.acts[3]).toEqual({ subject: subj.a, pinned: [], cap: 6, capPhone: 2 });
    expect(plan.acts[4]).toEqual({ subject: subj.b, pinned: [], cap: 6, capPhone: 2 });
    expect(plan.acts[5]).toEqual({ subject: -1, pinned: [], cap: 24, capPhone: 8 });
    expect(plan.acts[6]).toEqual({ subject: -1, pinned: [], cap: 24, capPhone: 8 });
    expect(plan.acts[6].pinned).toBe(plan.pinned);
    expect(plan.acts[7]).toBe(null);
    // No example: the prologue's names carry through the approach.
    expect(minuteLabelPlan(subj, caps, -1).acts[1]).toEqual(plan.acts[0]);
    expect(LABEL_CAPS).toEqual({ prologue: { cap: 14, capPhone: 6 }, close: { cap: 6, capPhone: 2 }, wide: { cap: 24, capPhone: 8 } });
  });

  it('the names change at the act times, B\'s kept until its caption has ended', () => {
    const capB = caps.find((c) => c.id === 'b');
    const open = caps.find((c) => c.id === 'open');
    const tWide = Math.min(Math.max(MINUTE.B_OUT, capB.end), MINUTE.LIT0);
    const want = [0, MINUTE.APPROACH0, open.t, MINUTE.A_TRAVEL0, MINUTE.A_OUT, tWide, MINUTE.LIT0, MINUTE.PULL0];
    expect(plan.times).toEqual(want);
    // The example is named from the moment the camera starts toward it until
    // the open line, through the ring, flash and spark captions.
    for (const id of ['ring', 'symbol']) {
      const c = caps.find((x) => x.id === id);
      expect(labelIndexAt(plan, c.t)).toBe(1);
      expect(labelIndexAt(plan, c.end - 0.01)).toBe(1);
    }
    expect(labelIndexAt(plan, caps.find((x) => x.id === 'size').t)).toBe(0);
    expect(labelIndexAt(plan, open.t)).toBe(2);
    expect(labelIndexAt(plan, MINUTE.B_OUT + 0.01)).toBe(capB.end > MINUTE.B_OUT ? 4 : 5);
    expect(labelIndexAt(plan, tWide)).toBe(5);
    expect(labelIndexAt(plan, 0)).toBe(0);
    expect(labelIndexAt(plan, MINUTE.END)).toBe(7);
  });

  it('pins each finale disease from the moment it starts to light', () => {
    expect(plan.pins.map((p) => p.i)).toEqual(subj.lit);
    plan.pins.forEach((p, k) => {
      expect(p.t).toBeCloseTo(MINUTE.LIT0 + k * MINUTE.LIT_STEP, 9);
      expect(litAt(p.t, k)).toBe(0);
      expect(litAt(p.t + 0.05, k)).toBeGreaterThan(0);
    });
  });
});
