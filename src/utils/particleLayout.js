// The counted particles (design 5.6), pure: one mote per PAPERS_PER_MOTE
// papers around every disease and one ember per DEATHS_PER_EMBER deaths a year
// off every disease with a global death estimate. The shaders compute every
// position from the node texture; this lays out which disease and kind each
// point belongs to and four repeatable random seeds for it.
//
// Order: the first `half` entries are particles 0, 2, 4, ... of every disease
// and kind, the rest are 1, 3, 5, ..., so a draw range of `half` draws every
// second particle of every disease (load level 1) and the meaning per drawn
// particle simply doubles.
import { moteCount, emberCount } from './lookState';
import { nR } from './helpers';
import { hashAt } from './assembly';

export const KIND = { MOTE: 0, EMBER: 1 };

// Salts for the four seeds, away from the ones assembly.js uses.
const SALT = 101;

export function buildParticles(diseases) {
  const list = diseases || [];
  let motes = 0, embers = 0, half = 0;
  const mc = new Int32Array(list.length);
  const ec = new Int32Array(list.length);
  for (let i = 0; i < list.length; i++) {
    mc[i] = moteCount(list[i]);
    ec[i] = emberCount(list[i]);
    motes += mc[i];
    embers += ec[i];
    half += Math.ceil(mc[i] / 2) + Math.ceil(ec[i] / 2);
  }
  const count = motes + embers;
  const node = new Float32Array(count);
  const kind = new Float32Array(count);
  const radius = new Float32Array(count);
  const seed = new Float32Array(count * 4);

  let even = 0;      // next slot in the first half
  let odd = half;    // next slot in the second half
  let id = 0;        // running particle number, for the seeds
  for (let i = 0; i < list.length; i++) {
    const r = nR(list[i].papers);
    for (let k = 0; k < 2; k++) {
      const n = k === 0 ? mc[i] : ec[i];
      for (let m = 0; m < n; m++) {
        const j = (m & 1) === 0 ? even++ : odd++;
        node[j] = i;
        kind[j] = k;
        radius[j] = r;
        for (let s = 0; s < 4; s++) seed[j * 4 + s] = hashAt(id, SALT + s);
        id++;
      }
    }
  }
  return { count, half, motes, embers, node, kind, radius, seed };
}
