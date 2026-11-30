// "Fly to the edge v2": the star streaks of a flight. One draw call of thin
// line segments in the camera's own space: a volume in front of the camera
// that moves with it. Each streak keeps a seeded place across the view axis
// (never near the middle of the frame, where the sphere being flown to sits)
// and travels toward the viewer along it, so on screen the streaks fan out
// from the middle. Depth comes from the story clock (cine.t), length and
// brightness from cine.warp alone, so a held clock shows what a playing one
// shows. Cool white, additive, under the bloom threshold. Nothing is drawn,
// and the frame does no work, while cine is off or the warp is 0.
import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { sceneRefs } from '../../sceneRefs';
import { TIER } from '../../utils/tiers';
import {
  STREAKS, streakCount, streakSpread, streakSeeds, streakAlpha, streakLength, streakTravel, lightenInto,
} from '../../utils/cineFlight';

const vert = /* glsl */ `
  uniform float uTravel;
  uniform float uLen;
  uniform float uAlpha;
  uniform float uNear;
  uniform float uFar;
  attribute vec4 aSeed;   // x, y across the view axis; z0; brightness
  attribute float aEnd;   // 0 the head (nearer the viewer), 1 the tail
  attribute vec3 aColor;
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    float depth = uFar - uNear;
    float head = uFar - mod(aSeed.z + uTravel, depth);
    float d = head + aEnd * uLen;
    // In from the far end, out before the near end: a streak that wraps
    // round is invisible at both ends of its trip, so nothing pops.
    float fade = (1.0 - smoothstep(uFar - 50.0, uFar, head)) * smoothstep(uNear, uNear + 26.0, head);
    vAlpha = uAlpha * aSeed.w * fade * (1.0 - aEnd);
    vColor = aColor;
    // Camera space straight into the projection: the volume rides the camera.
    gl_Position = projectionMatrix * vec4(aSeed.x, aSeed.y, -d, 1.0);
  }
`;

const frag = /* glsl */ `
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    if (vAlpha < 0.003) discard;
    gl_FragColor = vec4(vColor, vAlpha);
  }
`;

export default function WarpStreaks() {
  const lineRef = useRef();
  const count = streakCount(TIER);

  const geo = useMemo(() => {
    const seeds = streakSeeds(count, STREAKS.SEED, streakSpread(TIER));
    const seed = new Float32Array(count * 8);
    const end = new Float32Array(count * 2);
    const color = new Float32Array(count * 6);
    const rgb = [0, 0, 0];
    for (let s = 0; s < count; s++) {
      lightenInto(STREAKS.COLORS[s % STREAKS.COLORS.length], 0, rgb);
      for (let e = 0; e < 2; e++) {
        const v = s * 2 + e;
        for (let c = 0; c < 4; c++) seed[v * 4 + c] = seeds[s * 4 + c];
        end[v] = e;
        color[v * 3] = rgb[0]; color[v * 3 + 1] = rgb[1]; color[v * 3 + 2] = rgb[2];
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 6), 3));
    g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 4));
    g.setAttribute('aEnd', new THREE.BufferAttribute(end, 1));
    g.setAttribute('aColor', new THREE.BufferAttribute(color, 3));
    return g;
  }, [count]);

  const mat = useMemo(() => new THREE.ShaderMaterial({
    uniforms: {
      uTravel: { value: 0 }, uLen: { value: 0 }, uAlpha: { value: 0 },
      uNear: { value: STREAKS.NEAR }, uFar: { value: STREAKS.FAR },
    },
    vertexShader: vert,
    fragmentShader: frag,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    depthTest: true,
  }), []);

  useEffect(() => () => { geo.dispose(); mat.dispose(); }, [geo, mat]);

  useFrame(() => {
    const line = lineRef.current;
    if (!line) return;
    const c = sceneRefs.cine;
    if (!c.on || !(c.warp > 0)) {
      if (line.visible) line.visible = false;
      return;
    }
    const u = mat.uniforms;
    u.uTravel.value = streakTravel(c.t);
    u.uLen.value = streakLength(c.warp);
    u.uAlpha.value = streakAlpha(c.warp);
    line.visible = u.uAlpha.value > 0.003;
  });

  return (
    <lineSegments name="cine-warp-streaks" ref={lineRef} geometry={geo} material={mat} visible={false} frustumCulled={false} renderOrder={5} />
  );
}
