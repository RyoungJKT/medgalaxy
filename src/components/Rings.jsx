import { useMemo, useEffect } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import useStore from '../store';
import { nR } from '../utils/helpers';
import { sceneRefs } from '../sceneRefs';
import { ringGroup, ringDashed, RING_ALPHA_SOLID, RING_ALPHA_DASHED, RING_LINE_MIN } from '../utils/lookState';
import ringVert from '../shaders/ring.vert.glsl?raw';
import ringFrag from '../shaders/ring.frag.glsl?raw';

// The papers ring of every disease (design 5.6: rings mean papers), in one
// instanced draw: a thin outline at the size the disease's sphere has in the
// Papers view, shown while the sphere has left that size (the Mortality view,
// the film's second beat). Dashed where the death figure is not a global
// estimate or there is none. The static attributes are the node index, the
// ring radius and dashed or solid; position, drawn radius, visibility,
// presence and dim come from the node frame in the vertex stage.

// Line colour (sRGB) and alpha. Every channel stays under 0.85 in linear, so
// the blend never writes a bloom-reaching value into the scene buffer.
const COLOR = 0xdbe2ea;
const ALPHA_SOLID = RING_ALPHA_SOLID;
const ALPHA_DASHED = RING_ALPHA_DASHED;
const LINE_CSS = 1.5;    // line width, CSS px
// A dark edge in the stage colour either side of the line, for a ring on a
// bright sphere face.
const HALO_CSS = 1;
const HALO_ALPHA = 0.3;
// One dash plus one gap along the ring, CSS px: a dashed ring carries as many
// as fit (8 to 48), so its dashes read at the home distance and up close.
const DASH_CSS = 6;
// Below this ring * show * dim for every disease the mesh is not drawn.
const VISIBLE_MIN = 0.002;

const _size = new THREE.Vector2();

export default function Rings() {
  const diseases = useStore((s) => s.diseases);
  const count = diseases.length;

  const mesh = useMemo(() => {
    const geo = new THREE.PlaneGeometry(2, 2);
    const node = new Float32Array(count);
    const ringR = new Float32Array(count);
    const dashed = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      node[i] = i;
      ringR[i] = nR(diseases[i].papers);
      dashed[i] = ringDashed(ringGroup(diseases[i])) ? 1 : 0;
    }
    geo.setAttribute('aNode', new THREE.InstancedBufferAttribute(node, 1));
    geo.setAttribute('aRingR', new THREE.InstancedBufferAttribute(ringR, 1));
    geo.setAttribute('aDashed', new THREE.InstancedBufferAttribute(dashed, 1));

    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uNodes: { value: null },
        uBufferH: { value: 1 },
        uPixelRatio: { value: 1 },
        uLineW: { value: LINE_CSS },
        uDashPx: { value: DASH_CSS },
        uHazeNear: { value: 0 },
        uHazeFar: { value: 1 },
        uHazeOn: { value: 0 },
        // A story reveal's ring (sceneRefs.reveal).
        uRevealNode: { value: -1 }, uRevealRing: { value: 1 }, uRevealSweep: { value: 1 },
        uColor: { value: new THREE.Color(COLOR) },
        uGround: { value: new THREE.Color(sceneRefs.fx.ground) },
        uAlphaSolid: { value: ALPHA_SOLID },
        uAlphaDashed: { value: ALPHA_DASHED },
        // The faintest line drawn; the pick uses the same value (lookState).
        uLineMin: { value: RING_LINE_MIN },
        uHaloW: { value: HALO_CSS },
        uHaloA: { value: HALO_ALPHA },
      },
      vertexShader: ringVert,
      fragmentShader: ringFrag,
      transparent: true,
      blending: THREE.NormalBlending,
      depthTest: true,
      depthWrite: true,
    });

    const m = new THREE.InstancedMesh(geo, mat, count);
    // Positions come from the node frame in the shader; a bounding sphere
    // computed from the instance matrices would mean nothing.
    m.frustumCulled = false;
    // Spheres, then rings, then particles.
    m.renderOrder = 1;
    m.visible = false;
    // Rings are not picked; the sphere pass picks a disease drawn as a ring.
    m.raycast = () => {};
    return m;
  }, [diseases, count]);

  useEffect(() => {
    sceneRefs.rings = { mesh };
    return () => {
      if (sceneRefs.rings && sceneRefs.rings.mesh === mesh) sceneRefs.rings = null;
      mesh.geometry.dispose();
      mesh.material.dispose();
    };
  }, [mesh]);

  useFrame((state) => {
    const frame = sceneRefs.nodeFrame;
    if (!frame || frame.count !== count) { mesh.visible = false; return; }
    // One pass of reads: is any ring visible this frame?
    const d = frame.data;
    let any = false;
    for (let i = 0, o = count * 4; i < count; i++, o += 4) {
      if (d[o + 1] * d[o + 2] * d[o + 3] > VISIBLE_MIN) { any = true; break; }
    }
    mesh.visible = any;
    if (!any) return;

    const u = mesh.material.uniforms;
    u.uNodes.value = frame.texture;
    const rv = sceneRefs.reveal;
    u.uRevealNode.value = rv.idx;
    u.uRevealRing.value = rv.idx >= 0 ? rv.ring * rv.scale : 1;
    u.uRevealSweep.value = rv.idx >= 0 ? rv.sweep : 1;
    const pr = state.gl.getPixelRatio();
    state.gl.getDrawingBufferSize(_size);
    u.uBufferH.value = _size.y > 0 ? _size.y : 1;
    u.uPixelRatio.value = pr > 0 ? pr : 1;
    // 1.5 CSS px, never under one device pixel.
    u.uLineW.value = Math.max(LINE_CSS * pr, 1);
    u.uHaloW.value = HALO_CSS * pr;
    const haze = sceneRefs.haze;
    u.uHazeNear.value = haze.near;
    u.uHazeFar.value = haze.far > haze.near ? haze.far : haze.near + 1;
    u.uHazeOn.value = haze.on ? 1 : 0;
    if (u.uGround.value.getHex() !== sceneRefs.fx.ground) u.uGround.value.setHex(sceneRefs.fx.ground);
  });

  return <primitive object={mesh} />;
}
