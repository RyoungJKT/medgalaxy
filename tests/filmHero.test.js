import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import diseasesData from '../data/diseases.json';
import connectionsData from '../data/connections.json';
import { processData } from '../src/utils/helpers';
import { igniteWeights } from '../src/utils/igniteWeights';

// The opening film and the ignition must name one disease: the film flies to
// its hero and captions it, and the ignition lights its hero white hot under
// that caption.
//
// How each one chooses (read from the source, not restated by hand):
//   the film: src/components/OvertureSequence.jsx takes `idMap.sepsis`, a
//     fixed id, both for the seat (filmField) and for the captions
//     (freshNormal). The source check below pins that rule, so this file
//     follows the component if the rule there changes.
//   the ignition: src/utils/igniteWeights.js normalises the burn so the
//     largest is exactly 1; its hero is the disease at weight 1 (the first
//     such, in data order).
const OVERTURE = readFileSync(new URL('../src/components/OvertureSequence.jsx', import.meta.url), 'utf8');
const TIMELINE = readFileSync(new URL('../src/utils/filmTimeline.js', import.meta.url), 'utf8');

function filmHero(data) {
  const { diseases, idMap } = processData(data, connectionsData);
  const i = idMap ? idMap.sepsis : undefined;
  return i === undefined ? null : diseases[i].id;
}

function ignitionHero(data) {
  const { diseases } = processData(data, connectionsData);
  const { ignite } = igniteWeights(diseases);
  let best = -1;
  for (let i = 0; i < ignite.length; i++) if (best < 0 || ignite[i] > ignite[best]) best = i;
  return best < 0 || !(ignite[best] > 0) ? null : diseases[best].id;
}

const copy = () => diseasesData.map((d) => ({ ...d }));
const heroIdx = (data) => data.findIndex((d) => d.id === filmHero(data));

// The three altered copies of the brief. The second disease is the one the
// ignition ranks next after the hero today, so the change is the one most
// likely to hand it the white-hot core.
function halved() {
  const c = copy();
  c[heroIdx(c)].mortality /= 2;
  return c;
}
function papersTimesTen() {
  const c = copy();
  c[heroIdx(c)].papers *= 10;
  return c;
}
function rivalGetsHeroDeaths() {
  const c = copy();
  const h = heroIdx(c);
  const { diseases } = processData(diseasesData, connectionsData);
  const { ignite } = igniteWeights(diseases);
  let second = -1;
  for (let i = 0; i < ignite.length; i++) {
    if (diseases[i].id === c[h].id) continue;
    if (second < 0 || ignite[i] > ignite[second]) second = i;
  }
  const j = c.findIndex((d) => d.id === diseases[second].id);
  c[j].mortality = c[h].mortality + 1;
  return c;
}

describe('the film\'s hero and the ignition\'s hero', () => {
  it('the film picks its hero by the fixed id, in both places it needs one', () => {
    expect(TIMELINE).toMatch(/export const FILM_HERO_ID = 'sepsis';/);
    expect(OVERTURE).toMatch(/import \{[^}]*\bFILM_HERO_ID\b[^}]*\} from '\.\.\/utils\/filmTimeline';/);
    const uses = OVERTURE.match(/idMap\s*\?\s*idMap\[FILM_HERO_ID\]\s*:\s*undefined/g) || [];
    expect(uses.length).toBe(2);
    expect(OVERTURE).not.toMatch(/idMap\.sepsis/);
  });

  // The ignition's two hottest diseases with their weights, for the message.
  function topTwo(data) {
    const { diseases } = processData(data, connectionsData);
    const { ignite } = igniteWeights(diseases);
    return [...ignite].map((w, i) => [diseases[i].id, w]).sort((a, b) => b[1] - a[1]).slice(0, 2)
      .map(([id, w]) => `${id} ${w.toFixed(3)}`).join(', ');
  }

  // The tripwire: a data refresh that fails this has made the film caption one
  // disease while the ignition lights another white hot.
  it('on the data as it is, both name the same disease', () => {
    const film = filmHero(diseasesData);
    expect(film).not.toBeNull();
    expect(
      ignitionHero(diseasesData),
      `The data refresh moved the ignition's hero off the film's hero "${film}", so the film now captions ` +
      `one disease while another burns white: the owner decides whether the film's fixed hero or the ` +
      `ignition's rule changes (src/components/OvertureSequence.jsx, src/utils/igniteWeights.js). ` +
      `Ignition's top two: ${topTwo(diseasesData)}.`,
    ).toBe(film);
  });

  // FINDING (stage 5, Task 4): on each altered copy below the two choices
  // differ. The film's hero is a fixed id and the ignition's is computed from
  // the data, so a refresh that moves the hero's deaths per paper below
  // another disease's would caption one disease while another burns white.
  // These are written as the requirement and marked as known to fail: when
  // the two rules are made one, vitest reports them, and `it.fails` becomes
  // `it`. src/ is not changed by this task.
  const altered = [
    ['the hero\'s deaths halved', halved],
    ['the hero\'s papers multiplied by ten', papersTimesTen],
    ['a second disease given the hero\'s deaths plus one', rivalGetsHeroDeaths],
  ];
  for (const [name, make] of altered) {
    it.fails(`${name}: both name the same disease`, () => {
      const data = make();
      const film = filmHero(data);
      expect(film).not.toBeNull();
      expect(ignitionHero(data)).toBe(film);
    });
  }

  it('the altered copies change only what they say', () => {
    const h = heroIdx(diseasesData);
    const diff = (a) => a.flatMap((d, i) => Object.keys(d).filter((k) => d[k] !== diseasesData[i][k]).map((k) => `${d.id}.${k}`));
    expect(diff(halved())).toEqual([`${diseasesData[h].id}.mortality`]);
    expect(diff(papersTimesTen())).toEqual([`${diseasesData[h].id}.papers`]);
    const r = diff(rivalGetsHeroDeaths());
    expect(r.length).toBe(1);
    expect(r[0].endsWith('.mortality')).toBe(true);
    expect(r[0].startsWith(`${diseasesData[h].id}.`)).toBe(false);
  });
});
