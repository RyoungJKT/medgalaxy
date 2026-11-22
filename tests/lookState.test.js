import { describe, it, expect } from 'vitest';
import diseases from '../data/diseases.json';
import { nR } from '../src/utils/helpers';
import { isNoGlobalEstimate } from '../src/utils/mortalityLabel';
import { computeLagFactors, morphRadiusAt } from '../src/components/DiseaseNodes';
import {
  PAPERS_PER_MOTE, DEATHS_PER_EMBER, GROUP, ringGroup, ringDashed, hasSphere,
  moteCount, emberCount, ringVisibility, pickRadius, perParticle,
  RING_ALPHA_SOLID, RING_ALPHA_DASHED, RING_LINE_MIN, ringDrawn,
} from '../src/utils/lookState';
import ringFrag from '../src/shaders/ring.frag.glsl?raw';

// The rule, restated here from the design so the test does not lean on the
// module it checks.
function expectedGroup(d) {
  const no = isNoGlobalEstimate(d.mortalitySource);
  if (d.mortality > 0) return no ? 1 : 0;
  return no ? 2 : 3;
}
const byId = (id) => {
  const d = diseases.find((x) => x.id === id);
  expect(d, id).toBeTruthy();
  return d;
};

describe('lookState: the four ring groups', () => {
  it('partition every record of the data file by the rule', () => {
    for (const d of diseases) expect(ringGroup(d), d.id).toBe(expectedGroup(d));
  });

  it('names the groups and their dashed / sphere traits', () => {
    expect(GROUP).toEqual({ GLOBAL: 0, NOT_GLOBAL: 1, NO_FIGURE: 2, ZERO_DEATHS: 3 });
    expect([0, 1, 2, 3].map(ringDashed)).toEqual([false, true, true, false]);
    expect([0, 1, 2, 3].map(hasSphere)).toEqual([true, true, false, false]);
  });
});

describe('lookState: counted motes and embers', () => {
  it('uses one mote per 1000 papers and one ember per 10000 deaths', () => {
    expect(PAPERS_PER_MOTE).toBe(1000);
    expect(DEATHS_PER_EMBER).toBe(10000);
  });

  for (const id of ['sepsis', 'breast-cancer', 'heart-failure']) {
    it(`counts ${id} from the file`, () => {
      const d = byId(id);
      expect(moteCount(d)).toBe(Math.round(d.papers / 1000));
      const embers = expectedGroup(d) === 0 ? Math.round(d.mortality / 10000) : 0;
      expect(emberCount(d)).toBe(embers);
    });
  }

  it('gives Heart Failure no embers because its figure is not a global estimate', () => {
    const d = byId('heart-failure');
    expect(ringGroup(d)).toBe(GROUP.NOT_GLOBAL);
    expect(d.mortality).toBeGreaterThan(0);
    expect(emberCount(d)).toBe(0);
  });
});

describe('lookState: ring visibility', () => {
  const r = 20;
  it('is 0 at and near the papers radius, 1 well away from it', () => {
    expect(ringVisibility(r, r)).toBe(0);
    expect(ringVisibility(0.99 * r, r)).toBe(0);
    expect(ringVisibility(0.85 * r, r)).toBe(1);
    expect(ringVisibility(1.5 * r, r)).toBe(1);
  });
  it('is 0 when the ring radius is not above 0', () => {
    expect(ringVisibility(5, 0)).toBe(0);
  });
  it('is 0 at morph progress 0 for every record', () => {
    const L = computeLagFactors(diseases);
    diseases.forEach((d, i) => {
      expect(ringVisibility(morphRadiusAt(d, 0, L[i]), nR(d.papers)), d.id).toBe(0);
    });
  });
});

describe('lookState: picking', () => {
  it('uses the drawn radius for a disease with a sphere', () => {
    const d = diseases.find((x) => expectedGroup(x) === 0);
    expect(pickRadius(3, 40, 1, ringGroup(d))).toBe(3);
  });
  it('uses the ring radius for a zero-deaths disease at full ring visibility', () => {
    const d = diseases.find((x) => expectedGroup(x) === 3);
    expect(d).toBeTruthy();
    expect(pickRadius(3, 40, 1, ringGroup(d))).toBe(40);
    expect(pickRadius(3, 40, 0, ringGroup(d))).toBe(3);
  });
  it('drops a ring the shader does not draw: the highlight dim counts', () => {
    const solid = diseases.find((x) => expectedGroup(x) === 3);
    const dashed = diseases.find((x) => expectedGroup(x) === 2);
    expect(solid && dashed).toBeTruthy();
    // A category switched off dims a disease to 5 percent: no line, no pick.
    expect(pickRadius(3, 40, 1, ringGroup(solid), 0.05)).toBe(3);
    expect(pickRadius(3, 40, 1, ringGroup(dashed), 0.05)).toBe(3);
    // A hover dim (25 percent) still draws the line, and the disc stays whole.
    expect(pickRadius(3, 40, 1, ringGroup(solid), 0.25)).toBe(40);
    expect(pickRadius(3, 40, 1, ringGroup(dashed), 0.25)).toBe(40);
    // Exactly at the drawing threshold, either side.
    const aS = RING_LINE_MIN / RING_ALPHA_SOLID;
    const aD = RING_LINE_MIN / RING_ALPHA_DASHED;
    expect(ringDrawn(aS * 1.001, ringGroup(solid))).toBe(true);
    expect(ringDrawn(aS * 0.999, ringGroup(solid))).toBe(false);
    expect(ringDrawn(aD * 1.001, ringGroup(dashed))).toBe(true);
    expect(ringDrawn(aD * 0.999, ringGroup(dashed))).toBe(false);
  });
  it('shares its threshold with the ring shader rather than a second copy', () => {
    expect(ringFrag).toMatch(/lineA \* fade < uLineMin/);
    expect(ringFrag).not.toMatch(/0\.035/);
  });
});

describe('lookState: particles per load level', () => {
  it('halves at level 1 and stops at level 2', () => {
    expect(perParticle(0)).toEqual({ papers: 1000, deaths: 10000 });
    expect(perParticle(1)).toEqual({ papers: 2000, deaths: 20000 });
    expect(perParticle(2)).toBeNull();
    expect(perParticle(3)).toBeNull();
  });
});
