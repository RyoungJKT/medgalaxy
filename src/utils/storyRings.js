// The white rings in the six short stories (the row at the foot of the page),
// pure. A ring is the size the disease's sphere has by research papers; it
// shows wherever spheres are sized by deaths. A story never said what a ring
// was, and a ring wider than its sphere sent the camera back until the whole
// ring fitted, which left the sphere small. So a short story draws no ring on
// any sphere: where it compares research papers with deaths, its caption
// draws them as symbols instead (utils/storyPicture.js), and the camera
// frames the sphere alone (framing.js, `ring: false`).
//
// A disease with no sphere in the deaths sizes (no death count, or a count of
// zero) is drawn as its ring alone, so it keeps that ring, faint, rather than
// leaving the map.
//
// "One minute" and "To the edge" are not these stories: their own words say
// what the rings are as the rings come on, and they are left as they were.

// How strongly a ring with no sphere is drawn while a story plays.
export const RING_REST_FAINT = 0.4;
// Seconds a ring takes to fade out or back in.
export const RING_GATE_S = 0.4;

// The disease a story is on: the one being revealed, else the one selected.
// -1: none (the story is leaving).
export function storySubject(state) {
  if (!state || !state.storyActive) return -1;
  if (state.supernovaTargetIdx >= 0) return state.supernovaTargetIdx;
  return state.selectedNode ? state.selectedNode.index : -1;
}

// What a disease's ring is multiplied by: 1 outside a story.
export function ringGateTarget(inStory, hasBall) {
  if (!inStory) return 1;
  return hasBall ? 0 : RING_REST_FAINT;
}

// One frame of the fade toward `target`.
export function gateStep(value, target, dt, seconds = RING_GATE_S) {
  if (value === target) return target;
  const step = seconds > 0 ? dt / seconds : 1;
  return value < target ? Math.min(target, value + step) : Math.max(target, value - step);
}
