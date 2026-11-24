import { useMemo, useEffect } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import useStore from '../store';
import { sceneRefs } from '../sceneRefs';
import {
  SPARK_MIN_PX, SPARK_MAX_PX, SPARK_BALL_SHARE, SPARK_GROW, SPARK_RIM, SPARK_LIT, SPARK_ALPHA, anySpark,
} from '../utils/sparkMark';
import sparkVert from '../shaders/spark.vert.glsl?raw';
import sparkFrag from '../shaders/spark.frag.glsl?raw';

// The white spark of the self-playing stories ("One minute"): one new
// research paper on a disease, drawn as a small white glint on the disease's
// own sphere, in one instanced draw. The spark is the story's channel in the
// node frame (row 3, y), so the mesh draws only while a story writes one;
// position, drawn radius, presence and dim come from the node frame in the
// vertex stage. Sizes and colour: src/utils/sparkMark.js.

const _size = new THREE.Vector2();

export default function Sparks() {
  const count = useStore((s) => s.diseases.length);

  const mesh = useMemo(() => {
    const geo = new THREE.PlaneGeometry(2, 2);
    const node = new Float32Array(count);
    for (let i = 0; i < count; i++) node[i] = i;
    geo.setAttribute('aNode', new THREE.InstancedBufferAttribute(node, 1));

    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uNodes: { value: null },
        uBufferH: { value: 1 },
        uPixelRatio: { value: 1 },
        uMinPx: { value: SPARK_MIN_PX },
        uMaxPx: { value: SPARK_MAX_PX },
        uShare: { value: SPARK_BALL_SHARE },
        uGrow: { value: SPARK_GROW },
        uRim: { value: SPARK_RIM },
        uLit: { value: SPARK_LIT },
        uAlpha: { value: SPARK_ALPHA },
        uHazeNear: { value: 0 },
        uHazeFar: { value: 1 },
        uHazeOn: { value: 0 },
      },
      vertexShader: sparkVert,
      fragmentShader: sparkFrag,
      transparent: true,
      blending: THREE.NormalBlending,
      depthTest: true,
      // Nothing is hidden behind a glint: it writes no depth.
      depthWrite: false,
    });

    const m = new THREE.InstancedMesh(geo, mat, count);
    // Positions come from the node frame in the shader.
    m.frustumCulled = false;
    // Spheres, then rings, then particles, then the glints over them.
    m.renderOrder = 3;
    m.visible = false;
    m.raycast = () => {};
    return m;
  }, [count]);

  useEffect(() => {
    sceneRefs.sparks = { mesh };
    return () => {
      if (sceneRefs.sparks && sceneRefs.sparks.mesh === mesh) sceneRefs.sparks = null;
      mesh.geometry.dispose();
      mesh.material.dispose();
    };
  }, [mesh]);

  useFrame((state) => {
    const frame = sceneRefs.nodeFrame;
    const on = !!(sceneRefs.story && sceneRefs.story.on && frame && frame.count === count && anySpark(frame));
    mesh.visible = on;
    if (!on) return;

    const u = mesh.material.uniforms;
    u.uNodes.value = frame.texture;
    const pr = state.gl.getPixelRatio();
    state.gl.getDrawingBufferSize(_size);
    u.uBufferH.value = _size.y > 0 ? _size.y : 1;
    u.uPixelRatio.value = pr > 0 ? pr : 1;
    const haze = sceneRefs.haze;
    u.uHazeNear.value = haze.near;
    u.uHazeFar.value = haze.far > haze.near ? haze.far : haze.near + 1;
    u.uHazeOn.value = haze.on ? 1 : 0;
  });

  return <primitive object={mesh} />;
}
