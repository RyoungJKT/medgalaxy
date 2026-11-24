// The Hand-over reveal's travelling light (src/utils/revealStyles.js): a small
// head and a short tail that fly along a curve to the sphere a story is about
// to reveal. SupernovaReveal.jsx sets the curve once and writes the light's
// place along it to sceneRefs.reveal.comet every frame. One small THREE.Points
// with its own material, drawn (one draw call) only while the light flies;
// nothing on the phone tier.
import { useMemo, useEffect } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import useStore from '../store';
import { sceneRefs } from '../sceneRefs';
import { TIER } from '../utils/tiers';
import { CC } from '../utils/constants';

const POINTS = 72;
// The spheres draw first, then the rings, then the particles; the light rides
// over them.
const RENDER_ORDER = 3;

const VERT = `
uniform vec3 uA;
uniform vec3 uB;
uniform vec3 uC;
uniform float uP;        // 0..1, the head's place along the curve
uniform float uTail;     // the tail's length, as a part of the curve
uniform float uPxRatio;
attribute float aLag;    // 0 the head .. 1 the end of the tail
varying float vAlpha;
const float HEAD_PX = 11.0;  // CSS px
const float END_PX = 2.0;
void main() {
  float u = uP - aLag * uTail;
  float t = clamp(u, 0.0, 1.0);
  float q = 1.0 - t;
  vec3 wp = q * q * uA + 2.0 * q * t * uC + t * t * uB;
  // A point that has not left yet is not drawn; one that has landed has
  // joined the head.
  vAlpha = u < 0.0 ? 0.0 : pow(1.0 - aLag, 1.6);
  vec4 mv = modelViewMatrix * vec4(wp, 1.0);
  gl_PointSize = mix(HEAD_PX, END_PX, aLag) * uPxRatio;
  gl_Position = projectionMatrix * mv;
  if (vAlpha <= 0.002) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}`;

// A soft disc, capped under the bloom's threshold in every channel: the light
// is seen, and never glows like the film's ignition.
const FRAG = `
uniform vec3 uColor;
uniform float uAlpha;
varying float vAlpha;
void main() {
  vec2 d = gl_PointCoord - vec2(0.5);
  float d2 = dot(d, d);
  if (d2 > 0.25) discard;
  float a = uAlpha * vAlpha * (1.0 - d2 * 4.0);
  vec4 diffuseColor = vec4(min(uColor, vec3(0.84)), a);
  vec3 outgoingLight = diffuseColor.rgb;
  #include <opaque_fragment>
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const _col = new THREE.Color();
const WHITE = new THREE.Color('#ffffff');

export default function RevealComet() {
  const off = TIER === 'LOW';

  const points = useMemo(() => {
    if (off) return null;
    const g = new THREE.BufferGeometry();
    // Required by THREE.Points; the shader places every point.
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(POINTS * 3), 3));
    const lag = new Float32Array(POINTS);
    for (let i = 0; i < POINTS; i++) lag[i] = i / (POINTS - 1);
    g.setAttribute('aLag', new THREE.BufferAttribute(lag, 1));
    const m = new THREE.ShaderMaterial({
      uniforms: {
        uA: { value: new THREE.Vector3() },
        uB: { value: new THREE.Vector3() },
        uC: { value: new THREE.Vector3() },
        uP: { value: 0 },
        uTail: { value: 0.2 },
        uPxRatio: { value: 1 },
        uAlpha: { value: 0 },
        uColor: { value: new THREE.Color('#ffffff') },
      },
      vertexShader: VERT,
      fragmentShader: FRAG,
      transparent: true,
      blending: THREE.NormalBlending,
      // Drawn over the spheres: the light is the thing to follow, and its
      // path often runs behind the sphere it left.
      depthTest: false,
      depthWrite: false,
    });
    const p = new THREE.Points(g, m);
    p.frustumCulled = false;
    p.renderOrder = RENDER_ORDER;
    p.visible = false;
    return p;
  }, [off]);

  useEffect(() => () => {
    if (!points) return;
    points.geometry.dispose();
    points.material.dispose();
  }, [points]);

  useFrame((state) => {
    if (!points) return;
    const c = sceneRefs.reveal.comet;
    if (!c.on || !(c.alpha > 0.002) || !(c.p >= 0)) {
      if (points.visible) points.visible = false;
      return;
    }
    points.visible = true;
    const u = points.material.uniforms;
    u.uA.value.set(c.a[0], c.a[1], c.a[2]);
    u.uB.value.set(c.b[0], c.b[1], c.b[2]);
    u.uC.value.set(c.c[0], c.c[1], c.c[2]);
    u.uP.value = c.p;
    u.uTail.value = c.tail;
    u.uAlpha.value = c.alpha;
    u.uPxRatio.value = state.gl.getPixelRatio();
    // The colour of the disease it lands on, lifted most of the way to white.
    const d = useStore.getState().diseases[c.idx];
    _col.set(d ? CC[d.category] : '#ffffff').lerp(WHITE, 0.65);
    u.uColor.value.copy(_col);
  });

  if (!points) return null;
  return <primitive object={points} />;
}
