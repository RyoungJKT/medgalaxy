import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import useStore from '../store';
import { nR, isMob } from '../utils/helpers';
import { selectionDistance, selectionFrame } from '../utils/framing';
import { TIER } from '../utils/tiers';
import { igniteWeights } from '../utils/igniteWeights';
import { sceneRefs } from '../sceneRefs';
import { fireRipple } from './SelectionRipple';
import {
  PREFOCUS_MS, revealOf, revealAt, heartbeatRingMs, pinAt, flightSpeed, followLead, followLeave, followTail,
} from '../utils/revealStyles';

// The node's RESTING radius: the size its sphere returns to once every
// transient owner lets go, not whatever a half-finished size-toggle morph or a
// Time Machine this reveal is about to tear down has it at this frame.
// Everything the reveal scales to its subject (camera distance, tremble
// amplitude) reads this: the seat is chosen once at prefocus and then held for
// 2.2 s, so it cannot be picked off a moving value, and a session sitting on
// the Mortality toggle must be framed by the sphere the viewer can actually
// see (nR(papers) can be 13x wrong there).
function restingRadius(diseases, idx) {
  const fn = sceneRefs.nodeRadius;
  if (fn) {
    const r = fn(idx, true);
    if (r > 0) return r;
  }
  return nR(diseases[idx].papers);
}

// ── Phase durations (ms) ──
// The flight (PREFOCUS_MS), the charge and the burst come from the reveal in
// use (src/utils/revealStyles.js); the site's own is 1200, 1000 and 250.
const LINKWAVE_MS  = 1200;
const SETTLE_MS    = 800;

// ── Tremble config ──
const TREMBLE_FRACTION = TIER === 'LOW' ? 0.12 : 0.25; // fraction of node radius

// ── Easing helpers ──
function easeOutCubic(t) { return 1 - Math.pow(1 - t, 3); }

// The reveal channels back at rest. `key` stays: the orbiting dust reads the
// style of the last reveal for as long as a story holds on its subject.
function restReveal() {
  const rv = sceneRefs.reveal;
  if (rv.idx === -1 && !rv.comet.on) return;
  rv.idx = -1; rv.shade = 0; rv.dark = 0; rv.p = 0; rv.scale = 1; rv.gather = -1; rv.gatherDim = 0;
  rv.presence = 1; rv.ring = 1; rv.sweep = 1;
  rv.comet.on = false; rv.comet.alpha = 0;
}

const _at = {};

export default function SupernovaReveal() {
  const phaseStartRef = useRef(0);
  const prevPhaseRef = useRef('idle');
  const batchTimerRef = useRef(0);
  const batchIdxRef = useRef(0);
  const basePosRef = useRef(null); // store target's base position for tremble
  const emberRef = useRef(null);   // lazy igniteWeights().ember cache, for the reveal motif
  const styleRef = useRef('burst'); // the reveal in hand, fixed when its flight begins
  const fxRef = useRef(false);      // whether this reveal writes sceneRefs.reveal
  const ringRef = useRef(false);    // Heartbeat: the first beat's ring has left
  const lastIdxRef = useRef(-1);    // the story's last revealed disease, where a hand-over light starts
  const pinRef = useRef(null);      // a candidate reveal: where its sphere was when the flight began
  const followRef = useRef(null);   // Hand-over between two diseases: the light's flight against the view

  const reducedMotion = useMemo(
    () => typeof window !== 'undefined' && !!window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    [],
  );

  useFrame((state, delta) => {
    const s = useStore.getState();
    const { supernovaPhase, supernovaTargetIdx, supernovaNeighborBatches,
            supernovaRevealedLinks, curPos, catPos, diseases } = s;

    if (supernovaPhase === 'idle' || supernovaPhase === 'complete') {
      prevPhaseRef.current = supernovaPhase;
      basePosRef.current = null;
      pinRef.current = null;
      followRef.current = null;
      restReveal();
      if (!s.storyActive) lastIdxRef.current = -1;
      return;
    }
    let style = revealOf(styleRef.current);

    const dt = Math.min(delta, 0.05) * 1000; // ms
    const t = state.clock.getElapsedTime();
    const idx = supernovaTargetIdx;

    // Phase transition detection
    if (supernovaPhase !== prevPhaseRef.current) {
      phaseStartRef.current = 0;
      prevPhaseRef.current = supernovaPhase;

      if (supernovaPhase === 'prefocus') {
        // The reveal in hand, fixed here for its whole length. Under reduced
        // motion a candidate style keeps its timing and shows none of its
        // effects.
        styleRef.current = s.revealStyle;
        const st = revealOf(styleRef.current);
        style = st;
        const rv = sceneRefs.reveal;
        restReveal();
        rv.key = styleRef.current;
        fxRef.current = styleRef.current !== 'burst' && !reducedMotion;
        ringRef.current = false;
        // A candidate glides its sphere to its resting place, where the
        // camera is going (revealStyles.js pinAt). The site's own reveal is
        // left as it is: its shake snaps the sphere there.
        pinRef.current = styleRef.current !== 'burst' ? [curPos[idx][0], curPos[idx][1], curPos[idx][2]] : null;
        followRef.current = null;
        if (fxRef.current) {
          rv.idx = idx;
          rv.shade = st.shade || 0;
          if (st.comet) {
            // The light's path: from the story's last disease, or on the first
            // stop from just outside the lower left of the view (the story's
            // caption fills the lower middle), over an arc that rises on
            // screen, to the point of the sphere's surface that faces it.
            const cam = state.camera;
            const e = cam.matrixWorld.elements;   // columns: right, up, back
            const tgt = catPos[idx];
            const last = lastIdxRef.current;
            const from = last >= 0 && last !== idx ? catPos[last] : null;
            const a = rv.comet.a, b = rv.comet.b, c = rv.comet.c;
            if (from) {
              a[0] = from[0]; a[1] = from[1]; a[2] = from[2];
            } else {
              const dist = Math.hypot(cam.position.x - tgt[0], cam.position.y - tgt[1], cam.position.z - tgt[2]);
              const d = 0.5 * dist;
              const half = d * Math.tan(((cam.fov || 60) * Math.PI) / 360);
              const drop = half * 1.12, side = half * (cam.aspect || 1.6) * 0.72;
              a[0] = cam.position.x - e[8] * d - e[4] * drop - e[0] * side;
              a[1] = cam.position.y - e[9] * d - e[5] * drop - e[1] * side;
              a[2] = cam.position.z - e[10] * d - e[6] * drop - e[2] * side;
            }
            const span = Math.hypot(a[0] - tgt[0], a[1] - tgt[1], a[2] - tgt[2]);
            // Half the view's height at the sphere, once the camera has
            // arrived. The path rises only a little against it, and the tail
            // is sized to it: between two diseases the camera looks along the
            // straight line from one to the other, so a path that rose with
            // the distance left the top of the view on a long flight.
            const viewHalf = selectionDistance(idx, diseases[idx], isMob()) * Math.tan(((cam.fov || 60) * Math.PI) / 360);
            const lift = from ? Math.min(0.05 * span, 0.16 * viewHalf) : 0.12 * span;
            rv.comet.tail = Math.min(0.3, Math.max(0.03, (0.55 * viewHalf) / (span || 1)));
            c[0] = (a[0] + tgt[0]) / 2 + e[4] * lift; c[1] = (a[1] + tgt[1]) / 2 + e[5] * lift; c[2] = (a[2] + tgt[2]) / 2 + e[6] * lift;
            const r = restingRadius(diseases, idx);
            const lx = c[0] - tgt[0], ly = c[1] - tgt[1], lz = c[2] - tgt[2];
            const ll = Math.hypot(lx, ly, lz) || 1;
            b[0] = tgt[0] + (lx / ll) * r; b[1] = tgt[1] + (ly / ll) * r; b[2] = tgt[2] + (lz / ll) * r;
            if (from) {
              // It leaves the last disease from its surface, on the side the arc rises to.
              const pr = restingRadius(diseases, last);
              const fx = c[0] - from[0], fy = c[1] - from[1], fz = c[2] - from[2];
              const fl = Math.hypot(fx, fy, fz) || 1;
              a[0] += (fx / fl) * pr; a[1] += (fy / fl) * pr; a[2] += (fz / fl) * pr;
            }
            rv.comet.idx = idx;
            rv.comet.p = 0; rv.comet.alpha = 0;
            rv.comet.on = span > r * 1.5;
            // Between two diseases the light is placed against the view each
            // frame (revealStyles.js FOLLOW): from the point the camera is
            // looking at now to the next sphere, starting on the last sphere,
            // which idles a little away from that point.
            const orbit = sceneRefs.controls && sceneRefs.controls.target;
            if (from && orbit) {
              const lp = curPos[last];
              followRef.current = {
                a: [orbit.x, orbit.y, orbit.z],
                b: [tgt[0], tgt[1], tgt[2]],
                off: [lp[0] - orbit.x, lp[1] - orbit.y, lp[2] - orbit.z],
                dir: [0, 0, 0],
              };
            }
          }
        }
        // Store base position for tremble reference
        basePosRef.current = [catPos[idx][0], catPos[idx][1], catPos[idx][2]];

        // Camera: cinematic approach from elevated angle to avoid node occlusion
        const pos = catPos[idx];
        const { rDrawn: nodeRadius } = selectionFrame(idx, diseases[idx]);
        const zoomDist = selectionDistance(idx, diseases[idx], isMob());

        // Compute a camera position elevated ~30° above the XY plane,
        // approaching from the outward direction (node relative to galaxy center)
        const nx = pos[0], ny = pos[1], nz = pos[2];
        const outLen = Math.sqrt(nx * nx + ny * ny + nz * nz);
        // Fallback direction for nodes at/near the center (e.g. Heart Disease)
        let ox, oy, oz;
        if (outLen < nodeRadius * 0.5) {
          // Node is at galaxy center — use a fixed scenic angle (front-right + elevated)
          ox = 0.6; oy = 0.0; oz = 0.8;
        } else {
          ox = nx / outLen; oy = ny / outLen; oz = nz / outLen;
        }
        // Up component (lift camera above the disk plane)
        const elevY = 0.5; // ~30° elevation
        // Camera direction: outward + up, normalized, then scaled to zoomDist
        const dx = ox, dy = oy + elevY, dz = oz;
        const dLen = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
        const camPos = [
          nx + (dx / dLen) * zoomDist,
          ny + (dy / dLen) * zoomDist,
          nz + (dz / dLen) * zoomDist,
        ];

        useStore.setState({
          flyTarget: { position: [pos[0], pos[1], pos[2]], cameraPos: camPos, duration: style.flyMs / 1000 },
        });
      }

      if (supernovaPhase === 'burst') {
        // The burst ring, fired on the burst frame itself. It used to arrive as
        // a side effect of whichever selectDisease happened to run, which in
        // story mode is the one at the END of the burst, 250 ms late, long
        // after the tremble it is supposed to answer. Firing it here makes the
        // ring simultaneous with the burst in every path, story or not.
        // A candidate reveal fires the ring it names, or none.
        if (style.ripple) fireRipple(idx, undefined, true);
        // Select the disease now (opens sidebar during linkwave)
        // Skip during story mode — story shortcut handles selection in burst end
        if (!s.storyActive) s.selectDisease(idx);
        batchTimerRef.current = 0;
        batchIdxRef.current = 0;
        // Reveal motif (DIRECTION section 5, moment 5): the rising fifth,
        // nudged down a minor third when this disease sits in the
        // overlooked decile (igniteWeights' ember set).
        if (!emberRef.current) emberRef.current = igniteWeights(diseases).ember;
        if (typeof window !== 'undefined') {
          window.__mgAudio?.play?.('reveal', { overlooked: emberRef.current[idx] === 1 });
        }
      }

      if (supernovaPhase === 'linkwave') {
        batchTimerRef.current = 0;
        batchIdxRef.current = 0;
      }

      if (supernovaPhase === 'settle') {
        // Ensure disease is selected if not already
        if (!s.selectedNode || s.selectedNode.index !== idx) {
          s.selectDisease(idx, { keepStory: true });
        }
      }
    }

    phaseStartRef.current += dt;
    const elapsed = phaseStartRef.current;

    // One clock for a candidate reveal: the time since the flight began.
    const since = supernovaPhase === 'prefocus' ? elapsed
      : supernovaPhase === 'charge' ? PREFOCUS_MS + elapsed
        : supernovaPhase === 'burst' ? PREFOCUS_MS + style.chargeMs + elapsed
          : PREFOCUS_MS + style.chargeMs + style.burstMs;

    // The candidate's sphere, glided to its resting place and held there
    // until the name is up.
    const pin = pinRef.current;
    if (pin && basePosRef.current && (supernovaPhase === 'prefocus' || supernovaPhase === 'charge' || supernovaPhase === 'burst')) {
      const k = pinAt(since);
      const base = basePosRef.current;
      curPos[idx][0] = pin[0] + (base[0] - pin[0]) * k;
      curPos[idx][1] = pin[1] + (base[1] - pin[1]) * k;
      curPos[idx][2] = pin[2] + (base[2] - pin[2]) * k;
    }

    // A candidate reveal's channels for this frame.
    if (fxRef.current) {
      const rv = sceneRefs.reveal;
      revealAt(styleRef.current, since, _at);
      rv.dark = _at.dark; rv.p = _at.p; rv.scale = _at.scale;
      rv.presence = _at.presence; rv.ring = _at.ring; rv.sweep = _at.sweep;
      rv.gather = _at.gather; rv.gatherDim = _at.gatherDim;
      if (rv.comet.on) {
        const fo = followRef.current;
        const orbit = sceneRefs.controls && sceneRefs.controls.target;
        if (_at.comet < 0) {
          rv.comet.on = false;
        } else if (fo && orbit) {
          const cam = state.camera;
          const e = cam.matrixWorld.elements;   // columns: right, up, back
          const lx = orbit.x, ly = orbit.y, lz = orbit.z;
          const ax = fo.b[0] - fo.a[0], ay = fo.b[1] - fo.a[1], az = fo.b[2] - fo.a[2];
          const span2 = ax * ax + ay * ay + az * az || 1;
          // How far the camera's aim has come, read from where it is.
          const flown = Math.min(1, Math.max(0, ((lx - fo.a[0]) * ax + (ly - fo.a[1]) * ay + (lz - fo.a[2]) * az) / span2));
          const viewHalf = Math.hypot(cam.position.x - lx, cam.position.y - ly, cam.position.z - lz)
            * Math.tan(((cam.fov || 60) * Math.PI) / 360);
          // The way to the next disease, across the view.
          let dx = fo.b[0] - lx, dy = fo.b[1] - ly, dz = fo.b[2] - lz;
          const along = dx * e[8] + dy * e[9] + dz * e[10];
          dx -= e[8] * along; dy -= e[9] * along; dz -= e[10] * along;
          const dl = Math.hypot(dx, dy, dz);
          if (dl > 0.02 * viewHalf) { fo.dir[0] = dx / dl; fo.dir[1] = dy / dl; fo.dir[2] = dz / dl; }
          const lead = followLead(_at.comet - flown) * viewHalf;
          const leave = followLeave(since);
          const tail = followTail(flightSpeed(styleRef.current, since)) * viewHalf;
          const a = rv.comet.a, b = rv.comet.b, c = rv.comet.c;
          b[0] = lx + fo.dir[0] * lead + fo.off[0] * leave;
          b[1] = ly + fo.dir[1] * lead + fo.off[1] * leave;
          b[2] = lz + fo.dir[2] * lead + fo.off[2] * leave;
          a[0] = b[0] - fo.dir[0] * tail; a[1] = b[1] - fo.dir[1] * tail; a[2] = b[2] - fo.dir[2] * tail;
          c[0] = (a[0] + b[0]) / 2; c[1] = (a[1] + b[1]) / 2; c[2] = (a[2] + b[2]) / 2;
          // The head at the end of that short line, the tail along all of it.
          rv.comet.p = 1; rv.comet.tail = 1; rv.comet.alpha = _at.cometAlpha;
        } else {
          rv.comet.p = _at.comet; rv.comet.alpha = _at.cometAlpha;
        }
      }
      // Heartbeat: the first beat's ring, at its peak.
      if (style.beats && !ringRef.current && since >= heartbeatRingMs()) {
        ringRef.current = true;
        fireRipple(idx, undefined, true);
      }
    }

    // ── PREFOCUS ──
    if (supernovaPhase === 'prefocus') {
      if (elapsed >= PREFOCUS_MS) {
        useStore.setState({ supernovaPhase: 'charge' });
      }
    }

    // ── CHARGE ──
    else if (supernovaPhase === 'charge') {
      const u = Math.min(elapsed / style.chargeMs, 1);
      const uEase = easeOutCubic(u);

      // Tremble: layered sin with amplitude scaled to node size
      if (style.tremble && basePosRef.current) {
        const nodeRadius = restingRadius(diseases, idx);
        const amp = nodeRadius * TREMBLE_FRACTION * uEase;
        const freq = 1 + uEase * 2; // frequency increases with charge
        const ox = amp * (
          0.6 * Math.sin(t * 23 * freq + 1.1) +
          0.4 * Math.sin(t * 37 * freq + 2.7)
        );
        const oy = amp * 0.5 * Math.sin(t * 19 * freq + 0.5);
        const oz = amp * (
          0.5 * Math.sin(t * 29 * freq + 3.3) +
          0.3 * Math.sin(t * 41 * freq + 1.9)
        );
        curPos[idx][0] = basePosRef.current[0] + ox;
        curPos[idx][1] = basePosRef.current[1] + oy;
        curPos[idx][2] = basePosRef.current[2] + oz;
      }

      if (elapsed >= style.chargeMs) {
        // Snap back to base before burst
        if (style.tremble && basePosRef.current) {
          curPos[idx][0] = basePosRef.current[0];
          curPos[idx][1] = basePosRef.current[1];
          curPos[idx][2] = basePosRef.current[2];
        }
        useStore.setState({ supernovaPhase: 'burst' });
      }
    }

    // ── BURST ──
    else if (supernovaPhase === 'burst') {
      if (elapsed >= style.burstMs) {
        lastIdxRef.current = idx;
        // During story mode, skip linkwave/settle — go straight to complete
        if (s.storyActive) {
          // The story's own selection of its subject: it keeps the story.
          s.selectDisease(idx, { keepStory: true });
          useStore.setState({
            supernovaPhase: 'complete',
            supernovaCaption: '',
          });
          setTimeout(() => {
            const cur = useStore.getState();
            if (cur.supernovaPhase !== 'complete') return;
            useStore.setState({
              supernovaPhase: 'idle',
              supernovaNeighborBatches: [],
              supernovaRevealedLinks: [],
            });
          }, 50);
        } else {
          useStore.setState({ supernovaPhase: 'linkwave' });
        }
      }
    }

    // ── LINKWAVE ──
    else if (supernovaPhase === 'linkwave') {
      const BATCH_STAGGER = 120; // ms between batch reveals

      batchTimerRef.current += dt;
      const batches = supernovaNeighborBatches;

      // Reveal batches progressively
      while (
        batchIdxRef.current < batches.length &&
        batchTimerRef.current >= batchIdxRef.current * BATCH_STAGGER
      ) {
        const newRevealed = [
          ...supernovaRevealedLinks,
          ...batches[batchIdxRef.current],
        ];
        useStore.setState({ supernovaRevealedLinks: newRevealed });
        batchIdxRef.current++;
      }

      if (elapsed >= LINKWAVE_MS) {
        // Reveal all remaining
        const allNeighbors = batches.flat();
        useStore.setState({ supernovaRevealedLinks: allNeighbors });
        useStore.setState({ supernovaPhase: 'settle' });
      }
    }

    // ── SETTLE ──
    else if (supernovaPhase === 'settle') {
      if (elapsed >= SETTLE_MS) {
        useStore.setState({
          supernovaPhase: 'complete',
          supernovaCaption: '',
        });
        // After a tick, clean up to idle
        setTimeout(() => {
          const cur = useStore.getState();
          // Guard: don't clobber a newly-started supernova (race with story advance click)
          if (cur.supernovaPhase !== 'complete') return;
          // During story: keep supernovaTargetIdx so dust persists until story advances
          if (cur.storyActive) {
            useStore.setState({
              supernovaPhase: 'idle',
              supernovaNeighborBatches: [],
              supernovaRevealedLinks: [],
            });
          } else {
            useStore.setState({
              supernovaPhase: 'idle',
              supernovaTargetIdx: -1,
              supernovaNeighborBatches: [],
              supernovaRevealedLinks: [],
            });
          }
        }, 50);
      }
    }
  });

  return null;
}
