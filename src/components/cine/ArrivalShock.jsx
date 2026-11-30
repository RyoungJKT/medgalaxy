// "Fly to the edge v2": the shockwave of an arrival. One thin ring that
// leaves the rim of the sphere cine.shockI and grows to about 3.2 radii while
// it fades, facing the camera, in the disease's category colour lightened.
// Driven only by cine.shockK. Each frame it reads where the sphere stands
// (the store's curPos, moved in place while the sphere idles, plus any
// sceneRefs.nodeOffset) and its radius as the scene draws it
// (sceneRefs.nodeRadius), so it stays centred on its sphere. Nothing is
// drawn, and the frame does no work, while cine is off or shockI is -1.
import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import useStore from '../../store';
import { sceneRefs } from '../../sceneRefs';
import { CC } from '../../utils/constants';
import { nR } from '../../utils/helpers';
import { SHOCK, shockRadius, shockAlpha, shockWidth, lightenInto } from '../../utils/cineFlight';

const SEGMENTS = 160;
const MIN_PX = 1.6; // the ring is never thinner than this on screen, in CSS px

const vert = /* glsl */ `
  uniform float uR;
  uniform float uW;
  attribute vec2 aDir;    // cos, sin round the ring
  attribute float aSide;  // 0 the inner edge, 1 the outer
  varying float vSide;
  void main() {
    vSide = aSide;
    vec3 p = vec3(aDir * (uR + aSide * uW), 0.0);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  }
`;

const frag = /* glsl */ `
  uniform vec3 uColor;
  uniform float uAlpha;
  varying float vSide;
  void main() {
    float e = abs(vSide - 0.5) * 2.0;
    float a = uAlpha * (1.0 - e * e);
    if (a < 0.004) discard;
    gl_FragColor = vec4(uColor, a);
  }
`;

function ringGeometry() {
  const dir = new Float32Array((SEGMENTS + 1) * 4);
  const side = new Float32Array((SEGMENTS + 1) * 2);
  const index = [];
  for (let i = 0; i <= SEGMENTS; i++) {
    const a = (i / SEGMENTS) * Math.PI * 2;
    const c = Math.cos(a), s = Math.sin(a);
    dir[i * 4] = c; dir[i * 4 + 1] = s; dir[i * 4 + 2] = c; dir[i * 4 + 3] = s;
    side[i * 2] = 0; side[i * 2 + 1] = 1;
    if (i < SEGMENTS) {
      const k = i * 2;
      index.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array((SEGMENTS + 1) * 6), 3));
  g.setAttribute('aDir', new THREE.BufferAttribute(dir, 2));
  g.setAttribute('aSide', new THREE.BufferAttribute(side, 1));
  g.setIndex(index);
  return g;
}

export default function ArrivalShock() {
  const meshRef = useRef();
  const diseases = useStore((s) => s.diseases);

  // Each disease's ring colour, built once: its category colour lightened.
  const colors = useMemo(() => {
    const out = new Float32Array(diseases.length * 3);
    const rgb = [0, 0, 0];
    for (let i = 0; i < diseases.length; i++) {
      lightenInto(CC[diseases[i].category] || '#cfe3ff', SHOCK.LIGHTEN, rgb);
      out[i * 3] = rgb[0]; out[i * 3 + 1] = rgb[1]; out[i * 3 + 2] = rgb[2];
    }
    return out;
  }, [diseases]);

  const geo = useMemo(ringGeometry, []);
  const mat = useMemo(() => new THREE.ShaderMaterial({
    uniforms: {
      uR: { value: 1 }, uW: { value: 0.05 },
      uColor: { value: new THREE.Color(1, 1, 1) }, uAlpha: { value: 0 },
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
    const i = c.shockI;
    const a = c.on && i >= 0 && i < diseases.length ? shockAlpha(c.shockK) : 0;
    if (!(a > 0.004)) {
      if (mesh.visible) mesh.visible = false;
      return;
    }
    const p = useStore.getState().curPos[i];
    if (!p) { mesh.visible = false; return; }
    let x = p[0], y = p[1], z = p[2];
    const off = sceneRefs.nodeOffset;
    if (off && off.length >= diseases.length * 3) { x += off[i * 3]; y += off[i * 3 + 1]; z += off[i * 3 + 2]; }
    const live = sceneRefs.nodeRadius ? sceneRefs.nodeRadius(i) : 0;
    const r = live > 0 ? live : nR(diseases[i].papers);

    const cam = state.camera;
    const R = shockRadius(c.shockK, r);
    // A floor of MIN_PX on screen, at the sphere's distance, so the ring of a
    // small sphere seen from afar is still a line and not a shimmer.
    const dx = cam.position.x - x, dy = cam.position.y - y, dz = cam.position.z - z;
    const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
    const pxWorld = (2 * dist * Math.tan((cam.fov * Math.PI) / 360)) / Math.max(state.size.height, 1);
    const W = Math.max(shockWidth(c.shockK, r), MIN_PX * pxWorld);

    const u = mat.uniforms;
    u.uR.value = R;
    u.uW.value = W;
    u.uAlpha.value = a;
    u.uColor.value.setRGB(colors[i * 3], colors[i * 3 + 1], colors[i * 3 + 2]);
    mesh.position.set(x, y, z);
    mesh.quaternion.copy(cam.quaternion);
    mesh.visible = true;
  });

  return <mesh name="cine-arrival-shock" ref={meshRef} geometry={geo} material={mat} visible={false} frustumCulled={false} renderOrder={5} />;
}
