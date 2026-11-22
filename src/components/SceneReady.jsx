// Publishes the moment the scene is ready to be watched (src/utils/sceneReady.js)
// as the store's `sceneReady`, once. Renders nothing.
import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import useStore from '../store';
import { readyStep } from '../utils/sceneReady';

export default function SceneReady() {
  const ref = useRef({ run: 0, elapsed: 0, last: null, done: false });

  useFrame(() => {
    const r = ref.current;
    if (r.done) return;
    const now = performance.now();
    const dt = r.last == null ? 0 : now - r.last;
    r.last = now;
    if (readyStep(r, dt)) {
      r.done = true;
      useStore.getState().markSceneReady();
    }
  });

  return null;
}
