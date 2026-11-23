// Focus back to the control that started a story, the tour or the minute.
// The band (HomeBand.jsx) unmounts while one plays, so the button that was
// pressed is gone and focus falls to the body; when the band comes back, the
// same control (found by its data-mg-start key) takes focus again, but only
// if focus is still on the body: never taken from where the visitor moved.
let pending = null;

// The visitor pressed the control with this key.
export function markStarter(key) { pending = key || null; }

// The press started nothing (a refused start): nothing to come back to.
export function clearStarter() { pending = null; }

// The band is back with its controls under `root`. Returns whether focus moved.
export function restoreStarter(root) {
  const key = pending;
  pending = null;
  if (!key || !root || typeof document === 'undefined') return false;
  const a = document.activeElement;
  if (a && a !== document.body && a !== document.documentElement) return false;
  const el = root.querySelector(`[data-mg-start="${key}"]`);
  if (!el || el.disabled) return false;
  el.focus({ preventScroll: true });
  return true;
}
