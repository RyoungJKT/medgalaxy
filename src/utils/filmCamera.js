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
export function travelPath({ from, fromTarget, to, toTarget, spheres = [], arrive }) {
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

// Height on screen, in frame heights, of a sphere seen from `cam` looking at
// `target`: the projected distance between its top and bottom silhouette
// points (the tangent points in the plane of the line of sight to its centre
// and the camera's up axis). Infinity when the camera is inside it or a
// silhouette point is not in front of the camera.
function screenHeight(cam, target, centre, r, cb) {
  const toC = sub(centre, cam);
  const d = len(toC);
  if (d <= r) return Infinity;
  const w = mul(toC, 1 / d);
  let u = sub(cb.up, mul(w, dot(cb.up, w)));
  if (len(u) < 1e-9) return Infinity;
  u = norm(u);
  const a = Math.asin(r / d);
  const t = Math.sqrt(d * d - r * r);
  const ca = Math.cos(a) * t, sa = Math.sin(a) * t;
  const top = add(cam, add(mul(w, ca), mul(u, sa)));
  const bottom = add(cam, add(mul(w, ca), mul(u, -sa)));
  const pt = project(cam, target, top), pb = project(cam, target, bottom);
  if (!(pt.depth > 0) || !(pb.depth > 0)) return Infinity;
  return pb.y - pt.y;
}

// Spheres at least partly inside the frame (1 frame height tall, `aspect`
// frame heights wide) taller on screen than RIVAL times the hero. Each
// sphere is measured at `rShown` (the radius drawn in the hold) when given,
// else at `r`; the hero at its `r`.
function rivalsAt(cam, target, heroPos, heroR, spheres, aspect) {
  const cb = basis(cam, target);
  const heroH = screenHeight(cam, target, heroPos, heroR, cb);
  const out = [];
  for (let i = 0; i < spheres.length; i++) {
    const o = spheres[i];
    const c = project(cam, target, o.pos);
    if (!(c.depth > 0)) continue;
    const h = screenHeight(cam, target, o.pos, o.rShown ?? o.r, cb);
    if (!(h > RIVAL * heroH)) continue;
    const dx = Math.max(Math.abs(c.x) - aspect / 2, 0);
    const dy = Math.max(-c.y, c.y - 1, 0);
    if (Math.hypot(dx, dy) < h / 2) out.push(i);
  }
  return out;
}

// Candidate a beats b: fewer blockers, then fewer rivals, then a way in that
// reaches CLEAR_MIN, then more clearance. A full tie keeps the earlier one.
function better(a, b) {
  if (a.blockers.length !== b.blockers.length) return a.blockers.length < b.blockers.length;
  if (a.rivals.length !== b.rivals.length) return a.rivals.length < b.rivals.length;
  const ar = a.clearance >= CLEAR_MIN, br = b.clearance >= CLEAR_MIN;
  if (ar !== br) return ar;
  return a.clearance > b.clearance;
}

/**
 * The seat that frames the hero.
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
 *   blockers, clearance and the path; `rShown` (the radius drawn in the
 *   hold), when given, is used instead of `r` for rivals only: their height
 *   on screen and whether their disc overlaps the frame.
 * @param {boolean} [o.portrait=false]
 * @param {number} [o.aspect] Frame width over height; 1.6 landscape, 0.46
 *   portrait when absent.
 * @returns {{pos, target, dist, blockers, rivals, clearance, path, candidate}}
 *   The chosen seat, its look-at target, its distance to the hero, the
 *   indices of its blockers and its rivals in `spheres`, the clearance of the
 *   way in, that path, and the candidate's offsets `{ az, el }` in degrees.
 */
export function heroSeat({ hero, from, spheres = [], portrait = false, fromTarget = [0, 0, 0], aspect }) {
  const frameAspect = aspect > 0 ? aspect : portrait ? ASPECT_PORTRAIT : ASPECT_LANDSCAPE;
  const frac = portrait ? HERO_FRAC_PORTRAIT : HERO_FRAC;
  const yFrac = portrait ? HERO_Y_PORTRAIT : HERO_Y;
  const dist = seatDistance(hero.r, frac);
  const base = norm(sub(from, hero.pos));
  const shift = (0.5 - yFrac) * 2 * halfTan(FOV_DEG) * dist;

  let best = null;
  for (const az of SEAT_AZ) {
    for (const el of SEAT_EL) {
      const dir = turn(base, az, el);
      const pos = add(hero.pos, mul(dir, dist));
      const blockers = blockersAt(pos, hero.pos, hero.r, dist, spheres);
      const { up } = basis(pos, hero.pos);
      const target = sub(hero.pos, mul(up, shift));
      const rivals = rivalsAt(pos, target, hero.pos, hero.r, spheres, frameAspect);
      const path = travelPath({ from, fromTarget, to: pos, toTarget: target, spheres });
      const cand = { pos, target, dist, blockers, rivals, az, el, path, clearance: path.clearance };
      if (!best || better(cand, best)) best = cand;
    }
  }
  return {
    pos: best.pos,
    target: best.target,
    dist: best.dist,
    blockers: best.blockers,
    rivals: best.rivals,
    clearance: best.clearance,
    path: best.path,
    candidate: { az: best.az, el: best.el },
  };
}
