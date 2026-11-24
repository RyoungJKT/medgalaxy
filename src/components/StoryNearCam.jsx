import { useEffect } from 'react';
import useStore from '../store';
import { sceneRefs } from '../sceneRefs';

// While one of the six short stories plays, the camera may sit closer to a
// sphere than the controls otherwise let it. A story frames its disease from
// eight times the sphere's radius (framing.js), which for a disease with few
// deaths is a few units; the controls' own nearest distance (50) held the
// camera back there, and the sphere stayed a dot: Cystic Fibrosis filled 3
// percent of the frame's height where Sepsis filled 22. The limit is lowered
// when a story starts and put back when it ends. A story that runs to its end
// or is left with Escape hands the limit back after the camera has flown
// home, so nothing jumps.
//
// "To the edge" lowers the same limit for its last stop and puts it back
// itself (MinuteStory.jsx); a short story has ended before that film starts.
export const STORY_NEAR = 2;

export function nearCamApply(ctl, on, saved) {
  if (!ctl || typeof ctl.minDistance !== 'number') return saved;
  if (on && saved == null) {
    const was = ctl.minDistance;
    ctl.minDistance = Math.min(was, STORY_NEAR);
    return was;
  }
  if (!on && saved != null) {
    ctl.minDistance = saved;
    return null;
  }
  return saved;
}

export default function StoryNearCam() {
  useEffect(() => {
    let saved = null;
    const apply = (on) => { saved = nearCamApply(sceneRefs.controls, on, saved); };
    apply(!!useStore.getState().storyActive);
    const unsub = useStore.subscribe((s) => s.storyActive, (id) => apply(!!id));
    return () => { unsub(); apply(false); };
  }, []);
  return null;
}
