// The two ways a story reveals a disease. Pure: the reveal engine
// (src/components/SupernovaReveal.jsx) reads its timings and curves from here
// and writes the result to sceneRefs.reveal each frame.
//
//   'dust'   Dust gathers, the stories' reveal. The sphere waits dark while
//            its own dots (one for every 1,000 research papers) fade out
//            where they rest, fly in from far off and land on it, and it
//            brightens as they land. The owner's pick (2026-11-24) from five
//            built to compare; the other four (Star switches on, Heartbeat,
//            Sunrise, Hand-over) and the picker are in the history at commit
//            3722fee.
//   'burst'  the reveal the site had before: the sphere shakes, then a ring
//            and a burst of orbiting dust. Kept where Dust gathers has
//            nothing to show: on phones, which draw no dots, and with
//            "reduce motion" switched on.

// The camera's flight to the sphere. The same for both.
export const PREFOCUS_MS = 1200;

// chargeMs:  from the camera's arrival to the last moment before the name.
// burstMs:   the closing moment; the name shows when it ends.
// tremble:   the sphere shakes through the charge.
// ripple:    the ring fired as the burst begins: sized to the sphere, with
//            its small camera punch.
// shade:     the sphere starts dark and brightens evenly as its dots land.
// gather:    the disease's own dots fly in.
// orbitDust: the orbiting dust of the old reveal (SupernovaDust.jsx): pulled
//            in, thrown out, then left circling for as long as the story
//            holds on the disease.
export const REVEALS = {
  burst: { chargeMs: 1000, burstMs: 250, tremble: true, ripple: true, shade: false, gather: false, orbitDust: true },
  dust: { chargeMs: 900, burstMs: 120, tremble: false, ripple: false, shade: true, gather: true, orbitDust: false },
};
export const REVEAL_KEYS = Object.keys(REVEALS);
export const STORY_REVEAL = 'dust';
export const FALLBACK_REVEAL = 'burst';

// The reveal a story plays here.
export function storyReveal({ reducedMotion = false, phone = false } = {}) {
  return reducedMotion || phone ? FALLBACK_REVEAL : STORY_REVEAL;
}

export const revealOf = (key) => (Object.prototype.hasOwnProperty.call(REVEALS, key) ? REVEALS[key] : REVEALS[FALLBACK_REVEAL]);

// From the click to the name, in ms.
export function revealMs(key) {
  const r = revealOf(key);
  return PREFOCUS_MS + r.chargeMs + r.burstMs;
}

const clamp01 = (x) => (x > 0 ? (x < 1 ? x : 1) : 0);
const smooth = (x) => { const c = clamp01(x); return c * c * (3 - 2 * c); };

// The darkness fades in over this long at the start of the flight, so a
// sphere already in view never snaps to black.
export const DARK_IN_MS = 250;

// What is left of the disease's ring, halo, dots and embers while its sphere
// is fully dark: they wait with it and come up with its light.
export const PRESENCE_MIN = 0.06;

// The dots fade out where they rest, then fly in from far off. They start
// once the camera is under way and the last one lands as the charge ends; the
// sphere begins to brighten once litFrom of the flight is done.
export const GATHER = { fadeMs: 250, startMs: 450, litFrom: 0.35 };

// Every sphere idles on a slow drift of up to 12 units around its resting
// place (IdleDrift.jsx), and the camera flies to the resting place. The old
// reveal snaps the sphere there when its shake begins. Dust gathers has no
// shake, so it glides the sphere there while the camera is on its way and
// holds it until the name is up: without that a small sphere sat well off the
// centre of the view, on some stops behind the story's caption.
export const PIN_MS = 900;
export const pinAt = (ms) => smooth(ms / PIN_MS);

/**
 * The reveal's channels `ms` after the flight began, written into `out`:
 *   dark       0..1, how far the sphere's darkness is applied
 *   p          0..1, how much of the sphere's own light it has
 *   presence   PRESENCE_MIN..1, the strength of its ring, halo, dots and embers
 *   gather     -1 while the dots rest, else 0..1 through their flight in
 *   gatherDim  0..1, the resting dots faded out ahead of the flight
 * The old reveal ('burst') uses none of them: every channel stays at rest.
 * Once the closing moment is over every channel is at rest (p 1, gather 1),
 * so letting go of them changes nothing on screen.
 */
export function revealAt(key, ms, out = {}) {
  const r = revealOf(key);
  const t2 = PREFOCUS_MS + r.chargeMs;
  const t3 = t2 + r.burstMs;

  out.dark = r.shade ? clamp01(ms / DARK_IN_MS) : 0;
  out.p = r.shade ? 1 : 0;
  out.gather = -1;
  out.gatherDim = 0;

  if (r.gather) {
    if (ms < GATHER.startMs) {
      out.gatherDim = clamp01(ms / GATHER.fadeMs);
    } else {
      out.gather = clamp01((ms - GATHER.startMs) / (t2 - GATHER.startMs));
    }
    // The sphere brightens as its dots land.
    out.p = out.gather < 0 ? 0 : smooth((out.gather - GATHER.litFrom) / (1 - GATHER.litFrom));
    if (ms >= t3) { out.p = 1; out.gather = 1; }
  }

  out.presence = r.shade ? 1 - out.dark * (1 - out.p) * (1 - PRESENCE_MIN) : 1;
  return out;
}
