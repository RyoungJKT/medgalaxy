import { describe, it, expect } from 'vitest';
import diseases from '../data/diseases.json';
import { nR } from '../src/utils/helpers';
import { moteCount, emberCount, ringGroup, GROUP } from '../src/utils/lookState';
import { buildParticles } from '../src/utils/particleLayout';

const indexOf = (id) => {
  const i = diseases.findIndex((d) => d.id === id);
  expect(i, id).toBeGreaterThanOrEqual(0);
  return i;
};

// Entries of one kind for one disease within the first `upTo` entries.
function countOf(p, i, kind, upTo = p.count) {
  let n = 0;
  for (let j = 0; j < upTo; j++) if (p.node[j] === i && p.kind[j] === kind) n++;
  return n;
}

describe('buildParticles: the counted motes and embers', () => {
  const p = buildParticles(diseases);

  it('holds one mote per 1,000 papers and one ember per 10,000 deaths, by the rule', () => {
    let motes = 0, embers = 0;
    for (const d of diseases) { motes += moteCount(d); embers += emberCount(d); }
    expect(p.motes).toBe(motes);
    expect(p.embers).toBe(embers);
    expect(p.count).toBe(motes + embers);
    expect(p.node.length).toBe(p.count);
    expect(p.kind.length).toBe(p.count);
    expect(p.radius.length).toBe(p.count);
    expect(p.seed.length).toBe(p.count * 4);
  });

  it('gives Sepsis, Breast Cancer and Heart Failure the rule\'s count of each kind', () => {
    for (const id of ['sepsis', 'breast-cancer', 'heart-failure']) {
      const i = indexOf(id);
      expect(countOf(p, i, 0), `${id} motes`).toBe(moteCount(diseases[i]));
      expect(countOf(p, i, 1), `${id} embers`).toBe(emberCount(diseases[i]));
    }
  });

  it('puts every second particle of every disease and kind in the first half', () => {
    let half = 0;
    for (const d of diseases) half += Math.ceil(moteCount(d) / 2) + Math.ceil(emberCount(d) / 2);
    expect(p.half).toBe(half);
    const seen = new Map();
    for (let j = 0; j < p.half; j++) {
      const k = p.node[j] * 2 + p.kind[j];
      seen.set(k, (seen.get(k) || 0) + 1);
    }
    for (let i = 0; i < diseases.length; i++) {
      expect(seen.get(i * 2) || 0, `${diseases[i].id} motes`).toBe(Math.ceil(moteCount(diseases[i]) / 2));
      expect(seen.get(i * 2 + 1) || 0, `${diseases[i].id} embers`).toBe(Math.ceil(emberCount(diseases[i]) / 2));
    }
  });

  it('gives no ember to a disease outside the global estimate group', () => {
    for (let j = 0; j < p.count; j++) {
      if (p.kind[j] !== 1) continue;
      expect(ringGroup(diseases[p.node[j]]), diseases[p.node[j]].id).toBe(GROUP.GLOBAL);
    }
  });

  it('carries each disease\'s papers radius and seeds in [0, 1)', () => {
    let badR = 0, badS = 0;
    for (let j = 0; j < p.count; j++) {
      if (Math.abs(p.radius[j] - nR(diseases[p.node[j]].papers)) > 1e-4) badR++;
    }
    for (let j = 0; j < p.seed.length; j++) if (!(p.seed[j] >= 0 && p.seed[j] < 1)) badS++;
    expect(badR).toBe(0);
    expect(badS).toBe(0);
  });

  it('is the same element for element on a second build', () => {
    const q = buildParticles(diseases);
    expect(q.count).toBe(p.count);
    expect(q.half).toBe(p.half);
    for (const k of ['node', 'kind', 'radius', 'seed']) {
      expect(q[k].length, k).toBe(p[k].length);
      let diff = 0;
      for (let j = 0; j < p[k].length; j++) if (q[k][j] !== p[k][j]) diff++;
      expect(diff, k).toBe(0);
    }
  });
});
