// The Time Machine's 2020 burst (stage 4): one mote per PAPERS_PER_MOTE papers
// COVID-19 drew in 2020, flying out from its surface over 1.2 s. Motes mean
// papers, so the burst is drawn in the motes' own look: the sphere's colour
// capped at 0.84 (never bright enough to bloom), the same soft disc, the same
// CSS-pixel size rule and the same haze. Its own small THREE.Points with its
// own material, visible (one draw call) only while it flies; nothing on the
// phone tier, where there are no particles.
//
// TimeMachine.jsx stamps `burstRef.current = { idx, t0 }` (t0 the clock in
// seconds, -1 for none) on the shockwave cue; this reads it every frame.
import { useMemo, useEffect } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { sceneRefs } from '../sceneRefs';
import { TIER } from '../utils/tiers';
import { BURST, burstSeeds } from '../utils/detonation';

// The particles draw at 2; the burst rides with them.
const RENDER_ORDER = 2;

const VERT = `
uniform sampler2D uNodes;
uniform float uNode;
uniform float uP;          // 0..1 through the burst
uniform float uScale;
uniform float uPxRatio;
uniform float uAlpha;
uniform float uInner;
uniform float uReachMin;
uniform float uReachSpan;
uniform float uHazeNear;
uniform float uHazeFar;
uniform float uHazeOn;
attribute vec4 aSeed;
varying vec3 vColor;
varying float vAlpha;
varying float vFog;
// The motes' own constants (particle.vert.glsl).
const float HOME_DEPTH = 1678.0;
const float HOME_HEIGHT = 900.0;
const float MOTE_PX = 1.2;
const float MIN_PX = 1.0;
const float MAX_PX = 3.5;
const float CAP = 0.84;
const float TAU = 6.28318530718;
void main() {
  int n = int(uNode + 0.5);
  vec4 n0 = texelFetch(uNodes, ivec2(n, 0), 0);
  vec4 n1 = texelFetch(uNodes, ivec2(n, 1), 0);
  vec4 n2 = texelFetch(uNodes, ivec2(n, 2), 0);
  float r = n0.w;
  float a = aSeed.x * TAU;
  float y = aSeed.y * 2.0 - 1.0;
  float s = sqrt(max(0.0, 1.0 - y * y));
  vec3 d = vec3(s * cos(a), y, s * sin(a));
  // Fast out, easing to a stop: expo-like out-cubic on each mote's own reach.
  float q = 1.0 - uP;
  float e = 1.0 - q * q * q;
  float reach = r * (uReachMin + uReachSpan * aSeed.z);
  vec3 wp = n0.xyz + d * (r * uInner + reach * e);
  vColor = min(n2.rgb, vec3(CAP));
  // Fresh at twice a mote's alpha, fading to nothing as it lands among the
  // resting dust; each mote a little behind the next so the edge feathers.
  float fade = clamp(1.0 - uP * (0.85 + 0.3 * aSeed.w), 0.0, 1.0);
  // Highlight dimming (n1.w) only: the resting motes' presence (n1.z) is 0
  // while the Time Machine owns the radii, and the burst is the one flight of
  // motes the tour shows.
  float alpha = uAlpha * fade * fade * n1.w;
  vec4 mv = modelViewMatrix * vec4(wp, 1.0);
  float depth = -mv.z;
  float fog = uHazeOn * smoothstep(uHazeNear, uHazeFar, depth);
  vAlpha = alpha * (1.0 - 0.5 * fog);
  vFog = fog;
  float size = MOTE_PX * (HOME_DEPTH / HOME_HEIGHT * 2.0) * uScale / max(depth, 1.0);
  gl_PointSize = clamp(size, MIN_PX * uPxRatio, MAX_PX * uPxRatio);
  gl_Position = projectionMatrix * mv;
  if (vAlpha <= 0.002) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}`;

// particle.frag.glsl's disc, verbatim in behaviour: a bright core falling off
// to the rim, capped at 0.84, normal blending.
const FRAG = `
uniform vec3 uFogColor;
varying vec3 vColor;
varying float vAlpha;
varying float vFog;
void main() {
  vec2 d = gl_PointCoord - vec2(0.5);
  float d2 = dot(d, d);
  if (d2 > 0.25 || vAlpha <= 0.002) discard;
  float a = vAlpha * mix(1.0, 0.35, d2 * 4.0);
  vec3 col = mix(vColor, uFogColor, vFog);
  vec4 diffuseColor = vec4(min(col, vec3(0.84)), a);
  vec3 outgoingLight = diffuseColor.rgb;
  #include <opaque_fragment>
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export default function TourBurst({ burstRef, count }) {
  const off = TIER === 'LOW';

  const points = useMemo(() => {
    if (off || !(count > 0)) return null;
    const g = new THREE.BufferGeometry();
    // Required by THREE.Points; the shader places every mote.
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
    g.setAttribute('aSeed', new THREE.BufferAttribute(burstSeeds(count), 4));
    const m = new THREE.ShaderMaterial({
      uniforms: {
        uNodes: { value: null },
        uNode: { value: 0 },
        uP: { value: 0 },
        uScale: { value: 450 },
        uPxRatio: { value: 1 },
        uAlpha: { value: BURST.alpha },
        uInner: { value: BURST.inner },
        uReachMin: { value: BURST.reachMin },
        uReachSpan: { value: BURST.reachSpan },
        uHazeNear: { value: 0 },
        uHazeFar: { value: 1 },
        uHazeOn: { value: 0 },
        uFogColor: { value: new THREE.Color(sceneRefs.fx.ground) },
      },
      vertexShader: VERT,
      fragmentShader: FRAG,
      transparent: true,
      blending: THREE.NormalBlending,
      depthTest: true,
      depthWrite: false,
    });
    const p = new THREE.Points(g, m);
    p.frustumCulled = false;
    p.renderOrder = RENDER_ORDER;
    p.visible = false;
    return p;
  }, [off, count]);

  useEffect(() => () => {
    if (!points) return;
    points.geometry.dispose();
    points.material.dispose();
  }, [points]);

  useFrame((state) => {
    if (!points) return;
    const b = burstRef.current;
    const frame = sceneRefs.nodeFrame;
    const p = b.t0 >= 0 ? (state.clock.getElapsedTime() - b.t0) / BURST.dur : -1;
    if (!frame || !(p >= 0) || p >= 1 || sceneRefs.load.level >= 2) {
      if (p >= 1) b.t0 = -1;
      if (points.visible) points.visible = false;
      return;
    }
    points.visible = true;
    const u = points.material.uniforms;
    const fx = sceneRefs.fx;
    const haze = sceneRefs.haze;
    u.uNodes.value = frame.texture;
    u.uNode.value = b.idx;
    u.uP.value = p;
    const ratio = state.gl.getPixelRatio();
    u.uScale.value = state.size.height * 0.5 * ratio;
    u.uPxRatio.value = ratio;
    if (haze) {
      u.uHazeNear.value = haze.near;
      u.uHazeFar.value = haze.far;
      u.uHazeOn.value = haze.on ? 1 : 0;
    }
    if (u.uFogColor.value.getHex() !== fx.ground) u.uFogColor.value.setHex(fx.ground);
  });

  if (!points) return null;
  return <primitive object={points} />;
}
