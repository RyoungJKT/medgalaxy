// Camera maths for the opening film: a seat near the hero sphere that frames
// it at a set size, and a curved path to it that keeps clear of every other
// sphere. Pure module: arrays of three numbers, no three.js, no store.

export const FOV_DEG = 60;
export const HERO_FRAC = 0.33;
export const HERO_FRAC_PORTRAIT = 0.30;
export const HERO_BAND = [0.30, 0.36];
// Centre of the hero as a fraction of the frame height from the top.
export const HERO_Y = 0.45;
export const HERO_Y_PORTRAIT = 0.38;
export const NEAR_CLEAR = 60;
export const CLEAR_MIN = 60;
// Another sphere in the hero's frame taller on screen than this share of the
// hero's height competes with it.
export const RIVAL = 0.5;
const ASPECT_LANDSCAPE = 1.6;
const ASPECT_PORTRAIT = 0.46;

const DEG = Math.PI / 180;
const UP = [0, 1, 0];

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
function norm(a) {
  const l = len(a);
  return l > 0 ? [a[0] / l, a[1] / l, a[2] / l] : [0, 0, 0];
}
const halfTan = (fovDeg) => Math.tan((fovDeg * DEG) / 2);

// Distance at which a sphere of radius r, centred in view, fills `frac` of
// the frame height.
export function seatDistance(r, frac, fovDeg = FOV_DEG) {
  return r / Math.sin(Math.atan(frac * halfTan(fovDeg)));
}

// Fraction of the frame height a sphere of radius r fills at distance dist.
export function fracAt(r, dist, fovDeg = FOV_DEG) {
  return Math.tan(Math.asin(Math.min(1, r / dist))) / halfTan(fovDeg);
}

// Right and up axes of a look-at camera with world up (0, 1, 0).
function basis(cam, target) {
  const fwd = norm(sub(target, cam));
  let right = cross(fwd, UP);
  if (len(right) < 1e-9) right = [1, 0, 0]; // looking straight up or down
  right = norm(right);
  const up = cross(right, fwd);
  return { fwd, right, up };
}

// Where `point` lands in the frame of a camera at `cam` looking at `target`.
// y: 0 at the top of the frame, 1 at the bottom. x: frame heights from the
// centre (positive right), so it does not depend on the aspect. depth: along
// the view axis.
export function project(cam, target, point, fovDeg = FOV_DEG) {
  const { fwd, right, up } = basis(cam, target);
  const rel = sub(point, cam);
  const depth = dot(rel, fwd);
  const t = halfTan(fovDeg);
  const ndcY = dot(rel, up) / (depth * t);
  const x = dot(rel, right) / (depth * t * 2);
  return { x, y: 0.5 - ndcY / 2, depth };
}

function smooth01(x) {
  const c = x < 0 ? 0 : x > 1 ? 1 : x;
  return c * c * (3 - 2 * c);
}

function bezier(P0, P1, P2, P3, u, out) {
  const v = 1 - u;
  const a = v * v * v, b = 3 * v * v * u, c = 3 * v * u * u, e = u * u * u;
  for (let k = 0; k < 3; k++) out[k] = a * P0[k] + b * P1[k] + c * P2[k] + e * P3[k];
  return out;
}

const SAMPLES = 200;

// Smallest distance from the curve to any sphere's surface.
function curveClearance(P0, P1, P2, P3, spheres) {
  let m = Infinity;
  const p = [0, 0, 0];
  for (let s = 0; s < SAMPLES; s++) {
    bezier(P0, P1, P2, P3, s / (SAMPLES - 1), p);
    for (let i = 0; i < spheres.length; i++) {
      const o = spheres[i];
      const d = Math.hypot(p[0] - o.pos[0], p[1] - o.pos[1], p[2] - o.pos[2]) - o.r;
      if (d < m) m = d;
    }
  }
  return m;
}

const BEND_SIZES = [0.15, 0.30, 0.45];

// A cubic Bezier from `from` to `to`. The camera arrives along `arrive`
// (default: its own line of sight at the end). The first control point is
// bent sideways or up until the curve clears every sphere by CLEAR_MIN.
export function travelPath(args) {
  return drain(travelPathSteps(args));
}

// Runs a step generator to its end and returns its value.
function drain(g) {
  let r = g.next();
  while (!r.done) r = g.next();
  return r.value;
}

// travelPath as steps: yields after each bend it tries, returns exactly what
// travelPath returns (travelPath is this, run to the end).
export function* travelPathSteps({ from, fromTarget, to, toTarget, spheres = [], arrive }) {
  const chord = sub(to, from);
  const C = len(chord);
  const L = 0.3 * C;
  const a = arrive ? norm(arrive) : norm(sub(toTarget, to));
  const P0 = [...from];
  const P3 = [...to];
  const P2 = sub(to, mul(a, L));

  const cdir = C > 0 ? mul(chord, 1 / C) : [0, 0, 1];
  let side = cross(cdir, UP);
  if (len(side) < 1e-9) side = [1, 0, 0];
  side = norm(side);
  const up = cross(side, cdir);
  const third = add(from, mul(chord, 1 / 3));

  const bends = [[0, 0]];
  for (const s of BEND_SIZES) bends.push([s, 0], [-s, 0], [0, s], [0, -s]);

  let best = null;
  for (const [sx, sy] of bends) {
    const P1 = add(third, add(mul(side, sx * C), mul(up, sy * C)));
    const clearance = curveClearance(P0, P1, P2, P3, spheres);
    if (!best || clearance > best.clearance) best = { P1, clearance };
    if (clearance >= CLEAR_MIN) break;
    yield;
  }
  const P1 = best.P1;
  const T0 = [...fromTarget];
  const T1 = [...toTarget];

  function at(u, out) {
    const o = out || { pos: [0, 0, 0], target: [0, 0, 0] };
    if (!o.pos) o.pos = [0, 0, 0];
    if (!o.target) o.target = [0, 0, 0];
    const uu = u < 0 ? 0 : u > 1 ? 1 : u;
    bezier(P0, P1, P2, P3, uu, o.pos);
    const s = smooth01(uu);
    for (let k = 0; k < 3; k++) o.target[k] = (1 - s) * T0[k] + s * T1[k];
    return o;
  }

  return { at, clearance: best.clearance, controls: [P0, P1, P2, P3] };
}

// Turn a direction about world up by az degrees, then raise its elevation by
// el degrees.
function turn(dir, azDeg, elDeg) {
  const c = Math.cos(azDeg * DEG), s = Math.sin(azDeg * DEG);
  const d = [dir[0] * c + dir[2] * s, dir[1], -dir[0] * s + dir[2] * c];
  const h = Math.hypot(d[0], d[2]);
  if (h < 1e-9) return norm(d);
  const el = Math.atan2(d[1], h) + elDeg * DEG;
  const hx = d[0] / h, hz = d[2] / h;
  return [Math.cos(el) * hx, Math.sin(el), Math.cos(el) * hz];
}

const SEAT_AZ = [0, 15, -15, 30, -30];
const SEAT_EL = [0, 10, -10, 20, -20];

// Spheres that hide or crowd the hero from a camera at `cam`.
function blockersAt(cam, heroPos, heroR, dist, spheres) {
  const toHero = norm(sub(heroPos, cam));
  const heroAng = Math.asin(Math.min(1, heroR / dist));
  const out = [];
  for (let i = 0; i < spheres.length; i++) {
    const o = spheres[i];
    const rel = sub(o.pos, cam);
    const d = len(rel);
    if (d - o.r < NEAR_CLEAR) { out.push(i); continue; }
    if (d >= dist) continue;
    const ang = Math.acos(Math.max(-1, Math.min(1, dot(rel, toHero) / d)));
    const own = Math.asin(Math.min(1, o.r / d));
    if (ang < 1.25 * heroAng + own) out.push(i);
  }
  return out;
}

// Extent of a sphere's image along one view axis, for a sphere wholly in
// front of the camera (z > r): the two tangent lines from the camera, in
// tan units (offset over depth).
function extent(c, z, r) {
  const k = r * Math.sqrt(c * c + z * z - r * r);
  const den = z * z - r * r;
  return [(c * z - k) / den, (c * z + k) / den];
}

/**
 * Where a sphere's image falls in the frame of a camera at `cam` looking at
 * `target` (world up (0, 1, 0)), in frame heights from the frame centre.
 *
 * - Wholly in front of the camera (depth of the centre above r): the exact
 *   bounds of the image along each axis. `box` is `{ x: [lo, hi], y: [lo,
 *   hi] }` with y up, `height` is the vertical extent, and `onScreen` says
 *   whether the box overlaps the frame (1 high, `aspect` wide).
 * - Crossing the camera plane (depth in (-r, r]): `crossing` is true,
 *   `height` and `box` are null, and `onScreen` says whether the sphere
 *   meets the view frustum (its centre is no farther than r outside each of
 *   the four side planes).
 * - Wholly behind (depth at or below -r): not on screen.
 */
export function screenBox(cam, target, centre, r, aspect, fovDeg = FOV_DEG) {
  const { fwd, right, up } = basis(cam, target);
  const rel = sub(centre, cam);
  const x = dot(rel, right), y = dot(rel, up), z = dot(rel, fwd);
  const t = halfTan(fovDeg);
  if (z <= -r) return { onScreen: false, crossing: false, height: null, box: null };
  if (z <= r) {
    const hv = Math.atan(t), hh = Math.atan(t * aspect);
    const sv = Math.sin(hv), cv = Math.cos(hv), sh = Math.sin(hh), ch = Math.cos(hh);
    const inside = z * sv - y * cv >= -r && z * sv + y * cv >= -r
      && z * sh - x * ch >= -r && z * sh + x * ch >= -r;
    return { onScreen: inside, crossing: true, height: null, box: null };
  }
  const s = 1 / (2 * t);
  const [ylo, yhi] = extent(y, z, r).map((v) => v * s);
  const [xlo, xhi] = extent(x, z, r).map((v) => v * s);
  const half = aspect / 2;
  const onScreen = ylo < 0.5 && yhi > -0.5 && xlo < half && xhi > -half;
  return { onScreen, crossing: false, height: yhi - ylo, box: { x: [xlo, xhi], y: [ylo, yhi] } };
}

// Spheres on screen that are taller than RIVAL times the hero, or that cross
// the camera plane inside the view. Each sphere is measured at `rShown` (the
// radius drawn in the hold) when given, else at `r`; the hero at its `r`.
function rivalsAt(cam, target, heroPos, heroR, spheres, aspect) {
  const heroH = screenBox(cam, target, heroPos, heroR, aspect).height;
  const out = [];
  for (let i = 0; i < spheres.length; i++) {
    const o = spheres[i];
    const b = screenBox(cam, target, o.pos, o.rShown ?? o.r, aspect);
    if (b.onScreen && (b.crossing || b.height > RIVAL * heroH)) out.push(i);
  }
  return out;
}

const fewer = (a, b) => (a.blockers.length !== b.blockers.length
  ? a.blockers.length - b.blockers.length
  : a.rivals.length - b.rivals.length);

/**
 * The seat that frames the hero.
 *
 * Candidates are the base direction (from the hero towards `from`) turned by
 * azimuth 0, +15, -15, +30, -30 degrees and, inside each, elevation 0, +10,
 * -10, +20, -20. The choice: fewest blockers; then fewest rivals; then a
 * clearance that reaches CLEAR_MIN; then the largest clearance; the earliest
 * candidate wins a full tie. The clearance is the way in's, or, when `back`
 * is given, the smaller of the way in's and the way back's. Paths are only
 * computed for the candidates tied best on blockers and rivals.
 *
 * @param {object} o
 * @param {{pos: number[], r: number}} o.hero The hero's centre and radius.
 *   `r` sets the seat distance and is also the hero's own height in the
 *   rival ratio (the caller passes the deaths radius, the size drawn in the
 *   hold).
 * @param {number[]} o.from Where the camera starts the trip.
 * @param {number[]} [o.fromTarget=[0,0,0]] What it looks at there.
 * @param {{pos: number[], r: number, rShown?: number}[]} [o.spheres] Every
 *   other disease. `r` (the largest it is during the trip) is used for
 *   blockers, clearance and the paths; `rShown` (the radius drawn in the
 *   hold), when given, is used instead of `r` for rivals only.
 * @param {{to: number[], toTarget: number[], arrive?: number[]}} [o.back] The
 *   way back after the hold: where the camera goes, what it looks at there,
 *   and the direction it arrives in (passed to travelPath).
 * @param {boolean} [o.portrait=false]
 * @param {number} [o.aspect] Frame width over height; 1.6 landscape, 0.46
 *   portrait when absent.
 * @returns {{pos, target, dist, blockers, rivals, clearance, path, candidate,
 *   backPath?, backClearance?}} The chosen seat, its look-at target, its
 *   distance to the hero, the indices of its blockers and its rivals in
 *   `spheres`, the way in's clearance and path, the candidate's offsets
 *   `{ az, el }` in degrees, and with `back` the way back and its clearance.
 */
export function heroSeat(args) {
  return drain(heroSeatSteps(args));
}

// heroSeat as steps: yields after each candidate's blockers and rivals and
// inside each path search, so a caller can stop between any two and resume
// later (the "One minute" engine does its seat work this way, in slices of a
// few milliseconds while home is idle). Returns exactly what heroSeat
// returns; heroSeat is this, run to the end.
export function* heroSeatSteps({ hero, from, spheres = [], portrait = false, fromTarget = [0, 0, 0], aspect, back }) {
  const frameAspect = aspect > 0 ? aspect : portrait ? ASPECT_PORTRAIT : ASPECT_LANDSCAPE;
  const frac = portrait ? HERO_FRAC_PORTRAIT : HERO_FRAC;
  const yFrac = portrait ? HERO_Y_PORTRAIT : HERO_Y;
  const dist = seatDistance(hero.r, frac);
  const base = norm(sub(from, hero.pos));
  const shift = (0.5 - yFrac) * 2 * halfTan(FOV_DEG) * dist;

  // Blockers and rivals for every candidate (cheap).
  const cands = [];
  for (const az of SEAT_AZ) {
    for (const el of SEAT_EL) {
      const dir = turn(base, az, el);
      const pos = add(hero.pos, mul(dir, dist));
      const blockers = blockersAt(pos, hero.pos, hero.r, dist, spheres);
      const { up } = basis(pos, hero.pos);
      const target = sub(hero.pos, mul(up, shift));
      const rivals = rivalsAt(pos, target, hero.pos, hero.r, spheres, frameAspect);
      cands.push({ pos, target, blockers, rivals, az, el });
      yield;
    }
  }
  let top = cands[0];
  for (const c of cands) if (fewer(c, top) < 0) top = c;

  // Paths only for the candidates tied best on blockers and rivals.
  const tied = [];
  for (let idx = 0; idx < cands.length; idx++) {
    const c = cands[idx];
    if (fewer(c, top) !== 0) continue;
    c.idx = idx;
    c.path = yield* travelPathSteps({ from, fromTarget, to: c.pos, toTarget: c.target, spheres });
    c.score = c.path.clearance;
    tied.push(c);
    yield;
  }
  // a beats b: reaches CLEAR_MIN when b does not, else more clearance; an
  // exact tie goes to the earlier candidate
  const beats = (sa, ia, sb, ib) => {
    const ra = sa >= CLEAR_MIN, rb = sb >= CLEAR_MIN;
    if (ra !== rb) return ra;
    return sa > sb || (sa === sb && ia < ib);
  };
  let best = null;
  if (!back) {
    for (const c of tied) if (!best || beats(c.score, c.idx, best.score, best.idx)) best = c;
  } else {
    // The score is min(way in, way back), never above the way in, so a
    // candidate whose way in alone cannot beat the best so far is skipped
    // without its way back. Best ways in first.
    const order = [...tied].sort((a, b) => b.score - a.score || a.idx - b.idx);
    for (const c of order) {
      if (best && !beats(c.score, c.idx, best.score, best.idx)) continue;
      c.backPath = yield* travelPathSteps({
        from: c.pos, fromTarget: c.target, to: back.to, toTarget: back.toTarget, spheres, arrive: back.arrive,
      });
      c.score = Math.min(c.score, c.backPath.clearance);
      if (!best || beats(c.score, c.idx, best.score, best.idx)) best = c;
      yield;
    }
  }
  const out = {
    pos: best.pos,
    target: best.target,
    dist,
    blockers: best.blockers,
    rivals: best.rivals,
    clearance: best.path.clearance,
    path: best.path,
    candidate: { az: best.az, el: best.el },
  };
  if (back) {
    out.backPath = best.backPath;
    out.backClearance = best.backPath.clearance;
  }
  return out;
}
