// The opening story (kind 'intro'): the thin ring drawn around its hero's
// sphere while the named fact is up, from sceneRefs.cine.markI (the disease,
// -1 for none) and sceneRefs.cine.mark (its strength, 0..1). The circle is
// drawn on clockwise from the top as mark rises and held whole, facing the
// camera, in the sizes and strengths of src/utils/cineMark.js. Each frame it
// reads where the sphere stands (the store's curPos plus any
// sceneRefs.nodeOffset) and its radius as the scene draws it
// (sceneRefs.nodeRadius, which follows the size wave into the deaths sizes),
// the way ArrivalShock does, and keeps no state of its own. Nothing is drawn,
// and the frame does no work, while mark is 0 or markI is -1.
import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import useStore from '../../store';
import { sceneRefs } from '../../sceneRefs';
import { nRM } from '../../utils/helpers';
import { MARK, MARK_COLOR, markRadius, markDrawn, markAlpha } from '../../utils/cineMark';

const SEGMENTS = 192;
const MIN_PX = 2.2; // the line is never thinner than this on screen, in CSS px

const vert = /* glsl */ `
  uniform float uR;
  uniform float uW;
  attribute vec2 aDir;    // cos, sin round the ring
  attribute float aSide;  // 0 the inner edge, 1 the outer
  attribute float aT;     // 0 at the top, rising clockwise to 1
  varying float vSide;
  varying float vT;
  void main() {
    vSide = aSide;
    vT = aT;
    vec3 p = vec3(aDir * (uR + (aSide - 0.5) * uW), 0.0);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  }
`;

const frag = /* glsl */ `
  uniform vec3 uColor;
  uniform float uAlpha;
  uniform float uDrawn;
  varying float vSide;
  varying float vT;
  void main() {
    if (vT > uDrawn) discard;
    float e = abs(vSide - 0.5) * 2.0;
    float a = uAlpha * (1.0 - e * e);
    if (a < 0.004) discard;
    gl_FragColor = vec4(uColor, a);
  }
`;

function ringGeometry() {
  const n = SEGMENTS + 1;
  const dir = new Float32Array(n * 4);
  const side = new Float32Array(n * 2);
  const tt = new Float32Array(n * 2);
  const index = [];
  for (let i = 0; i <= SEGMENTS; i++) {
    const t = i / SEGMENTS;
    const a = Math.PI / 2 - t * Math.PI * 2; // from the top, clockwise
    const c = Math.cos(a), s = Math.sin(a);
    dir[i * 4] = c; dir[i * 4 + 1] = s; dir[i * 4 + 2] = c; dir[i * 4 + 3] = s;
    side[i * 2] = 0; side[i * 2 + 1] = 1;
    tt[i * 2] = t; tt[i * 2 + 1] = t;
    if (i < SEGMENTS) {
      const k = i * 2;
      index.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 6), 3));
  g.setAttribute('aDir', new THREE.BufferAttribute(dir, 2));
  g.setAttribute('aSide', new THREE.BufferAttribute(side, 1));
  g.setAttribute('aT', new THREE.BufferAttribute(tt, 1));
  g.setIndex(index);
  return g;
}

export default function HeroMark() {
  const meshRef = useRef();
  const diseases = useStore((s) => s.diseases);

  const geo = useMemo(ringGeometry, []);
  const mat = useMemo(() => new THREE.ShaderMaterial({
    uniforms: {
      uR: { value: 1 }, uW: { value: 0.05 }, uDrawn: { value: 0 },
      uColor: { value: new THREE.Color(MARK_COLOR) }, uAlpha: { value: 0 },
    },
    vertexShader: vert,
    fragmentShader: frag,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  }), []);

  useEffect(() => () => { geo.dispose(); mat.dispose(); }, [geo, mat]);

  useFrame((state) => {
    const mesh = meshRef.current;
    if (!mesh) return;
    const c = sceneRefs.cine;
    const i = c.markI;
    const a = c.on && i >= 0 && i < diseases.length ? markAlpha(c.mark) : 0;
    // Reduced motion (the play's own flag, sceneRefs.cineData.reduced): the
    // whole circle, its strength alone rising.
    const d = a > 0 ? markDrawn(c.mark, !!(sceneRefs.cineData && sceneRefs.cineData.reduced)) : 0;
    if (!(a > 0.004) || !(d > 0.001)) {
      if (mesh.visible) mesh.visible = false;
      return;
    }
    const p = useStore.getState().curPos[i];
    if (!p) { mesh.visible = false; return; }
    let x = p[0], y = p[1], z = p[2];
    const off = sceneRefs.nodeOffset;
    if (off && off.length >= diseases.length * 3) { x += off[i * 3]; y += off[i * 3 + 1]; z += off[i * 3 + 2]; }
    const live = sceneRefs.nodeRadius ? sceneRefs.nodeRadius(i) : 0;
    const r = live > 0 ? live : nRM(diseases[i].mortality);

    const cam = state.camera;
    const R = markRadius(r);
    const dx = cam.position.x - x, dy = cam.position.y - y, dz = cam.position.z - z;
    const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
    const pxWorld = (2 * dist * Math.tan((cam.fov * Math.PI) / 360)) / Math.max(state.size.height, 1);
    const W = Math.max(R * MARK.WIDTH, MIN_PX * pxWorld);

    const u = mat.uniforms;
    u.uR.value = R;
    u.uW.value = W;
    u.uAlpha.value = a;
    u.uDrawn.value = d;
    mesh.position.set(x, y, z);
    mesh.quaternion.copy(cam.quaternion);
    mesh.visible = true;
  });

  return <mesh name="cine-hero-mark" ref={meshRef} geometry={geo} material={mat} visible={false} frustumCulled={false} renderOrder={5} />;
}
