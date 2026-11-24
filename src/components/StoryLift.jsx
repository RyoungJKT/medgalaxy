import { useEffect, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import useStore from '../store';
import { sceneRefs } from '../sceneRefs';
import { isMob } from '../utils/helpers';
import { storyLiftFor, liftStep } from '../utils/storyLift';

// Moves the scene up the screen while a short story's caption would stand
// over its sphere (utils/storyLift.js). The move is a view offset on the
// camera: the camera keeps its place and its aim, and every name and card
// that follows a sphere follows it still, because they all read the camera's
// own projection. Nothing is set while no story plays.
export default function StoryLift() {
  const cur = useRef(0);
  const applied = useRef(null);   // 'w,h,lift' last given to the camera, or null
  const mob = useRef(null);

  useFrame((state, delta) => {
    const s = useStore.getState();
    const { camera, size } = state;
    if (mob.current === null) mob.current = isMob();
    const top = s.storyActive ? sceneRefs.storyCaptionTop : -1;
    const target = storyLiftFor({ height: size.height, captionTop: top, mobile: mob.current });
    if (cur.current === 0 && target === 0) {
      if (applied.current !== null) { camera.clearViewOffset(); applied.current = null; }
      return;
    }
    cur.current = liftStep(cur.current, target, Math.min(delta, 0.05));
    if (cur.current === 0) { camera.clearViewOffset(); applied.current = null; return; }
    const key = `${size.width},${size.height},${cur.current.toFixed(2)}`;
    if (key !== applied.current) {
      camera.setViewOffset(size.width, size.height, 0, cur.current, size.width, size.height);
      applied.current = key;
    }
  });

  useEffect(() => () => {
    const cam = sceneRefs.camera;
    if (applied.current !== null && cam && cam.clearViewOffset) cam.clearViewOffset();
  }, []);

  return null;
}
