import { useMemo, useEffect, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import useStore from '../../store';
import { sceneRefs } from '../../sceneRefs';
import { TIER } from '../../utils/tiers';
import { ringPlane, rimDistance, waveFrontShare, waveFrontAlpha, waveBand, waveBandProfile, WAVE_BAND, CINE_COLOR, CINE_ALPHA } from '../../utils/cineMap';

// "Fly to the edge v2": the deaths wave's front. One thin bright circle in
// ringPlane about the map's centre, at the leading edge of the band in which
// sizes change (cineMap.waveFrontShare of the rim's distance), shown only
// while the wave runs (0 < wave < 1). A sphere starts to take its deaths size
// only once this front has passed it (DiseaseNodes.jsx, the same wave through
// cineMap.waveEase). It fades in leaving the centre and out past the rim
// (cineMap.waveFrontAlpha). Behind it, toward the centre, a soft band of glow
// in the same plane (cineMap.waveBand, WAVE_BAND.width of the rim's distance
// deep), brightest just behind the line and falling smoothly to nothing at its
// inner edge, so the front reads as a wave sweeping outward among the thin
// orbit rings. One ring mesh, built once: its rows' places across the band and
// their opacities are attributes, its edges and opacity uniforms.

const SEG = TIER === 'LOW' ? 64 : 128;
// Near white, additive. Its colour and opacity, and the band's, are
// cineMap's CINE_COLOR and CINE_ALPHA: where the route, this line, a resting
// ring and the band's peak meet, every channel stays at 0.95 or under.
const COLOR = new THREE.Color(CINE_COLOR.front);
const ALPHA = CINE_ALPHA.front;
// The band: cool white from its inner edge (#cfe3ff) to the front (#f1f5f9),
// additive, at most WAVE_BAND.alpha, falling to 0 at the line itself (from far
// away its peak still lands on the line's pixel; the sum allows for that).
const C_IN = new THREE.Color(CINE_COLOR.bandIn);
const C_OUT = new THREE.Color(CINE_COLOR.bandOut);
// Rows across the band: ROWS evenly from the inner edge to the peak, then the
// line.
const ROWS = 12;
const BAND_VERT = `
attribute float aq;
attribute float aa;
attribute vec3 acol;
uniform float uInner;
uniform float uOuter;
varying float vA;
varying vec3 vC;
void main() {
  vA = aa;
  vC = acol;
  vec3 p = position * mix(uInner, uOuter, aq);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}`;
const BAND_FRAG = `
uniform float uAlpha;
varying float vA;
varying vec3 vC;
void main() {
  gl_FragColor = vec4(vC, vA * uAlpha);
}`;
const X_AXIS = Object.freeze([1, 0, 0]);

export default function WaveFront() {
  const catPos = useStore((s) => s.catPos);
  const rim = useMemo(() => rimDistance(catPos), [catPos]);

  const { loop, plane, band, bandAt } = useMemo(() => {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(SEG * 3), 3));
    const mat = new THREE.LineBasicMaterial({
      color: COLOR,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: true,
      fog: false,
      toneMapped: false,
    });
    const obj = new THREE.LineLoop(geo, mat);
    obj.frustumCulled = false;
    obj.visible = false;
    obj.renderOrder = 3;

    // The band: ROWS + 1 rings of SEG vertices, each vertex its unit direction
    // in the plane (written per play), its share across the band (aq), its
    // opacity there (aa) and its colour (acol).
    const R = ROWS + 1;
    const top = 1 - WAVE_BAND.lip;
    const bgeo = new THREE.BufferGeometry();
    const aq = new Float32Array(R * SEG), aa = new Float32Array(R * SEG), acol = new Float32Array(R * SEG * 3);
    for (let r = 0; r < R; r++) {
      const q = r < ROWS ? (r / (ROWS - 1)) * top : 1;
      const a = waveBandProfile(q);
      for (let s = 0; s < SEG; s++) {
        const o = r * SEG + s;
        aq[o] = q; aa[o] = a;
        acol[o * 3] = C_IN.r + (C_OUT.r - C_IN.r) * q;
        acol[o * 3 + 1] = C_IN.g + (C_OUT.g - C_IN.g) * q;
        acol[o * 3 + 2] = C_IN.b + (C_OUT.b - C_IN.b) * q;
      }
    }
    const idx = new Uint32Array((R - 1) * SEG * 6);
    let k = 0;
    for (let r = 0; r < R - 1; r++) {
      for (let s = 0; s < SEG; s++) {
        const a0 = r * SEG + s, a1 = r * SEG + ((s + 1) % SEG), b0 = a0 + SEG, b1 = a1 + SEG;
        idx[k++] = a0; idx[k++] = b0; idx[k++] = a1;
        idx[k++] = a1; idx[k++] = b0; idx[k++] = b1;
      }
    }
    bgeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(R * SEG * 3), 3));
    bgeo.setAttribute('aq', new THREE.BufferAttribute(aq, 1));
    bgeo.setAttribute('aa', new THREE.BufferAttribute(aa, 1));
    bgeo.setAttribute('acol', new THREE.BufferAttribute(acol, 3));
    bgeo.setIndex(new THREE.BufferAttribute(idx, 1));
    const bmat = new THREE.ShaderMaterial({
      vertexShader: BAND_VERT,
      fragmentShader: BAND_FRAG,
      uniforms: { uInner: { value: 0 }, uOuter: { value: 0 }, uAlpha: { value: 0 } },
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: true,
      side: THREE.DoubleSide,
    });
    const bmesh = new THREE.Mesh(bgeo, bmat);
    bmesh.frustumCulled = false;
    bmesh.visible = false;
    bmesh.renderOrder = 2;
    bmesh.name = 'cine-wave-band';
    return { loop: obj, plane: { u: [0, 0, 0], v: [0, 0, 0], n: [0, 0, 0] }, band: bmesh, bandAt: { inner: 0, outer: 0, alpha: 0 } };
  }, []);
  useEffect(() => () => {
    loop.geometry.dispose(); loop.material.dispose();
    band.geometry.dispose(); band.material.dispose();
  }, [loop, band]);

  // The play the unit circle was laid out for.
  const built = useRef(null);

  useFrame(() => {
    const cine = sceneRefs.cine;
    const data = sceneRefs.cineData;
    const w = cine && cine.on && data ? cine.wave : -1;
    if (!(w > 0 && w < 1)) {
      if (loop.visible) loop.visible = false;
      if (band.visible) band.visible = false;
      return;
    }
    if (built.current !== data) {
      // A new play: the unit circle in its plane, once, in place.
      const stops = data.stops;
      ringPlane(stops.length ? catPos[stops[stops.length - 1].i] : X_AXIS, plane);
      const { u, v } = plane;
      const pos = loop.geometry.attributes.position.array;
      for (let s = 0; s < SEG; s++) {
        const a = Math.cos((s / SEG) * Math.PI * 2), b = Math.sin((s / SEG) * Math.PI * 2);
        pos[s * 3] = u[0] * a + v[0] * b;
        pos[s * 3 + 1] = u[1] * a + v[1] * b;
        pos[s * 3 + 2] = u[2] * a + v[2] * b;
      }
      loop.geometry.attributes.position.needsUpdate = true;
      const bp = band.geometry.attributes.position.array;
      for (let r = 0; r <= ROWS; r++) {
        for (let s = 0; s < SEG; s++) {
          const o = (r * SEG + s) * 3;
          bp[o] = pos[s * 3]; bp[o + 1] = pos[s * 3 + 1]; bp[o + 2] = pos[s * 3 + 2];
        }
      }
      band.geometry.attributes.position.needsUpdate = true;
      built.current = data;
    }
    loop.scale.setScalar(waveFrontShare(w) * rim);
    loop.material.opacity = ALPHA * waveFrontAlpha(w);
    loop.visible = true;
    waveBand(w, bandAt);
    const u = band.material.uniforms;
    u.uInner.value = bandAt.inner * rim;
    u.uOuter.value = bandAt.outer * rim;
    u.uAlpha.value = bandAt.alpha;
    band.visible = bandAt.alpha > 0;
  });

  return (
    <>
      <primitive object={band} />
      <primitive object={loop} />
    </>
  );
}
