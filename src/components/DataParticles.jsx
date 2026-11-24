// The counted particles (design 5.6): one mote per 1,000 papers around every
// disease and one ember per 10,000 deaths a year off every disease with a
// global death estimate. Data, not decoration: the legend states what one of
// each stands for. One THREE.Points, one draw call; the shader places every
// point from the node texture DiseaseNodes writes each frame.
//
// Load level 0 draws all of them, level 1 every second one of every disease
// and kind (the layout's first `half`), level 2 none. The phone tier builds
// nothing.
import { useMemo, useEffect } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import useStore from '../store';
import { sceneRefs } from '../sceneRefs';
import { TIER } from '../utils/tiers';
import { buildParticles } from '../utils/particleLayout';
import particleVert from '../shaders/particle.vert.glsl?raw';
import particleFrag from '../shaders/particle.frag.glsl?raw';

// Spheres draw first, then the rings, then the particles.
const RENDER_ORDER = 2;

export default function DataParticles() {
  const diseases = useStore((s) => s.diseases);
  const off = TIER === 'LOW';

  // prefers-reduced-motion, read once on mount as DiseaseNodes does: the
  // shader's clock is held at 0, so motes and embers hold still.
  const reducedMotion = useMemo(
    () => typeof window !== 'undefined' && !!window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    [],
  );

  const points = useMemo(() => {
    if (off || !diseases || !diseases.length) return null;
    const lay = buildParticles(diseases);
    if (!lay.count) return null;
    const g = new THREE.BufferGeometry();
    // Required by THREE.Points; the shader computes every position.
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(lay.count * 3), 3));
    g.setAttribute('aNode', new THREE.BufferAttribute(lay.node, 1));
    g.setAttribute('aKind', new THREE.BufferAttribute(lay.kind, 1));
    g.setAttribute('aRadius', new THREE.BufferAttribute(lay.radius, 1));
    g.setAttribute('aSeed', new THREE.BufferAttribute(lay.seed, 4));
    g.setDrawRange(0, lay.count);
    const m = new THREE.ShaderMaterial({
      uniforms: {
        uNodes: { value: null },
        uTime: { value: 0 },
        uScale: { value: 450 },
        uPxRatio: { value: 1 },
        uFilm: { value: 0 },
        uDesat: { value: 0 },
        uStory: { value: 0 },
        uMotes: { value: 1 },
        uEmbers: { value: 1 },
        uProbe: { value: 0 },
        uOnly: { value: -1 },
        // A story reveal gathering one disease's motes (sceneRefs.reveal).
        uGatherNode: { value: -1 }, uGather: { value: -1 }, uGatherDim: { value: 0 },
        uBeatNode: { value: -1 }, uBeat: { value: 1 },
        uHazeNear: { value: 0 },
        uHazeFar: { value: 1 },
        uHazeOn: { value: 0 },
        uFogColor: { value: new THREE.Color(sceneRefs.fx.ground) },
      },
      vertexShader: particleVert,
      fragmentShader: particleFrag,
      transparent: true,
      blending: THREE.NormalBlending,
      depthTest: true,
      depthWrite: true,
    });
    const p = new THREE.Points(g, m);
    p.frustumCulled = false;
    p.renderOrder = RENDER_ORDER;
    p.visible = false; // until the node frame exists
    return { p, lay };
  }, [off, diseases]);

  useEffect(() => {
    if (!points) { sceneRefs.particles = null; return undefined; }
    const ref = { points: points.p, total: points.lay.count, half: points.lay.half, drawn: 0 };
    sceneRefs.particles = ref;
    return () => {
      if (sceneRefs.particles === ref) sceneRefs.particles = null;
      points.p.geometry.dispose();
      points.p.material.dispose();
    };
  }, [points]);

  useFrame((state) => {
    if (!points) return;
    const { p, lay } = points;
    const ref = sceneRefs.particles;
    const frame = sceneRefs.nodeFrame;
    const level = sceneRefs.load.level;
    const n = !frame || level >= 2 ? 0 : level === 1 ? lay.half : lay.count;
    p.visible = n > 0;
    if (p.geometry.drawRange.count !== n) p.geometry.setDrawRange(0, n);
    if (ref) ref.drawn = n;
    if (!n) return;

    const u = p.material.uniforms;
    const fx = sceneRefs.fx;
    const haze = sceneRefs.haze;
    u.uNodes.value = frame.texture;
    u.uTime.value = reducedMotion ? 0 : state.clock.getElapsedTime();
    const ratio = state.gl.getPixelRatio();
    u.uScale.value = state.size.height * 0.5 * ratio;
    u.uPxRatio.value = ratio;
    u.uFilm.value = useStore.getState().overtureActive ? 1 : 0;
    u.uDesat.value = fx.desat;
    u.uStory.value = sceneRefs.story.on ? 1 : 0;
    const rv = sceneRefs.reveal;
    const gathering = rv.idx >= 0 && (rv.gather >= 0 || rv.gatherDim > 0);
    u.uGatherNode.value = gathering ? rv.idx : -1;
    u.uGather.value = gathering ? rv.gather : -1;
    u.uGatherDim.value = gathering ? rv.gatherDim : 0;
    u.uBeatNode.value = rv.idx;
    u.uBeat.value = rv.idx >= 0 ? rv.scale : 1;
    u.uHazeNear.value = haze.near;
    u.uHazeFar.value = haze.far;
    u.uHazeOn.value = haze.on ? 1 : 0;
    if (u.uFogColor.value.getHex() !== fx.ground) u.uFogColor.value.setHex(fx.ground);
  });

  if (!points) return null;
  return <primitive object={points.p} />;
}
