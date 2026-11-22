import { describe, it, expect } from 'vitest';
import diseasesData from '../data/diseases.json';
import connectionsData from '../data/connections.json';
import { processData, nR, nRM } from '../src/utils/helpers';
import { computeLayouts } from '../src/utils/layout';
import {
  FOV_DEG, HERO_FRAC, HERO_FRAC_PORTRAIT, HERO_BAND, HERO_Y, HERO_Y_PORTRAIT,
  CLEAR_MIN, seatDistance, fracAt, project, heroSeat, travelPath,
} from '../src/utils/filmCamera';

// The wide seats, recomputed by the formula of seatPos in
// OvertureSequence.jsx (that component is not imported here).
function seatPos(camDist, s) {
  const r = camDist * s.m, az = (s.az * Math.PI) / 180, el = (s.el * Math.PI) / 180;
  return [r * Math.cos(el) * Math.sin(az), r * Math.sin(el), r * Math.cos(el) * Math.cos(az)];
}
const ATTENTION1 = { m: 1.15, az: 4, el: 10 };
const REST = { m: 1.0, az: -15, el: 8 };
const DESKTOP = 1120;
const PHONE = 1920;

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

// Positions the way the store builds them: processData, then the layout's
// deterministic catPos.
function field(data) {
  const { diseases, layoutEdges } = processData(data, connectionsData);
  const { catPos } = computeLayouts(diseases, layoutEdges);
  const hi = diseases.findIndex((d) => d.id === 'sepsis');
  const hero = { pos: catPos[hi], r: nRM(diseases[hi].mortality) };
  const spheres = [];
  diseases.forEach((d, i) => {
    if (i !== hi) spheres.push({ pos: catPos[i], r: Math.max(nR(d.papers), nRM(d.mortality || 0)), id: d.id });
  });
  return { hero, spheres, diseases };
}

// Direction the resting turn moves the camera in at the rest seat:
// OrbitControls' autoRotate lowers the azimuth atan2(x, z).
function restTurnDir(s) {
  const az = (s.az * Math.PI) / 180;
  return [-Math.cos(az), 0, Math.sin(az)];
}

function checkSeat(f, camDist, portrait) {
  const from = seatPos(camDist, ATTENTION1);
  const seat = heroSeat({ hero: f.hero, from, spheres: f.spheres, portrait });
  expect(seat.blockers).toEqual([]);
  const p = project(seat.pos, seat.target, f.hero.pos);
  expect(Math.abs(p.y - (portrait ? HERO_Y_PORTRAIT : HERO_Y))).toBeLessThan(0.01);
  expect(Math.abs(p.x)).toBeLessThan(0.01);
  const frac = fracAt(f.hero.r, len(sub(seat.pos, f.hero.pos)));
  // the portrait fraction is the band's lower edge, so allow rounding
  expect(frac).toBeGreaterThanOrEqual(HERO_BAND[0] - 1e-9);
  expect(frac).toBeLessThanOrEqual(HERO_BAND[1] + 1e-9);
  expect(seat.clearance).toBeGreaterThanOrEqual(CLEAR_MIN);
  // the path ends at the seat looking at the seat's target
  const end = seat.path.at(1);
  expect(end.pos).toEqual(seat.pos);
  expect(end.target).toEqual(seat.target);
  return seat;
}

function checkWayBack(f, camDist, seat) {
  const rest = seatPos(camDist, REST);
  const arrive = restTurnDir(REST);
  const back = travelPath({
    from: seat.pos, fromTarget: seat.target, to: rest, toTarget: [0, 0, 0], spheres: f.spheres, arrive,
  });
  expect(back.clearance).toBeGreaterThanOrEqual(CLEAR_MIN);
  const end = back.at(1);
  expect(end.pos).toEqual(rest);
  expect(end.target).toEqual([0, 0, 0]);
  const a = back.at(1 - 1 / 199).pos;
  const step = sub(end.pos, a);
  expect(dot(step, arrive) / len(step)).toBeGreaterThan(0.95);
  return back;
}

const octant = (p) => `${p[0] >= 0 ? '+' : '-'}${p[1] >= 0 ? '+' : '-'}${p[2] >= 0 ? '+' : '-'}`;

const today = field(diseasesData);

describe('seat distance and frame fraction', () => {
  it('fracAt inverts seatDistance', () => {
    for (const f of [0.30, 0.33, 0.36]) expect(fracAt(55, seatDistance(55, f))).toBeCloseTo(f, 10);
    for (const f of [0.30, 0.33, 0.36]) expect(fracAt(12, seatDistance(12, f, 45), 45)).toBeCloseTo(f, 10);
  });

  it('project: the target is the centre, up is the top, x is in frame heights', () => {
    const cam = [0, 0, 10], tgt = [0, 0, 0];
    expect(project(cam, tgt, tgt)).toMatchObject({ x: 0, y: 0.5, depth: 10 });
    const t = Math.tan((FOV_DEG * Math.PI) / 360);
    expect(project(cam, tgt, [0, 10 * t, 0]).y).toBeCloseTo(0, 10); // top edge
    expect(project(cam, tgt, [0, -10 * t, 0]).y).toBeCloseTo(1, 10); // bottom edge
    expect(project(cam, tgt, [10 * t, 0, 0]).x).toBeCloseTo(0.5, 10); // half a frame height right
  });
});

describe('the seat near Sepsis with today\'s data', () => {
  it('desktop: no blocker, framed above centre, size in band, clear path in and back', () => {
    const seat = checkSeat(today, DESKTOP, false);
    checkWayBack(today, DESKTOP, seat);
  });

  it('phone (portrait): no blocker, framed above centre, size in band, clear path in and back', () => {
    const seat = checkSeat(today, PHONE, true);
    checkWayBack(today, PHONE, seat);
  });

  it('portrait against landscape: both pass and the distances keep the fractions\' ratio', () => {
    const a = checkSeat(today, DESKTOP, false);
    const b = checkSeat(today, DESKTOP, true);
    checkWayBack(today, DESKTOP, a);
    checkWayBack(today, DESKTOP, b);
    const ratio = seatDistance(today.hero.r, HERO_FRAC_PORTRAIT) / seatDistance(today.hero.r, HERO_FRAC);
    expect(b.dist / a.dist).toBeCloseTo(ratio, 10);
    expect(b.dist).not.toBeCloseTo(a.dist, 3);
  });
});

describe('the seat survives a data refresh', () => {
  // Copies of the data with Sepsis moved to other paper ranks: its papers are
  // set between those of the diseases ranked just above and below.
  const hi = diseasesData.findIndex((d) => d.id === 'sepsis');
  const others = diseasesData.filter((_, i) => i !== hi).map((d) => d.papers).sort((a, b) => b - a);
  function atRank(k) {
    const copy = diseasesData.map((d) => ({ ...d }));
    copy[hi].papers = Math.round((others[k - 1] + others[k]) / 2);
    return copy;
  }
  // First three ranks from a spread list that land in three different octants.
  const picked = [];
  const seen = new Set();
  for (const k of [12, 30, 45, 60, 75, 90, 105, 120, 135]) {
    if (picked.length === 3 || k >= others.length) break;
    const f = field(atRank(k));
    const o = octant(f.hero.pos);
    if (seen.has(o) || o === octant(today.hero.pos)) continue;
    seen.add(o);
    picked.push({ k, f, o });
  }

  it('three moved copies sit in three different octants', () => {
    expect(picked.length).toBe(3);
    expect(new Set(picked.map((p) => p.o)).size).toBe(3);
  });

  for (let n = 0; n < 3; n++) {
    it(`moved copy ${n + 1}: desktop and phone seats pass`, () => {
      const { f } = picked[n];
      checkWayBack(f, DESKTOP, checkSeat(f, DESKTOP, false));
      checkWayBack(f, PHONE, checkSeat(f, PHONE, true));
    });
  }

  it('Sepsis deaths halved: seats pass and the size band holds for the new radius', () => {
    const copy = diseasesData.map((d) => ({ ...d }));
    copy[hi].mortality = copy[hi].mortality / 2;
    const f = field(copy);
    expect(f.hero.r).toBeLessThan(today.hero.r);
    checkWayBack(f, DESKTOP, checkSeat(f, DESKTOP, false));
    checkWayBack(f, PHONE, checkSeat(f, PHONE, true));
  });
});

describe('synthetic fields', () => {
  it('a sphere on the line from the start to the hero rejects the base seat', () => {
    // Placed on that line between the base seat and the hero, where it hides
    // the hero (a sphere on the line behind the base seat is not in view).
    const hero = { pos: [0, 0, 0], r: 50 };
    const from = [0, 0, 1000];
    const dist = seatDistance(hero.r, HERO_FRAC);
    const spheres = [{ pos: [0, 0, dist / 2], r: 10 }];
    const plain = heroSeat({ hero, from, spheres: [] });
    expect(plain.candidate).toEqual({ az: 0, el: 0 });
    expect(plain.pos[2]).toBeCloseTo(dist, 9);
    const seat = heroSeat({ hero, from, spheres });
    expect(seat.blockers).toEqual([]);
    expect(seat.candidate).not.toEqual({ az: 0, el: 0 });
  });

  it('at(0) and at(1) are the end points exactly and the curve has no jump', () => {
    const from = [300, 200, 1200], to = [140, -40, -230];
    const fromTarget = [0, 0, 0], toTarget = [139, -60, -518];
    const spheres = [{ pos: [220, 80, 480], r: 40 }];
    const path = travelPath({ from, fromTarget, to, toTarget, spheres });
    const a = path.at(0), b = path.at(1);
    expect(a.pos).toEqual(from);
    expect(a.target).toEqual(fromTarget);
    expect(b.pos).toEqual(to);
    expect(b.target).toEqual(toTarget);
    const chord = len(sub(to, from));
    const out = { pos: [0, 0, 0], target: [0, 0, 0] };
    let prev = [...from];
    for (let s = 1; s < 200; s++) {
      const r = path.at(s / 199, out);
      expect(r).toBe(out);
      expect(len(sub(out.pos, prev))).toBeLessThan(0.02 * chord);
      prev = [...out.pos];
    }
  });
});
