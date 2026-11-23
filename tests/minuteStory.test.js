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
} from '../src/utils/minuteStory';
import { SECONDS_PER_YEAR } from '../src/utils/filmTimeline';
import { igniteWeights } from '../src/utils/igniteWeights';
import { ringGroup, GROUP } from '../src/utils/lookState';
import { mortalitySourceLabel } from '../src/utils/mortalityLabel';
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
  it('carries the agreed times', () => {
    expect(MINUTE).toEqual({
      CLOCK: 60, END: 65, DRAIN_END: 2.0, MORPH0: 1.0, MORPH1: 4.5, OPEN_LINE: 0.5,
      A_TRAVEL0: 5.0, A_SEAT: 9.0, A_LINE: 9.4, A_OUT: 17.0, B_SEAT: 21.0, B_LINE: 21.4,
      B_OUT: 30.0, WIDE_SEAT: 36.0, WIDE_LINE: 36.4, WIDE_OUT: 49.0, LIT0: 49.5,
      LIT_STEP: 0.45, LIT_RISE: 1.2, LIT_LINE: 50.0, PULL0: 60.0, PULL1: 63.6,
      UNMORPH0: 61.2, UNMORPH1: 62.6, LINE2_AFTER: 2.2,
    });
    expect(MINUTE_ACTS).toEqual([0, 5.0, 17.0, 30.0, 49.5, 60.0]);
    expect(FLASH).toEqual({ rise: 0.18, fall: 1.1 });
    expect(SPARK).toEqual({ rise: 0.1, fall: 0.9 });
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
      expect(fl[k].t).toBeGreaterThanOrEqual(0);
      expect(fl[k].t).toBeLessThan(MINUTE.CLOCK);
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
      expect(ts.length).toBe(ts.length ? Math.floor((MINUTE.CLOCK - ts[0]) / step - 1e-9) + 1 : 0);
      if (ts.length) expect(ts[0]).toBeLessThan(step);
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

  it('falls at (k + 0.5) / rate inside the minute', () => {
    const n = Math.max(0, Math.ceil(MINUTE.CLOCK * rate - 0.5));
    expect(sp.length).toBe(n);
    sp.forEach((e, k) => expect(e.t).toBeCloseTo((k + 0.5) / rate, 9));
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
  it('actAt and nextActTime walk the act list', () => {
    expect(actAt(0)).toBe(0);
    expect(actAt(4.99)).toBe(0);
    expect(actAt(5)).toBe(1);
    expect(actAt(49.5)).toBe(4);
    expect(actAt(64)).toBe(5);
    expect(nextActTime(0)).toBe(5);
    expect(nextActTime(5)).toBe(17);
    expect(nextActTime(31)).toBe(49.5);
    expect(nextActTime(60)).toBe(MINUTE.END);
  });

  it('clockAt is whole seconds 0..60', () => {
    expect(clockAt(0)).toBe(0);
    expect(clockAt(7.9)).toBe(7);
    expect(clockAt(63)).toBe(60);
  });

  it('tallyAt counts the events at or before t', () => {
    const fl = flashSchedule(diseases);
    const sp = sparkSchedule(diseases);
    expect(tallyAt(-1, fl, sp)).toEqual({ deaths: 0, papers: 0 });
    for (const t of [3, 12.5, 30, 59.99]) {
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
  const caps = minuteCaptions(diseases, subj, counts, false);
  const year = lastYear(diseases);

  function subjectLines(d) {
    return [
      `${d.label}. One death every ${intervalWords(deathInterval(d))}.`,
      `One new paper every ${intervalWords(paperInterval(d))}.`,
    ];
  }

  it('are six, in order, with the agreed times', () => {
    expect(caps.map((c) => c.t)).toEqual([0.5, 9.4, 21.4, 36.4, 50.0, 60.0]);
    expect(caps.map((c) => c.end)).toEqual([MINUTE.A_TRAVEL0, 17.0, 30.0, 49.0, 60.0, 64.3]);
  });

  it('reads as the brief says, every number recomputed', () => {
    expect(caps[0].lines).toEqual(['One minute, in real time.']);
    expect(caps[0].data).toBe('A red flash is one death. A white spark is one new paper.');
    for (const [c, i] of [[caps[1], subj.a], [caps[2], subj.b]]) {
      const d = diseases[i];
      expect(c.lines).toEqual(subjectLines(d));
      expect(c.lineTimes).toEqual([c.t, c.t + MINUTE.LINE2_AFTER]);
      expect(c.data).toBe(`${mortalitySourceLabel(d.mortalitySource, d.mortalityYear)} · PubMed, ${year}`);
    }
    const nGlobal = diseases.filter(isGlobal).length;
    expect(caps[3].lines).toEqual(['The same minute, across the whole map.']);
    expect(caps[3].data).toBe(`${fmtFull(nGlobal)} diseases with a global death figure. Some figures overlap.`);
    expect(caps[4].lines).toEqual([`${fmtFull(subj.lit.length)} diseases get the fewest papers for each death.`]);
    expect(caps[4].data).toBe('The lowest tenth by papers per death.');
    expect(caps[5].data).toBe(`Figures for different diseases can overlap. Papers: PubMed, ${year}.`);
  });

  it('every count in the last caption equals the schedules', () => {
    const nd = new Set(fl.map((e) => e.i)).size;
    const papers = sp.length === 1 ? '1 new paper' : `${fmtFull(sp.length)} new papers`;
    const deaths = fl.length === 1 ? '1 death' : `${fmtFull(fl.length)} deaths`;
    const across = nd === 1 ? '1 disease' : `${fmtFull(nd)} diseases`;
    expect(caps[5].lines).toEqual([`In that minute: ${deaths} across ${across}, ${papers}.`]);
    expect(counts).toEqual({ flashes: fl.length, sparks: sp.length, flashDiseases: nd });
  });

  it('says "1 new paper" for one spark', () => {
    const c = minuteCaptions(diseases, subj, { flashes: 40, sparks: 1, flashDiseases: 9 }, false);
    expect(c[5].lines[0]).toBe('In that minute: 40 deaths across 9 diseases, 1 new paper.');
  });

  it('the phone line has no white spark', () => {
    const c = minuteCaptions(diseases, subj, counts, true);
    expect(c[0].data).toBe("A flash is one death, at each disease's own rate.");
  });

  it('carries no em dash, no section sign and only recomputable numbers', () => {
    const allowed = new Set([
      String(year), fmtFull(fl.length), fmtFull(sp.length), fmtFull(counts.flashDiseases),
      fmtFull(diseases.filter(isGlobal).length), fmtFull(subj.lit.length),
    ]);
    for (const i of [subj.a, subj.b]) {
      const d = diseases[i];
      for (const w of [intervalWords(deathInterval(d)), intervalWords(paperInterval(d))]) {
        for (const n of w.match(/[\d.,]+/g)) allowed.add(n);
      }
      const src = mortalitySourceLabel(d.mortalitySource, d.mortalityYear) || '';
      for (const n of src.match(/\d[\d.,]*/g) || []) allowed.add(n);
    }
    for (const c of caps) {
      const text = [...c.lines, c.data || ''].join(' ');
      expect(text).not.toMatch(/—|§/);
      for (const n of text.match(/\d[\d,]*(\.\d+)?/g) || []) expect(allowed, `${n} in "${text}"`).toContain(n);
    }
  });

  it('degenerate data with no second subject (subjects.b is -1) drops that caption, no throw', () => {
    const ds = clone();
    const s0 = minuteSubjects(ds);
    // Only the highest death figure stays global: no other disease can be b.
    ds.forEach((d, i) => { if (i !== s0.hero) d.mortality = 0; });
    const s = minuteSubjects(ds);
    expect(s.b).toBe(-1);
    const c = minuteCaptions(ds, s, counts, false);
    expect(c.map((x) => x.id)).not.toContain('b');
    expect(c.map((x) => x.id)).toContain('a');
    expect(() => minuteCues(c)).not.toThrow();
    const none = minuteCaptions(ds, { ...s, a: -1 }, counts, false);
    expect(none.map((x) => x.id)).toEqual(['open', 'wide', 'lit', 'total']);
  });

  it('a subject with no new papers last year says so without a number', () => {
    const ds = clone();
    const s = minuteSubjects(ds);
    ds[s.a].yearlyPapers[ds[s.a].yearlyPapers.length - 1] = 0;
    const c = minuteCaptions(ds, s, counts, false);
    expect(c[1].lines[1]).toBe(`No new papers in ${lastYear(ds)}.`);
  });
});

describe('cues', () => {
  const subj = minuteSubjects(diseases);
  const caps = minuteCaptions(diseases, subj, minuteCounts(flashSchedule(diseases), sparkSchedule(diseases)), false);
  const cues = minuteCues(caps);

  it('are sorted and end with the finish at END', () => {
    for (let k = 1; k < cues.length; k++) expect(cues[k].t).toBeGreaterThanOrEqual(cues[k - 1].t);
    expect(cues[cues.length - 1]).toMatchObject({ t: MINUTE.END, id: 'end' });
  });

  it('show each caption line by line, then clear it unless the next takes over', () => {
    const shown = (t) => {
      let cap = null;
      for (const c of cues) if (c.t <= t && c.id === 'caption') cap = c.caption;
      return cap;
    };
    expect(shown(0.4)).toBe(null);
    expect(shown(0.5).lines).toEqual(caps[0].lines);
    expect(shown(9.5).lines).toEqual(caps[1].lines.slice(0, 1));
    expect(shown(9.4 + 2.2).lines).toEqual(caps[1].lines);
    expect(shown(9.4 + 2.2).data).toBe(caps[1].data);
    expect(shown(17.5)).toBe(null);
    expect(shown(55).lines).toEqual(caps[4].lines);
    expect(shown(60).lines).toEqual(caps[5].lines);
    expect(shown(64.5)).toBe(null);
    // One caption change per instant: caption (5) hands over to (6) at 60.
    const at60 = cues.filter((c) => c.t === 60 && c.id === 'caption');
    expect(at60.length).toBe(1);
  });

  it('each cue fires once even when the clock jumps', () => {
    const fired = new Set();
    const first = dueMinuteCues(cues, fired, 30);
    first.forEach((i) => fired.add(i));
    expect(first.length).toBe(cues.filter((c) => c.t <= 30).length);
    expect(dueMinuteCues(cues, fired, 30)).toEqual([]);
  });
});
