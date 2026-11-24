import { useRef, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import useStore from '../store';
import { TIER } from '../utils/tiers';
import { nR, neglectColor } from '../utils/helpers';
import { CC } from '../utils/constants';
import { ppd } from '../utils/captions';
import { igniteWeights } from '../utils/igniteWeights';
import { sceneRefs } from '../sceneRefs';
import { revealOf } from '../utils/revealStyles';

const PARTICLE_COUNT = TIER === 'HIGH' ? 200 : TIER === 'MEDIUM' ? 100 : 0;
const ORBIT_SCALE = 4.0; // orbit radius as multiple of node radius (scales with node size)
const CHARGE_TIGHTEN = 0.4; // how much dust tightens during charge (fraction of orbit)
const BURST_EXPAND = 2.5; // expansion multiplier during burst

function makeParticleTexture() {
  const c = document.createElement('canvas');
  c.width = 32; c.height = 32;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(16, 16, 0, 16, 16, 16);
  g.addColorStop(0, 'rgba(255,255,255,0.6)');
  g.addColorStop(0.4, 'rgba(255,255,255,0.15)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 32, 32);
  return new THREE.CanvasTexture(c);
}

export default function SupernovaDust() {
  const pointsRef = useRef();
  const opacityRef = useRef(0);
  const diseases = useStore(s => s.diseases);

  // Bottom-decile-of-papers-per-death membership (DIRECTION section 4:
  // "dust particles tint by the revealed disease's papers-per-death color on
  // the Attention Map scale, so a roulette landing on an overlooked disease
  // throws ember-red dust" — the same rule applies to the supernova reveal).
  const ember = useMemo(() => igniteWeights(diseases).ember, [diseases]);

  // Fix (review): the tint string (neglectColor(ppd(...)) or the category
  // color) only changes when the target disease changes, not every frame —
  // cached here instead of rebuilt on every one of PARTICLE_COUNT's frames.
  const tintCacheRef = useRef({ idx: -1, str: null });

  const { geo, seeds, tex } = useMemo(() => {
    if (PARTICLE_COUNT === 0) return { geo: null, seeds: null, tex: null };
    const positions = new Float32Array(PARTICLE_COUNT * 3);
    const seeds = [];
    for (let i = 0; i < PARTICLE_COUNT; i++) {
      // Random spherical distribution
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      const r = Math.random();
      seeds.push({ theta, phi, r, speed: 0.3 + Math.random() * 0.7, phase: Math.random() * Math.PI * 2 });
      positions[i * 3] = 0;
      positions[i * 3 + 1] = 0;
      positions[i * 3 + 2] = 0;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    return { geo: g, seeds, tex: makeParticleTexture() };
  }, []);

  useFrame((state) => {
    if (!geo || !pointsRef.current) return;

    const { supernovaPhase, supernovaTargetIdx, catPos, diseases, storyActive } = useStore.getState();
    // Keep dust visible during story mode even after supernova completes (until user advances)
    const storyHold = storyActive && supernovaTargetIdx >= 0;
    const active = storyHold || (supernovaPhase !== 'idle' && supernovaPhase !== 'complete' && supernovaTargetIdx >= 0);

    // The reveal in hand (or the last one, while a story holds on its
    // subject) says what this dust does: the site's own pulls it in and throws
    // it out; a 'quiet' one leaves it out until the name is up, then lets it
    // settle into its resting orbit; 'none' leaves it out.
    const orbit = revealOf(sceneRefs.reveal.key).orbitDust;
    const quiet = orbit !== 'burst';
    const waiting = supernovaPhase === 'prefocus' || (quiet && supernovaPhase === 'charge');

    // Fade opacity — hide during prefocus (camera flying to new node), fade in during charge
    const targetOpacity = (!active || waiting || orbit === 'none') ? 0 : 0.7;
    opacityRef.current += (targetOpacity - opacityRef.current) * 0.1;
    pointsRef.current.visible = opacityRef.current > 0.01;
    if (!pointsRef.current.visible) return;

    pointsRef.current.material.opacity = opacityRef.current;

    const idx = supernovaTargetIdx;
    if (idx < 0) return;

    const cx = catPos[idx][0], cy = catPos[idx][1], cz = catPos[idx][2];
    const nodeR = nR(diseases[idx].papers);

    // Scale particle size with nodeR so apparent screen size stays consistent
    // (sizeAttenuation divides by distance, which also scales with nodeR → cancels out)
    pointsRef.current.material.size = nodeR * 0.5;
    const t = state.clock.getElapsedTime();
    const positions = geo.attributes.position;

    // Compute dust behavior based on phase
    let radiusMult = 1.0;
    let speedMult = 1.0;

    if (quiet) {
      radiusMult = 1.5;
      speedMult = 0.5;
    } else if (supernovaPhase === 'charge') {
      radiusMult = 1.0 - CHARGE_TIGHTEN; // tighten
      speedMult = 1.5; // speed up orbital
    } else if (supernovaPhase === 'burst') {
      radiusMult = BURST_EXPAND;
      speedMult = 3.0;
    } else if (supernovaPhase === 'settle' || supernovaPhase === 'linkwave' || storyHold) {
      // storyHold: maintain settle params to avoid snap/stutter
      radiusMult = 1.5;
      speedMult = 0.5;
    }

    const baseR = nodeR * ORBIT_SCALE * radiusMult;

    for (let i = 0; i < PARTICLE_COUNT; i++) {
      const s = seeds[i];
      const orbitT = t * s.speed * speedMult + s.phase;
      const theta = s.theta + orbitT * 0.5;
      const phi = s.phi + Math.sin(orbitT * 0.3) * 0.3;
      const r = baseR * (0.3 + s.r * 0.7);

      positions.setXYZ(
        i,
        cx + r * Math.sin(phi) * Math.cos(theta),
        cy + r * Math.sin(phi) * Math.sin(theta),
        cz + r * Math.cos(phi)
      );
    }
    positions.needsUpdate = true;

    // Update color: category by default, ember-red neglect tint when this
    // node sits in the overlooked decile. Recomputed only when the target
    // index changes, not every frame.
    if (diseases[idx]) {
      const tc = tintCacheRef.current;
      if (tc.idx !== idx) {
        tc.idx = idx;
        tc.str = ember[idx] === 1 ? neglectColor(ppd(diseases[idx])) : CC[diseases[idx].category];
      }
      pointsRef.current.material.color.set(tc.str);
    }
  });

  if (PARTICLE_COUNT === 0) return null;

  return (
    <points ref={pointsRef} visible={false} frustumCulled={false}>
      <primitive object={geo} attach="geometry" />
      <pointsMaterial
        map={tex}
        size={3}
        transparent
        blending={THREE.AdditiveBlending}
        depthWrite={false}
        depthTest={false}
        opacity={0}
      />
    </points>
  );
}
