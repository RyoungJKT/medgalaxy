import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import useStore from '../store';
import { gravOwnedNodes } from './GravityLens';
import { isMob } from '../utils/helpers';
import { storySubject } from '../utils/storyRings';
import { IDLE_AMP } from '../utils/idle';

export default function IdleDrift() {
  const phasesRef = useRef(null);
  const blendRef = useRef(0);
  const mobRef = useRef(null);

  useFrame((state, delta) => {
    const store = useStore.getState();
    const { activeMode, curPos, catPos, diseases, introPhase, roulettePhase,
            overtureActive, selectedNode, storyActive } = store;
    if (activeMode) { blendRef.current = 0; return; }
    if (roulettePhase !== 'idle') { blendRef.current = 0; return; }
    // The overture owns the field; drift eases back in from zero after it.
    if (overtureActive) { blendRef.current = 0; return; }
    if (introPhase < 5) return;

    const count = diseases.length;
    const t = state.clock.getElapsedTime();
    const dt = Math.min(delta, 0.05); // clamp to avoid jumps after tab switch

    if (!phasesRef.current || phasesRef.current.length !== count) {
      phasesRef.current = diseases.map(() => Math.random() * Math.PI * 2);
    }

    if (blendRef.current < 1) blendRef.current = Math.min(1, blendRef.current + 1.5 * dt);
    const bl = blendRef.current;
    const ph = phasesRef.current;
    const lerpRate = 1 - Math.pow(0.3, dt); // ~0.02 at 60fps, scales with frame rate

    // On a phone the tapped disease glides to its resting place, where the
    // camera looks, and holds still there. Its card sits across the foot of
    // the screen (ui/Tooltip.jsx), and a small sphere, seen from as close as
    // the camera goes to it, idles over a good part of the screen: it would
    // slide under the card.
    // A short story's disease holds still too, on every screen: the camera
    // looks at its resting place, and left to idle it slid behind the
    // story's caption while the caption was being read.
    if (mobRef.current === null) mobRef.current = isMob();
    const held = storyActive ? storySubject(store)
      : mobRef.current && selectedNode ? selectedNode.index : -1;

    for (let i = 0; i < count; i++) {
      if (gravOwnedNodes.has(i)) continue;
      const a = i === held ? 0 : bl;
      const tx = catPos[i][0] + Math.sin(t * 0.347 + ph[i]) * IDLE_AMP[0] * a;
      const ty = catPos[i][1] + Math.cos(t * 0.289 + ph[i] * 1.3) * IDLE_AMP[1] * a;
      const tz = catPos[i][2] + Math.sin(t * 0.231 + ph[i] * 0.7) * IDLE_AMP[2] * a;
      curPos[i][0] += (tx - curPos[i][0]) * lerpRate;
      curPos[i][1] += (ty - curPos[i][1]) * lerpRate;
      curPos[i][2] += (tz - curPos[i][2]) * lerpRate;
    }
  }, -2);

  return null;
}
