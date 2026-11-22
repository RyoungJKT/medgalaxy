import { describe, it, expect } from 'vitest';
import { legendKey } from '../src/utils/legendKey';
import { perParticle } from '../src/utils/lookState';

const n = (v) => v.toLocaleString('en-US');

describe('legendKey', () => {
  it('papers view at level 0', () => {
    expect(legendKey({ view: 'papers', level: 0 })).toEqual(['Sphere = papers on record', '1 mote = 1,000 papers']);
  });
  it('deaths view at level 0', () => {
    expect(legendKey({ view: 'deaths', level: 0 })).toEqual([
      'Sphere = deaths a year', 'Ring = papers on record', '1 ember = 10,000 deaths a year',
    ]);
  });
  it('tm view', () => {
    expect(legendKey({ view: 'tm', level: 0 })).toEqual(['Sphere = papers that year']);
  });
  it('level 1 doubles the numbers, computed from perParticle(1)', () => {
    const p = perParticle(1);
    expect(legendKey({ view: 'papers', level: 1 })).toEqual(['Sphere = papers on record', `1 mote = ${n(p.papers)} papers`]);
    expect(legendKey({ view: 'deaths', level: 1 })).toEqual([
      'Sphere = deaths a year', 'Ring = papers on record', `1 ember = ${n(p.deaths)} deaths a year`,
    ]);
  });
  it('level 2 drops the mote and ember items', () => {
    expect(legendKey({ view: 'papers', level: 2 })).toEqual(['Sphere = papers on record']);
    expect(legendKey({ view: 'deaths', level: 2 })).toEqual(['Sphere = deaths a year', 'Ring = papers on record']);
  });
  it('tm view at level 2', () => {
    expect(legendKey({ view: 'tm', level: 2 })).toEqual(['Sphere = papers that year']);
  });
});
