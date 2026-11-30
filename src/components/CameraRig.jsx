import React, { useRef, useEffect } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import gsap from 'gsap';
import useStore from '../store';
import { sceneRefs } from '../sceneRefs';
import { useMinute } from '../minuteStore';
import { introFadeUp, PRESS_SLOP } from '../utils/pickGate';
import { TIER } from '../utils/tiers';
import { ASM, assemblySeat } from '../utils/assembly';
import { cameraBreathe, breatheResumeGain } from '../utils/motion';
import { REST_ROTATE_SPEED, SEAT, seatPos } from './OvertureSequence';
import { elevationDeg, levelNeeded, levelSeconds, levelElevation, setElevation, levelAllowed } from '../utils/idleLevel';

const PARALLAX_STRENGTH = 3.0;

// The height the idle turn is seen from: home's (src/utils/idleLevel.js).
const REST_EL = SEAT.rest.el;

// Behind the title, once the fly-in has landed and until the click: a slow
// sway about the fly-in's end seat, azimuth only (radius and elevation fixed).
export const TITLE_SWAY = { deg: 8, period: 48 };
const DEG = Math.PI / 180;

// Scratch for the breathing offset — one triple, reused every frame.
const _br = [0, 0, 0];
const _base = new THREE.Vector3();
const _want = new THREE.Vector3();

// A wheel started the controls when its event arrived in the same dispatch
// (the window's capture listener runs just before the controls' own).
export function handStartsAt(wheelAt, now) {
  return now - wheelAt < 50;
}

// A press becomes the hand taking the camera only once it moves past a slop
// from where it went down: a tap routinely carries 1 to 3 px of movement. The
// same slop says a press on a sphere was a drag and not a pick (pickGate.js).
export const HAND_SLOP = PRESS_SLOP;
export function handMoved(dx, dy, pointerType) {
  return Math.hypot(dx, dy) > (pointerType === 'touch' ? HAND_SLOP.touch : HAND_SLOP.mouse);
}

export default function CameraRig({ camDist }) {
  const controlsRef = useRef();
  const { camera } = useThree();
  const tweenRef = useRef([]);
  const idleFrames = useRef(0);
  const mouseRef = useRef({ x: 0, y: 0 });
  const parallaxOffset = useRef({ x: 0, y: 0 });
  const introStarted = useRef(false);
  // ADDENDUM 1 section 4 item 1: camera breathing. `applied` is this rig's own
  // additive offset, held so it can be removed again before the next one is
  // computed (the cursor parallax two blocks down uses the same bookkeeping).
  // `killed` is the handover's rule: the viewer taking the controls kills it
  // immediately, but not for the session — "scrub at rest, idle" is itself
  // one of the eleven holds the addendum lists, so the kill releases again the
  // instant the camera goes idle (the useFrame block below ties this to the
  // same idleFrames threshold that brings autoRotate back).
  const breathe = useRef({ applied: new THREE.Vector3(), killed: false });
  // Task 1 (2026-09-10 plan): the controls' own gesture state, so fidelity
  // decisions can tell a hand on the mouse from ambient motion. `quiet` counts
  // frames since the gesture ended; the damping tail is over well inside 30.
  const drag = useRef({ active: false, quiet: 999 });
  // The title sway's clock: null until its first frame.
  const sway = useRef({ t0: null });
  // The press OrbitControls is handling: where it went down, whether its first
  // move is still to come, and when the last wheel event arrived.
  const press = useRef({ armed: false, x: 0, y: 0, wheelAt: -Infinity });
  // The glide back to home's viewing height when the idle turn comes on:
  // whether one is running, whether it could run last frame, its clock, its
  // length and the height it started from.
  const level = useRef({ on: false, was: false, t: 0, D: 0, el0: 0 });
  // prefers-reduced-motion, read once on mount (the same pattern OvertureSequence
  // and TimeMachine use). The film's reduced path replaces every camera move
  // with stillness; an ambient drift underneath it would be the one motion that
  // preference could not turn off, so the breathing is simply not armed.
  const reducedRef = useRef(
    typeof window !== 'undefined' && !!window.matchMedia &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );

  // Expose camera to sceneRefs for NodeLabels projection
  useEffect(() => {
    sceneRefs.camera = camera;
  }, [camera]);

  // Expose controls + a direct seat for the overture's deterministic seek
  useEffect(() => {
    sceneRefs.controls = controlsRef.current;
    sceneRefs.cameraJump = (x, y, z) => {
      tweenRef.current.forEach(t => t.kill());
      tweenRef.current = [];
      gsap.killTweensOf(camera.position);
      camera.position.set(x, y, z);
      if (controlsRef.current) {
        controlsRef.current.target.set(0, 0, 0);
        controlsRef.current.update();
      }
    };
    // The film's pose, written every frame it drives the camera. It does not
    // call controls.update(): that would apply the controls' damped deltas on
    // top of the pose (the handover's lead relies on those deltas building up
    // underneath). The controls read position and target on their next update.
    // Any breathing offset is dropped, so the pose is exact.
    sceneRefs.cameraPose = (px, py, pz, tx, ty, tz) => {
      if (tweenRef.current.length) {
        tweenRef.current.forEach(t => t.kill());
        tweenRef.current = [];
      }
      gsap.killTweensOf(camera.position);
      const b = breathe.current;
      b.applied.set(0, 0, 0);
      b.gain = 0;
      camera.position.set(px, py, pz);
      if (controlsRef.current) {
        gsap.killTweensOf(controlsRef.current.target);
        controlsRef.current.target.set(tx, ty, tz);
      }
      camera.lookAt(tx, ty, tz);
    };
    return () => { sceneRefs.cameraJump = null; sceneRefs.cameraPose = null; };
  }, [camera]);

  // Beat 0, assembly: the galaxy assembles itself. ADDENDUM 1 section 3 moves
  // the opening seat out to 2.9 R0 (was 2.2) at 12 degrees above the galactic
  // plane, drifting in to 1.5 R0 across the full 5.2 s on sine.inOut, plus a
  // 2.5 degree azimuth counter-drift turning *against* the streams' curl so the
  // ten ribbons sweep across frame rather than at it. Which way the ribbons
  // wind is derived from the layout by makePlan, not chosen: `curlSign`.
  //
  // gsap interpolates the position in Cartesian under the same sine.inOut, and
  // assemblySeat() states the identical seat analytically for the harness seek;
  // over a 2.5 degree arc the chord and the arc differ by parts in ten
  // thousand, so playback and seek agree to well under a pixel.
  useEffect(() => {
    // A load that lands straight on home (the harness's switch) starts there: the rest
    // seat about the origin, no fly-in drift, and the resting turn running as
    // it is when a film hands over.
    if (useStore.getState().overtureDone) {
      const p = seatPos(camDist, SEAT.rest);
      camera.position.set(p[0], p[1], p[2]);
      if (controlsRef.current) controlsRef.current.target.set(0, 0, 0);
      camera.lookAt(0, 0, 0);
      idleFrames.current = 301;
      return undefined;
    }

    const curl = sceneRefs.assembly ? sceneRefs.assembly.curlSign : 1;
    const start = assemblySeat(camDist, curl, 0);
    const end = assemblySeat(camDist, curl, ASM.total);

    // Reduced motion: no drift at all, take the beat 1 seat and hold it.
    const reduced =
      typeof window !== 'undefined' && !!window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced) {
      camera.position.set(end[0], end[1], end[2]);
      return undefined;
    }

    camera.position.set(start[0], start[1], start[2]);

    let driftTween = null;
    const runDrift = (duration) => {
      if (driftTween) driftTween.kill();
      driftTween = gsap.to(camera.position, {
        x: end[0], y: end[1], z: end[2],
        duration,
        ease: 'sine.inOut',
        overwrite: 'auto',
      });
    };

    // The harness's beat-0 seek seats the camera analytically, which a live
    // 5.2 s tween would immediately walk away from.
    sceneRefs.killAssemblyDrift = () => { if (driftTween) driftTween.kill(); };

    // The clock starts when the landing overlay is dismissed, not at page load,
    // so a viewer who reads the landing copy still gets the whole assembly.
    if (useStore.getState().introStarted) runDrift(ASM.total);
    const unsubStart = useStore.subscribe(
      s => s.introStarted,
      (started) => { if (started) runDrift(ASM.total); }
    );

    // The fly-in landed early. The title click (startFilm writes introPhase
    // and filmStarted together) only stops the drift: the film's beat 1 takes
    // the camera from where it is, at the speed it had. Anything else that
    // lands it early fast-forwards to the beat 1 seat.
    const unsub = useStore.subscribe(
      s => s.introPhase,
      (phase) => {
        if (phase >= 5 && !introStarted.current) {
          if (driftTween) driftTween.kill();
          if (useStore.getState().filmStarted) return;
          // Tracked like every other camera tween: the overture's first beat
          // dispatches a flyTarget within a frame or two of this fast-forward,
          // and the flyTarget subscriber can only kill what is in tweenRef.
          tweenRef.current.push(
            gsap.to(camera.position, {
              x: end[0], y: end[1], z: end[2],
              duration: 0.5,
              ease: 'power2.out',
              overwrite: 'auto',
            })
          );
        }
      }
    );

    return () => {
      if (driftTween) driftTween.kill();
      if (sceneRefs.killAssemblyDrift) sceneRefs.killAssemblyDrift = null;
      unsubStart();
      unsub();
    };
  }, [camera, camDist]);

  // The film's end: the resting turn starts at once, as the handover leaves
  // it, unless a hand is on the controls. Needed where the film's last frame
  // sets and settles the handover in one go (a clock that jumps past the end,
  // the reduced film): this rig's frame runs before the film's, so it never
  // sees that speed, and the turn would otherwise wait 300 idle frames.
  useEffect(() => useStore.subscribe(
    s => s.overtureDone,
    (done) => {
      if (done && !sceneRefs.handover.cancelled) idleFrames.current = Math.max(idleFrames.current, 301);
    }
  ), []);

  // Subscribe to flyTarget changes
  useEffect(() => {
    const unsub = useStore.subscribe(
      s => s.flyTarget,
      (flyTarget) => {
        if (!flyTarget || !controlsRef.current) return;
        // During supernova, only allow the prefocus camera move (phase will be 'prefocus')
        // Block the selectDisease flyTarget during burst/linkwave/settle
        const sp = useStore.getState().supernovaPhase;
        if (sp === 'charge' || sp === 'burst' || sp === 'linkwave') return;
        const controls = controlsRef.current;

        // Kill existing tweens
        tweenRef.current.forEach(t => t.kill());
        tweenRef.current = [];

        // Pause autoRotate during fly to prevent fighting GSAP
        controls.autoRotate = false;
        idleFrames.current = 0;

        // ?? not ||: TimeMachine's reduced-motion tour explicitly passes
        // duration: 0 for a snap cut, which || would discard as falsy and
        // fall back to the default 1.2s tween (Task 17 follow-up review,
        // finding 1). This is the only call site that ever passes 0; every
        // other caller passes undefined or a positive number, so behavior
        // there is unchanged.
        const dur = flyTarget.duration ?? 1.2;
        // Callers may name their own curve (the overture passes the exact
        // easing function it also uses for its analytic seek).
        const ease = flyTarget.ease || 'power3.inOut';
        const onUpdate = () => controls.update();

        tweenRef.current.push(
          gsap.to(controls.target, {
            x: flyTarget.position[0],
            y: flyTarget.position[1],
            z: flyTarget.position[2],
            duration: dur,
            ease,
            onUpdate,
          })
        );

        if (flyTarget.cameraPos) {
          // Explicit camera position (e.g. supernova cinematic angle)
          tweenRef.current.push(
            gsap.to(camera.position, {
              x: flyTarget.cameraPos[0],
              y: flyTarget.cameraPos[1],
              z: flyTarget.cameraPos[2],
              duration: dur,
              ease,
              onUpdate,
            })
          );
        } else if (flyTarget.radius) {
          // Fly toward node from current viewing angle
          const nodePos = new THREE.Vector3(flyTarget.position[0], flyTarget.position[1], flyTarget.position[2]);
          const dir = camera.position.clone().sub(nodePos).normalize();
          const targetPos = nodePos.clone().add(dir.multiplyScalar(flyTarget.radius));
          tweenRef.current.push(
            gsap.to(camera.position, {
              x: targetPos.x,
              y: targetPos.y,
              z: targetPos.z,
              duration: dur,
              ease,
              onUpdate,
            })
          );
        } else {
          // Fly back: maintain current viewing direction toward origin
          const dir = camera.position.clone().normalize();
          const targetPos = dir.multiplyScalar(camDist);
          // "Reset view" (store.homeView): land at home's viewing height as
          // well, from the side the camera is on. Any breathing offset rides
          // along and is taken off by the breathing block as it always is.
          if (flyTarget.level) setElevation(targetPos, REST_EL);
          tweenRef.current.push(
            gsap.to(camera.position, {
              x: targetPos.x,
              y: targetPos.y,
              z: targetPos.z,
              duration: dur,
              ease,
              onUpdate,
            })
          );
        }
      }
    );
    return unsub;
  }, [camera]);

  // Track mouse for parallax (desktop only)
  useEffect(() => {
    if (TIER === 'LOW') return;
    const onMove = (e) => {
      mouseRef.current.x = (e.clientX / window.innerWidth) * 2 - 1;
      mouseRef.current.y = (e.clientY / window.innerHeight) * 2 - 1;
    };
    window.addEventListener('mousemove', onMove);
    return () => window.removeEventListener('mousemove', onMove);
  }, []);

  useFrame((state, delta) => {
    const { introPhase, supernovaPhase, overtureActive, filmStarted, overtureDone } = useStore.getState();
    const handover = sceneRefs.handover;
    // "One minute" directs the camera like the film: no breathing, no cursor
    // parallax, no idle turn while its engine writes the pose (its release
    // glide included). Published by MinuteStory.jsx.
    const minuteLive = !!sceneRefs.minuteLive;

    // ── Title sway: the fly-in has landed and the film has not started. It
    // starts once any camera tween (the fly-in's drift, a skip's fast-forward)
    // has landed, from the end seat itself.
    {
      const sw = sway.current;
      if (!reducedRef.current && introPhase >= 5 && !filmStarted && !overtureDone) {
        const clock = state.clock.getElapsedTime();
        if (sw.t0 == null && !gsap.isTweening(camera.position)) {
          sw.t0 = clock;
          const curl = sceneRefs.assembly ? sceneRefs.assembly.curlSign : 1;
          const e = assemblySeat(camDist, curl, ASM.total);
          const r = Math.hypot(e[0], e[1], e[2]);
          sw.r = r;
          sw.el = Math.asin(e[1] / r);
          sw.az = Math.atan2(e[0], e[2]);
        }
        if (sw.t0 != null) {
          const s = clock - sw.t0;
          const az = sw.az + TITLE_SWAY.deg * DEG * Math.sin((2 * Math.PI * s) / TITLE_SWAY.period);
          const c = Math.cos(sw.el);
          camera.position.set(sw.r * c * Math.sin(az), sw.r * Math.sin(sw.el), sw.r * c * Math.cos(az));
          if (controlsRef.current) controlsRef.current.target.set(0, 0, 0);
          camera.lookAt(0, 0, 0);
        }
      } else {
        sw.t0 = null;
      }
    }

    // Camera owner for this frame (see sceneRefs.cameraOwner).
    {
      const d = drag.current;
      if (!d.active) d.quiet++;
      const s = useStore.getState();
      const tweening = gsap.isTweening(camera.position);
      // Both handover sources (the overture's own and the Time Machine exit's)
      // hard-assign exactly REST_ROTATE_SPEED once the 1 s decay finishes, and
      // hold it there for the rest of the session. The overture nulls the
      // field back out when it finishes (finishOverture), but the Time
      // Machine exit does not, so a value that has settled at the resting
      // speed is the turning-galaxy home screen, not a live handover. Only a
      // speed still short of that terminal value is the decaying glide itself.
      const handoverLive = sceneRefs.handover.speed != null &&
        sceneRefs.handover.speed !== REST_ROTATE_SPEED && !sceneRefs.handover.cancelled;
      // The Time Machine's exit choreography, while it is actually running.
      // sceneRefs.tmExitLive is republished every frame by TimeMachine.jsx
      // from its own `exiting` term and falls back to false the moment the
      // exit lands. The store's one-shot exit timestamp cannot stand in for
      // it: beginTmExit stamps that once and nothing ever resets it, so
      // reading it here held every manual Time Machine session after the
      // first tour exit in 'tween' for its whole duration.
      const cinematic = overtureActive || introPhase < 5 || s.tmPhase === 'tour' ||
        sceneRefs.tmExitLive ||
        handoverLive || minuteLive;
      sceneRefs.cameraOwner = d.active || d.quiet < 30 ? 'user' : (tweening || cinematic) ? 'tween' : 'ambient';
    }

    // Whether the idle rule (the last branch below) has the galaxy turning.
    let idleTurn = false;
    if (controlsRef.current) {
      if (handover.speed != null && !handover.cancelled) {
        // Velocity-matched handover: the overture's final glide is still
        // running, and the controls are already turning at its rate so there is
        // no dead frame between film and instrument.
        controlsRef.current.autoRotate = true;
        controlsRef.current.autoRotateSpeed = handover.speed;
        idleFrames.current = 999;
      } else if (introPhase < 5) {
        controlsRef.current.autoRotate = false;
      } else if (overtureActive || minuteLive) {
        controlsRef.current.autoRotate = false;
      } else if (supernovaPhase !== 'idle' && supernovaPhase !== 'complete') {
        controlsRef.current.autoRotate = false;
      } else {
        if (!introStarted.current) introStarted.current = true;
        idleFrames.current++;
        idleTurn = idleFrames.current > 300;
        controlsRef.current.autoRotate = idleTurn;
      }
    }

    // ── Idle levelling: the idle turn is always level ───────────────────────
    // The turn goes round the vertical axis, so it reads as a level, sideways
    // movement only from near home's viewing height. A hand can leave the
    // camera at any height, and so can a fly that keeps the viewing direction.
    // On the frame the idle rule brings the turn back, a camera more than a
    // degree off home's height starts a glide back to it, about whatever the
    // controls look at; the controls keep turning it meanwhile, and its
    // distance is left alone. One glide per return of the turn, never a pull
    // that holds the camera there. A hand, a fly or a directed piece ends it
    // where it stands, and it never starts under a held press: the idle clock
    // starts again when the hand lets go (onEnd). The breathing offset is
    // taken off first and the breathing block below puts a fresh one on the
    // new position.
    {
      const lv = level.current;
      const controls = controlsRef.current;
      const s = useStore.getState();
      const can = idleTurn && !drag.current.active && !!controls && levelAllowed(s, sceneRefs) && !gsap.isTweening(camera.position);
      if (!can) {
        lv.on = false;
      } else {
        const b = breathe.current;
        if (!lv.was) {
          _base.copy(camera.position).sub(b.applied).sub(controls.target);
          const el0 = elevationDeg(_base.x, _base.y, _base.z);
          if (levelNeeded(el0, REST_EL)) {
            lv.on = true;
            lv.t = 0;
            lv.el0 = el0;
            lv.D = levelSeconds(el0, REST_EL);
          }
        }
        if (lv.on) {
          // A frame after a hidden tab can be seconds long: no jump.
          lv.t += Math.min(delta, 0.05);
          camera.position.sub(b.applied);
          b.applied.set(0, 0, 0);
          _base.copy(camera.position).sub(controls.target);
          setElevation(_base, levelElevation(lv.el0, REST_EL, lv.t, lv.D));
          camera.position.copy(_base).add(controls.target);
          if (lv.t >= lv.D) lv.on = false;
        }
      }
      lv.was = can;
      sceneRefs.idleLevelling = lv.on;
    }

    // ── Camera breathing (ADDENDUM 1 section 4 item 1) ──────────────────────
    // The loudest tell of a canned demo is a perfectly static held frame, and
    // this piece has eleven of them, including "scrub at rest, idle" — idle
    // only happens after an interaction, so breathing has to resume there, not
    // just stop. An additive offset applied after all tweens: azimuth +-0.45
    // deg at 0.055 Hz, elevation +-0.25 deg at 0.083 Hz, radius +-0.6 percent
    // at 0.037 Hz, about whatever the controls are currently looking at.
    //
    // Three stillnesses are directed and must stay absolute (A4): beat 2's
    // ignition hold, the detonation push-in, and any active fly. The last two
    // are the same test — every camera move in this piece is a gsap tween on
    // camera.position — and a tween owns the position outright, so the rig
    // simply forgets its offset rather than subtracting it out from under one.
    // Off is instant; on eases back over ~0.5 s in the general case, because
    // an offset re-applied whole on the frame a fly lands would be a visible
    // step.
    //
    // The fourth suppression, onStart's kill, is not a directed stillness —
    // it is a hand on the mouse — so it does not follow that rule. It
    // releases on the exact frame idleFrames crosses the same 300-frame
    // threshold that flips autoRotate back on above, and it ramps in over
    // BREATHE_RESUME_SEC (~2s, breatheResumeGain), slower than the usual
    // ~0.5s: the return from an active drag is a slower context than the
    // return from a directed hold ending.
    {
      const b = breathe.current;
      const controls = controlsRef.current;
      const flying = gsap.isTweening(camera.position);

      if (b.killed && idleFrames.current > 300) {
        b.killed = false;
        b.resumeElapsed = 0;
        b.slowResume = true;
      }

      // The film (from the fly-in through the title and every beat) is still
      // where it is not directed: no breathing under any of it.
      const directed = b.killed || reducedRef.current || introPhase < 5 || overtureActive || minuteLive;
      if (flying) {
        b.applied.set(0, 0, 0);
        b.gain = 0;
      } else if (directed || !controls) {
        if (b.applied.lengthSq() > 0) {
          camera.position.sub(b.applied);
          b.applied.set(0, 0, 0);
        }
        b.gain = 0;
      } else {
        camera.position.sub(b.applied);
        b.applied.set(0, 0, 0);
        if (b.slowResume) {
          b.resumeElapsed = (b.resumeElapsed || 0) + delta;
          b.gain = breatheResumeGain(b.resumeElapsed);
          if (b.gain >= 1) b.slowResume = false;
        } else {
          b.gain = Math.min(1, (b.gain || 0) + delta * 2);
        }
        _base.copy(camera.position).sub(controls.target);
        const r = _base.length();
        if (r > 1e-6) {
          cameraBreathe(state.clock.getElapsedTime(), _br);
          const g = b.gain;
          const az = Math.atan2(_base.x, _base.z) + _br[0] * g;
          const el = Math.asin(Math.max(-1, Math.min(1, _base.y / r))) + _br[1] * g;
          const rr = r * (1 + _br[2] * g);
          const c = Math.cos(el);
          _want.set(rr * c * Math.sin(az), rr * Math.sin(el), rr * c * Math.cos(az)).add(controls.target);
          b.applied.copy(_want).sub(camera.position);
          camera.position.add(b.applied);
        }
      }
    }

    // Subtle cursor parallax (desktop only, after intro and after the film)
    if (TIER !== 'LOW' && introPhase >= 5 && !overtureActive && !minuteLive) {
      const targetX = mouseRef.current.x * PARALLAX_STRENGTH;
      const targetY = -mouseRef.current.y * PARALLAX_STRENGTH;
      const prev = parallaxOffset.current;
      prev.x += (targetX - prev.x) * 0.05;
      prev.y += (targetY - prev.y) * 0.05;
      camera.position.x += (prev.x - (camera.userData.lastParX || 0));
      camera.position.y += (prev.y - (camera.userData.lastParY || 0));
      camera.userData.lastParX = prev.x;
      camera.userData.lastParY = prev.y;
    }
  });

  // The user taking the controls ends the handover for good — and, on the same
  // rule, kills the breathing immediately: the rig never adds motion under a
  // hand on the mouse. The offset is left where it stands rather than snapped
  // out, which is what makes this a stop rather than a jump. The kill itself
  // is not permanent — see the useFrame breathing block, which releases it
  // again once idleFrames (reset to 0 right here) crosses the same threshold
  // that brings autoRotate back.
  // The hand has the camera: on the first pointer move of a press, or at once
  // for a wheel. A press that never moves (a plain click, which during the
  // film is a skip) leaves the pull-back and its handover running.
  // The opening story's fade up (introFadeUp) takes no hand: a wheel or a
  // drag in the dark the title leaves is ignored (onStart does not arm a
  // press that starts there either).
  const takeHand = () => {
    if (introFadeUp(useMinute.getState(), sceneRefs.cine)) return;
    press.current.armed = false;
    sceneRefs.handover.cancelled = true;
    sceneRefs.handover.speed = null;
    if (controlsRef.current) controlsRef.current.autoRotateSpeed = 0.3;
  };

  // OrbitControls' start carries no event, so the window says what started
  // it: a wheel in the same dispatch, or a press whose moves come next.
  useEffect(() => {
    const opts = { capture: true, passive: true };
    const onDown = (e) => { press.current.x = e.clientX; press.current.y = e.clientY; };
    const onMove = (e) => {
      const p = press.current;
      if (p.armed && handMoved(e.clientX - p.x, e.clientY - p.y, e.pointerType)) takeHand();
    };
    const onWheel = () => { press.current.wheelAt = performance.now(); };
    window.addEventListener('pointerdown', onDown, opts);
    window.addEventListener('pointermove', onMove, opts);
    window.addEventListener('wheel', onWheel, opts);
    return () => {
      window.removeEventListener('pointerdown', onDown, opts);
      window.removeEventListener('pointermove', onMove, opts);
      window.removeEventListener('wheel', onWheel, opts);
    };
  }, []);

  const onStart = () => {
    drag.current.active = true;
    drag.current.quiet = 0;
    idleFrames.current = 0;
    // The glide back to level stops where it stands: no motion under a hand.
    level.current.on = false;
    // A press or a wheel that starts in the opening story's fade up is never
    // a hand, however long it lasts (introFadeUp).
    if (introFadeUp(useMinute.getState(), sceneRefs.cine)) press.current.armed = false;
    else if (handStartsAt(press.current.wheelAt, performance.now())) takeHand();
    else press.current.armed = true;
    breathe.current.killed = true;
    breathe.current.applied.set(0, 0, 0);
    breathe.current.gain = 0;
    breathe.current.slowResume = false;
    breathe.current.resumeElapsed = 0;
  };

  const onEnd = () => {
    press.current.armed = false;
    drag.current.active = false;
    drag.current.quiet = 0;
    // The idle clock starts when the hand lets go, not when it went down: the
    // turn and the glide back to level come 300 frames after the release,
    // however long the press was held.
    idleFrames.current = 0;
  };

  return (
    <OrbitControls
      ref={controlsRef}
      enableDamping
      dampingFactor={0.08}
      autoRotateSpeed={0.3}
      minDistance={50}
      maxDistance={camDist * 4}
      onStart={onStart}
      onEnd={onEnd}
      makeDefault
    />
  );
}
