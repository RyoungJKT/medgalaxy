import React, { useRef, useMemo, useEffect } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import useStore from '../store';
import { nR } from '../utils/helpers';
import { CC } from '../utils/constants';
import { CFG } from '../utils/tiers';
import { sceneRefs } from '../sceneRefs';
import { glowOpacity } from '../utils/glowOpacity';
import { ringGroup, hasSphere } from '../utils/lookState';

function makeGlowTexture() {
  const c = document.createElement('canvas');
  c.width = 64; c.height = 64;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,0.3)');
  g.addColorStop(0.3, 'rgba(255,255,255,0.1)');
  g.addColorStop(0.6, 'rgba(255,255,255,0.02)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

// All halos in one instanced draw. Each instance is the camera-facing quad a
// SpriteMaterial with sizeAttenuation draws: centred on its node, `scale`
// world units on a side. The fragment stage is SpriteMaterial's own: colour
// times opacity times the texture, then the same tone mapping and output
// colour space chunks, so the effect chain sees the same values it did when
// every halo was its own sprite.
const vertexShader = /* glsl */`
attribute vec3 iCenter;
attribute float iScale;
attribute vec3 iColor;
attribute float iOpacity;
uniform float uFogNear;
uniform float uFogFar;
uniform float uHaze;
varying vec2 vUv;
varying vec3 vColor;
varying float vOpacity;
void main() {
  vUv = uv;
  vColor = iColor;
  vec4 mvPosition = modelViewMatrix * vec4(iCenter, 1.0);
  // The halo takes the haze its sphere takes: the same range, read at the
  // node's own view depth (src/utils/haze.js, sceneRefs.haze).
  vOpacity = iOpacity * (1.0 - uHaze * smoothstep(uFogNear, uFogFar, -mvPosition.z));
  mvPosition.xy += position.xy * iScale;
  gl_Position = projectionMatrix * mvPosition;
}
`;

const fragmentShader = /* glsl */`
uniform sampler2D map;
varying vec2 vUv;
varying vec3 vColor;
varying float vOpacity;
void main() {
  if (vOpacity <= 0.0) discard;
  vec4 diffuseColor = vec4(vColor, vOpacity) * texture2D(map, vUv);
  vec3 outgoingLight = diffuseColor.rgb;
  #include <opaque_fragment>
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

// One argument object reused for every instance, so the loop allocates nothing.
const _args = { group: 0, suppress: 0, flying: false, bright: 1, boost: 0 };

const BOOST = { charge: 0.8, burst: 1.0, linkwave: 0.5, prefocus: 0.5 };

// How much of a halo the full haze takes away (the sphere itself fades to the
// stage colour; its additive halo fades toward nothing).
const HALO_HAZE = 1.0;

// A halo's width: HALO_K times its sphere's radius by research papers
// (`base`), and in a short story no wider than HALO_K times the radius the
// sphere is drawn with (`drawnR`; under 0: not in a story).
export const HALO_K = 3.5;
const HALO_EASE = 5;
export function haloScale(base, drawnR) {
  if (!(drawnR >= 0)) return base;
  const tight = drawnR * HALO_K;
  return tight < base ? tight : base;
}

export default function GlowSprites() {
  const diseases = useStore(s => s.diseases);
  const count = diseases.length;
  const glowOpacityRef = useRef(0);
  const groupRef = useRef();

  const { glowIndices, slotOf, mesh, ringOnly, baseScale } = useMemo(() => {
    const topN = CFG.glowAll ? count : Math.min(40, count);
    const indices = [...diseases]
      .map((d, i) => ({ i, papers: d.papers }))
      .sort((a, b) => b.papers - a.papers)
      .slice(0, topN)
      .map(x => x.i);
    const slots = new Map(indices.map((idx, k) => [idx, k]));
    // Per slot: 1 for a disease drawn as a ring with no sphere in the
    // Mortality view (no deaths, or no figure at all). Its halo is the papers
    // sphere's halo, so it leaves with the sphere: opacity times 1 - deaths.
    const only = new Uint8Array(indices.length);
    indices.forEach((idx, k) => { only[k] = hasSphere(ringGroup(diseases[idx])) ? 0 : 1; });

    const n = indices.length;
    const geo = new THREE.PlaneGeometry(1, 1);
    const scale = new Float32Array(n);
    const color = new Float32Array(n * 3);
    const col = new THREE.Color();
    indices.forEach((idx, k) => {
      scale[k] = nR(diseases[idx].papers) * HALO_K;
      // THREE.Color converts the hex from sRGB to linear, exactly as the
      // sprite material's `color` prop did.
      col.set(CC[diseases[idx].category]);
      color[k * 3] = col.r; color[k * 3 + 1] = col.g; color[k * 3 + 2] = col.b;
    });
    const center = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3);
    center.setUsage(THREE.DynamicDrawUsage);
    const opacity = new THREE.InstancedBufferAttribute(new Float32Array(n), 1);
    opacity.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('iCenter', center);
    const scaleAttr = new THREE.InstancedBufferAttribute(scale, 1);
    scaleAttr.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('iScale', scaleAttr);
    geo.setAttribute('iColor', new THREE.InstancedBufferAttribute(color, 3));
    geo.setAttribute('iOpacity', opacity);

    const mat = new THREE.ShaderMaterial({
      uniforms: {
        map: { value: makeGlowTexture() },
        uFogNear: { value: 400 },
        uFogFar: { value: 2000 },
        uHaze: { value: 0 },
      },
      vertexShader,
      fragmentShader,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthTest: false,
      depthWrite: false,
    });

    const m = new THREE.InstancedMesh(geo, mat, n);
    // Positions move every frame; a bounding sphere would go stale.
    m.frustumCulled = false;
    m.renderOrder = -2;
    return { glowIndices: indices, slotOf: slots, mesh: m, ringOnly: only, baseScale: Float32Array.from(scale) };
  }, [diseases, count]);

  useEffect(() => () => {
    mesh.geometry.dispose();
    mesh.material.uniforms.map.value.dispose();
    mesh.material.dispose();
  }, [mesh]);

  useFrame((state, delta) => {
    const { curPos, introPhase, supernovaPhase, supernovaTargetIdx, storyActive } = useStore.getState();

    // Intro gating: invisible until phase 4, then fade in
    const targetOpacity = introPhase >= 4 ? 0.35 : 0;
    glowOpacityRef.current += (targetOpacity - glowOpacityRef.current) * 0.08;

    // Overture beat 2: these halos are additive, so the shader's palette
    // suppression cannot reach them; without this they would float as
    // saturated category color over a graphite galaxy. Applied as a multiplier
    // (not a second lerp) so the overture's own curve owns the timing.
    const group = glowOpacityRef.current;
    const suppress = sceneRefs.fx.glowSuppress || 0;
    const visible = group * (1 - suppress) > 0.005;
    if (groupRef.current) groupRef.current.visible = visible;
    if (!visible) return;

    // This frame's haze, as the spheres apply it (none on the phone tier).
    const haze = sceneRefs.haze;
    const hu = mesh.material.uniforms;
    hu.uFogNear.value = haze ? haze.near : 400;
    hu.uFogFar.value = haze ? haze.far : 2000;
    hu.uHaze.value = haze && haze.on ? HALO_HAZE : 0;

    // Beat 0's fly-in (ADDENDUM 1 section 3): the halos wake at phase 4, with
    // the last giants still in the air. A halo parked at an empty seat while
    // its own node is visibly two-thirds of the way there is the one thing the
    // assembly cannot afford, so while the flight owns the field these follow
    // it: position from the bezier, and the node's own 0.35-to-1.00 flight
    // brightness on top of the group fade, so a comet's halo arrives with it.
    const asm = sceneRefs.assembly;
    const flying = !!(asm && asm.active);

    // Supernova: boost the target's halo.
    const supernovaActive = supernovaPhase !== 'idle' && supernovaPhase !== 'complete';
    const boostSlot = supernovaActive && supernovaTargetIdx >= 0 && slotOf.has(supernovaTargetIdx)
      ? slotOf.get(supernovaTargetIdx) : -1;
    // A story reveal that keeps its sphere dark until its light arrives
    // (sceneRefs.reveal) holds the halo back with it.
    const rv = sceneRefs.reveal;
    const revealLit = rv.idx === supernovaTargetIdx ? 1 - rv.dark * (1 - rv.p) : 1;
    const revealSlot = rv.idx >= 0 && slotOf.has(rv.idx) ? slotOf.get(rv.idx) : -1;
    const boostValue = boostSlot >= 0 ? (BOOST[supernovaPhase] || 0) * revealLit : 0;

    _args.group = group; _args.suppress = suppress; _args.flying = flying;
    const geo = mesh.geometry;
    const cArr = geo.attributes.iCenter.array;
    const oArr = geo.attributes.iOpacity.array;
    // A halo is as wide as its sphere is by research papers. In a short
    // story the camera sits a few radii from a sphere drawn by its deaths,
    // and a halo many times wider than that sphere flooded the whole frame
    // with its colour (Cystic Fibrosis: a halo 36 units wide round a sphere
    // under 2). There a halo is no wider than HALO_K times the sphere as it
    // is drawn; it eases between the two sizes.
    const sArr = geo.attributes.iScale.array;
    const inStory = !!storyActive;
    const sEase = 1 - Math.exp(-Math.min(delta, 0.05) * HALO_EASE);
    let scaleDirty = false;
    // Row 1 `deaths` of the node frame: this sphere's papers-to-deaths progress.
    const frame = sceneRefs.nodeFrame;
    const fd = frame && frame.count === count ? frame.data : null;
    // The Time Machine's 2020 push (sceneRefs.nodeOffset, null otherwise): a
    // halo rides with its pushed sphere rather than staying at the old seat.
    const off = sceneRefs.nodeOffset;
    const offOk = !flying && !!(off && off.length >= count * 3);
    for (let k = 0; k < glowIndices.length; k++) {
      const idx = glowIndices[k];
      if (flying) {
        cArr[k * 3] = asm.pos[idx * 3]; cArr[k * 3 + 1] = asm.pos[idx * 3 + 1]; cArr[k * 3 + 2] = asm.pos[idx * 3 + 2];
      } else {
        const p = curPos[idx];
        cArr[k * 3] = p[0]; cArr[k * 3 + 1] = p[1]; cArr[k * 3 + 2] = p[2];
        if (offOk) {
          cArr[k * 3] += off[idx * 3]; cArr[k * 3 + 1] += off[idx * 3 + 1]; cArr[k * 3 + 2] += off[idx * 3 + 2];
        }
      }
      _args.bright = flying ? asm.bright[idx] : 1;
      _args.boost = k === boostSlot ? boostValue : 0;
      const o = glowOpacity(_args);
      oArr[k] = ringOnly[k] && fd ? o * (1 - fd[(count + idx) * 4]) : o;
      if (k === revealSlot) oArr[k] *= rv.presence;
      const want = haloScale(baseScale[k], inStory && fd && !flying ? fd[idx * 4 + 3] : -1);
      if (sArr[k] !== want) {
        const nx = sArr[k] + (want - sArr[k]) * sEase;
        sArr[k] = Math.abs(want - nx) < 1e-3 ? want : nx;
        scaleDirty = true;
      }
    }
    if (scaleDirty) geo.attributes.iScale.needsUpdate = true;
    geo.attributes.iCenter.needsUpdate = true;
    geo.attributes.iOpacity.needsUpdate = true;
  });

  // The group carries renderOrder -2 as before, so the halos keep their place
  // in the transparent sort (group order first) ahead of every other layer.
  return (
    <group ref={groupRef} renderOrder={-2} visible={false}>
      <primitive object={mesh} />
    </group>
  );
}
