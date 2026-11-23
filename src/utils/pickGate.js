// Who may pick a sphere with the pointer. Nobody while the opening film, the
// roulette or a self-playing story drives the camera and the caption: a click
// there would fly the camera off while the story keeps advancing underneath.
export function pickBlocked(s) {
  return !!s.overtureActive || (s.roulettePhase ?? 'idle') !== 'idle' || !!s.storyActive;
}

// A double click resets the view (deselect and fly back). During the film it
// is a skip, nothing else; during a story it is two ignored clicks, so it
// does nothing either (Escape, a caption click or the story's end leave it).
export function doubleClickReset(s) {
  if (s.overtureActive || s.storyActive) return;
  // Cancel roulette if active
  if (s.roulettePhase !== 'idle') { s.deselect(); s.stopRoulette(); return; }
  // Stop spotlight
  if (s.spotlightActive) { s.setSpotlightActive(false); s.setSpotlightCaption(''); }
  // Close overlays
  if (s.activeMode) s.setActiveMode(null);
  // Exit neglect mode
  if (s.neglectMode) s.setNeglectMode(false);
  // Reset connection focus
  s.setConnFocusIdx(-1);
  // Deselect node and fly back
  s.deselect();
}
