// When bloom and depth of field have something to show (2026-11-22 plan,
// Task 4). Both effects stay in the one EffectPass for the whole session: a
// resting effect only skips its own update (bloom's 14 blur draws, depth of
// field's 11) and a uniform it already has makes its share of the merged
// shader exact (bloom intensity 0, depth of field blend opacity 0). Adding,
// removing or toggling an effect would rebuild that shader and stall a frame.

// Bloom's luminance threshold is 1.0, reserved for the film's ignition ramp.
// Everything else that could reach it wakes bloom here; the list is wide on
// purpose, so bloom rests only at home with nothing selected, in the Time
// Machine (outside the 2020 white-core flash) and in the film before the
// burn. `s` is the store state; `fx` carries `ignite` (sceneRefs.fx.ignite)
// and `flash` (sceneRefs.postfx.flash, true while TimeMachine's flash draws),
// and `litMax` (sceneRefs.story.litMax while the story is on, else 0: the
// story's ignition is the only thing it adds above the threshold).
export function bloomWanted(s, fx) {
  return (
    (!!fx && fx.ignite > 0.001) ||
    (!!fx && fx.litMax > 0.001) ||
    (!!fx && !!fx.flash) ||
    // 'complete' counts as idle, the same test every supernova consumer uses
    // (GlowSprites, HighlightSystem, SupernovaDust): it draws nothing, and a
    // cancel leaves it there with no timer back to 'idle'.
    (s.supernovaPhase !== 'idle' && s.supernovaPhase !== 'complete') ||
    !!s.storyActive ||
    !!s.selectedNode ||
    s.activeMode === 'connections' ||
    s.roulettePhase !== 'idle' ||
    !!s.spotlightActive
  );
}

// Depth of field shows only while its bokeh is above zero.
export function dofWanted(bokeh) {
  return bokeh > 0;
}

// Bloom keeps running this long (seconds) after it stops being wanted, so a
// glow that fades out over a few frames is never cut.
export const BLOOM_HOLD = 0.5;

// step(wanted, t) -> whether bloom runs this frame, t in seconds.
export function createBloomLatch(hold = BLOOM_HOLD) {
  let lastWanted = -Infinity;
  return {
    step(wanted, t) {
      if (wanted) lastWanted = t;
      return t - lastWanted <= hold;
    },
  };
}

// An effect that rests from its first frame never renders its internal
// passes, so their shaders would compile on the first wake (the ignition, a
// first click), stalling exactly the frame that matters. Its first
// WARM_FRAMES updates therefore run whatever it is told, with its
// contribution still held at exactly zero by the caller, so every program is
// built at load as it was before the gate.
export const WARM_FRAMES = 2;

// Wraps an effect's update so it can be skipped. Returns the control object;
// calling it again on the same effect returns the same control. Call
// `ctl.set(run)` once a frame before the effect renders: it returns whether
// update will run (`run`, or true while warming up). Only update is wrapped:
// setSize still runs while the effect rests, so it comes back at the right
// size after a resize that happened meanwhile.
export function makeRestable(effect, warmFrames = WARM_FRAMES) {
  if (!effect) return null;
  if (effect.__restGate) return effect.__restGate;
  const run = effect.update;
  const ctl = {
    awake: true,
    warm: warmFrames,
    set(want) {
      if (ctl.warm > 0) { ctl.warm--; ctl.awake = true; } else ctl.awake = !!want;
      return ctl.awake;
    },
  };
  effect.update = function gatedUpdate(...args) {
    if (ctl.awake) return run.apply(this, args);
    return undefined;
  };
  effect.__restGate = ctl;
  return ctl;
}
