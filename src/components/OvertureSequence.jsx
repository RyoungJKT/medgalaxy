import { useEffect, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import gsap from 'gsap';
import useStore from '../store';
import { sceneRefs } from '../sceneRefs';
import { fmtWord } from '../utils/captions';
import { groundFor } from '../utils/stage';
import { nR, nRM } from '../utils/helpers';
import {
  FILM, FILM_SKIP, REDUCED_DISSOLVE, beatAt, everyLine, pulseTimes, pulseAt, FILM_HERO_ID,
} from '../utils/filmTimeline';
import { heroSeat, travelPath } from '../utils/filmCamera';
import { OPENING, OPENING_STORY, OPENING_IDLE, openingStep, openingDip, holdSheet, flyInOnCanvas } from '../utils/opening';
import { useMinute } from '../minuteStore';

// ─── The Gap: the opening film ───────────────────────────────────────────────
// Null-rendering FSM. Everything continuous (grade, radius morph, burn, pulse
// and the camera's pose) is a pure function of the film clock and is written
// every frame; everything discrete (captions, beat number, UI reveal, sounds)
// is a cue fired once as the clock crosses it. That split is what makes the
// film seekable: the harness can hold any second and get the exact frame
// playback draws there, and a skip can rebuild the timeline mid-flight with no
// hidden animation state to unwind.
//
// The clock starts on the title click (store.filmStarted, once the fly-in has
// landed). Times are FILM in src/utils/filmTimeline.js; the seat beside the
// hero and the curves to and from it are src/utils/filmCamera.js.

// ── Curve vocabulary ──
const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const ramp = (t, a, b) => clamp01((t - a) / (b - a));
const smooth = (x) => x * x * (3 - 2 * x);
export const sramp = (t, a, b) => smooth(ramp(t, a, b));

const easeSineInOut = (p) => -(Math.cos(Math.PI * p) - 1) / 2;
const easeExpoOut = (p) => (p >= 1 ? 1 : 1 - Math.pow(2, -10 * p));
// Beat 1's expo out, scaled so it lands exactly on its seat at p = 1 (the raw
// curve stops 0.1 percent short, a visible step when the camera is held there).
const easeExpoOutN = (p) => (p >= 1 ? 1 : easeExpoOut(p) / (1 - Math.pow(2, -10)));
// Release glide: decelerating like a critically damped spring but arriving with
// a deliberate residual rate (RESIDUAL x the average rate). That residual is
// the velocity handed to the orbit controls, so the film does not stop before
// the instrument starts. See the handover block below.
const RESIDUAL = 0.22;
export const easeGlide = (p) => 1 - Math.pow(1 - p, 3) * (1 - RESIDUAL) - (1 - p) * RESIDUAL;

// The pull-back's ease: easeGlide entered from rest. The camera is perfectly
// still through the hold, and easeGlide alone leaves it at 2.56 times its
// average rate on the first frame; the warp p * p * (2 - p) has slope 0 at
// the start and slope 1 at the end, so the glide's arrival (and the residual
// rate the handover feeds on) is unchanged.
const easePull = (p) => easeGlide(p * p * (2 - p));

// The film's hero's id (utils/filmTimeline.js), read through the id map in
// the three places below; re-exported for the film's readers.
export { FILM_HERO_ID };

export const HANDOVER_LEAD = 0.3; // last 300 ms of the pull-back arm the orbit controls
export const HANDOVER_DECAY = 1.0;
export const REST_ROTATE_SPEED = 0.3; // OrbitControls autoRotateSpeed at rest

// The release, relative to its own start (B3 on the normal clock, the end of
// the thesis hold on the compressed one), so a skipped film releases exactly
// like a watched one.
const REL = {
  GRADE: FILM.GRADE,
  EMBER0: 0.5,
  EMBER1: 2.0,
  UNMORPH0: FILM.UNMORPH0 - FILM.B3,
  UNMORPH1: FILM.UNMORPH1 - FILM.B3,
  PULL0: FILM.PULL0 - FILM.B3,
  PULL1: FILM.PULL1 - FILM.B3,
  EXPLORE_IN: FILM.EXPLORE_IN - FILM.B3,
  EXPLORE_OUT: FILM.EXPLORE_OUT - FILM.B3,
  HINTS: FILM.HINTS - FILM.B3,
  END: FILM_SKIP.RELEASE,
};

// Reduced motion: every camera move becomes a dip to the stage colour that
// rises over DIP s, is opaque on the frame the camera is placed, and falls
// over DIP s.
const DIP = 0.15;
export { DIP as REDUCED_DIP };

// Sound. Every call site guard-calls the global so a session with sound never
// initialized costs nothing.
const playSound = (name) => { if (typeof window !== 'undefined') window.__mgAudio?.play?.(name); };

// ── Wide camera seats, as multiples of R0 (camDist), about the origin ──
export const SEAT = {
  // Beat 0's opening seat (the fly-in). CameraRig owns the drift itself
  // (assemblySeat()); this entry is the record of where the piece starts.
  assembly: { m: 2.9, az: 0, el: 12 },
  attention0: { m: 1.5, az: 0, el: 12 },
  attention1: { m: 1.15, az: 4, el: 10 },
  // The wide seat a skip before the travel goes to.
  morph: { m: 1.45, az: 6, el: 12 },
  // Portrait's wide seat (review gate F7): the 60 degree field is vertical, so
  // a 375x812 frame has barely 30 degrees across; 1.35 further out holds the
  // whole field. Portrait is the window's shape, not the device.
  morphPortrait: { m: 1.45 * 1.35, az: 6, el: 12 },
  rest: { m: 1.0, az: -15, el: 8 },
};

function isPortrait() {
  return typeof window !== 'undefined' && window.innerHeight > window.innerWidth;
}

export function seatPos(camDist, s) {
  const r = camDist * s.m;
  const el = (s.el * Math.PI) / 180;
  const az = (s.az * Math.PI) / 180;
  const c = Math.cos(el);
  return [r * c * Math.sin(az), r * Math.sin(el), r * c * Math.cos(az)];
}

// Straight Cartesian interpolation between two seats under an ease. Kept for
// the Time Machine's exit, which hands over by the same rule as the film.
function segPos(seg, t, camDist) {
  const from = seg.fromPos || seatPos(camDist, seg.from);
  const to = seatPos(camDist, seg.to);
  const e = seg.ease(clamp01((t - seg.t0) / (seg.t1 - seg.t0)));
  return [
    from[0] + (to[0] - from[0]) * e,
    from[1] + (to[1] - from[1]) * e,
    from[2] + (to[2] - from[2]) * e,
  ];
}

// Angular rate about the orbit axis, in OrbitControls speed units, from two
// positions dt apart. autoRotate decreases the azimuth atan2(x, z), so a camera
// whose azimuth is falling hands over a positive speed; clamped to [0, 3].
function turnSpeed(a, b, dt) {
  let dTheta = Math.atan2(b[0], b[2]) - Math.atan2(a[0], a[2]);
  if (dTheta > Math.PI) dTheta -= 2 * Math.PI;
  if (dTheta < -Math.PI) dTheta += 2 * Math.PI;
  const omega = dTheta / dt;
  const speed = (-omega * 60) / (2 * Math.PI);
  return clamp01(speed / 3) * 3;
}

export function handoverSpeed(seg, t, camDist) {
  const dt = 0.05;
  return turnSpeed(segPos(seg, t - dt, camDist), segPos(seg, t, camDist), dt);
}

// ── Captions. Every numeral is derived from the live data. ──
const DIES = 'But this is who actually dies.';

// The caption states of the film. `every` is null when the data gives no
// every-N-seconds line (a hero with no deaths on record).
export function filmCaptions(nDiseases, hero) {
  const attention = {
    lines: ["Where the world's attention goes."],
    data: `${nDiseases} diseases, sized by research papers on record.`,
  };
  const dies = { lines: [DIES] };
  const explore = { lines: ['Explore the gap.'] };
  if (!hero) return { attention, dies, hero: dies, every: null, explore };
  const heroText = `${hero.label} kills ${fmtWord(hero.mortality)} people a year.`;
  const odometer = { from: hero.papers, fromUnit: 'papers', to: hero.mortality, toUnit: 'deaths every year' };
  // The thesis: "dies" stays and the hero line joins beneath it, with the
  // counter. heroLine marks the line that takes the hero typography.
  const heroCap = { lines: [DIES, heroText], heroLine: 1, odometer };
  // Then the first line gives way to the rate: still two lines, counter kept.
  const ev = everyLine(hero.mortality);
  const every = ev ? { lines: [heroText, ev], heroLine: 0, odometer } : null;
  return { attention, dies, hero: heroCap, every, explore };
}

const copyCap = (c) => (c ? { ...c, lines: [...c.lines] } : null);

function captionCue(t, CAP, cap) {
  const caption = cap ? CAP[cap] : null;
  return { t, id: 'caption', cap, caption, run: (s) => s.setOvertureCaption(copyCap(caption)) };
}

// The hero's name and plain description beside its sphere (plan 6), through
// the name layer's story mode: set at the hero cue, cleared at beat 3, at the
// finish and when the film unmounts. One object, reused.
const FILM_LABELS = { subject: -1, pinned: [], cap: 0, capPhone: 0 };
export function filmLabelsOn(s) {
  const i = s && s.idMap ? s.idMap[FILM_HERO_ID] : undefined;
  if (i == null || i < 0) return;
  FILM_LABELS.subject = i;
  sceneRefs.storyLabels = FILM_LABELS;
}
export function filmLabelsOff() {
  if (sceneRefs.storyLabels === FILM_LABELS) sceneRefs.storyLabels = null;
}

function heroCue(t, CAP) {
  return {
    t, id: 'caption', cap: 'hero', caption: CAP.hero, sound: 'ignition',
    run: (s) => { s.setOvertureCaption(copyCap(CAP.hero)); filmLabelsOn(s); playSound('ignition'); },
  };
}

function releaseCues(CAP, r0) {
  return [
    {
      t: r0, id: 'beat3', sound: 'release',
      run: (s) => { s.setOvertureBeat(3); s.setUiRevealed(true); filmLabelsOff(); playSound('release'); },
    },
    captionCue(r0 + REL.EXPLORE_IN, CAP, 'explore'),
    captionCue(r0 + REL.EXPLORE_OUT, CAP, null),
    // The bottom band (hint chips + story chips) waits for the release caption
    // to leave (review gate F2): the caption's null cue fires 300 ms before
    // this and the caption's exit fade is 200 ms.
    { t: r0 + REL.HINTS, id: 'hints', run: () => useStore.setState({ hintsShown: true }) },
    { t: r0 + REL.END, id: 'finish', run: (s) => finishFilm(s) },
  ];
}

function finishFilm(s) {
  filmLabelsOff();
  s.finishOverture();
  sceneRefs.fx.pulse = 0;
  if (sceneRefs.filmDip) sceneRefs.filmDip.a = 0;
}

// The normal (and reduced) film's cues, in time order.
export function filmCues(CAP) {
  const cues = [
    { t: FILM.B1, id: 'beat1', run: (s) => s.setOvertureBeat(1) },
    captionCue(FILM.ATTENTION_IN, CAP, 'attention'),
    captionCue(FILM.ATTENTION_OUT, CAP, null),
    { t: FILM.B2, id: 'beat2', run: (s) => s.setOvertureBeat(2) },
    captionCue(FILM.DIES_IN, CAP, 'dies'),
    heroCue(FILM.HERO, CAP),
  ];
  if (CAP.every) cues.push(captionCue(FILM.EVERY, CAP, 'every'));
  cues.push(...releaseCues(CAP, FILM.B3));
  return cues;
}

// The compressed (skipped) film's cues, relative to the skip.
export function compressedCues(CAP) {
  return [
    { t: 0, id: 'beat2', run: (s) => s.setOvertureBeat(2) },
    heroCue(FILM_SKIP.SUPPRESS, CAP),
    ...releaseCues(CAP, FILM_SKIP.HOLD_END),
  ];
}

// Cues of the compressed film that count as fired from its start: the thesis
// caption and its ignition call when the normal film had already fired them
// (a skip between HERO and HERO + THESIS_MIN), so the sound is not called
// twice and the caption is not set again.
export function compressedPreFired(cues, heroFired) {
  const out = [];
  if (heroFired) for (let i = 0; i < cues.length; i++) if (cues[i].cap === 'hero') out.push(i);
  return out;
}

// The film's first frame (the fly-in has begun): opens the overture and calls
// the fly-in's sound.
export function beginOverture(store) {
  store.startOverture();
  // Beat 0: the granular shimmer bed comes in with the fly-in.
  playSound('assembly');
}

// What the camera does on the frame a skip finishes the film at tNow (prevT:
// the clock on the frame before). pose: 'rest' (the rest seat, orbit centre on
// the origin), 'curve' (this moment of the pull-back) or null (left where it
// is). tail: the pull-back and the handover carry on after the finish.
// A hand on the controls (cancelled) keeps the camera, unless the pull-back's
// end was jumped over (a hidden tab), when the camera would be left beside
// the hero.
export function finishCamera({ tNow, prevT, pullT1, cancelled, reduced, lastDipPlaced }) {
  if (reduced) return { pose: lastDipPlaced ? null : 'rest', tail: false };
  if (tNow < pullT1) return cancelled ? { pose: null, tail: false } : { pose: 'curve', tail: true };
  const live = !cancelled && tNow <= pullT1 + HANDOVER_DECAY;
  if (prevT < pullT1) return { pose: 'rest', tail: live };
  return { pose: null, tail: live };
}

// The pose a playing (not held) normal frame writes: 'curve' before the end
// of the pull-back; on the frame that crosses it, 'turned' (the rest seat
// carried on by the turn) or 'rest' (a clock that lands at or past the end, or
// a hand on the controls); afterwards nothing ('none').
export function frameCamera(t, prevT, pullT1, end, cancelled) {
  if (t < pullT1) return 'curve';
  if (prevT >= pullT1) return 'none';
  return t >= end || cancelled ? 'rest' : 'turned';
}

// A hand on the controls counts only when the hand really has the camera. On
// any frame the film writes the camera's pose, the film has overridden that
// input (a drag inside the skip's grace, a second input the thesis hold
// ignores), so the cancel is spent. A cancel read on the frame it arrives (a
// drag that skips) is still fresh.
export function cancelAfterFrame(cancelled, wrotePose) {
  return wrotePose ? false : cancelled;
}

// Where the orbit centre is at film time t once a hand has taken the camera
// during the pull-back: the pull-back's own centre, ending exactly on the
// origin when the pull-back would have ended.
export function glideCentre(tl, t, out) {
  if (t >= tl.pullT1) { out[0] = 0; out[1] = 0; out[2] = 0; return out; }
  const p = tl.pose(Math.max(t, tl.pullT0), _glidePose);
  out[0] = p.target[0]; out[1] = p.target[1]; out[2] = p.target[2];
  return out;
}
const _glidePose = { pos: [0, 0, 0], target: [0, 0, 0] };

// A usable seat: no blockers and every number finite.
export function validSeat(s) {
  if (!s || !s.pos || !s.target) return false;
  if (s.blockers && s.blockers.length) return false;
  const v3 = (v) => v && v.length === 3 && Number.isFinite(v[0]) && Number.isFinite(v[1]) && Number.isFinite(v[2]);
  if (s.backClearance !== undefined && !Number.isFinite(s.backClearance)) return false;
  return v3(s.pos) && v3(s.target) && Number.isFinite(s.dist) && s.dist > 0;
}

// The hero seat when it is usable, else the wide fallback.
export function pickSeat(candidate, fallback) {
  return validSeat(candidate) ? candidate : fallback;
}

// Indices of the cues the clock has reached and not yet fired, in order. A
// clock that jumps over several cues in one frame fires each of them once.
export function dueCues(cues, fired, t) {
  const out = [];
  for (let i = 0; i < cues.length; i++) if (!fired.has(i) && t >= cues[i].t) out.push(i);
  return out;
}

// One gesture asks to skip once. `e` is the input event, `st` the filter's
// own memory (start from {}), `now` in ms. A held key's repeats, a bare
// modifier, the rest of a wheel stream (any wheel event within SKIP_WHEEL_GAP
// of the one before) and the second press of a double click do not count. A
// touch is seen twice, as a pointerdown and a touchstart, in either order:
// whichever arrives first counts.
export const SKIP_WHEEL_GAP = 400;
export const SKIP_TOUCH_PAIR = 250;
export const SKIP_DOUBLE = { ms: 500, px: 10 };
const MODIFIERS = new Set(['Shift', 'Control', 'Alt', 'Meta']);
export function skipGesture(e, st, now) {
  switch (e.type) {
    case 'keydown':
      return !e.repeat && !MODIFIERS.has(e.key);
    case 'wheel': {
      const prev = st.wheelAt;
      st.wheelAt = now;
      return prev == null || now - prev >= SKIP_WHEEL_GAP;
    }
    case 'touchstart': {
      if (st.touchPtrAt != null && now - st.touchPtrAt < SKIP_TOUCH_PAIR) { st.touchPtrAt = null; return false; }
      st.touchStartAt = now;
      return true;
    }
    case 'pointerdown': {
      if (e.pointerType === 'touch') {
        if (st.touchStartAt != null && now - st.touchStartAt < SKIP_TOUCH_PAIR) { st.touchStartAt = null; return false; }
        st.touchPtrAt = now;
        return true;
      }
      const d = st.down;
      st.down = { at: now, x: e.clientX, y: e.clientY };
      return !(d && now - d.at < SKIP_DOUBLE.ms &&
        Math.abs(e.clientX - d.x) <= SKIP_DOUBLE.px && Math.abs(e.clientY - d.y) <= SKIP_DOUBLE.px);
    }
    default:
      return true;
  }
}

// The clock the cues read on a frame at film time t, `dt` s after the last:
// the finish fires on the first frame whose successor would pass the end, so
// the film's last frame is at or before `end`.
export const CUE_DT_MAX = 1 / 30;
export function cueClock(t, dt, end) {
  return t + dt >= end ? Math.max(t, end) : t;
}

// What a skip at film time t does. kind is the running timeline.
export function skipChoice(t, kind) {
  if (kind === 'compressed') return t >= FILM_SKIP.HOLD_END ? 'finish' : 'ignore';
  if (t >= FILM.B3) return 'finish';
  if (t >= FILM.HERO + FILM_SKIP.THESIS_MIN) return 'release';
  return t >= FILM.TRAVEL0 ? 'compressed-seat' : 'compressed-wide';
}

// Opacity of the reduced-motion dip at time t, for dips centred on `centres`.
export function dipAt(t, centres) {
  let a = 0;
  for (const c of centres) {
    let v = 0;
    if (t === c) v = 1;
    else if (t >= c - DIP && t < c) v = 1 - (c - t) / DIP;
    else if (t > c && t < c + DIP) v = 1 - (t - c) / DIP;
    if (v > a) a = v;
  }
  return clamp01(a);
}

// ── Continuous channels ──
function releaseFx(r, o, pulse) {
  const back = sramp(r, 0, REL.GRADE);
  o.desat = 1 - back;
  o.glow = 1 - back;
  o.ignite = 1 - back;
  o.ember = sramp(r, REL.EMBER0, REL.EMBER1);
  o.pulse = pulse * (1 - back);
  o.morph = r < REL.UNMORPH0 ? 1 : r >= REL.UNMORPH1 ? null : 1 - sramp(r, REL.UNMORPH0, REL.UNMORPH1);
}

// `shift` moves the pulse clock in the release: a skip that jumps the clock to
// B3 keeps the pulse where it was, fading out with the grade.
export function filmFx(t, o, pulses, shift = 0) {
  if (t < FILM.B2) {
    // Beat 1: the instrument comes up to full colour and holds.
    o.desat = 1 - sramp(t, 0, 1.0);
    o.ignite = 0; o.ember = 0; o.glow = 0; o.morph = 0; o.pulse = 0;
  } else if (t < FILM.B3) {
    // Beat 2: drain, then the sizes change while the camera travels, then the
    // hero ignites under its caption and pulses once per death.
    o.desat = sramp(t, FILM.B2, FILM.DRAIN_END);
    o.glow = o.desat;
    o.morph = sramp(t, FILM.MORPH0, FILM.MORPH1);
    o.ignite = t < FILM.HERO ? 0 : Math.pow(sramp(t, FILM.HERO, FILM.IGNITE_END), 1.35);
    o.ember = 0;
    o.pulse = t >= FILM.EVERY ? pulseAt(t, pulses) : 0;
  } else {
    releaseFx(t - FILM.B3, o, pulseAt(t + shift, pulses));
  }
}

export function reducedFx(t, o, pulses, shift = 0) {
  const D = REDUCED_DISSOLVE;
  if (t < FILM.B2) {
    o.desat = 1 - ramp(t, 0, D);
    o.ignite = 0; o.ember = 0; o.glow = 0; o.morph = 0; o.pulse = 0;
  } else if (t < FILM.B3) {
    o.desat = ramp(t, FILM.B2, FILM.B2 + D);
    o.glow = o.desat;
    o.morph = ramp(t, FILM.MORPH0, FILM.MORPH0 + D);
    o.ignite = ramp(t, FILM.HERO, FILM.HERO + D);
    o.ember = 0;
    o.pulse = t >= FILM.EVERY ? pulseAt(t, pulses) : 0;
  } else {
    const r = t - FILM.B3;
    const back = ramp(r, 0, D);
    o.desat = 1 - back;
    o.glow = 1 - back;
    o.ignite = 1 - back;
    o.ember = ramp(r, 0, D);
    o.pulse = pulseAt(t + shift, pulses) * (1 - back);
    o.morph = r < REL.UNMORPH0 ? 1 : r >= REL.UNMORPH0 + D ? null : 1 - ramp(r, REL.UNMORPH0, REL.UNMORPH0 + D);
  }
}

function compressedFx(c, o, s0, reduced) {
  const S = FILM_SKIP;
  if (c < S.HOLD_END) {
    const k = reduced ? (a, b) => ramp(c, a, a + REDUCED_DISSOLVE) : (a, b) => sramp(c, a, b);
    o.desat = s0.desat + (1 - s0.desat) * k(0, S.SUPPRESS);
    o.glow = s0.glow + (1 - s0.glow) * k(0, S.SUPPRESS);
    o.morph = s0.morph + (1 - s0.morph) * k(0, S.MORPH_END);
    o.ignite = s0.ignite + (1 - s0.ignite) * Math.pow(k(S.SUPPRESS, S.MORPH_END), 1.2);
    o.ember = 0;
    o.pulse = 0;
  } else if (reduced) {
    const r = c - S.HOLD_END;
    const back = ramp(r, 0, REDUCED_DISSOLVE);
    o.desat = 1 - back; o.glow = 1 - back; o.ignite = 1 - back;
    o.ember = back; o.pulse = 0;
    o.morph = r < REL.UNMORPH0 ? 1 : r >= REL.UNMORPH0 + REDUCED_DISSOLVE ? null
      : 1 - ramp(r, REL.UNMORPH0, REL.UNMORPH0 + REDUCED_DISSOLVE);
  } else {
    releaseFx(c - S.HOLD_END, o, 0);
  }
}

// ── Camera poses ─────────────────────────────────────────────────────────────
// A pose is { pos: [x, y, z], target: [x, y, z] }; the target is the orbit
// centre. The film writes one every frame through sceneRefs.cameraPose.
const ORIGIN = [0, 0, 0];
const mkPose = () => ({ pos: [0, 0, 0], target: [0, 0, 0] });
function setPose(o, pos, target) {
  for (let k = 0; k < 3; k++) { o.pos[k] = pos[k]; o.target[k] = target[k]; }
  return o;
}

// Every sphere but the hero, at the radius it may reach in the film (the
// larger of its papers and deaths sizes), plus the hero at its deaths size.
function filmField(store) {
  const { diseases, idMap, curPos } = store;
  const hi = idMap ? idMap[FILM_HERO_ID] : undefined;
  const others = [];
  for (let i = 0; i < diseases.length; i++) {
    if (i === hi) continue;
    const d = diseases[i];
    // r: the largest the sphere gets in the film (blockers, the travel path);
    // rShown: its size during the hold, the deaths size the scene draws.
    others.push({ pos: [...curPos[i]], r: Math.max(nR(d.papers), nRM(d.mortality || 0)), rShown: nRM(d.mortality || 0) });
  }
  if (hi === undefined) return { hero: null, others, all: others };
  const d = diseases[hi];
  const hero = { pos: [...curPos[hi]], r: nRM(d.mortality || 0) };
  const all = others.concat([{ pos: hero.pos, r: Math.max(nR(d.papers), hero.r) }]);
  return { hero, others, all };
}

// The direction the resting turn moves the camera at the rest seat: a positive
// autoRotate lowers the azimuth atan2(x, z).
function restArrive() {
  const az = (SEAT.rest.az * Math.PI) / 180;
  return [-Math.cos(az), 0, Math.sin(az)];
}

// Builds the hero seat once, from the camera's position at the start of the
// trip and the field as it stands then.
// If the hero is missing from the data, or its seat is blocked or not a
// finite pose, the hold uses the wide seat, so a bad seat never reaches the
// camera.
// The frame's shape the seat is chosen for.
// `out` defaults to a fresh object (a seat keeps its own); the frame loop
// passes one it reuses.
function frameShape(out = {}) {
  const ok = typeof window !== 'undefined' && window.innerHeight > 0;
  out.portrait = isPortrait();
  out.aspect = ok ? window.innerWidth / window.innerHeight : undefined;
  return out;
}
const _shape = {};

// The seat was chosen for another frame shape: portrait flipped, or the
// aspect moved by more than 5 percent.
export function shapeChanged(a, b) {
  if (!a || !b) return false;
  if (a.portrait !== b.portrait) return true;
  if (!(a.aspect > 0) || !(b.aspect > 0)) return false;
  return Math.abs(b.aspect / a.aspect - 1) > 0.05;
}

function buildSeat(ctx, from) {
  const field = filmField(useStore.getState());
  const shape = frameShape();
  const { portrait, aspect } = shape;
  // The way back is part of the choice: the seat is picked on the smaller
  // clearance of the way in and the way back, and that way back is returned.
  const back = { to: seatPos(ctx.camDist, SEAT.rest), toTarget: ORIGIN, arrive: restArrive() };
  let cand = null;
  if (field.hero) {
    try {
      cand = heroSeat({ hero: field.hero, from, fromTarget: ORIGIN, spheres: field.others, portrait, aspect, back });
    } catch (e) {
      cand = null;
    }
  }
  const wide = () => {
    const pos = seatPos(ctx.camDist, portrait ? SEAT.morphPortrait : SEAT.morph);
    const path = travelPath({ from, fromTarget: ORIGIN, to: pos, toTarget: ORIGIN, spheres: field.others });
    return { pos, target: [...ORIGIN], dist: Math.hypot(pos[0], pos[1], pos[2]), blockers: [], path, fallback: true };
  };
  const s = cand && cand.path ? pickSeat(cand, null) : null;
  return { ...(s || wide()), field, shape };
}

function buildPull(ctx, from, fromTarget, field) {
  const f = field || filmField(useStore.getState());
  return travelPath({
    from, fromTarget,
    to: seatPos(ctx.camDist, SEAT.rest), toTarget: ORIGIN,
    spheres: f.all, arrive: restArrive(),
  });
}

// Angle (radians) the resting turn has carried the camera `dt` seconds after
// the pull-back lands, for a handover that starts at `base`.
function turnAngle(base, dt) {
  const N = 120;
  let a = 0;
  const h = dt / N;
  for (let k = 0; k < N; k++) {
    const x = (k + 0.5) * h;
    const sp = x >= HANDOVER_DECAY ? REST_ROTATE_SPEED
      : REST_ROTATE_SPEED + (base - REST_ROTATE_SPEED) * (1 - sramp(x, 0, HANDOVER_DECAY));
    a += (sp * 2 * Math.PI / 60) * h;
  }
  return a;
}

// Beat 1's Hermite tangent (per unit of the move, which lasts T s) for a
// start velocity v, held to 3 times the distance left so the curve cannot
// overshoot the seat.
export function beat1Tangent(p0, v, p1, T = FILM.B2 - FILM.B1) {
  const m = [v[0] * T, v[1] * T, v[2] * T];
  const lim = 3 * Math.hypot(p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]);
  const len = Math.hypot(m[0], m[1], m[2]);
  if (len > lim && len > 0) for (let k = 0; k < 3; k++) m[k] *= lim / len;
  return m;
}

// Cubic Hermite from p0 with velocity m0 (per unit s) to p1 at rest.
function hermite3(p0, m0, p1, s, out) {
  const s2 = s * s, s3 = s2 * s;
  const h00 = 2 * s3 - 3 * s2 + 1, h10 = s3 - 2 * s2 + s, h01 = -2 * s3 + 3 * s2;
  for (let k = 0; k < 3; k++) out[k] = h00 * p0[k] + h10 * m0[k] + h01 * p1[k];
  return out;
}

// ── Timelines ────────────────────────────────────────────────────────────────
// The normal film's camera, as a function of film time.
function normalPose(tl, ctx, t, out) {
  const A1 = tl.a1;
  if (t < FILM.B2) {
    // Beat 1's move runs from the film's first frame (b1From: the clock runs
    // from the press, a little earlier) to the seat at B2.
    const p = clamp01((t - tl.b1From) / (FILM.B2 - tl.b1From));
    const s = tl.startPose;
    if (tl.startVel) {
      // A fly-in cut short: carry on at its speed and settle on the seat.
      hermite3(s, tl.startVel, A1, p, out.pos);
      out.target[0] = 0; out.target[1] = 0; out.target[2] = 0;
      return out;
    }
    const e = easeExpoOutN(p);
    for (let k = 0; k < 3; k++) { out.pos[k] = s[k] + (A1[k] - s[k]) * e; out.target[k] = 0; }
    return out;
  }
  if (t < FILM.TRAVEL0) return setPose(out, A1, ORIGIN);
  if (t >= tl.pullT1) return setPose(out, seatPos(ctx.camDist, SEAT.rest), ORIGIN);
  const seat = ensureSeat(tl, ctx);
  if (t < FILM.TRAVEL1) {
    return seat.path.at(easeSineInOut((t - FILM.TRAVEL0) / (FILM.TRAVEL1 - FILM.TRAVEL0)), out);
  }
  if (t < tl.pullT0) return setPose(out, seat.pos, seat.target);
  return ensurePull(tl, ctx).at(easePull((t - tl.pullT0) / (tl.pullT1 - tl.pullT0)), out);
}

function ensureSeat(tl, ctx) {
  if (!tl.seat) tl.seat = buildSeat(ctx, tl.seatFrom);
  return tl.seat;
}

function ensurePull(tl, ctx) {
  if (!tl.pull) {
    const p = tl.pullFrom(ctx);
    const seat = tl.seat;
    // The seat search's own way back, when the pull-back starts on the seat.
    if (seat && seat.backPath && p.pos === seat.pos) tl.pull = seat.backPath;
    else tl.pull = buildPull(ctx, p.pos, p.target, seat && seat.field);
  }
  return tl.pull;
}

// startVel: the camera's velocity (world units per s) at the film's start,
// when the click cut the fly-in short; null from the title sway. b1From: the
// film time of the first frame, where beat 1's move starts from startPose.
export function buildNormal(CAP, hero, ctx, startPose, reduced, startVel = null, b1From = 0) {
  const from = Math.min(Math.max(0, b1From), FILM.B2 - 1);
  const pulses = hero ? pulseTimes(hero.mortality) : [];
  const a1 = seatPos(ctx.camDist, SEAT.attention1);
  const a0 = seatPos(ctx.camDist, SEAT.attention0);
  const tl = {
    kind: reduced ? 'reduced' : 'normal',
    reduced,
    end: FILM.END,
    cues: filmCues(CAP),
    pulses,
    pulseShift: 0,
    fx: reduced ? (t, o) => reducedFx(t, o, pulses, tl.pulseShift) : (t, o) => filmFx(t, o, pulses, tl.pulseShift),
    beatAt,
    startPose: [...startPose],
    b1From: from,
    startVel: startVel ? beat1Tangent(startPose, startVel, a1, FILM.B2 - from) : null,
    a1,
    // The travel starts from beat 1's landing seat (reduced: the held frame).
    seatFrom: reduced ? a0 : a1,
    seat: null,
    pull: null,
    pullT0: FILM.PULL0,
    pullT1: FILM.PULL1,
    pullFrom: (c) => { const s = ensureSeat(tl, c); return { pos: s.pos, target: s.target }; },
  };
  tl.pose = (t, out) => normalPose(tl, ctx, t, out);
  if (reduced) {
    tl.dips = [
      // The seat dip is opaque at TRAVEL1, where the normal film's travel
      // lands, and clear again DIP later, before the thesis at HERO.
      { at: FILM.TRAVEL1, pose: () => { const s = ensureSeat(tl, ctx); return { pos: s.pos, target: s.target }; } },
      { at: FILM.B3, pose: () => ({ pos: seatPos(ctx.camDist, SEAT.rest), target: ORIGIN }) },
    ];
    tl.dipAts = tl.dips.map((d) => d.at);
  }
  return tl;
}

// Skip: never a hard cut. `mode` is 'wide' (before the travel) or 'seat' (on
// or past it). The camera finishes its move in MORPH_END with the velocity it
// had, holds the thesis, then pulls back from wherever it is.
// heroFired: the normal film had already fired the thesis cue. dipFrom: the
// opacity of a dip that was rising at the skip (the first dip continues from
// it instead of starting again at 0).
function buildCompressed(CAP, ctx, from, tSkip, mode, snapshot, reduced, heroFired, dipFrom = 0) {
  const S = FILM_SKIP;
  const end = S.HOLD_END + REL.END;
  const pullT0 = S.HOLD_END + REL.PULL0;
  const pullT1 = S.HOLD_END + REL.PULL1;
  const tl = {
    kind: 'compressed',
    reduced,
    end,
    cues: compressedCues(CAP),
    preFired: null,
    pulses: [],
    fx: (c, o) => compressedFx(c, o, snapshot, reduced),
    beatAt: (c) => (c < S.HOLD_END ? 2 : 3),
    seat: null,
    pull: null,
    pullT0,
    pullT1,
  };
  const P = mkPose();
  if (mode === 'wide') {
    const p1 = seatPos(ctx.camDist, isPortrait() ? SEAT.morphPortrait : SEAT.morph);
    const p0 = [...from.pose(tSkip, P).pos];
    const dt = 1 / 120;
    const q = from.pose(tSkip - dt, mkPose()).pos;
    const m0 = [0, 1, 2].map((k) => ((p0[k] - q[k]) / dt) * S.MORPH_END);
    const endPose = { pos: p1, target: [...ORIGIN] };
    tl.endPose = endPose;
    tl.move = (c, out) => {
      if (c >= S.MORPH_END) return setPose(out, p1, ORIGIN);
      hermite3(p0, m0, p1, clamp01(c / S.MORPH_END), out.pos);
      out.target[0] = 0; out.target[1] = 0; out.target[2] = 0;
      return out;
    };
  } else {
    const seat = ensureSeat(from, ctx);
    tl.seat = seat;
    const p = clamp01((tSkip - FILM.TRAVEL0) / (FILM.TRAVEL1 - FILM.TRAVEL0));
    const u0 = easeSineInOut(p);
    const dudt = p >= 1 ? 0 : ((Math.PI / 2) * Math.sin(Math.PI * p)) / (FILM.TRAVEL1 - FILM.TRAVEL0);
    const D = 1 - u0;
    const v = Math.min(dudt * S.MORPH_END, 3 * D);
    tl.endPose = { pos: seat.pos, target: seat.target };
    tl.move = (c, out) => {
      if (c >= S.MORPH_END || D <= 0) return setPose(out, seat.pos, seat.target);
      const s = clamp01(c / S.MORPH_END);
      const u = u0 + v * s + (3 * D - 2 * v) * s * s + (v - 2 * D) * s * s * s;
      return seat.path.at(u, out);
    };
  }
  tl.pullFrom = () => tl.endPose;
  tl.pose = (c, out) => {
    if (c < pullT0) return tl.move(c, out);
    if (c < pullT1) return ensurePull(tl, ctx).at(easePull((c - pullT0) / (pullT1 - pullT0)), out);
    return setPose(out, seatPos(ctx.camDist, SEAT.rest), ORIGIN);
  };
  if (reduced) {
    // A dip in place of each camera move. The camera is already where the
    // reduced film holds it; the first dip only runs when the thesis seat is
    // somewhere else.
    tl.dips = [];
    if (!from.placedSeat) {
      tl.dips.push({ at: DIP * (1 - clamp01(dipFrom)), pose: () => tl.endPose });
    }
    tl.dips.push({ at: S.HOLD_END, pose: () => ({ pos: seatPos(ctx.camDist, SEAT.rest), target: ORIGIN }) });
    tl.dipAts = tl.dips.map((d) => d.at);
  }
  tl.preFired = compressedPreFired(tl.cues, heroFired);
  return tl;
}

// Turn rate about the origin at the end of the pull-back curve.
function pullEndSpeed(tl, ctx) {
  const path = ensurePull(tl, ctx);
  const dur = tl.pullT1 - tl.pullT0;
  const dt = 0.02;
  const a = path.at(easePull(1 - dt / dur)).pos;
  const b = path.at(1).pos;
  return turnSpeed(a, b, dt);
}

// The rest seat carried on by the resting turn `dt` s after the pull-back
// lands (autoRotate lowers the azimuth).
function turnedRest(tl, ctx, dt, base, out) {
  tl.pose(tl.pullT1, out);
  if (dt <= 0) return out;
  const ang = turnAngle(base, dt);
  const x = out.pos[0], z = out.pos[2];
  const c = Math.cos(ang), s = Math.sin(ang);
  out.pos[0] = x * c - z * s;
  out.pos[2] = x * s + z * c;
  return out;
}

function writePose(p) {
  if (sceneRefs.cameraPose) sceneRefs.cameraPose(p.pos[0], p.pos[1], p.pos[2], p.target[0], p.target[1], p.target[2]);
}

function writeFx(o) {
  sceneRefs.fx.desat = o.desat;
  sceneRefs.fx.ground = groundFor(false, o.desat);
  sceneRefs.fx.ignite = o.ignite;
  sceneRefs.fx.ember = o.ember;
  sceneRefs.fx.glowSuppress = o.glow;
  sceneRefs.fx.morphOverride = o.morph;
  sceneRefs.fx.pulse = o.pulse || 0;
}

// Something other than the tail has claimed the camera: a fly target, a tween
// of its own, the Time Machine, a selection or the supernova.
function cameraClaimed(store, tail) {
  if (store.flyTarget !== tail.fly) return true;
  if (store.tmPhase !== 'idle' || store.selectedNode != null) return true;
  if (store.supernovaPhase !== 'idle' && store.supernovaPhase !== 'complete') return true;
  const cam = sceneRefs.camera, ctl = sceneRefs.controls;
  // cameraPose kills every camera tween each frame the tail writes, so a tween
  // alive at the start of a frame belongs to someone else.
  if (cam && gsap.isTweening(cam.position)) return true;
  if (ctl && gsap.isTweening(ctl.target)) return true;
  return false;
}

const _centre = [0, 0, 0];

// A fresh normal (or reduced) timeline, written into the film's state `r`.
function freshNormal(r, ctx, startPose, startVel = null, b1From = 0) {
  const { diseases, idMap } = useStore.getState();
  const heroIdx = idMap ? idMap[FILM_HERO_ID] : undefined;
  const hero = heroIdx !== undefined ? diseases[heroIdx] : null;
  const CAP = filmCaptions(diseases.length, hero);
  r.CAP = CAP;
  r.hero = hero;
  const tl = buildNormal(CAP, hero, ctx, startPose, r.reduced, startVel, b1From);
  r.normal = tl;
  r.tl = tl;
  r.fired = new Set();
  r.lastBeat = -1;
  r.lastT = -Infinity;
  r.released = false;
  r.placed = new Set();
  r.placedSeat = false;
  r.hArmed = false;
  r.seatMs = null;
  r.seatBuilds = 0;
  sceneRefs.handover.speed = null;
  sceneRefs.handover.cancelled = false;
  return tl;
}

// Opacity left over from a dip that a skip or the finish interrupted: it
// carries on falling from where it was.
function dipFallAt(r, clock) {
  const f = r.dipFall;
  if (!f) return 0;
  const a = f.a0 - (clock - f.c0) / DIP;
  if (a <= 0) { r.dipFall = null; return 0; }
  return a;
}

// How late (s) a frame that spent `work` s on one job reaches the screen:
// whole frame intervals (`frame`, the last frame's length) past the one it
// was due in. A job inside one frame costs nothing.
export function lateBy(work, frame) {
  const f = Math.min(Math.max(frame || 1 / 60, 1 / 240), 1 / 20);
  return Math.floor(work / f) * f;
}

// The film clock (r3f's clock, s) of a performance.now() stamp in ms, or null.
// THREE.Clock's elapsed time is (frame's now - startTime) / 1000.
export function filmClockAt(stampMs, clock) {
  if (!stampMs || !clock || !clock.running) return null;
  return (stampMs - clock.startTime) / 1000;
}
// The most of the film a late first frame skips to keep the click's time.
export const FILM_CATCHUP = 1.0;

// ── The opening story's seam (src/utils/opening.js) ──
// What the seam reads and writes, passed in so a test can drive it: the
// stores' getters, the scene's refs and the camera's distance unit.
//   env = { getStore, getMinute, refs, camDist }
export function newOpeningRef() {
  return {
    op: OPENING_IDLE,
    // The one frame event the seam is fed, reused so the frame loop does not
    // allocate.
    opEv: { type: 'frame', now: 0, storyActive: false, engineOn: false, landed: true },
    pendingSeek: null,
    reduced: false,
  };
}

// Home's resting pose, the one a returning visitor's camera takes on load
// (CameraRig.jsx) and a story's flight home ends on: the rest seat about the
// origin, aimed at it. cameraPose kills any camera tween (the fly-in's drift)
// and the breathing offset; the controls' centre goes to the origin and their
// turn to the resting rate, as after the film. The spheres still in flight
// (a click that cut the fly-in short) are held under the dark until they land
// (`landed` below); their intro sizes are set whole here.
function placeHomeSeat(refs, camDist) {
  const p = seatPos(camDist, SEAT.rest);
  if (refs.cameraPose) refs.cameraPose(p[0], p[1], p[2], 0, 0, 0);
  else if (refs.camera) { refs.camera.position.set(p[0], p[1], p[2]); refs.camera.lookAt(0, 0, 0); }
  const ctl = refs.controls;
  if (ctl) {
    ctl.target.set(0, 0, 0);
    ctl.autoRotateSpeed = REST_ROTATE_SPEED;
  }
  if (refs.introScales) refs.introScales.fill(1);
}

// One frame of the seam, called where the film would build its timeline.
// Returns true while the seam owns the frame (from the click on, for good):
// then nothing else in the film's frame runs, so nothing else writes the
// sheet. The sheet rises; in the dark the camera goes to home's seat, the film
// is settled and the story started, in the same tick; the story's end, or a
// start that fails, brings home.
export function openingFrame(r, now, env) {
  if (r.op.phase === 'idle') {
    const store = env.getStore();
    if (!(store.overtureActive && store.filmStarted && store.introPhase >= 5) || r.pendingSeek != null) return false;
    // The sheet still full at the click: the fly-in never showed (a press
    // before the scene was ready, or ?hold=1), so the dark stays.
    r.op = openingStep(r.op, { type: 'click', now, reduced: !!r.reduced, dark: !!env.refs.filmDip && env.refs.filmDip.a >= 1 });
    if (r.b0) r.b0.length = 0;
  } else if (r.op.phase !== 'done') {
    const ev = r.opEv;
    const m = env.getMinute();
    const asm = env.refs.assembly;
    ev.now = now;
    ev.storyActive = !!m.active && m.kind === OPENING_STORY;
    // The engine's own word that it began the story.
    ev.engineOn = !!(env.refs.cine && env.refs.cine.on);
    ev.landed = !(asm && asm.active);
    r.op = openingStep(r.op, ev);
  } else return true;

  const refs = env.refs;
  if (r.op.settle) {
    refs.filmDip.a = 1;
    placeHomeSeat(refs, env.camDist);
    env.getStore().settleForOpeningStory();
  }
  if (r.op.start) {
    const m = env.getMinute();
    const ok = m.start(OPENING_STORY) === true;
    const m2 = env.getMinute();
    r.op = openingStep(r.op, { type: 'started', ok, active: ok && !!m2.active && m2.kind === OPENING_STORY });
  }
  if (r.op.fallback || r.op.finish) {
    // The store said active but the engine never began: the story stopped,
    // so nothing is left half started under home.
    if (r.op.stop) { const m = env.getMinute(); if (m.active && m.stop) m.stop(); }
    env.getStore().finishOverture();
    if (r.op.fallback || r.op.clear) refs.filmDip.a = 0;
    return true;
  }
  const dip = openingDip(r.op, now);
  if (dip != null) refs.filmDip.a = dip;
  return true;
}

// ─────────────────────────────────────────────────────────────────────────────
export default function OvertureSequence({ camDist }) {
  const ref = useRef({
    tl: null,
    normal: null,
    startedAt: null,
    fired: null,
    paused: null,
    resume: false,
    pendingSeek: null,
    lastBeat: -1,
    lastT: -Infinity,
    released: false,
    placed: null,
    placedSeat: false,
    hArmed: false,
    hBase: 0,
    tail: null,
    glide: null,
    dipFall: null,
    // The sheet a load opens under is due to come down at the fly-in's first
    // frame (the frame loop settles it).
    sheetDue: false,
    seatMs: null,
    reduced: false,
    // Beat 0's last two camera samples ({ c, p, flying }), for the velocity a
    // click that cuts the fly-in short hands to beat 1.
    b0: [],
    // Wall time lost between the click and the film's first frame (s).
    anchorGap: null,
    fx: { desat: 1, ignite: 0, ember: 0, glow: 0, morph: 0, pulse: 0 },
    pose: mkPose(),
    ctx: { camDist },
    // The opening story's seam (openingFrame): its state and frame event.
    op: OPENING_IDLE,
    opEv: newOpeningRef().opEv,
  });
  ref.current.ctx.camDist = camDist;
  // What the seam reads and writes (openingFrame).
  const opEnv = useRef({ getStore: useStore.getState, getMinute: useMinute.getState, refs: sceneRefs, camDist });
  opEnv.current.camDist = camDist;

  // Beat 0 grade: the fly-in is near-monochrome from the first painted frame.
  useEffect(() => {
    const s = useStore.getState();
    if (s.overtureDone) return;
    ref.current.reduced =
      typeof window !== 'undefined' &&
      !!window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    sceneRefs.fx.desat = 1;
    sceneRefs.fx.ground = groundFor(true, 1);
    sceneRefs.fx.morphOverride = 0;
    sceneRefs.fx.ignite = 0;
    sceneRefs.fx.ember = 0;
    sceneRefs.fx.glowSuppress = 0;
    sceneRefs.fx.pulse = 0;
    // Before the fly-in begins the scene stands fully formed (every sphere in
    // its seat, the labels up). The sheet covers it until the fly-in's first
    // frame; the title sits above the sheet.
    // The opening story keeps it up where no fly-in will show (holdSheet):
    // reduced motion, or a press that came before the fly-in began.
    sceneRefs.filmDip.a = holdSheet(OPENING, ref.current.reduced, s.filmStarted) || (!ref.current.reduced && !s.introStarted) ? 1 : 0;
    sceneRefs.handover.speed = null;
    sceneRefs.handover.cancelled = false;
    // The fly-in starting (the scene ready, or the harness's assembly seek)
    // drops the sheet: on that notification when there is no flight to wait
    // for, else on the flight's own first frame (flyInOnCanvas; the frame
    // loop below settles `sheetDue`). The notification alone is a frame early
    // and showed the formed galaxy for that frame.
    return useStore.subscribe(
      (st) => st.introStarted,
      (started) => {
        const st = useStore.getState();
        if (started && !st.overtureActive && !holdSheet(OPENING, ref.current.reduced, st.filmStarted)) {
          if (flyInOnCanvas(true, st.introPhase, sceneRefs.assembly)) sceneRefs.filmDip.a = 0;
          else ref.current.sheetDue = true;
        }
      }
    );
  }, []);

  // The film's names never outlive it.
  useEffect(() => () => filmLabelsOff(), []);

  // Dev hook: deterministic capture for the harness.
  //   await window.__overture.seek(12)  → hold the film clock at 12 s
  //   window.__overture.resume()        → let it play on from there
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const waitFrames = (n) =>
      new Promise((res) => {
        let k = n;
        const tick = () => (--k <= 0 ? res(true) : requestAnimationFrame(tick));
        requestAnimationFrame(tick);
      });
    window.__overture = {
      seek: (t, frames = 12) => {
        const s = useStore.getState();
        if (s.overtureDone) return Promise.resolve(false);
        // Lands a fly-in still in progress and starts the film.
        if (!s.filmStarted) s.startFilm();
        if (sceneRefs.introScales) sceneRefs.introScales.fill(1);
        if (!useStore.getState().overtureActive) useStore.getState().startOverture();
        ref.current.pendingSeek = t;
        return waitFrames(frames);
      },
      resume: () => { if (ref.current.paused != null) ref.current.resume = true; },
      state: () => {
        const r = ref.current;
        const out = {
          kind: r.tl ? r.tl.kind : null,
          t: r.paused != null ? r.paused : null,
          // The running timeline's clock on its last frame (compressed: time
          // since the skip).
          clock: r.tl ? r.lastT : null,
          beat: useStore.getState().overtureBeat,
          fx: { ...sceneRefs.fx },
        };
        const n = r.normal;
        if (n) {
          out.pulses = [...n.pulses];
          // The seat once it is built (at B2, or by a seek, skip or dip).
          const seat = n.seat;
          out.seat = seat
            ? {
                pos: [...seat.pos], target: [...seat.target], dist: seat.dist,
                candidate: seat.candidate || null, rivals: seat.rivals || null,
                fallback: !!seat.fallback, buildMs: r.seatMs, builds: r.seatBuilds || 0,
                aspect: seat.shape ? seat.shape.aspect : null, back: !!seat.backPath,
              }
            : null;
          out.startVel = n.startVel ? [...n.startVel] : null;
        }
        out.anchorGap = r.anchorGap;
        out.dip = sceneRefs.filmDip.a;
        return out;
      },
    };
    return () => { delete window.__overture; };
  }, []);

  useFrame((state, delta) => {
    const r = ref.current;
    const ctx = r.ctx;
    const store = useStore.getState();
    const clock = state.clock.getElapsedTime();

    // ── A sheet waiting to come down at the fly-in's start: on the frame the
    // flight has moved the spheres to their starts (it runs before this
    // callback, at priority -1), and not at all once another owner has the
    // sheet (the opening story's seam after a press, or home).
    if (r.sheetDue) {
      if (store.overtureDone || holdSheet(OPENING, r.reduced, store.filmStarted)) r.sheetDue = false;
      else if (flyInOnCanvas(store.introStarted, store.introPhase, sceneRefs.assembly)) { sceneRefs.filmDip.a = 0; r.sheetDue = false; }
    }

    // ── After a skip that finished the film during the pull-back: the camera
    // completes its curve and hands over, unless the visitor or anything else
    // takes the camera.
    if (r.tail) {
      const tail = r.tail;
      const t = clock - tail.startedAt;
      const claimed = cameraClaimed(store, tail);
      if (claimed || sceneRefs.handover.cancelled) {
        r.tail = null;
        sceneRefs.handover.speed = null;
        // A claim inside the lead or decay would leave the pull-back's turn
        // rate on the controls for the session.
        if (claimed && sceneRefs.controls) sceneRefs.controls.autoRotateSpeed = REST_ROTATE_SPEED;
        // The hand took it during the pull-back: the centre carries on home.
        if (!claimed && t < tail.tl.pullT1) r.glide = { tl: tail.tl, startedAt: tail.startedAt, fly: tail.fly };
      } else {
        if (t < tail.tl.pullT1) writePose(tail.tl.pose(t, r.pose));
        else if (tail.lastT < tail.tl.pullT1) writePose(turnedRest(tail.tl, ctx, t - tail.tl.pullT1, tail.base, r.pose));
        tail.lastT = t;
        const base = tail.base;
        if (t >= tail.tl.pullT1 - HANDOVER_LEAD && t <= tail.tl.pullT1 + HANDOVER_DECAY) {
          sceneRefs.handover.speed = t <= tail.tl.pullT1 ? base
            : REST_ROTATE_SPEED + (base - REST_ROTATE_SPEED) * (1 - sramp(t, tail.tl.pullT1, tail.tl.pullT1 + HANDOVER_DECAY));
        } else if (t > tail.tl.pullT1 + HANDOVER_DECAY) {
          sceneRefs.handover.speed = null;
          r.tail = null;
        }
      }
    }

    // ── The hand took the camera during the pull-back: the film no longer
    // writes the position, but the orbit centre finishes its own curve to the
    // origin, ending when the pull-back would have. Anything else that claims
    // the camera sets its own centre, so the glide stops at once.
    if (r.glide) {
      const g = r.glide;
      const ctl = sceneRefs.controls, cam = sceneRefs.camera;
      if (!ctl || cameraClaimed(store, g)) r.glide = null;
      else {
        const t = clock - g.startedAt;
        glideCentre(g.tl, t, _centre);
        ctl.target.set(_centre[0], _centre[1], _centre[2]);
        if (cam) cam.lookAt(ctl.target);
        if (t >= g.tl.pullT1) r.glide = null;
      }
    }

    // ── The opening story in place of the film (OPENING === 'story'): on the
    // frame the film would build its timeline, the seam takes over instead.
    // It owns the sheet from the click until the story is active, then the
    // story's engine does; nothing below writes the sheet once it has begun.
    // A harness seek of the film (window.__overture.seek) still plays the film.
    if (OPENING === 'story' && !r.tl && openingFrame(r, clock * 1000, opEnv.current)) return;

    // A dip interrupted by the finish keeps falling.
    if (!r.tl && r.dipFall) sceneRefs.filmDip.a = dipFallAt(r, clock);

    if (!store.overtureActive) {
      if (store.introStarted && !store.overtureDone) {
        beginOverture(store);
        if (!holdSheet(OPENING, r.reduced, store.filmStarted)) {
          if (flyInOnCanvas(true, store.introPhase, sceneRefs.assembly)) sceneRefs.filmDip.a = 0;
          else r.sheetDue = true;
        }
      } else if (!store.introStarted && !store.overtureDone && !r.reduced) {
        sceneRefs.filmDip.a = 1;
      }
      return;
    }

    // ── Beat 0: the fly-in, then the title. The film waits, holding the
    // monochrome grade and the papers sizing, until the click.
    if (!r.tl && !(store.filmStarted && store.introPhase >= 5)) {
      sceneRefs.fx.desat = 1;
      sceneRefs.fx.ground = groundFor(true, 1);
      sceneRefs.fx.morphOverride = 0;
      sceneRefs.fx.pulse = 0;
      if (store._overtureSkip) useStore.setState({ _overtureSkip: false });
      const cam = sceneRefs.camera;
      if (cam) {
        const b0 = r.b0;
        if (b0.length === 2) b0.shift();
        b0.push({ c: clock, p: [cam.position.x, cam.position.y, cam.position.z], flying: store.introPhase < 5 });
      }
      return;
    }

    // ── Timeline construction, on the frame the film starts ──
    if (!r.tl) {
      const cam = sceneRefs.camera;
      // The film's clock runs from the click itself, not from this frame, so
      // click to finish is FILM.END on the wall. A long stall (a hidden tab)
      // catches up at most FILM_CATCHUP.
      const clickAt = filmClockAt(store.filmStartedAt, state.clock);
      const startedAt = clickAt == null ? clock : Math.min(clock, Math.max(clickAt, clock - FILM_CATCHUP));
      r.anchorGap = clickAt == null ? null : clock - clickAt;
      // A seek builds from the fly-in's end seat so a held frame does not
      // depend on when the seek arrived; a click builds from wherever the
      // camera is on this frame: on the title sway, or, when the click cut
      // the fly-in short, where the fly-in would be now, at its speed. Beat
      // 1's move starts here, at this frame's film time.
      let start;
      let vel = null;
      let from = 0;
      const b0 = r.b0;
      if (r.pendingSeek != null || !cam || r.reduced) start = seatPos(camDist, SEAT.attention0);
      else {
        from = clock - startedAt;
        if (b0.length === 2 && b0[1].flying && b0[1].c > b0[0].c) {
          const [q0, q1] = b0;
          const h = q1.c - q0.c;
          vel = [0, 1, 2].map((k) => (q1.p[k] - q0.p[k]) / h);
          start = [0, 1, 2].map((k) => q1.p[k] + vel[k] * (clock - q1.c));
        } else start = [cam.position.x, cam.position.y, cam.position.z];
      }
      r.b0 = [];
      freshNormal(r, ctx, start, vel, from);
      r.startedAt = startedAt;
    }

    // ── Seek (harness): hold the clock, replay the cue state, set the pose ──
    if (r.pendingSeek != null) {
      const target = r.pendingSeek;
      r.pendingSeek = null;
      if (r.tl.kind === 'compressed' || r.released) freshNormal(r, ctx, seatPos(camDist, SEAT.attention0));
      const tl = r.tl;
      r.startedAt = clock - target;
      r.paused = target;
      r.resume = false;
      r.fired = new Set();
      r.placed = new Set();
      r.hArmed = false;
      r.dipFall = null;
      sceneRefs.handover.speed = null;
      // The replayed cues set the names again if the seek lands after the hero.
      filmLabelsOff();
      for (const i of dueCues(tl.cues, new Set(), target)) {
        if (tl.cues[i].t < tl.end) { r.fired.add(i); tl.cues[i].run(useStore.getState()); }
      }
      if (tl.dips) {
        for (let k = 0; k < tl.dips.length; k++) {
          if (target >= tl.dips[k].at) { r.placed.add(k); if (k === 0) r.placedSeat = true; }
        }
      }
      r.lastT = target;
    }

    if (r.resume) {
      r.startedAt = clock - r.paused;
      r.paused = null;
      r.resume = false;
    }

    // ── Skip request. One that arrives while the clock is held is dropped. ──
    if (store._overtureSkip) {
      useStore.setState({ _overtureSkip: false });
      if (r.paused == null) {
        const tNow = clock - r.startedAt;
        const choice = r.released ? 'finish' : skipChoice(tNow, r.tl.kind);
        if (choice === 'finish') {
          const tl = r.tl;
          const lastDipPlaced = !tl.dips || r.placed.has(tl.dips.length - 1);
          // Read before the finish: a drag that caused this skip has already
          // set it, and the camera then stays with the hand.
          const cancelled = sceneRefs.handover.cancelled;
          const cam = finishCamera({
            tNow, prevT: r.lastT, pullT1: tl.pullT1, cancelled, reduced: !!tl.reduced, lastDipPlaced,
          });
          const dipNow = sceneRefs.filmDip.a;
          const base = cam.tail ? (r.hArmed ? r.hBase : pullEndSpeed(tl, ctx)) : 0;
          finishFilm(useStore.getState());
          if (cam.pose === 'rest') writePose(setPose(r.pose, seatPos(camDist, SEAT.rest), ORIGIN));
          else if (cam.pose === 'curve') writePose(tl.pose(tNow, r.pose));
          if (cam.tail) {
            r.tail = { tl, startedAt: r.startedAt, lastT: Math.max(tNow, cam.pose === 'rest' ? tl.pullT1 : tNow), base, fly: useStore.getState().flyTarget };
          } else if (cam.pose === null && !tl.reduced && cancelled && tNow >= tl.pullT0 && tNow < tl.pullT1) {
            r.glide = { tl, startedAt: r.startedAt, fly: useStore.getState().flyTarget };
          }
          if (dipNow > 0) { r.dipFall = { a0: dipNow, c0: clock }; sceneRefs.filmDip.a = dipNow; }
          r.tl = null;
          return;
        }
        if (choice === 'release') {
          // The thesis has had its time: straight to the release. A reduced
          // film jumps to where the last dip starts rising (or stays, if it
          // is already rising).
          const jump = r.reduced ? Math.max(tNow, FILM.B3 - DIP) : FILM.B3;
          r.startedAt = clock - jump;
          r.tl.pulseShift = tNow - jump;
          for (let i = 0; i < r.tl.cues.length; i++) if (r.tl.cues[i].t < jump) r.fired.add(i);
          r.released = true;
          r.hArmed = false;
          sceneRefs.handover.speed = null;
          sceneRefs.handover.cancelled = false;
          r.lastT = jump;
        } else if (choice === 'compressed-wide' || choice === 'compressed-seat') {
          const from = r.tl;
          from.placedSeat = r.placedSeat;
          const mode = choice === 'compressed-wide' ? 'wide' : 'seat';
          let heroFired = false;
          for (let i = 0; i < from.cues.length; i++) if (from.cues[i].cap === 'hero' && r.fired.has(i)) heroFired = true;
          // A reduced dip in progress: one still rising carries into the
          // compressed film's first dip; one falling finishes its fall.
          const dipNow = sceneRefs.filmDip.a;
          let rising = 0;
          if (from.dips && dipNow > 0) {
            for (let k = 0; k < from.dips.length; k++) if (!r.placed.has(k) && tNow < from.dips[k].at) { rising = dipNow; break; }
          }
          r.tl = buildCompressed(r.CAP, ctx, from, tNow, mode, { ...r.fx }, r.reduced, heroFired, r.placedSeat ? 0 : rising);
          if (dipNow > 0 && (r.placedSeat || !rising)) r.dipFall = { a0: dipNow, c0: clock };
          r.startedAt = clock;
          r.fired = new Set(r.tl.preFired);
          r.placed = new Set();
          r.lastT = -Infinity;
          r.hArmed = false;
          sceneRefs.handover.speed = null;
          // The skip gesture itself reaches the orbit controls and cancels the
          // handover; the compressed film still has a release to hand over from.
          sceneRefs.handover.cancelled = false;
        }
        // 'ignore': a second input inside the thesis hold; the film plays on.
      }
    }

    const tl = r.tl;

    // ── The seat is built on the film's first frame (the click, while the
    // title fades: the one heavy search in the film lands there), from beat
    // 1's landing seat, where the camera is when the travel starts. Rebuilt
    // if the frame changes shape before the travel. A build longer than a
    // frame makes that frame reach the screen whole frames late, so its film
    // time includes them: the camera then moves on that long frame by its
    // own length (lateBy).
    let late = 0;
    if (tl === r.normal) {
      const t1 = r.paused != null ? r.paused : clock - r.startedAt;
      const stale = tl.seat && t1 < FILM.TRAVEL0 && shapeChanged(tl.seat.shape, frameShape(_shape));
      if (!tl.seat || stale) {
        if (stale) { tl.seat = null; tl.pull = null; }
        const t0 = performance.now();
        ensureSeat(tl, ctx);
        r.seatMs = performance.now() - t0;
        r.seatBuilds = (r.seatBuilds || 0) + 1;
        late = lateBy(r.seatMs / 1000, delta);
      }
    }

    const t = r.paused != null ? r.paused : clock - r.startedAt + late;
    const prevT = r.lastT;
    r.lastT = t;

    // ── Continuous channels ──
    const o = r.fx;
    tl.fx(t, o);
    writeFx(o);

    // ── Camera ──
    if (r.paused != null) {
      // Held: the exact pose playback has at t.
      const P = r.pose;
      if (tl.reduced) {
        let p = { pos: seatPos(camDist, SEAT.attention0), target: ORIGIN };
        if (tl.dips) for (const d of tl.dips) if (t >= d.at) p = d.pose();
        setPose(P, p.pos, p.target);
        sceneRefs.filmDip.a = tl.dips ? dipAt(t, tl.dipAts) : 0;
      } else {
        if (t <= tl.pullT1) tl.pose(t, P);
        else turnedRest(tl, ctx, t - tl.pullT1, pullEndSpeed(tl, ctx), P);
        sceneRefs.filmDip.a = 0;
      }
      writePose(P);
      sceneRefs.handover.cancelled = cancelAfterFrame(sceneRefs.handover.cancelled, true);
      return;
    }

    if (tl.reduced) {
      // No camera move outside a dip. Each dip places the camera on the frame
      // it is opaque; a clock that jumps several places each in order. A
      // clock that jumps past a dip's whole rise places the camera without a
      // flash.
      let a = tl.dips ? dipAt(t, tl.dipAts) : 0;
      if (tl.dips) {
        for (let k = 0; k < tl.dips.length; k++) {
          const d = tl.dips[k];
          if (!r.placed.has(k) && t >= d.at) {
            r.placed.add(k);
            const p = d.pose();
            setPose(r.pose, p.pos, p.target);
            writePose(r.pose);
            sceneRefs.handover.cancelled = cancelAfterFrame(sceneRefs.handover.cancelled, true);
            if (k === 0 && tl === r.normal) r.placedSeat = true;
            if (prevT >= d.at - DIP) a = 1;
          }
        }
      }
      sceneRefs.filmDip.a = Math.max(a, dipFallAt(r, clock));
    } else {
      const c = frameCamera(t, prevT, tl.pullT1, tl.end, sceneRefs.handover.cancelled);
      if (c === 'curve') writePose(tl.pose(t, r.pose));
      // The frame that crosses the end of the pull-back: on the resting turn
      // as it stands that long after the landing, so the turn carries on with
      // no stall. A clock that jumps to the end lands on the rest seat itself.
      else if (c === 'rest') writePose(tl.pose(tl.pullT1, r.pose));
      else if (c === 'turned') writePose(turnedRest(tl, ctx, t - tl.pullT1, r.hArmed ? r.hBase : pullEndSpeed(tl, ctx), r.pose));
      sceneRefs.handover.cancelled = cancelAfterFrame(sceneRefs.handover.cancelled, c !== 'none');
      if (r.dipFall) sceneRefs.filmDip.a = dipFallAt(r, clock);
    }

    // ── Beat number ──
    const beat = tl.beatAt(t);
    if (beat !== r.lastBeat) {
      r.lastBeat = beat;
      if (store.overtureBeat !== beat) store.setOvertureBeat(beat);
    }

    // ── Velocity-matched handover into the resting turn ──
    // The last HANDOVER_LEAD of the pull-back arm the orbit controls at the
    // curve's own turn rate about the origin; it then eases to the resting
    // speed over HANDOVER_DECAY and holds it to the end of the film.
    if (!tl.reduced && !sceneRefs.handover.cancelled) {
      const armAt = tl.pullT1 - HANDOVER_LEAD;
      if (t >= armAt && t <= tl.pullT1 + HANDOVER_DECAY) {
        if (!r.hArmed) { r.hArmed = true; r.hBase = pullEndSpeed(tl, ctx); }
        const base = r.hBase;
        sceneRefs.handover.speed = t <= tl.pullT1
          ? base
          : REST_ROTATE_SPEED + (base - REST_ROTATE_SPEED) * (1 - sramp(t, tl.pullT1, tl.pullT1 + HANDOVER_DECAY));
      } else if (t > tl.pullT1 + HANDOVER_DECAY) {
        sceneRefs.handover.speed = REST_ROTATE_SPEED;
      }
    }

    // ── Cues ── (the finish one frame early when the next would pass it)
    // The prediction trusts at most one 30 fps frame (a stall near the end
    // must not finish early), and none while the clock is held.
    const cueDt = r.paused != null ? 0 : Math.min(delta, CUE_DT_MAX);
    for (const i of dueCues(tl.cues, r.fired, cueClock(t, cueDt, tl.end))) {
      r.fired.add(i);
      tl.cues[i].run(useStore.getState());
    }

    if (!useStore.getState().overtureActive) {
      r.tl = null; // film finished; nothing left to drive
    }
  });

  return null;
}
