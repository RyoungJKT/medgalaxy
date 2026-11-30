import React, { useRef, useMemo, useEffect } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import useStore from '../store';
import { nR, nRM } from '../utils/helpers';
import { CC, CATS } from '../utils/constants';
import { sceneRefs } from '../sceneRefs';
import { TIER } from '../utils/tiers';
import { useAttentionColors } from './AttentionMap';
import { igniteWeights } from '../utils/igniteWeights';
import { lagFactor, springStepInto, DUR, AMBIENT } from '../utils/motion';
import { liveWave, waveEase, waveShares } from '../utils/cineMap';
import { waveHandoffStep, waveHandoffEase } from '../utils/edgeStory2';
import { ASM, fogRangeAt } from '../utils/assembly';
import { STAGE } from '../utils/stage';
import { bakeCraterMap } from '../utils/craterMap';
import { raySpheres } from '../utils/raySpheres';
import { FLAGS } from '../utils/urlFlags';
import { GROUP, ringGroup, ringVisibility, pickRadius } from '../utils/lookState';
import { ringGateTarget, gateStep, storyPlaying } from '../utils/storyRings';
import { createNodeFrame, writeNode, writeNodeColor, packStory, clearStory } from '../utils/nodeFrame';
import { hazeRange, fieldRadiusOf } from '../utils/haze';
import plasmaVert from '../shaders/plasma.vert.glsl?raw';
import plasmaFrag from '../shaders/plasma.frag.glsl?raw';
import pulseVert from '../shaders/pulse.vert.glsl?raw';
import pulseFrag from '../shaders/pulse.frag.glsl?raw';
import { pickBlocked, pressWasDrag } from '../utils/pickGate';
import { useMinute } from '../minuteStore';

const _m4 = new THREE.Matrix4();
const _v3 = new THREE.Vector3();
const _q4 = new THREE.Quaternion();
const _s3 = new THREE.Vector3();
// Scratch pair for the hover spring's per-node, per-frame step (150+ nodes x
// 60fps) — springStepInto writes into this instead of allocating a [x, v]
// tuple every iteration of the instancing loop.
const _spring = [0, 0];
// Scratch [near, far] for the beat-0 fog range.
const _fog = [0, 0];
// Scratch [near, far] for this frame's rest haze range (src/utils/haze.js).
const _haze = [0, 0];
// Where the light and the haze are measured from: the galaxy's centre.
const CENTRE = new THREE.Vector3(0, 0, 0);
// The presence fade of the whole field (row 1 `show` of the node frame):
// seconds from 1 to 0 or back while the fly-in or the Time Machine owns it.
const FIELD_FADE_S = 0.4;
// The story's flash (one death) may swell its sphere by up to this fraction,
// so a small, far, drained sphere still shows it (ember red stays the deaths
// colour; the swell only gives it pixels).
const FLASH_SWELL = 0.12;
// Scratch for the sphere pick (pickSpheres below).
const _pickInv = new THREE.Matrix4();
const _pickRay = new THREE.Ray();
const _pickO = [0, 0, 0];
const _pickD = [0, 0, 0];

// The hover and click pick: one analytic sphere per instance instead of the
// stock InstancedMesh raycast, which tests the ray against every triangle of
// every instance. Each sphere is read straight from the instance matrix the
// mesh is drawn with (translation = centre, length of the first column = the
// radius the frame loop composed, breathe and hover spring included), so the
// pickable sphere is the visible sphere. A disease drawn as a ring with no
// sphere is pickable across its ring's disc while the ring shader draws it
// (lookState.pickRadius, with this frame's ring visibility times presence
// and the highlight dim from the node frame). A ray that starts inside a sphere skips that sphere,
// exactly as the old FrontSide triangle test did (it only ever met the back
// faces from in there). Called with `this` = the mesh.
function pickSpheres(raycaster, intersects, centers, radii, groups, ringR) {
  const n = Math.min(this.count, radii.length);
  const m = this.instanceMatrix.array;
  const frame = sceneRefs.nodeFrame;
  const fd = frame && frame.count === n ? frame.data : null;
  for (let i = 0; i < n; i++) {
    const o = i * 16;
    centers[i * 3] = m[o + 12];
    centers[i * 3 + 1] = m[o + 13];
    centers[i * 3 + 2] = m[o + 14];
    const drawn = Math.sqrt(m[o] * m[o] + m[o + 1] * m[o + 1] + m[o + 2] * m[o + 2]);
    const vis = fd ? fd[(n + i) * 4 + 1] * fd[(n + i) * 4 + 2] : 0;
    const dim = fd ? fd[(n + i) * 4 + 3] : 1;
    radii[i] = pickRadius(drawn, ringR[i], vis, groups[i], dim);
  }
  // Into the mesh's own space, where the instance matrices live.
  _pickInv.copy(this.matrixWorld).invert();
  _pickRay.copy(raycaster.ray).applyMatrix4(_pickInv);
  _pickO[0] = _pickRay.origin.x; _pickO[1] = _pickRay.origin.y; _pickO[2] = _pickRay.origin.z;
  _pickD[0] = _pickRay.direction.x; _pickD[1] = _pickRay.direction.y; _pickD[2] = _pickRay.direction.z;
  const hits = raySpheres(_pickO, _pickD, centers, radii, n);
  for (let k = 0; k < hits.length; k++) {
    const h = hits[k];
    if (h.distance === 0) continue;
    const point = new THREE.Vector3()
      .copy(_pickRay.direction).multiplyScalar(h.distance).add(_pickRay.origin)
      .applyMatrix4(this.matrixWorld);
    const distance = raycaster.ray.origin.distanceTo(point);
    if (distance < raycaster.near || distance > raycaster.far) continue;
    intersects.push({ distance, point, object: this, instanceId: h.index });
  }
}

// Category index lookup for aCatId attribute
const CAT_INDEX = {};
CATS.forEach((c, i) => { CAT_INDEX[c] = i; });

// Hover (DIRECTION section 4): "Node scales 1.00 to 1.06 in 120ms" — the
// world family's critically damped spring, at the sanctioned `tick` constant.
const HOVER_TC = DUR.tick / 1000;
const HOVER_SCALE = 1.06;

// ── Carry-over A (direction 9/10 item 5, deferred from Task 11): mass-weighted
// morph stagger. "Per-node duration scales with sqrt of target radius so
// massive nodes move slowly" (DIRECTION section 2 beat 2 / section 6 item 5).
// Exported so the endpoint guarantee — morphT 0 lands on exactly nR(papers)
// and morphT 1 on exactly nRM(mortality), for every node, regardless of lag —
// is a plain unit test rather than a pixel comparison.
//
// Fix (review, direction-reversal pop): a node's lag factor is now
// DIRECTION-INDEPENDENT — computed once from whichever of its two radii
// (papers or mortality) is larger, i.e. the bigger of the two trips it could
// ever be asked to make. The old version recomputed a whole second lag table
// from the *new* target the instant the morph direction reversed, which
// silently swapped a node's eased radius mid-frame (a quick "Mortality then
// Papers" double click could jump one node's radius by double digits in a
// single frame). One static table per disease list, no reversal swap, same
// endpoint invariant (staggeredEase(0)=0, staggeredEase(1)=1 for every L).
export function computeLagFactors(diseases) {
  const n = diseases.length;
  const L = new Float32Array(n);
  const rTarget = new Float32Array(n);
  let rMax = 0;
  for (let i = 0; i < n; i++) {
    rTarget[i] = Math.max(nR(diseases[i].papers), nRM(diseases[i].mortality));
    if (rTarget[i] > rMax) rMax = rTarget[i];
  }
  for (let i = 0; i < n; i++) L[i] = lagFactor(rTarget[i], rMax);
  return L;
}

// This node's radius at a given global morph progress `morphT` (0 = papers,
// 1 = mortality) and its own lag factor `L` from computeLagFactors. With
// `wave` (0..1, "Fly to the edge v2"'s deaths wave, -1 none, the default)
// and the sphere's `share` of the rim's distance, its progress is the wave's
// instead (cineMap.waveEase): the one rule the frame loop below uses too.
// A sphere's papers to deaths progress as the frame loop draws it: the wave's
// or the lagged morph's (waveEase), and after a claim that ended a wave, the
// ease held from the last wave frame (`held`) let go of at weight `w`
// (edgeStory2.waveHandoffStep). `w` 0 is waveEase exactly.
export function sphereEase(morphT, L, wave, share, held, w) {
  return waveHandoffEase(waveEase(morphT, L, wave, share), held, w);
}

export function morphRadiusAt(disease, morphT, L, wave = -1, share = 0) {
  const ease = waveEase(morphT, L, wave, share);
  return nR(disease.papers) * (1 - ease) + nRM(disease.mortality) * ease;
}

// Where the papers/deaths morph is heading: the film's override, else the
// running story step's sizing, else the size toggle.
function morphTargetOf(fx, store) {
  if (fx.morphOverride != null) return fx.morphOverride;
  const v = store.storyView;
  if (v === 'deaths') return 1;
  if (v === 'papers') return 0;
  return store.sizeMode === 'mortality' ? 1 : 0;
}

export default function DiseaseNodes() {
  const meshRef = useRef();
  const diseases = useStore(s => s.diseases);
  const catPos = useStore(s => s.catPos);
  const shaderMode = useStore(s => s.shaderMode);
  const count = diseases.length;
  const mobDevice = TIER === 'LOW';

  // Wire up attention-map recoloring (neglectMode toggle)
  useAttentionColors(meshRef);

  // Pre-compute intro reveal data: hero index, constellation set, distance-from-hero
  const introData = useMemo(() => {
    // Find hero (most papers = rank 0, positioned at origin)
    let heroIdx = 0;
    let maxPapers = 0;
    for (let i = 0; i < count; i++) {
      if (diseases[i].papers > maxPapers) { maxPapers = diseases[i].papers; heroIdx = i; }
    }
    const heroCategory = diseases[heroIdx].category;
    const catPos = useStore.getState().catPos;

    // Constellation: same category as hero + spatially nearest
    const constellation = new Set([heroIdx]);
    const heroPos = catPos[heroIdx];

    // Compute distances from hero for all nodes
    const distances = new Float32Array(count);
    let maxDist = 0;
    for (let i = 0; i < count; i++) {
      const dx = catPos[i][0] - heroPos[0];
      const dy = catPos[i][1] - heroPos[1];
      const dz = catPos[i][2] - heroPos[2];
      distances[i] = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (distances[i] > maxDist) maxDist = distances[i];
    }
    // Normalize distances to 0–1
    const normDist = new Float32Array(count);
    for (let i = 0; i < count; i++) normDist[i] = maxDist > 0 ? distances[i] / maxDist : 0;

    // Add same-category nodes as constellation (up to 12)
    const sameCat = [];
    for (let i = 0; i < count; i++) {
      if (i !== heroIdx && diseases[i].category === heroCategory) {
        sameCat.push({ i, dist: distances[i] });
      }
    }
    sameCat.sort((a, b) => a.dist - b.dist);
    for (let j = 0; j < Math.min(11, sameCat.length); j++) {
      constellation.add(sameCat[j].i);
    }

    return { heroIdx, constellation, normDist };
  }, [count, diseases]);

  // Intro scale tracking
  const introScalesRef = useRef(null);
  const introDoneRef = useRef(false);
  // Beat 0 fly-in: the frame the flight stops owning the field, every channel
  // it wrote has to be handed back exactly once (attribute to 1.0, colors to
  // the category palette) rather than every frame for the rest of the session.
  const asmWasActive = useRef(false);
  const baseColRef = useRef(null);
  // Size-morph engine: smoothed sizeMode toggle + per-node hover breathe
  const morphRef = useRef(0);
  const hoverScaleRef = useRef(new Float32Array(count).fill(1));
  const hoverVelRef = useRef(new Float32Array(count));
  // Carry-over A: per-node lag factors — direction-independent (see
  // computeLagFactors above), so this only needs to change when the disease
  // list itself changes, never mid-transition.
  const lag = useMemo(() => computeLagFactors(diseases), [diseases]);
  // Each sphere's resting distance from the centre over the rim's: where the
  // v2 deaths wave reaches it (cineMap.waveShares).
  const shares = useMemo(() => waveShares(catPos), [catPos]);
  // The wave's hand-off after a claim (edgeStory2.waveHandoffStep): the
  // eases drawn on the last wave frame, and the weight they still have.
  const handoff = useMemo(() => ({ live: false, k: 0, w: 0, hold: new Float64Array(diseases.length) }), [diseases]);
  // prefers-reduced-motion, read once on mount: the micro-breathe is ambient
  // motion with no informational content, which is exactly what that preference
  // asks to be spared.
  const reducedMotion = useMemo(
    () => typeof window !== 'undefined' && !!window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    [],
  );

  // ── The one true "how big is node i" (round 10) ──────────────────────────
  // The instancing pass below is the only place that knows a node's live
  // radius: it owns the smoothed morph position AND the lag table, and it
  // defers to the Time Machine when that owns radius instead. Everything else
  // that needs a node's size (the supernova's camera framing, its tremble
  // amplitude, the burst ring's start radius) used to re-derive it as
  // `nR(papers)`, which is only correct while the size toggle sits on Papers.
  // In Mortality mode that estimate is wrong by up to 13x (cystic-fibrosis
  // reads 11.19 by papers against a live 0.82), which is how the burst ring
  // ended up detached from small nodes and born *inside* big ones.
  //
  // Two answers, because there are two honest questions:
  //   resting=false: what the sphere measures THIS FRAME, transient owners and
  //     all. What the burst ring wants: it has to be born on the surface that
  //     is actually on screen, whether that is the papers sphere, a half-done
  //     morph, or the Time Machine's sphere for that year.
  //   resting=true : the radius this node RETURNS to once every transient
  //     owner lets go: the papers/mortality morph's endpoint, full stop. What
  //     anything sizing a lasting decision wants. The supernova picks its
  //     camera distance once, at prefocus, and then holds it for 2.2 s, so it
  //     must not be picked off a value that is still moving. Both movers are
  //     real and both were measured: mid-morph, Heart Disease reads 12.28
  //     against a resting 54.74; and because a supernova triggered during the
  //     Time Machine tears it down on the way in (triggerSupernova calls
  //     stopTimeMachine), a prefocus that read the tour's year-radius framed
  //     the reveal's own hero node four times too close.
  useEffect(() => {
    sceneRefs.nodeRadius = (i, resting) => {
      if (i == null || i < 0 || i >= diseases.length) return 0;
      const L = lag ? lag[i] : 1;
      if (resting) {
        const st = useStore.getState();
        const v = st.storyView;
        const target = v === 'deaths' ? 1 : v === 'papers' ? 0 : (st.sizeMode === 'mortality' ? 1 : 0);
        return morphRadiusAt(diseases[i], target, L);
      }
      const tm = sceneRefs.tm;
      if (tm && tm.active && tm.radiusAt) return tm.radiusAt(i);
      const wave = shares.length === diseases.length ? liveWave(sceneRefs.cine) : -1;
      if (wave < 0 && handoff.w > 0) {
        const e = sphereEase(morphRef.current, L, -1, 0, handoff.hold[i], handoff.w);
        return nR(diseases[i].papers) * (1 - e) + nRM(diseases[i].mortality) * e;
      }
      return morphRadiusAt(diseases[i], morphRef.current, L, wave, wave >= 0 ? shares[i] : 0);
    };
    return () => { sceneRefs.nodeRadius = null; };
  }, [diseases, lag, shares, handoff]);

  // ADDENDUM 1 section 4 item 4: the resting galaxy micro-breathe rides the
  // same aPhase the shaders do, so the geometry's own attribute is built here
  // and kept, rather than generated inside the memo and thrown away. `bFreq` is
  // that phase mapped once onto 0.10-0.16 Hz — a per-node frequency, so the
  // field never pulses as one mass, precomputed because the frame loop may not
  // do division 153 times for an ambient channel that costs "literally zero".
  const breathe = useMemo(() => {
    const phases = new Float32Array(count);
    const freq = new Float32Array(count);
    const [lo, hi] = AMBIENT.node.hz;
    for (let i = 0; i < count; i++) {
      phases[i] = Math.random() * Math.PI * 2;
      freq[i] = 2 * Math.PI * (lo + (hi - lo) * (phases[i] / (2 * Math.PI)));
    }
    return { phases, freq };
  }, [count]);

  // Per disease, fixed for the list: the ring group (src/utils/lookState.js)
  // and the two radii the morph blends, so the frame loop evaluates the morph
  // with one staggeredEase per sphere and keeps the eased value it needs.
  const look = useMemo(() => {
    const groups = new Uint8Array(count);
    // Float64, so the blend below is bit-identical to morphRadiusAt's.
    const rPap = new Float64Array(count);
    const rMort = new Float64Array(count);
    for (let i = 0; i < count; i++) {
      groups[i] = ringGroup(diseases[i]);
      rPap[i] = nR(diseases[i].papers);
      rMort[i] = nRM(diseases[i].mortality);
    }
    return { groups, rPap, rMort };
  }, [count, diseases]);

  // The per-disease state the ring and particle layers read (src/utils/
  // nodeFrame.js), published as sceneRefs.nodeFrame and written every frame
  // below, on every tier.
  const nodeFrame = useMemo(() => createNodeFrame(count), [count]);
  useEffect(() => {
    sceneRefs.nodeFrame = nodeFrame;
    return () => {
      if (sceneRefs.nodeFrame === nodeFrame) sceneRefs.nodeFrame = null;
      nodeFrame.texture.dispose();
    };
  }, [nodeFrame]);
  const fieldFadeRef = useRef(1);
  // Each disease's ring gate (utils/storyRings.js): 1, except while a story
  // plays (a short one, "One minute" or "To the edge"), when no ring is
  // drawn.
  const ringGateRef = useRef(null);
  // The story's arrays, sized to this list so `on: true` plus values is all a
  // driver (the engine, a harness) needs.
  useEffect(() => {
    const st = sceneRefs.story;
    for (const k of ['flash', 'spark', 'lit']) {
      if (!(st[k] instanceof Float32Array) || st[k].length !== count) st[k] = new Float32Array(count);
    }
  }, [count]);
  const storyWasOn = useRef(false);

  const geo = useMemo(() => {
    const g = new THREE.SphereGeometry(1, mobDevice ? 16 : 32, mobDevice ? 16 : 32);
    const phases = breathe.phases;
    const catIds = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      catIds[i] = CAT_INDEX[diseases[i].category] || 0;
    }
    const { ignite, ember } = igniteWeights(diseases);
    g.setAttribute('aPhase', new THREE.InstancedBufferAttribute(phases, 1));
    g.setAttribute('aCatId', new THREE.InstancedBufferAttribute(catIds, 1));
    g.setAttribute('aIgnite', new THREE.InstancedBufferAttribute(ignite, 1));
    g.setAttribute('aEmber', new THREE.InstancedBufferAttribute(ember, 1));
    // ADDENDUM 1 section 3: the fly-in's brightness channel, 0.35 at launch to
    // 1.00 at landing plus the 180 ms landing pip. HIGH and MEDIUM ride this
    // shader attribute; LOW has no custom shaders and rides instanceColor
    // instead (see the frame loop). Exactly 1.0 outside beat 0, so the shaders
    // multiply by one for the whole rest of the session.
    const flight = new Float32Array(count).fill(1);
    const fa = new THREE.InstancedBufferAttribute(flight, 1);
    fa.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('aFlight', fa);
    // The deaths morph progress of each disease whose figure is not a global
    // estimate (0 for every other disease), for the shaders' dim on those
    // spheres. Written by the frame loop, uploaded only when a value changes.
    const da = new THREE.InstancedBufferAttribute(new Float32Array(count), 1);
    da.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('aDim', da);
    // The self-playing story's (flash, lit) per sphere (sceneRefs.story),
    // uploaded every frame while the story is on and once more, as zeros,
    // when it stops; never otherwise. The phone tier's material does not read
    // it (HighlightSystem paints the same rules onto instance colours).
    const sa = new THREE.InstancedBufferAttribute(new Float32Array(count * 2), 2);
    sa.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('aStory', sa);
    return g;
  }, [count, mobDevice, diseases, breathe]);

  const fogUniforms = useMemo(() => ({
    fogColor: { value: new THREE.Color(STAGE.base) },
    fogNear: { value: 400.0 },
    fogFar: { value: 2000.0 },
  }), []);

  // The light from the galaxy's centre: where it sits and whether it is on.
  // It is off by default (the owner picked the fixed key light on 2026-11-23)
  // and on only for ?light=1. The plasma shader reads both; the Pulse shader
  // carries them but has no centre light.
  const centreUniforms = () => ({
    uCentre: { value: CENTRE.clone() },
    uCentreLight: { value: FLAGS.light === 1 ? 1.0 : 0.0 },
  });

  // Overture grade uniforms — separate objects per material (each material owns
  // its own, both fed from sceneRefs.fx every frame).
  const gradeUniforms = () => ({
    igniteAmount: { value: 0 },
    desatAmount: { value: 0 },
    emberAmount: { value: 0 },
    heroPulse: { value: 0 },
    litGain: { value: 1 },
  });

  const gl = useThree(s => s.gl);
  const plasmaMat = useMemo(() => {
    if (mobDevice) return null;
    // The crater pattern, baked once on the HIGH tier (src/utils/craterMap.js).
    // null where the context cannot bake: uCrater 0 lights the spheres without
    // craters, the MEDIUM look. uAnimate follows the load level every frame.
    const craterMap = TIER === 'HIGH' ? bakeCraterMap(gl) : null;
    return new THREE.ShaderMaterial({
      uniforms: {
        time: { value: 0 }, usePlasma: { value: TIER === 'HIGH' ? 1.0 : 0.0 }, ...fogUniforms, ...gradeUniforms(), ...centreUniforms(),
        uCraterMap: { value: craterMap }, uCrater: { value: craterMap ? 1.0 : 0.0 }, uAnimate: { value: 1.0 },
        // A story reveal's light on one sphere (sceneRefs.reveal).
        uRevealNode: { value: -1 }, uRevealP: { value: 0 }, uRevealDark: { value: 0 },
      },
      vertexShader: plasmaVert,
      fragmentShader: plasmaFrag,
      transparent: true,
    });
  }, [mobDevice, fogUniforms, gl]);

  const pulseMat = useMemo(() => {
    if (mobDevice) return null;
    return new THREE.ShaderMaterial({
      uniforms: { time: { value: 0 }, ...fogUniforms, ...gradeUniforms(), ...centreUniforms() },
      vertexShader: pulseVert,
      fragmentShader: pulseFrag,
      transparent: true,
    });
  }, [mobDevice, fogUniforms]);

  const fallbackMat = useMemo(() => {
    if (!mobDevice) return null;
    return new THREE.MeshPhongMaterial({ transparent: true, opacity: 1.0, shininess: 90, specular: new THREE.Color(0x444444) });
  }, [mobDevice]);

  const mat = mobDevice ? fallbackMat : (shaderMode === 'pulse' ? pulseMat : plasmaMat);

  // Initialize instance matrices and colors
  useEffect(() => {
    if (!meshRef.current) return;
    const mesh = meshRef.current;
    const catPos = useStore.getState().catPos;

    // Reset intro scales on remount (shader toggle)
    introScalesRef.current = new Float32Array(count);
    introDoneRef.current = useStore.getState().introPhase >= 5;
    if (introDoneRef.current) {
      introScalesRef.current.fill(1);
    }
    sceneRefs.introScales = introScalesRef.current;

    // First-frame integrity (ADDENDUM 1 section 3): if beat 0 is still ahead of
    // us, the very first matrices written are the spawns at 0.55 radius, not
    // the seats at full radius. The flight driver overwrites these on its first
    // frame with the same values; this is what makes the promise hold even on a
    // frame the driver has not run yet.
    const asm = sceneRefs.assembly;
    const pre = !introDoneRef.current && asm && asm.plan;

    _q4.set(0, 0, 0, 1);
    for (let i = 0; i < count; i++) {
      const r = nR(diseases[i].papers);
      let is = introScalesRef.current[i];
      if (pre) {
        _v3.set(asm.plan.spawn[i * 3], asm.plan.spawn[i * 3 + 1], asm.plan.spawn[i * 3 + 2]);
        is = ASM.rStart;
        introScalesRef.current[i] = ASM.rStart;
      } else {
        _v3.set(catPos[i][0], catPos[i][1], catPos[i][2]);
      }
      _s3.set(r * is, r * is, r * is);
      _m4.compose(_v3, _q4, _s3);
      mesh.setMatrixAt(i, _m4);
      mesh.setColorAt(i, new THREE.Color(CC[diseases[i].category]));
    }
    mesh.instanceMatrix.needsUpdate = true;
    mesh.instanceColor.needsUpdate = true;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    // LOW's brightness channel writes into instanceColor, so it needs the
    // untouched category colors to scale (and to restore exactly on landing).
    baseColRef.current = Float32Array.from(mesh.instanceColor.array);
    sceneRefs.instancedMesh = mesh;
  }, [count, diseases, shaderMode]);

  // Every frame: rebuild matrices from curPos + update shader time
  useFrame((state, delta) => {
    if (!meshRef.current) return;
    const mesh = meshRef.current;
    const store = useStore.getState();
    const curPos = store.curPos;
    const dt = delta > 0.05 ? 0.05 : delta; // clamp so a stalled tab doesn't fling the hover spring

    if (mat.uniforms) {
      mat.uniforms.time.value = state.clock.getElapsedTime();
      const fx = sceneRefs.fx;
      mat.uniforms.igniteAmount.value = fx.ignite;
      mat.uniforms.desatAmount.value = fx.desat;
      mat.uniforms.emberAmount.value = fx.ember;
      // The hold's soft pulse on the ignited hero. Defaulted rather than
      // assumed: only the film writes this channel, and a session that never
      // plays it must read 0, not undefined.
      mat.uniforms.heroPulse.value = fx.pulse ?? 0;
      // The story's ignition gain, 1 whenever the story is off.
      const st = sceneRefs.story;
      mat.uniforms.litGain.value = st.on && st.litGain > 1 ? st.litGain : 1;
      // The fog is the stage: far nodes dissolve into the ground color, not
      // into black (Task 2, 2026-09-10 plan).
      if (mat.uniforms.fogColor.value.getHex() !== fx.ground) mat.uniforms.fogColor.value.setHex(fx.ground);
      // The animated surface runs only at load level 0 (plasma material only).
      if (mat.uniforms.uAnimate) mat.uniforms.uAnimate.value = sceneRefs.load.level === 0 ? 1 : 0;
      // A story reveal lighting one sphere (plasma material only).
      if (mat.uniforms.uRevealNode) {
        const rv = sceneRefs.reveal;
        const on = rv.idx >= 0;
        mat.uniforms.uRevealNode.value = on ? rv.idx : -1;
        mat.uniforms.uRevealP.value = rv.p;
        mat.uniforms.uRevealDark.value = on ? rv.dark : 0;
      }
    }

    // ── Beat 0 fly-in (ADDENDUM 1 section 3) ──────────────────────────────
    // AssemblyFlight ran a moment ago at priority -1 and left this frame's
    // flight state in sceneRefs.assembly. While it is active it replaces the
    // old staged intro ramp entirely: position, scale multiplier, the comet's
    // quaternion and non-uniform stretch, and the brightness channel. This loop
    // still writes every matrix; the flight only supplies what goes into them.
    const asm = sceneRefs.assembly;
    const asmActive = !!(asm && asm.active);

    // The haze follows the camera: every frame the rest range is placed
    // around the field as seen from where the camera is now (src/utils/
    // haze.js). The fly-in still widens it to reach the spawn shell (see
    // fogRangeAt), starting from this frame's rest range. The applied range is
    // published for the rings and particles. Only the shader tiers carry a fog
    // term; LOW's MeshPhongMaterial has none, so `on` is false there.
    hazeRange(state.camera.position.distanceTo(CENTRE), fieldRadiusOf(curPos), _haze);
    if (asmActive) fogRangeAt(store.rawMax || 600, asm.t, _haze[0], _haze[1], _fog);
    else { _fog[0] = _haze[0]; _fog[1] = _haze[1]; }
    if (mat.uniforms) {
      mat.uniforms.fogNear.value = _fog[0];
      mat.uniforms.fogFar.value = _fog[1];
    }
    const haze = sceneRefs.haze;
    haze.near = _fog[0];
    haze.far = _fog[1];
    haze.on = !!mat.uniforms;

    // Intro scale logic
    if (!asmActive && !introDoneRef.current) {
      const scales = introScalesRef.current;
      if (!scales) return;

      const { introPhase, introProgress } = store;
      const { heroIdx, constellation, normDist } = introData;

      for (let i = 0; i < count; i++) {
        let target = 0;
        if (introPhase >= 5) {
          target = 1;
        } else if (introPhase >= 3) {
          // Galaxy: staggered by distance from hero
          target = introProgress > normDist[i] * 0.4 + 0.5 ? 1 : 0;
        } else if (introPhase >= 2) {
          // Constellation: hero + same-category neighbors
          target = constellation.has(i) ? 1 : 0;
        } else if (introPhase >= 1) {
          // Hero only
          target = i === heroIdx ? 1 : 0;
        }
        // Never regress — once a node has started appearing, keep it
        if (target < scales[i]) target = scales[i] > 0.01 ? 1 : 0;
        // Lerp toward target
        scales[i] += (target - scales[i]) * 0.08;
        if (scales[i] < 0.001) scales[i] = 0;
        if (scales[i] > 0.999) scales[i] = 1;
      }

      if (introPhase >= 5) {
        // Check if all scales reached 1
        let allDone = true;
        for (let i = 0; i < count; i++) {
          if (scales[i] < 0.999) { allDone = false; break; }
        }
        if (allDone) {
          scales.fill(1);
          introDoneRef.current = true;
        }
      }
    }

    const scales = introScalesRef.current;
    const fx = sceneRefs.fx;
    const tm = sceneRefs.tm;
    // smooth sizeMode toggle: drift stored morph toward target (a story step's
    // own sizing outranks the toggle while it runs)
    const morphTarget = morphTargetOf(fx, store);
    morphRef.current += (morphTarget - morphRef.current) * (fx.morphOverride != null ? 1 : 0.06);
    const morphT = fx.morphOverride ?? morphRef.current;
    // "Fly to the edge v2": while its deaths wave runs, each sphere's progress
    // is the wave's at its distance (cineMap.waveEase); -1 otherwise, and then
    // waveEase is staggeredEase exactly.
    const wave = shares.length === count ? liveWave(sceneRefs.cine) : -1;
    // A claim that ended the wave: the sizes let go of the wave's picture
    // over a short hand-off instead of jumping (edgeStory2.waveHandoffStep).
    const cineOn = !!(sceneRefs.cine && sceneRefs.cine.on);
    const handW = handoff.hold.length === count ? waveHandoffStep(handoff, wave, cineOn, dt) : 0;
    handoff.w = handW;
    const hold = handoff.hold;

    const hoverIdx = store.hoveredNode ? store.hoveredNode.index : -1;
    const flightAttr = mesh.geometry.getAttribute('aFlight');
    const baseCol = baseColRef.current;

    // ── The resting galaxy micro-breathe (ADDENDUM 1 section 4 item 4) ───────
    // +-0.8 percent of radius at a per-node 0.10-0.16 Hz, off the aPhase the
    // geometry already carries, written into the matrix compose that already
    // runs every frame. It is off wherever scale is carrying a meaning:
    //   - the Time Machine (year deltas must not be muddied by ambient scale,
    //     and that includes the exit blend, which is still year radius),
    //   - beat 2, where every radius on screen is the papers-to-deaths morph,
    //   - beat 0, where the flight owns radius outright,
    //   - the selected node, whose size is being read against a panel,
    // and on LOW, which has no cycles to spare for it.
    const bAmp = mobDevice || reducedMotion ? 0 : AMBIENT.node.amp;
    const bOn = bAmp > 0 && !asmActive && !(tm && (tm.active || tm.exit > 0)) &&
      !(store.overtureActive && store.overtureBeat === 2);
    const bSel = store.selectedNode ? store.selectedNode.index : -1;
    const bT = state.clock.getElapsedTime();
    const bPhase = breathe.phases;
    const bFreq = breathe.freq;

    // The node frame (row 0 centre + drawn radius, row 1 deaths / ring /
    // show / dim, row 2 colour). While the Time Machine owns radius there is
    // no papers-to-deaths progress and no ring; the field's presence, the
    // deaths progress and the rings fade out over FIELD_FADE_S during the
    // fly-in and the Time Machine, and back in.
    const tmOwns = !!(tm && (tm.active || tm.exit > 0));
    const fadeTarget = asmActive || tmOwns ? 0 : 1;
    const fadeStep = dt / FIELD_FADE_S;
    let fieldFade = fieldFadeRef.current;
    if (fieldFade < fadeTarget) fieldFade = Math.min(fadeTarget, fieldFade + fadeStep);
    else if (fieldFade > fadeTarget) fieldFade = Math.max(fadeTarget, fieldFade - fadeStep);
    fieldFadeRef.current = fieldFade;
    const nodeDim = sceneRefs.nodeDim;
    const dimOk = !!(nodeDim && nodeDim.length >= count);
    const { groups, rPap, rMort } = look;
    const dimAttr = mesh.geometry.getAttribute('aDim');
    const dimArr = dimAttr ? dimAttr.array : null;
    let dimChanged = false;
    const nodeOff = sceneRefs.nodeOffset;
    const offOk = !!(nodeOff && nodeOff.length >= count * 3);
    // The story's channels: packed into node frame row 3 and the sphere
    // attribute (one small upload) while on; cleared once when it stops.
    const story = sceneRefs.story;
    const storyAttr = mesh.geometry.getAttribute('aStory');
    const storyPairs = storyAttr ? storyAttr.array : null;
    const storyOn = !!story.on;
    if (storyOn) {
      story.litMax = packStory(nodeFrame, story, storyPairs);
      // The phone tier's material does not read the attribute: no upload.
      if (storyAttr && !mobDevice) storyAttr.needsUpdate = true;
      storyWasOn.current = true;
    } else if (storyWasOn.current) {
      clearStory(nodeFrame, storyPairs);
      if (storyAttr && !mobDevice) storyAttr.needsUpdate = true;
      story.litMax = 0;
      storyWasOn.current = false;
    }
    const swellOn = storyOn && !!storyPairs;
    const revealIdx = sceneRefs.reveal.idx;
    const revealPresence = sceneRefs.reveal.presence;
    // A story draws no ring at all, on a sphere or alone: the rings fade out
    // and come back when it ends.
    if (!ringGateRef.current || ringGateRef.current.length !== count) ringGateRef.current = new Float32Array(count).fill(1);
    const ringGate = ringGateRef.current;
    const inStory = storyPlaying(store.storyActive, storyOn);

    for (let i = 0; i < count; i++) {
      if (asmActive) {
        _v3.set(asm.pos[i * 3], asm.pos[i * 3 + 1], asm.pos[i * 3 + 2]);
        _q4.set(asm.quat[i * 4], asm.quat[i * 4 + 1], asm.quat[i * 4 + 2], asm.quat[i * 4 + 3]);
        if (scales) scales[i] = asm.radius[i];
      } else {
        _v3.set(curPos[i][0], curPos[i][1], curPos[i][2]);
        _q4.set(0, 0, 0, 1);
      }
      // sceneRefs.nodeOffset: a per-sphere shift written by another owner
      // (the Time Machine's 2020 moment), added before the matrix and the node
      // frame so the rings and the motes follow (both read the node frame).
      // The labels follow because NodeLabels.jsx adds the same offset to
      // curPos itself. null costs one test a frame.
      if (offOk) {
        _v3.x += nodeOff[i * 3];
        _v3.y += nodeOff[i * 3 + 1];
        _v3.z += nodeOff[i * 3 + 2];
      }
      // The morph, evaluated here rather than through morphRadiusAt so the
      // eased progress `e` is kept: the same waveEase and the same blend, so
      // `r` is exactly morphRadiusAt(diseases[i], morphT, lag[i], wave, shares[i])
      // (and after a claim in the wave, the hand-off's held ease let go of).
      // (sphereEase's sum, written out: the wave rule, then the hand-off.)
      const e = waveHandoffEase(waveEase(morphT, lag ? lag[i] : 1, wave, shares[i]), hold[i], handW);
      if (wave >= 0) hold[i] = e;
      const rMorph = rPap[i] * (1 - e) + rMort[i] * e;
      const r = tm && tm.active ? tm.radiusAt(i) : rMorph;
      // Deaths progress and ring follow the field fade rather than cutting:
      // fieldFade is 0 through the fly-in and while the Time Machine owns the
      // radius, and ramps over FIELD_FADE_S either side. The ring comes from
      // the morph radius, never the Time Machine's year radius. A dashed ring
      // of a death figure that is not a global estimate is the mark that says
      // so, and is never dropped for a sphere near its papers size.
      const eNode = e * fieldFade;
      const ringVis = ringVisibility(rMorph, rPap[i]);
      const gate = gateStep(ringGate[i], ringGateTarget(inStory), dt);
      ringGate[i] = gate;
      const ring = (groups[i] === GROUP.NOT_GLOBAL ? Math.max(e, ringVis) : ringVis) * fieldFade * gate;
      springStepInto(_spring, hoverScaleRef.current[i], hoverVelRef.current[i], i === hoverIdx ? HOVER_SCALE : 1, dt, HOVER_TC);
      hoverScaleRef.current[i] = _spring[0];
      hoverVelRef.current[i] = _spring[1];
      const is = (asmActive ? asm.radius[i] : (scales ? scales[i] : 1)) * _spring[0];
      let rr = bOn && i !== bSel
        ? r * is * (1 + bAmp * Math.sin(bFreq[i] * bT + bPhase[i]))
        : r * is;
      if (swellOn) rr *= 1 + FLASH_SWELL * storyPairs[i * 2];
      // The comet: local +Y is the travel axis (that is what _q4 was built
      // from), so the stretch goes on Y alone. It is exactly 1.000 by p = 0.92
      // and for every landed node, which makes this a sphere again before any
      // caption exists.
      if (asmActive) _s3.set(rr, rr * asm.stretch[i], rr);
      else _s3.set(rr, rr, rr);
      _m4.compose(_v3, _q4, _s3);
      mesh.setMatrixAt(i, _m4);

      const show = (asmActive ? 0 : (scales ? scales[i] : 1)) * fieldFade;
      // The revealed disease's ring, dots and embers wait with its sphere
      // (they read this `dim`).
      const dimOut = (dimOk ? nodeDim[i] : 1) * (i === revealIdx ? revealPresence : 1);
      writeNode(nodeFrame, i, _v3.x, _v3.y, _v3.z, rr, eNode, ring, show, dimOut);
      if (dimArr) {
        // Compared as stored (float32): the eased value creeps toward 1 for
        // seconds after it already rounds to 1, and must not upload each frame.
        const dv = Math.fround(groups[i] === GROUP.NOT_GLOBAL ? eNode : 0);
        if (dimArr[i] !== dv) { dimArr[i] = dv; dimChanged = true; }
      }

      if (asmActive) {
        const b = asm.bright[i];
        if (mobDevice) {
          // LOW: no custom shaders, so brightness rides instanceColor.
          if (baseCol && mesh.instanceColor) {
            mesh.instanceColor.array[i * 3] = baseCol[i * 3] * b;
            mesh.instanceColor.array[i * 3 + 1] = baseCol[i * 3 + 1] * b;
            mesh.instanceColor.array[i * 3 + 2] = baseCol[i * 3 + 2] * b;
          }
        } else if (flightAttr) {
          flightAttr.array[i] = b;
        }
      }
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (dimChanged) dimAttr.needsUpdate = true;

    // Row 2: this frame's instance colours (linear), then one upload.
    const ic = mesh.instanceColor ? mesh.instanceColor.array : null;
    if (ic) {
      for (let i = 0; i < count; i++) writeNodeColor(nodeFrame, i, ic[i * 3], ic[i * 3 + 1], ic[i * 3 + 2]);
    }
    nodeFrame.texture.needsUpdate = true;

    if (asmActive) {
      if (mobDevice) { if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true; }
      else if (flightAttr) flightAttr.needsUpdate = true;
      asmWasActive.current = true;
    } else if (asmWasActive.current) {
      // Hand back, once: beat 1 opens on the exact palette and the exact
      // brightness the rest of the piece assumes.
      asmWasActive.current = false;
      if (mobDevice) {
        if (baseCol && mesh.instanceColor) {
          mesh.instanceColor.array.set(baseCol);
          mesh.instanceColor.needsUpdate = true;
        }
      } else if (flightAttr) {
        flightAttr.array.fill(1);
        flightAttr.needsUpdate = true;
      }
    }
  });

  // The mesh's own raycast (see pickSpheres): scratch sized to this list.
  const raycast = useMemo(() => {
    const centers = new Float32Array(count * 3);
    const radii = new Float32Array(count);
    const { groups, rPap } = look;
    return function raycast(raycaster, intersects) {
      pickSpheres.call(this, raycaster, intersects, centers, radii, groups, rPap);
    };
  }, [count, look]);

  const onPointerOver = (e) => {
    e.stopPropagation();
    if (useStore.getState().overtureActive) return;
    if (e.instanceId !== undefined) {
      useStore.getState().setHovered(e.instanceId);
      document.body.style.cursor = 'pointer';
    }
  };
  const onPointerOut = () => {
    useStore.getState().setHovered(null);
    document.body.style.cursor = 'default';
  };
  // The kind of press that went down on the spheres (mouse, touch, pen): the
  // click that follows does not say in every browser.
  const pressType = useRef('mouse');
  const onPointerDown = (e) => { pressType.current = e.pointerType || 'mouse'; };
  const onClick = (e) => {
    e.stopPropagation();
    // A press that moved was a drag of the camera, not a pick (pickGate.js).
    if (pressWasDrag(e.delta, pressType.current)) return;
    // The film or a self-playing story owns the camera.
    if (pickBlocked(useStore.getState(), useMinute.getState(), sceneRefs.cine)) return;
    if (e.instanceId !== undefined) {
      useStore.getState().selectDisease(e.instanceId);
    }
  };

  return (
    <instancedMesh
      key={shaderMode}
      ref={meshRef}
      args={[geo, mat, count]}
      raycast={raycast}
      onPointerOver={onPointerOver}
      onPointerOut={onPointerOut}
      onPointerDown={onPointerDown}
      onClick={onClick}
    />
  );
}
