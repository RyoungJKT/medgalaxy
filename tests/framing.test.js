import { describe, it, expect, vi, afterEach } from 'vitest';
import { frameDistance, FRAME_RADII, FRAME_RADII_MOBILE, RING_FRAC, MIN_DRAWN_R } from '../src/utils/framing';
import { fracAt } from '../src/utils/filmCamera';
import { readFileSync } from 'node:fs';

const read = (f) => readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8');

describe('frameDistance', () => {
  it('desktop, no larger ring: the sphere spans 0.21 to 0.23 of the frame height', () => {
    for (const r of [0.5, 5, 20, 54.7]) {
      const d = frameDistance({ rDrawn: r, ringR: 0, mobile: false, fovDeg: 60 });
      const f = fracAt(r, d, 60);
      expect(f).toBeGreaterThanOrEqual(0.21);
      expect(f).toBeLessThanOrEqual(0.23);
    }
  });

  it('desktop, a ring the size of its sphere changes nothing', () => {
    const r = 12;
    expect(frameDistance({ rDrawn: r, ringR: r, fovDeg: 60 })).toBe(r * FRAME_RADII);
  });

  it('a ring 3 times the sphere stays inside the frame', () => {
    for (const mobile of [false, true]) {
      const r = 10;
      const d = frameDistance({ rDrawn: r, ringR: 3 * r, mobile, fovDeg: 60 });
      expect(fracAt(3 * r, d, 60)).toBeLessThanOrEqual(RING_FRAC + 1e-9);
      expect(fracAt(r, d, 60)).toBeGreaterThan(0);
    }
  });

  it('a ring many times the sphere sets the distance: the ring spans 84 percent', () => {
    const r = 0.06;
    const ring = 40;
    const d = frameDistance({ rDrawn: r, ringR: ring, fovDeg: 60 });
    expect(fracAt(ring, d, 60)).toBeCloseTo(RING_FRAC, 6);
    const dm = frameDistance({ rDrawn: r, ringR: ring, mobile: true, fovDeg: 60 });
    expect(fracAt(ring, dm, 60)).toBeCloseTo(RING_FRAC, 6);
  });

  it('phone keeps 12 times the drawn radius', () => {
    expect(frameDistance({ rDrawn: 7, ringR: 0, mobile: true, fovDeg: 60 })).toBe(84);
  });
});

describe('callers', () => {
  it('selectDisease and the story prefocus share one distance (selectionDistance)', () => {
    const store = read('store.js');
    const sel = store.slice(store.indexOf('selectDisease:'), store.indexOf('deselect:'));
    expect(sel).toContain('selectionDistance(');
    expect(sel).not.toMatch(/12\.0 : 5\.0/);
    const sn = read('components/SupernovaReveal.jsx');
    expect(sn).toContain('selectionDistance(');
    expect(sn).not.toMatch(/nodeRadius \* 8\.0/);
  });

  it('link ribbons: MAX_W 0.5, MIN_W 0.1', () => {
    const e = read('components/EdgeNetwork.jsx');
    expect(e).toMatch(/const MIN_W = 0\.1;/);
    expect(e).toMatch(/const MAX_W = 0\.5;/);
  });
});

describe('frameDistance: a drawn radius too small to see', () => {
  it('frames the papers radius instead', () => {
    const papersR = 6;
    for (const mobile of [false, true]) {
      const k = mobile ? FRAME_RADII_MOBILE : FRAME_RADII;
      expect(frameDistance({ rDrawn: 0.06, ringR: 0, papersR, mobile, fovDeg: 60 })).toBe(papersR * k);
      expect(frameDistance({ rDrawn: MIN_DRAWN_R, ringR: 0, papersR, mobile, fovDeg: 60 })).toBe(MIN_DRAWN_R * k);
    }
  });
});

// Behaviour: the store's selectDisease with the scene's resting-radius lookup
// stubbed to what DiseaseNodes returns at the end of the morph (nR(papers) in
// the Papers view, nRM(deaths) in the Mortality view). Diseases are picked
// from the data by rule, never by typed-in figures.
describe('selection framing through selectDisease', async () => {
  const { default: useStore } = await import('../src/store');
  const { sceneRefs } = await import('../src/sceneRefs');
  const { nR, nRM } = await import('../src/utils/helpers');
  const { ringVisibility, ringGroup, GROUP } = await import('../src/utils/lookState');
  const ds = useStore.getState().diseases;

  afterEach(() => { sceneRefs.nodeRadius = null; vi.unstubAllGlobals(); });

  const setPhone = (on) => {
    vi.stubGlobal('window', { innerWidth: on ? 390 : 1440 });
    vi.stubGlobal('matchMedia', () => ({ matches: on }));
  };
  const view = (v) => {
    sceneRefs.nodeRadius = (i) => (v === 'deaths' ? nRM(ds[i].mortality) : nR(ds[i].papers));
  };
  const select = (i) => { useStore.getState().selectDisease(i); return useStore.getState().flyTarget.radius; };

  // A zero-death disease: a global estimate of zero.
  const zero = ds.findIndex((d) => ringGroup(d) === GROUP.ZERO_DEATHS);
  // The disease whose papers ring is largest against its death sphere.
  let wide = -1, wideK = 0;
  ds.forEach((d, i) => {
    if (ringGroup(d) !== GROUP.GLOBAL) return;
    const k = nR(d.papers) / nRM(d.mortality);
    if (k > wideK) { wideK = k; wide = i; }
  });

  for (const phone of [false, true]) {
    const where = phone ? 'phone' : 'desktop';
    const k = phone ? FRAME_RADII_MOBILE : FRAME_RADII;

    it(`${where}: a zero-death disease in the Mortality view is framed at its papers radius, ring inside`, () => {
      setPhone(phone); view('deaths');
      expect(zero).toBeGreaterThanOrEqual(0);
      const d = select(zero);
      const papersR = nR(ds[zero].papers);
      expect(nRM(ds[zero].mortality)).toBeLessThan(MIN_DRAWN_R);
      expect(d).toBeCloseTo(papersR * k, 6);
      // Its papers ring is drawn in this view and sits inside the frame.
      expect(ringVisibility(nRM(ds[zero].mortality), papersR)).toBeGreaterThan(0);
      expect(fracAt(papersR, d, 60)).toBeLessThanOrEqual(RING_FRAC);
      expect(fracAt(papersR, d, 60)).toBeGreaterThan(phone ? 0.14 : 0.21);
    });

    it(`${where}: a ring larger than its sphere stays inside the frame`, () => {
      setPhone(phone); view('deaths');
      expect(wideK).toBeGreaterThan(1.1);
      const d = select(wide);
      const sphere = nRM(ds[wide].mortality);
      const ring = nR(ds[wide].papers);
      expect(fracAt(ring, d, 60)).toBeLessThanOrEqual(RING_FRAC + 1e-9);
      expect(d).toBeGreaterThanOrEqual(sphere * k - 1e-9);
    });

    it(`${where}: a plain Papers-view selection frames the sphere at ${k} radii`, () => {
      setPhone(phone); view('papers');
      const i = ds.findIndex((x) => x.papers === Math.max(...ds.map((y) => y.papers)));
      const d = select(i);
      const r = nR(ds[i].papers);
      expect(d).toBeCloseTo(r * k, 6);
      const f = fracAt(r, d, 60);
      if (phone) expect(f).toBeCloseTo(fracAt(1, FRAME_RADII_MOBILE, 60), 6);
      else { expect(f).toBeGreaterThanOrEqual(0.21); expect(f).toBeLessThanOrEqual(0.23); }
    });
  }
});
