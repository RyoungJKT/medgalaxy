import { useMemo, useEffect, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import useStore from '../../store';
import { sceneRefs } from '../../sceneRefs';
import { TIER } from '../../utils/tiers';
import { ringPlane, rimDistance, waveFrontShare, waveFrontAlpha } from '../../utils/cineMap';

// "Fly to the edge v2": the deaths wave's front. One thin bright circle in
// ringPlane about the map's centre, at the leading edge of the band in which
// sizes change (cineMap.waveFrontShare of the rim's distance), shown only
// while the wave runs (0 < wave < 1). A sphere starts to take its deaths size
// only once this front has passed it (DiseaseNodes.jsx, the same wave through
// cineMap.waveEase). It fades in leaving the centre and out past the rim
// (cineMap.waveFrontAlpha).

const SEG = TIER === 'LOW' ? 64 : 128;
// Near white. Additive: where it crosses a flashing ring (0.5) or the route
// (0.5) the sum stays under the bloom threshold (0.45 + 0.5 < 1).
const COLOR = new THREE.Color('#f1f5f9');
const ALPHA = 0.45;
const X_AXIS = Object.freeze([1, 0, 0]);

export default function WaveFront() {
  const catPos = useStore((s) => s.catPos);
  const rim = useMemo(() => rimDistance(catPos), [catPos]);

  const { loop, plane } = useMemo(() => {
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
    return { loop: obj, plane: { u: [0, 0, 0], v: [0, 0, 0], n: [0, 0, 0] } };
  }, []);
  useEffect(() => () => { loop.geometry.dispose(); loop.material.dispose(); }, [loop]);

  // The play the unit circle was laid out for.
  const built = useRef(null);

  useFrame(() => {
    const cine = sceneRefs.cine;
    const data = sceneRefs.cineData;
    const w = cine && cine.on && data ? cine.wave : -1;
    if (!(w > 0 && w < 1)) {
      if (loop.visible) loop.visible = false;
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
      built.current = data;
    }
    loop.scale.setScalar(waveFrontShare(w) * rim);
    loop.material.opacity = ALPHA * waveFrontAlpha(w);
    loop.visible = true;
  });

  return <primitive object={loop} />;
}
