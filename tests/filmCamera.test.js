import { describe, it, expect } from 'vitest';
import diseasesData from '../data/diseases.json';
import connectionsData from '../data/connections.json';
import { processData, nR, nRM } from '../src/utils/helpers';
import { computeLayouts } from '../src/utils/layout';
import {
  FOV_DEG, HERO_FRAC, HERO_FRAC_PORTRAIT, HERO_BAND, HERO_Y, HERO_Y_PORTRAIT,
  CLEAR_MIN, NEAR_CLEAR, RIVAL, seatDistance, screenBox, fracAt, project, heroSeat, travelPath,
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
    // r: the largest it is during the trip; rShown: the deaths radius drawn
    // in the hold, by the same rule the film uses
    if (i !== hi) spheres.push({ pos: catPos[i], r: Math.max(nR(d.papers), nRM(d.mortality || 0)), rShown: nRM(d.mortality || 0), id: d.id });
  });
  return { hero, spheres, diseases };
}

// Direction the resting turn moves the camera in at the rest seat:
// OrbitControls' autoRotate lowers the azimuth atan2(x, z).
function restTurnDir(s) {
  const az = (s.az * Math.PI) / 180;
  return [-Math.cos(az), 0, Math.sin(az)];
}

const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const scale = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const plus = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const unit = (a) => scale(a, 1 / len(a));

// Vertical frame extent of a sphere seen from `cam` looking at `target`. The
// top and bottom silhouette points are the tangent points of the sphere in
// the plane of the line of sight to its centre and the camera's up axis.
function screenHeight(cam, target, centre, r) {
  const fwd = unit(sub(target, cam));
  const right = unit(cross(fwd, [0, 1, 0]));
  const camUp = cross(right, fwd);
  const toC = sub(centre, cam);
  const d = len(toC);
  const w = scale(toC, 1 / d);
  const u = unit(sub(camUp, scale(w, dot(camUp, w))));
  if (d <= r) return Infinity;
  const a = Math.asin(r / d);
  const t = Math.sqrt(d * d - r * r);
  const top = plus(cam, scale(plus(scale(w, Math.cos(a)), scale(u, Math.sin(a))), t));
  const bottom = plus(cam, scale(plus(scale(w, Math.cos(a)), scale(u, -Math.sin(a))), t));
  const pt = project(cam, target, top), pb = project(cam, target, bottom);
  if (!(pt.depth > 0) || !(pb.depth > 0)) return Infinity;
  return pb.y - pt.y;
}

const LANDSCAPE = 1.6;
const PHONE_ASPECT = 390 / 844;

// Brute force: points spread evenly over a unit sphere (Fibonacci).
function spherePoints(n) {
  const pts = [];
  const ga = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < n; i++) {
    const yy = 1 - (2 * (i + 0.5)) / n;
    const rr = Math.sqrt(1 - yy * yy);
    pts.push([rr * Math.cos(ga * i), yy, rr * Math.sin(ga * i)]);
  }
  return pts;
}
const PTS_FINE = spherePoints(4000);
const PTS_COARSE = spherePoints(800);

// Projects surface points of the sphere that are in front of the camera.
// inFrame: some point lands inside the frame (y 0..1, |x| under aspect / 2).
// height: max minus min of the points' y (frame heights), null if none in
// front.
function bruteImage(cam, target, centre, r, aspect, pts = PTS_FINE) {
  let any = false, lo = Infinity, hi = -Infinity, front = 0;
  for (const u of pts) {
    const p = project(cam, target, plus(centre, scale(u, r)));
    if (!(p.depth > 1e-9)) continue;
    front++;
    lo = Math.min(lo, p.y); hi = Math.max(hi, p.y);
    if (p.y >= 0 && p.y <= 1 && Math.abs(p.x) <= aspect / 2) any = true;
  }
  return { inFrame: any, height: front ? hi - lo : null };
}

// The spheres whose image (brute force) has a point inside the frame, with
// their heights. A sphere wholly outside the cone around the view axis that
// holds the frame's corners is skipped without sampling.
function inFrame(cam, target, spheres, aspect) {
  const fwd = unit(sub(target, cam));
  const t = Math.tan((FOV_DEG * Math.PI) / 360);
  const corner = Math.atan(t * Math.hypot(1, aspect));
  const out = [];
  spheres.forEach((o, i) => {
    const rr = o.rShown ?? o.r;
    const rel = sub(o.pos, cam);
    const d = len(rel);
    if (d > rr) {
      const ang = Math.acos(Math.max(-1, Math.min(1, dot(rel, fwd) / d)));
      if (ang - Math.asin(rr / d) > corner) return;
    }
    const b = bruteImage(cam, target, o.pos, rr, aspect, PTS_COARSE);
    if (b.inFrame) out.push({ i, h: b.height });
  });
  return out;
}

// The candidate seats, recomputed from the brief's rule (azimuth outer:
// 0, +15, -15, +30, -30; elevation inner: 0, +10, -10, +20, -20), each with
// its blocker count and its rival count measured by this test's own helpers.
function candidateSeats(hero, from, spheres, portrait, aspect) {
  const frac = portrait ? HERO_FRAC_PORTRAIT : HERO_FRAC;
  const yFrac = portrait ? HERO_Y_PORTRAIT : HERO_Y;
  const dist = seatDistance(hero.r, frac);
  const t30 = Math.tan((FOV_DEG * Math.PI) / 360);
  const b = unit(sub(from, hero.pos));
  const out = [];
  for (const az of [0, 15, -15, 30, -30]) for (const el of [0, 10, -10, 20, -20]) {
    const A = (az * Math.PI) / 180;
    const d = [b[0] * Math.cos(A) + b[2] * Math.sin(A), b[1], -b[0] * Math.sin(A) + b[2] * Math.cos(A)];
    const h = Math.hypot(d[0], d[2]);
    const e = Math.atan2(d[1], h) + (el * Math.PI) / 180;
    const dir = [Math.cos(e) * d[0] / h, Math.sin(e), Math.cos(e) * d[2] / h];
    const pos = plus(hero.pos, scale(dir, dist));
    const fwd = unit(sub(hero.pos, pos));
    const right = unit(cross(fwd, [0, 1, 0]));
    const up = cross(right, fwd);
    const target = sub(hero.pos, scale(up, (0.5 - yFrac) * 2 * t30 * dist));
    const heroAng = Math.asin(hero.r / dist);
    let blockers = 0;
    for (const o of spheres) {
      const rel = sub(o.pos, pos);
      const od = len(rel);
      if (od - o.r < NEAR_CLEAR) { blockers++; continue; }
      if (od >= dist) continue;
      const ang = Math.acos(Math.max(-1, Math.min(1, dot(rel, fwd) / od)));
      if (ang < 1.25 * heroAng + Math.asin(o.r / od)) blockers++;
    }
    const heroH = screenHeight(pos, target, hero.pos, hero.r);
    const bruteRivals = inFrame(pos, target, spheres, aspect).filter((s) => s.h > RIVAL * heroH).map((s) => s.i);
    out.push({ az, el, pos, target, blockers, rivals: bruteRivals.length, bruteRivals });
  }
  return out;
}

// The rivals the module's box test counts at a seat and this file's brute
// force does not, each with whether the difference is a legitimate one.
// The module bounds a sphere's image by its axis-aligned box and calls it on
// screen when the box overlaps the frame; the brute force asks whether a
// sampled point of the disc itself lands in the frame. The two disagree,
// without a bug in either, in two ways only:
//   edge: the image straddles a frame edge (the box reaches past a side of
//     the frame), so a corner of the box is in the frame while the disc
//     beside it is not; a sphere crossing the camera plane is the same case
//     for the frustum test, whose side planes are each widened by r;
//   sample: the disc is in frame and its true height is within 2 percent of
//     the rival threshold, which 800 sample points can read just under it
//     (their spacing is about 0.13 rad, so the sampled height runs short by
//     up to about 1 percent).
function boxOnlyRivals(pos, target, hero, spheres, aspect, bruteRivals) {
  const heroBox = screenBox(pos, target, hero.pos, hero.r, aspect).height;
  const brute = new Set(bruteRivals);
  const out = [];
  spheres.forEach((o, i) => {
    if (brute.has(i)) return;
    const b = screenBox(pos, target, o.pos, o.rShown ?? o.r, aspect);
    if (!(b.onScreen && (b.crossing || b.height > RIVAL * heroBox))) return;
    const half = aspect / 2;
    const edge = b.crossing || b.box.y[0] < -0.5 || b.box.y[1] > 0.5 || b.box.x[0] < -half || b.box.x[1] > half;
    const sample = !b.crossing && b.height <= RIVAL * heroBox * 1.02;
    out.push({ i, legit: edge || sample });
  });
  return out;
}

// strict: the seat must be rival free. Otherwise it must be rival free when
// the candidate set holds a rival-free seat, and else have the fewest rivals.
function checkSeat(f, camDist, portrait, { strict = true, label = '' } = {}) {
  const from = seatPos(camDist, ATTENTION1);
  const aspect = portrait ? PHONE_ASPECT : LANDSCAPE;
  const back = { to: seatPos(camDist, REST), toTarget: [0, 0, 0], arrive: restTurnDir(REST) };
  const seat = heroSeat({ hero: f.hero, from, spheres: f.spheres, portrait, aspect, back });
  expect(seat.blockers).toEqual([]);
  // rivals measured here, not taken from the module
  const heroH = screenHeight(seat.pos, seat.target, f.hero.pos, f.hero.r);
  const seen = inFrame(seat.pos, seat.target, f.spheres, aspect);
  const largest = seen.reduce((m, s) => Math.max(m, s.h), 0);
  const myRivals = seen.filter((s) => s.h > RIVAL * heroH).map((s) => s.i);
  // the module's frame test is a box, so it may count more, never fewer
  for (const i of myRivals) expect(seat.rivals).toContain(i);
  const cands = candidateSeats(f.hero, from, f.spheres, portrait, aspect).filter((c) => c.blockers === 0);
  const fewest = Math.min(...cands.map((c) => c.rivals));
  if (strict) {
    expect(seat.rivals).toEqual([]);
    expect(largest).toBeLessThanOrEqual(RIVAL * heroH);
  } else {
    // The module picks its seat by its own box count, which is the brute
    // count plus the box-only rivals (see boxOnlyRivals). Every box-only
    // rival, at the chosen seat and at the brute force's best seats, must be
    // a legitimate one; the chosen seat may then have up to the fewest box-
    // only rivals of a brute-best seat more than the brute fewest, and never
    // more brute rivals than its box rivals allow.
    const extra = boxOnlyRivals(seat.pos, seat.target, f.hero, f.spheres, aspect, myRivals);
    expect(extra.filter((e) => !e.legit).map((e) => e.i)).toEqual([]);
    const best = cands.filter((c) => c.rivals === fewest);
    const allowance = Math.min(...best.map((c) => {
      const e = boxOnlyRivals(c.pos, c.target, f.hero, f.spheres, aspect, c.bruteRivals);
      expect(e.filter((x) => !x.legit).map((x) => x.i)).toEqual([]);
      return e.length;
    }));
    if (fewest > 0 || allowance > 0) {
      console.log(`no rival-free seat by both counts: ${label} camDist ${camDist} portrait ${portrait}, fewest ${fewest}, allowance ${allowance}`);
    }
    expect(myRivals.length).toBeGreaterThanOrEqual(fewest);
    expect(seat.rivals.length).toBeLessThanOrEqual(fewest + allowance);
    if (fewest === 0 && allowance === 0) {
      expect(seat.rivals).toEqual([]);
      expect(largest).toBeLessThanOrEqual(RIVAL * heroH);
    }
  }
  const p = project(seat.pos, seat.target, f.hero.pos);
  expect(Math.abs(p.y - (portrait ? HERO_Y_PORTRAIT : HERO_Y))).toBeLessThan(0.01);
  expect(Math.abs(p.x)).toBeLessThan(0.01);
  // How big the sphere really is on screen: the vertical extent between its
  // top and bottom silhouette points as projected by the seat's camera.
  const extent = screenHeight(seat.pos, seat.target, f.hero.pos, f.hero.r);
  // the portrait fraction is the band's lower edge, so allow rounding
  expect(extent).toBeGreaterThanOrEqual(HERO_BAND[0] - 1e-9);
  expect(extent).toBeLessThanOrEqual(HERO_BAND[1] + 1e-9);
  expect(seat.clearance).toBeGreaterThanOrEqual(CLEAR_MIN);
  // the path ends at the seat looking at the seat's target
  const end = seat.path.at(1);
  expect(end.pos).toEqual(seat.pos);
  expect(end.target).toEqual(seat.target);
  return seat;
}

// The way back from the seat to the rest seat, as heroSeat returns it.
function checkWayBack(f, camDist, seat) {
  const rest = seatPos(camDist, REST);
  const arrive = restTurnDir(REST);
  const back = seat.backPath;
  expect(seat.backClearance).toBe(back.clearance);
  expect(seat.backClearance).toBeGreaterThanOrEqual(CLEAR_MIN);
  const end = back.at(1);
  expect(end.pos).toEqual(rest);
  expect(end.target).toEqual([0, 0, 0]);
  expect(back.at(0).pos).toEqual(seat.pos);
  expect(back.at(0).target).toEqual(seat.target);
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
      const { f, k } = picked[n];
      const label = `rank ${k}`;
      checkWayBack(f, DESKTOP, checkSeat(f, DESKTOP, false, { strict: false, label }));
      checkWayBack(f, PHONE, checkSeat(f, PHONE, true, { strict: false, label }));
    });
  }

  it('Sepsis deaths halved: seats pass and the size band holds for the new radius', () => {
    const copy = diseasesData.map((d) => ({ ...d }));
    copy[hi].mortality = copy[hi].mortality / 2;
    const f = field(copy);
    expect(f.hero.r).toBeLessThan(today.hero.r);
    const label = 'deaths halved';
    checkWayBack(f, DESKTOP, checkSeat(f, DESKTOP, false, { strict: false, label }));
    checkWayBack(f, PHONE, checkSeat(f, PHONE, true, { strict: false, label }));
  });

  it('every papers count scaled by 1.07: seats pass', () => {
    // A weekly refresh moves every count a little; 1.07 moves them all at once.
    const copy = diseasesData.map((d) => ({ ...d, papers: d.papers * 1.07 }));
    const f = field(copy);
    const label = 'papers x1.07';
    checkWayBack(f, DESKTOP, checkSeat(f, DESKTOP, false, { strict: false, label }));
    checkWayBack(f, PHONE, checkSeat(f, PHONE, true, { strict: false, label }));
  });
});

// View axes of a camera at `cam` looking at `target` (world up).
function viewAxes(cam, target) {
  const fwd = unit(sub(target, cam));
  const right = unit(cross(fwd, [0, 1, 0]));
  return { fwd, right, up: cross(right, fwd) };
}
const inView = (cam, ax, x, y, z) => plus(cam, plus(scale(ax.right, x), plus(scale(ax.up, y), scale(ax.fwd, z))));

describe('screenBox against a brute-force projection of the surface', () => {
  const hero = { pos: [0, 0, 0], r: 50 };
  const base = candidateSeats(hero, [0, 0, 1000], [], false, LANDSCAPE)[0];
  const cam = base.pos, target = base.target;
  const ax = viewAxes(cam, target);
  const t = Math.tan((FOV_DEG * Math.PI) / 360);

  it('a sphere beside the camera, crossing its plane far above the frame, is not on screen', () => {
    // the worked example: r 50 at camera + (0, 200, -30) in world terms,
    // centre depth about 18 in front, projecting far above the top
    const centre = plus(cam, [0, 200, -30]);
    const z = dot(sub(centre, cam), ax.fwd);
    expect(z).toBeGreaterThan(0);
    expect(z).toBeLessThan(50);
    expect(bruteImage(cam, target, centre, 50, LANDSCAPE).inFrame).toBe(false);
    const b = screenBox(cam, target, centre, 50, LANDSCAPE);
    expect(b.crossing).toBe(true);
    expect(b.onScreen).toBe(false);
    expect(b.height).toBeNull();
    // and it is no rival of the base seat
    const seat = heroSeat({ hero, from: [0, 0, 1000], spheres: [{ pos: centre, r: 50 }], aspect: LANDSCAPE });
    expect(seat.rivals).toEqual([]);
  });

  it('a sphere partly inside the frame at a corner: on screen, height matches', () => {
    const z = 400;
    const centre = inView(cam, ax, 0.8 * 2 * t * z, 0.5 * 2 * t * z, z); // on the top right corner
    const brute = bruteImage(cam, target, centre, 40, LANDSCAPE);
    expect(brute.inFrame).toBe(true);
    const b = screenBox(cam, target, centre, 40, LANDSCAPE);
    expect(b.crossing).toBe(false);
    expect(b.onScreen).toBe(true);
    expect(Math.abs(b.height - brute.height) / brute.height).toBeLessThan(0.005);
    // and off centre the height is larger than the centred formula's
    expect(b.height).toBeGreaterThan(fracAt(40, len(sub(centre, cam))));
    // the hero's own height, centred, matches too
    const hb = screenBox(cam, target, hero.pos, hero.r, LANDSCAPE);
    expect(Math.abs(hb.height - bruteImage(cam, target, hero.pos, hero.r, LANDSCAPE).height)).toBeLessThan(0.002);
  });

  it('a sphere wholly behind the camera is not on screen', () => {
    const centre = inView(cam, ax, 0, 0, -300);
    expect(bruteImage(cam, target, centre, 50, LANDSCAPE).height).toBeNull();
    expect(screenBox(cam, target, centre, 50, LANDSCAPE).onScreen).toBe(false);
  });

  it('a sphere straddling the camera plane: on screen inside the frustum, not outside', () => {
    const inside = inView(cam, ax, 0, 0, 10);
    expect(bruteImage(cam, target, inside, 50, LANDSCAPE).inFrame).toBe(true);
    expect(screenBox(cam, target, inside, 50, LANDSCAPE)).toMatchObject({ crossing: true, onScreen: true });
    const outside = inView(cam, ax, 300, 0, 10);
    expect(bruteImage(cam, target, outside, 50, LANDSCAPE).inFrame).toBe(false);
    expect(screenBox(cam, target, outside, 50, LANDSCAPE)).toMatchObject({ crossing: true, onScreen: false });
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

  // Candidate seats for a hero at the origin seen from +z: the base direction
  // is +z, so a candidate's direction is the seatPos formula of (az, el).
  const AZS = [0, 15, -15, 30, -30];
  const ELS = [0, 10, -10, 20, -20];
  const candDir = (az, el) => seatPos(1, { m: 1, az, el });

  it('every candidate blocked: the one with the fewest blockers wins', () => {
    // A big hero spaces the candidates far apart (10 degrees is about 466).
    const hero = { pos: [0, 0, 0], r: 500 };
    const from = [0, 0, 20000];
    const dist = seatDistance(hero.r, HERO_FRAC);
    // One shell around the hero 30 short of every seat blocks all of them
    // (surface within NEAR_CLEAR); a pebble at every seat but one adds a
    // second blocker to the others.
    const spheres = [{ pos: [0, 0, 0], r: dist - 30 }];
    const free = { az: 30, el: -10 };
    for (const az of AZS) for (const el of ELS) {
      if (az === free.az && el === free.el) continue;
      spheres.push({ pos: scale(candDir(az, el), dist), r: 5 });
    }
    const seat = heroSeat({ hero, from, spheres });
    expect(seat.blockers).toEqual([0]);
    expect(seat.candidate).toEqual(free);
  });

  it('a big sphere in the base frame, not in front of the hero, rejects the base seat', () => {
    // Above and behind the hero (so never a blocker: it is farther than the
    // hero), near the top of the base frame and about 0.7 of the hero's
    // height on screen. The +20 elevation seats look down far enough to
    // push it out of the frame.
    const hero = { pos: [0, 0, 0], r: 50 };
    const from = [0, 0, 1000];
    const big = { pos: [0, 250, -300], r: 80 };
    const cands = candidateSeats(hero, from, [big], false, LANDSCAPE);
    expect(cands[0]).toMatchObject({ az: 0, el: 0, blockers: 0, rivals: 1 });
    expect(cands.every((c) => c.blockers === 0)).toBe(true);
    expect(cands.some((c) => c.rivals === 0)).toBe(true);
    const seat = heroSeat({ hero, from, spheres: [big], aspect: LANDSCAPE });
    expect(seat.blockers).toEqual([]);
    expect(seat.rivals).toEqual([]);
    expect(seat.candidate).not.toEqual({ az: 0, el: 0 });
    // without it the base seat wins; the default aspect for landscape is 1.6
    expect(heroSeat({ hero, from, spheres: [], aspect: LANDSCAPE }).candidate).toEqual({ az: 0, el: 0 });
    expect(heroSeat({ hero, from, spheres: [big] }).candidate).toEqual(seat.candidate);
  });

  it('every candidate has a rival: the one with the fewest wins', () => {
    // A huge sphere behind the hero is in every frame (never a blocker),
    // and the sphere of the test above adds a second rival to every seat
    // that does not look down by 20 degrees.
    const hero = { pos: [0, 0, 0], r: 50 };
    const from = [0, 0, 1000];
    const spheres = [{ pos: [0, 0, -900], r: 400 }, { pos: [0, 250, -300], r: 80 }];
    const cands = candidateSeats(hero, from, spheres, false, LANDSCAPE);
    expect(cands.every((c) => c.blockers === 0 && c.rivals >= 1)).toBe(true);
    expect(cands.some((c) => c.rivals === 2)).toBe(true);
    const seat = heroSeat({ hero, from, spheres, aspect: LANDSCAPE });
    expect(seat.blockers).toEqual([]);
    expect(seat.rivals).toEqual([0]);
    expect(seat.candidate.el).toBe(20);
  });

  it('rShown decides rivals: the same field with and without it', () => {
    // The sphere of the tests above (r 80) is a rival from every seat that
    // does not look down by 20 degrees. Drawn smaller in the hold (rShown 20)
    // it is no rival anywhere, so another seat wins; blockers and clearance
    // still use r.
    const hero = { pos: [0, 0, 0], r: 50 };
    const from = [0, 0, 1000];
    const big = { pos: [0, 250, -300], r: 80 };
    const without = heroSeat({ hero, from, spheres: [big], aspect: LANDSCAPE });
    const shown = heroSeat({ hero, from, spheres: [{ ...big, rShown: 20 }], aspect: LANDSCAPE });
    expect(without.candidate.el).toBe(20);
    expect(candidateSeats(hero, from, [{ ...big, rShown: 20 }], false, LANDSCAPE).every((c) => c.rivals === 0)).toBe(true);
    expect(shown.rivals).toEqual([]);
    expect(shown.candidate).not.toEqual(without.candidate);
    // the way in of the chosen seat is measured at r, not rShown
    const atR = travelPath({ from, fromTarget: [0, 0, 0], to: shown.pos, toTarget: shown.target, spheres: [big] });
    expect(shown.clearance).toBe(atR.clearance);
    // and the other way round: a sphere of r 20 is no rival, but shown at 80
    // it is, so only the +20 elevation seats stay rival free
    const small = { pos: [0, 250, -300], r: 20 };
    const plain = heroSeat({ hero, from, spheres: [small], aspect: LANDSCAPE });
    const grown = heroSeat({ hero, from, spheres: [{ ...small, rShown: 80 }], aspect: LANDSCAPE });
    expect(plain.rivals).toEqual([]);
    expect(plain.candidate.el).not.toBe(20);
    expect(grown.rivals).toEqual([]);
    expect(grown.candidate.el).toBe(20);
  });

  it('with back, the smaller of way in and way back decides', () => {
    // A: the best way in but a worse way back; B: a slightly worse way in
    // and a better minimum of the two. Without back A wins, with back B.
    const hero = { pos: [0, 0, 0], r: 50 };
    const from = [0, 0, 1000];
    const back = { to: [-700, 250, 800], toTarget: [0, 0, 0], arrive: [-1, 0, 0.2] };
    const sIn = { pos: [0, 0, 600], r: 20 };
    // a second sphere on the way back of the seat that wins without back
    const first = heroSeat({ hero, from, spheres: [sIn] });
    const mid = travelPath({
      from: first.pos, fromTarget: first.target, to: back.to, toTarget: back.toTarget, spheres: [sIn], arrive: back.arrive,
    }).at(0.5).pos;
    const spheres = [sIn, { pos: mid, r: 20 }];
    const A = heroSeat({ hero, from, spheres });
    const B = heroSeat({ hero, from, spheres, back });
    expect(A.backPath).toBeUndefined();
    expect(B.candidate).not.toEqual(A.candidate);
    const aBack = travelPath({
      from: A.pos, fromTarget: A.target, to: back.to, toTarget: back.toTarget, spheres, arrive: back.arrive,
    }).clearance;
    expect(A.clearance).toBeGreaterThan(B.clearance); // A has the better way in
    expect(Math.min(B.clearance, B.backClearance)).toBeGreaterThan(Math.min(A.clearance, aBack));
    expect(B.backClearance).toBe(B.backPath.clearance);
    expect(B.backPath.at(0).pos).toEqual(B.pos);
    expect(B.backPath.at(1).pos).toEqual(back.to);
  });

  it('blockers count before rivals', () => {
    // The sphere above and behind the hero is a rival unless the seat looks
    // down 20 degrees; a pebble in front of every +20 seat blocks those.
    // Fewest blockers first gives a seat with a rival; rivals first would
    // give a blocked +20 seat.
    const hero = { pos: [0, 0, 0], r: 50 };
    const from = [0, 0, 1000];
    const dist = seatDistance(hero.r, HERO_FRAC);
    const pebbles = AZS.map((az) => ({ pos: scale(candDir(az, 20), dist / 2), r: 2 }));
    const spheres = [{ pos: [0, 250, -300], r: 80 }, ...pebbles];
    const cands = candidateSeats(hero, from, spheres, false, LANDSCAPE);
    const rivalFree = cands.filter((c) => c.rivals === 0);
    expect(rivalFree.length).toBeGreaterThan(0);
    expect(rivalFree.every((c) => c.blockers > 0)).toBe(true);
    expect(cands.some((c) => c.blockers === 0)).toBe(true);
    const seat = heroSeat({ hero, from, spheres, aspect: LANDSCAPE });
    expect(seat.blockers).toEqual([]);
    expect(seat.rivals).toEqual([0]);
    expect(seat.candidate.el).not.toBe(20);
  });

  // Only the base seat is free of blockers (a pebble at every other seat of
  // a big hero). Two big spheres far behind: sphere 0 on the right with its
  // inner edge just inside a frame `aspect` wide, sphere 1 on the left with
  // its inner edge just outside it. The base seat's rivals pin the aspect in
  // use from both sides: [0] at `aspect`, [] narrower, [0, 1] wider.
  function edgeField(portrait, aspect) {
    const hero = { pos: [0, 0, 0], r: 500 };
    const from = [0, 0, 20000];
    const cands = candidateSeats(hero, from, [], portrait, aspect);
    const base = cands[0];
    const ax = viewAxes(base.pos, base.target);
    const R = 1500, Z = 6000;
    // inner edge (brute force) of a sphere centred at view x = sign * x
    const innerEdge = (x, sign) => {
      const c = inView(base.pos, ax, sign * x, 0, Z);
      let m = Infinity;
      for (const u of PTS_FINE) {
        const p = project(base.pos, base.target, plus(c, scale(u, R)));
        if (p.depth > 0) m = Math.min(m, sign * p.x);
      }
      return m;
    };
    const place = (want, sign) => {
      let lo = 0, hi = 20000;
      for (let k = 0; k < 60; k++) { const mid = (lo + hi) / 2; if (innerEdge(mid, sign) < want) lo = mid; else hi = mid; }
      return { pos: inView(base.pos, ax, sign * lo, 0, Z), r: R };
    };
    const spheres = [place(aspect / 2 - 0.005, 1), place(aspect / 2 + 0.005, -1)];
    for (const c of cands.slice(1)) spheres.push({ pos: c.pos, r: 5 });
    return { hero, from, spheres };
  }

  it('the landscape default aspect is 1.6', () => {
    const f = edgeField(false, 1.6);
    const def = heroSeat({ ...f });
    expect(def.candidate).toEqual({ az: 0, el: 0 });
    expect(def.rivals).toEqual([0]);
    expect(heroSeat({ ...f, aspect: 1.6 }).rivals).toEqual([0]);
    expect(heroSeat({ ...f, aspect: 1.58 }).rivals).toEqual([]);
    expect(heroSeat({ ...f, aspect: 1.62 }).rivals).toEqual([0, 1]);
  });

  it('the portrait default aspect is 0.46', () => {
    const f = edgeField(true, 0.46);
    const def = heroSeat({ ...f, portrait: true });
    expect(def.candidate).toEqual({ az: 0, el: 0 });
    expect(def.rivals).toEqual([0]);
    expect(heroSeat({ ...f, portrait: true, aspect: 0.46 }).rivals).toEqual([0]);
    expect(heroSeat({ ...f, portrait: true, aspect: 0.44 }).rivals).toEqual([]);
    expect(heroSeat({ ...f, portrait: true, aspect: 0.48 }).rivals).toEqual([0, 1]);
  });

  it('a tie goes to the earliest candidate', () => {
    // A field mirrored about the plane x = 0 that blocks every az 0 seat:
    // each seat at +az then has a mirror at -az with exactly the same path
    // clearance, so the best seat is one of a tied pair and the earlier
    // (+az) must win. (The field is chosen so the winning way in needs no
    // bend: a bent path is not mirror-exact, because the bend order is set
    // in the chord's own frame, side + before side -.)
    const hero = { pos: [0, 0, 0], r: 50 };
    const from = [0, 0, 1000];
    const dist = seatDistance(hero.r, HERO_FRAC);
    const spheres = ELS.map((el) => ({ pos: scale(candDir(0, el), dist / 2), r: 2 }));
    spheres.push({ pos: [200, 0, 500], r: 20 }, { pos: [-200, 0, 500], r: 20 });
    const seat = heroSeat({ hero, from, spheres });
    expect(seat.blockers).toEqual([]);
    expect(seat.candidate.az).toBeGreaterThan(0);
    // the mirror seat (at -az) is exactly as clear, so this was a real tie
    const flip = (p) => [-p[0], p[1], p[2]];
    const mirror = travelPath({ from, fromTarget: [0, 0, 0], to: flip(seat.pos), toTarget: flip(seat.target), spheres });
    expect(mirror.clearance).toBe(seat.clearance);
  });

  it('travelPath tries the bends in order and stops at the first that clears', () => {
    // A horizontal chord with one pebble on it at a third of the way: the
    // straight curve hits it, every 0.15 bend clears it by about 65 and the
    // first in order is side +0.15.
    const from = [0, 0, 0], to = [0, 0, -1000];
    const C = 1000;
    const spheres = [{ pos: [0, 0, -1000 / 3], r: 1 }];
    const path = travelPath({ from, fromTarget: [0, 0, -2000], to, toTarget: [0, 0, -2000], spheres });
    const P1 = path.controls[1];
    const third = [0, 0, -1000 / 3];
    const chordDir = [0, 0, -1];
    const side = unit(cross(chordDir, [0, 1, 0]));
    const up = cross(side, chordDir);
    const off = sub(P1, third);
    expect(dot(off, side) / C).toBeCloseTo(0.15, 9);
    expect(dot(off, up) / C).toBeCloseTo(0, 9);
    expect(path.clearance).toBeGreaterThanOrEqual(CLEAR_MIN);
    // with nothing in the way the first option, no bend, is kept
    const straight = travelPath({ from, fromTarget: [0, 0, -2000], to, toTarget: [0, 0, -2000], spheres: [] });
    straight.controls[1].forEach((v, k) => expect(v).toBeCloseTo(third[k], 9));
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
