// Who may pick a sphere with the pointer. Nobody while the opening film or a
// self-playing story drives the camera and the caption: a click
// there would fly the camera off while the story keeps advancing underneath.
// Nobody either during the opening story's fade up (introFadeUp): the title
// click is often followed by a second click or tap in the dark.
export function pickBlocked(s, m, cine) {
  return !!s.overtureActive || !!s.storyActive || introFadeUp(m, cine);
}

// A press on a sphere that moved is a drag of the camera, not a pick. The 3D
// library calls the sphere click whenever the press and the release both land
// on spheres, however far apart, so a visitor spinning the galaxy used to
// select whatever sphere the release ended over. `delta` is the distance in
// px between the press and the release, as the library hands it to the click;
// the slop is the one CameraRig uses to say a hand took the camera (a click
// or a tap routinely carries a few px). An unknown distance never blocks a
// pick.
export const PRESS_SLOP = { touch: 10, mouse: 4 };
export function pressWasDrag(delta, pointerType) {
  if (!Number.isFinite(delta)) return false;
  return delta > (pointerType === 'touch' ? PRESS_SLOP.touch : PRESS_SLOP.mouse);
}

// The opening story (kind 'intro') is fading up from the dark the title
// leaves: asked for and not yet begun by its engine (`cine.on` false), or
// begun with its sheet (`cine.dip`) still above 0. `m` is useMinute's state,
// `cine` sceneRefs.cine. While true, a sphere pick is ignored and a wheel or
// a drag is not a hand on the camera (CameraRig's takeHand). Every other kind
// of story, and the opening after its fade up, are left to their own rules.
export function introFadeUp(m, cine) {
  if (!m || !m.active || m.kind !== 'intro') return false;
  return !cine || !cine.on || cine.dip > 0;
}

// A double click resets the view (deselect and fly back). During the film it
// is a skip, nothing else; during a story it is two ignored clicks, so it
// does nothing either (Escape, a caption click or the story's end leave it).
// The opening's fade up ignores it the same way.
export function doubleClickReset(s, m, cine) {
  if (s.overtureActive || s.storyActive || introFadeUp(m, cine)) return;
  closeWhatIsOpen(s);
  // Deselect node and fly back
  s.deselect();
}

// What both resets close before the camera moves.
function closeWhatIsOpen(s) {
  // Stop spotlight
  if (s.spotlightActive) { s.setSpotlightActive(false); s.setSpotlightCaption(''); }
  // Close overlays
  if (s.activeMode) s.setActiveMode(null);
  // Exit neglect mode
  if (s.neglectMode) s.setNeglectMode(false);
  // Reset connection focus
  s.setConnFocusIdx(-1);
}

// The "Reset view" button at the end of home's story row (StoryChips.jsx).
// It closes what a double click closes, and the camera goes back to the view
// home opens on: centred, at home's distance and at home's viewing height
// (store.homeView; a double click keeps the height the camera has). Ignored
// where a double click is. Returns whether it ran.
export function resetView(s, m, cine) {
  if (s.overtureActive || s.storyActive || introFadeUp(m, cine)) return false;
  closeWhatIsOpen(s);
  s.homeView();
  return true;
}
