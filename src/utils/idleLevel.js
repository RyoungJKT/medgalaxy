// The idle turn is always level.
//
// The galaxy's own turn (OrbitControls' autoRotate) goes round the vertical
// axis through whatever the camera looks at. From near the home viewing
// height that reads as a level, sideways movement. A hand can leave the
// camera at any height, and so can a fly that keeps the viewing direction;
// from high above or below, the same turn reads as a tilted wheel. So when the
// idle rule brings the turn back, the camera glides back to home's height
// first: its distance, its side-to-side angle and what it looks at are left
// as they are. CameraRig.jsx runs it; everything here is plain arithmetic.

const DEG = Math.PI / 180;

// tolDeg: a height this close to home's is left alone (the breathing and the
// cursor parallax move it by a fraction of a degree). degPerSec: the glide's
// mean rate, between minSec and maxSec; the idle turn itself is 1.8 degrees a
// second, so this is a calm move and not a snap.
export const IDLE_LEVEL = { tolDeg: 1, degPerSec: 12, minSec: 1.6, maxSec: 7 };

// The camera's height over the level plane through what it looks at, in
// degrees, from its offset (camera position minus the orbit centre): 0 level,
// 90 straight above, -90 straight below.
export function elevationDeg(x, y, z) {
  const r = Math.hypot(x, y, z);
  if (!(r > 1e-9)) return 0;
  return Math.asin(Math.max(-1, Math.min(1, y / r))) / DEG;
}

export function levelNeeded(elDeg, restDeg) {
  return Math.abs(elDeg - restDeg) > IDLE_LEVEL.tolDeg;
}

// How long the glide from `elDeg` to `restDeg` takes, in seconds.
export function levelSeconds(elDeg, restDeg) {
  const s = Math.abs(elDeg - restDeg) / IDLE_LEVEL.degPerSec;
  return Math.max(IDLE_LEVEL.minSec, Math.min(IDLE_LEVEL.maxSec, s));
}

// The height `t` seconds into a glide of `D` seconds from `el0`: a sine ease,
// slow at both ends, landing exactly on `restDeg`.
export function levelElevation(el0, restDeg, t, D) {
  if (!(D > 0) || t >= D) return restDeg;
  if (t <= 0) return el0;
  return el0 + (restDeg - el0) * (0.5 - 0.5 * Math.cos(Math.PI * (t / D)));
}

// Moves the offset `v` ({x, y, z}, written in place) to the height `elDeg`,
// keeping its length and its angle round the vertical axis.
export function setElevation(v, elDeg) {
  const r = Math.hypot(v.x, v.y, v.z);
  const az = Math.atan2(v.x, v.z);
  const el = elDeg * DEG;
  const c = Math.cos(el);
  v.x = r * c * Math.sin(az);
  v.y = r * Math.sin(el);
  v.z = r * c * Math.cos(az);
  return v;
}

// Where the glide runs: wherever the visitor has the camera (home, a selected
// disease, the Time Machine scrubbed by hand). Not where the camera is
// directed and its height is part of the shot: a story, the Time Machine's
// tour and its way out, the Spotlight. The film, the minute story and the
// reveal are already out: the idle rule does not turn the galaxy under them.
export function levelAllowed(s, refs) {
  return !s.storyActive && (s.tmPhase ?? 'idle') !== 'tour' && !s.spotlightActive &&
    !(refs && refs.tmExitLive);
}
