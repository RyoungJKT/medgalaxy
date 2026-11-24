// The ways a disease can be revealed when a story lands on it. 'burst' is the
// site's own reveal (the sphere shakes, then a ring and a burst of dust) and
// the default. The other five are candidates being compared: the address
// ?reveal=<key> starts with one of them, and any ?reveal shows the picker
// (src/components/ui/RevealPicker.jsx). Pure: the reveal engine
// (src/components/SupernovaReveal.jsx) reads its timings and curves from here
// and writes the result to sceneRefs.reveal each frame.

// The camera's flight to the sphere. The same for every style.
export const PREFOCUS_MS = 1200;

// How the sphere's own light arrives (the sphere shader's uRevealKind).
export const SHADE = { none: 0, centre: 1, sunrise: 2, even: 3 };

// flyMs:    how long the camera takes to reach the sphere (the site's own
//           curve, power3.inOut). 1800 is the site's own. Heartbeat and
//           Hand-over show the name sooner, so their camera lands sooner: at
//           1800 it was still crossing the view when their moment came, and on
//           some stops the sphere was still behind the story's caption. A
//           plain click on a sphere flies in 1200.
// chargeMs: from the camera's arrival to the last moment before the name.
// burstMs:  the closing moment; the name shows when it ends.
// tremble:  the sphere shakes through the charge.
// ripple:   true fires the site's own ring as the burst begins: sized to the
//           sphere, with its small camera punch. The plain selection ring is
//           not used: its size is fixed, far too large beside a sphere drawn
//           at its deaths size.
// shade:    the sphere starts dark and is lit as SHADE says.
// orbitDust: the reveal's own orbiting dust (SupernovaDust.jsx): 'burst' pulls
//           it in and throws it out, 'quiet' fades it in once the name is up,
//           'none' leaves it out.
export const REVEALS = {
  burst: { n: 0, name: 'Shake and burst', flyMs: 1800, chargeMs: 1000, burstMs: 250, tremble: true, ripple: true, shade: SHADE.none, orbitDust: 'burst' },
  star: { n: 1, name: 'Star switches on', flyMs: 1800, chargeMs: 900, burstMs: 120, shade: SHADE.centre, orbitDust: 'quiet' },
  dust: { n: 2, name: 'Dust gathers', flyMs: 1800, chargeMs: 900, burstMs: 120, shade: SHADE.even, gather: true, orbitDust: 'none' },
  heartbeat: { n: 3, name: 'Heartbeat', flyMs: 1400, chargeMs: 450, burstMs: 300, beats: true, ripple: true, shade: SHADE.none, orbitDust: 'quiet' },
  sunrise: { n: 4, name: 'Sunrise', flyMs: 1800, chargeMs: 1000, burstMs: 120, shade: SHADE.sunrise, orbitDust: 'quiet' },
  handover: { n: 5, name: 'Hand-over', flyMs: 1300, chargeMs: 350, burstMs: 200, comet: true, ripple: true, shade: SHADE.centre, orbitDust: 'quiet' },
};
export const REVEAL_KEYS = Object.keys(REVEALS);
export const DEFAULT_REVEAL = 'burst';

export const revealOf = (key) => (Object.prototype.hasOwnProperty.call(REVEALS, key) ? REVEALS[key] : REVEALS[DEFAULT_REVEAL]);

// From the click to the name, in ms.
export function revealMs(key) {
  const r = revealOf(key);
  return PREFOCUS_MS + r.chargeMs + r.burstMs;
}

const clamp01 = (x) => (x > 0 ? (x < 1 ? x : 1) : 0);
const smooth = (x) => { const c = clamp01(x); return c * c * (3 - 2 * c); };
const outCubic = (x) => { const q = 1 - clamp01(x); return 1 - q * q * q; };
// GSAP's power3.inOut, the curve the camera flies on (CameraRig.jsx).
const power3InOut = (x) => { const c = clamp01(x); return c < 0.5 ? 8 * c * c * c * c : 1 - 8 * (1 - c) ** 4; };

// How far the camera is along its flight, 0..1, `ms` after it began.
export function flightAt(key, ms) {
  return power3InOut(ms / revealOf(key).flyMs);
}
// The camera's speed along its flight: 0 at rest, 1 at its fastest (half way).
export function flightSpeed(key, ms) {
  const c = clamp01(ms / revealOf(key).flyMs);
  const q = c < 0.5 ? c : 1 - c;
  return 8 * q * q * q;
}

// Every sphere idles on a slow drift of up to 12 units around its resting
// place (IdleDrift.jsx), and the camera flies to the resting place. The
// site's own reveal snaps the sphere there when the shake begins. A candidate
// has no shake, so it glides the sphere there while the camera is on its way
// and holds it until the name is up: without that a small sphere sat well off
// the centre of the view, on some stops behind the story's caption.
export const PIN_MS = 900;
export const pinAt = (ms) => smooth(ms / PIN_MS);

// The darkness fades in over this long at the start of the flight, so a
// sphere already in view never snaps to black.
export const DARK_IN_MS = 250;

// What is left of the disease's ring, halo, dots and embers while its sphere
// is fully dark: they wait with it and come up with its light.
export const PRESENCE_MIN = 0.06;
// Star switches on and Hand-over: the papers ring grows out from this part of
// its size as the light spreads.
export const RING_FROM = 0.25;

// Dust gathers: the disease's own dots (one for every 1,000 research papers)
// fade out where they rest, then fly in from far off. They start once the
// camera is under way and the last one lands as the charge ends.
export const GATHER = { fadeMs: 250, startMs: 450, litFrom: 0.35 };

// Heartbeat: two beats of the sphere's size, each one half sine. The first
// sits inside the charge, the second fills the closing moment, so the name
// lands on the second beat.
export const HEARTBEAT = { amp: 0.14, firstAt: 40, firstMs: 320 };
// The first beat's ring leaves at its peak.
export const heartbeatRingMs = () => PREFOCUS_MS + HEARTBEAT.firstAt + HEARTBEAT.firstMs / 2;

// Hand-over: a light leaves the story's last disease (or the lower left of
// the view on the first stop) and lands as the camera arrives. It travels on
// the camera's own curve, a little ahead of it, so it stays in view the whole
// way however far apart the two diseases are.
export const COMET = { launchMs: 60, fadeMs: 220 };
// Between two diseases the light is placed against the view, every frame:
// on the point the camera is looking at, plus
//   a lead toward the next disease, at most leadView of half the view's
//     height, reached when the light is leadFull of the way ahead of the camera;
//   the last sphere's own drift from that point, let go over leaveMs, so the
//     light starts on the sphere and not beside it.
// Its tail is tailMin of half the view's height at rest and tailView more at
// the camera's fastest. Placed in the world instead, the light left the view
// on long flights: half way, the camera passes close to the point it looks at,
// and anything a little ahead of that point is far off screen.
export const FOLLOW = { leadFull: 0.05, leadView: 0.22, leaveMs: 450, tailMin: 0.06, tailView: 0.5 };
export const followLead = (ahead) => clamp01(ahead / FOLLOW.leadFull) * FOLLOW.leadView;
export const followLeave = (ms) => 1 - smooth(ms / FOLLOW.leaveMs);
export const followTail = (speed) => FOLLOW.tailMin + FOLLOW.tailView * clamp01(speed);

/**
 * The reveal's channels `ms` after the flight began, written into `out`:
 *   dark       0..1, how far the sphere's darkness is applied (shaded styles)
 *   p          0..1, how much of the sphere is lit
 *   scale      the sphere's size, its ring's and its dots' shell, times this (Heartbeat)
 *   presence   PRESENCE_MIN..1, the strength of its ring, halo, dots and embers
 *   ring       its papers ring's size, times this
 *   sweep      0..1, how far round the ring is drawn (Sunrise)
 *   gather     -1 while the dots rest, else 0..1 through their flight in
 *   gatherDim  0..1, the resting dots faded out ahead of the flight
 *   comet      -1 for no light, else 0..1 along its path
 *   cometAlpha 0..1
 * Every channel is at rest (dark 0 or p 1, scale 1, gather -1 or 1) once the
 * closing moment is over, so letting go of them changes nothing on screen.
 */
export function revealAt(key, ms, out = {}) {
  const r = revealOf(key);
  const t1 = PREFOCUS_MS;
  const t2 = t1 + r.chargeMs;
  const t3 = t2 + r.burstMs;
  const u = clamp01((ms - t1) / r.chargeMs);

  out.dark = r.shade ? clamp01(ms / DARK_IN_MS) : 0;
  out.p = r.shade ? 1 : 0;
  out.scale = 1;
  out.gather = -1;
  out.gatherDim = 0;
  out.comet = -1;
  out.cometAlpha = 0;
  out.ring = 1;
  out.sweep = 1;

  if (r.gather) {
    if (ms < GATHER.startMs) {
      out.gatherDim = clamp01(ms / GATHER.fadeMs);
    } else {
      out.gather = clamp01((ms - GATHER.startMs) / (t2 - GATHER.startMs));
    }
    // The sphere brightens as its dots land.
    out.p = out.gather < 0 ? 0 : smooth((out.gather - GATHER.litFrom) / (1 - GATHER.litFrom));
  } else if (r.shade === SHADE.centre) {
    out.p = r.comet ? outCubic(u) : smooth(u);
  } else if (r.shade === SHADE.sunrise) {
    out.p = smooth(u);
  }

  if (r.beats) {
    const a = (ms - t1 - HEARTBEAT.firstAt) / HEARTBEAT.firstMs;
    const b = (ms - t2) / r.burstMs;
    if (a > 0 && a < 1) out.scale = 1 + HEARTBEAT.amp * Math.sin(Math.PI * a);
    else if (b > 0 && b < 1) out.scale = 1 + HEARTBEAT.amp * Math.sin(Math.PI * b);
  }

  if (r.comet && ms < t1 + COMET.fadeMs) {
    out.comet = power3InOut((ms - COMET.launchMs) / (t1 - COMET.launchMs));
    out.cometAlpha = ms < COMET.launchMs ? 0 : ms < t1 ? 1 : 1 - clamp01((ms - t1) / COMET.fadeMs);
  }

  if (ms >= t3) { out.p = r.shade ? 1 : 0; out.scale = 1; if (r.gather) out.gather = 1; }
  out.presence = r.shade ? 1 - out.dark * (1 - out.p) * (1 - PRESENCE_MIN) : 1;
  if (r.shade === SHADE.centre) out.ring = RING_FROM + (1 - RING_FROM) * out.p;
  if (r.shade === SHADE.sunrise) out.sweep = out.p;
  return out;
}
