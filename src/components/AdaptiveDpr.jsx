import { useRef } from 'react';
import { useThree, useFrame } from '@react-three/fiber';
import useStore from '../store';
import { CFG } from '../utils/tiers';
import { sceneRefs } from '../sceneRefs';
import { createLoadGovernor, dprForLevel, countsAsEvidence } from '../utils/loadLevel';
import { createFrameStats } from '../utils/frameStats';
import { FLAGS } from '../utils/urlFlags';

// One pixel ratio, in every phase (Task 3, 2026-11-22 plan).
//
// The old version drew the film, the tour and every tween at a "motion" ratio
// of 1 and returned to the resting ratio afterwards. That split saved nothing:
// the effect chain's render target never followed the canvas down (the
// postprocessing wrapper resizes it only when the canvas's CSS size changes),
// so the scene was drawn at the resting size all the same and only the final
// blit to the canvas was smaller. Now the applied ratio is always
// dprForLevel(start, level), and the load level, raised by measured frame
// time on every valid frame, is what lowers it.
//
// The start ratio is the display's own, capped by the tier, read again every
// frame, so a move between a Retina panel and a 1x monitor is followed.
const GOVERNOR = { hitchSec: 0.25 };
const STATS_EVERY_SEC = 1;

const readStart = () => Math.min(
  typeof window !== 'undefined' && window.devicePixelRatio ? window.devicePixelRatio : 1,
  CFG.dprCap
);

export default function AdaptiveDpr() {
  const gl = useThree(s => s.gl);
  const governorRef = useRef(null);
  if (governorRef.current === null) governorRef.current = createLoadGovernor({ hitchSec: GOVERNOR.hitchSec });
  const statsRef = useRef(null);
  if (statsRef.current === null) statsRef.current = createFrameStats(STATS_EVERY_SEC);
  const startRef = useRef(readStart());
  const appliedRef = useRef(null);   // the ratio this component last applied
  const composerRef = useRef(null);  // the composer it last resized
  const sinceMount = useRef(0);
  const sinceChange = useRef(0);
  const sinceStats = useRef(0);
  const sentLevelRef = useRef(0);    // the last level written to the store

  useFrame((state, delta) => {
    const governor = governorRef.current;
    const load = sceneRefs.load;
    sinceMount.current += delta;
    sinceChange.current += delta;

    // Frame stats see every frame, valid or not: they report what the viewer
    // got, not what the governor may count.
    statsRef.current.push(delta);
    sinceStats.current += delta;
    if (sinceStats.current >= STATS_EVERY_SEC) {
      sinceStats.current = 0;
      const r = statsRef.current.read();
      sceneRefs.frame.fps = r.fps;
      sceneRefs.frame.ms = r.ms;
      sceneRefs.frame.worstMs = r.worstMs;
    }

    let level;
    if (FLAGS.level !== null) {
      // Pinned from the address: one fixed level for a measurement run.
      level = FLAGS.level;
      load.locked = true;
    } else {
      const valid = countsAsEvidence({
        visible: typeof document === 'undefined' || document.visibilityState === 'visible',
        introStarted: useStore.getState().introStarted,
        sinceMountSec: sinceMount.current,
        sinceChangeSec: sinceChange.current,
        deltaSec: delta,
        hitchSec: GOVERNOR.hitchSec,
      });
      governor.sample(delta, valid);
      const g = governor.state();
      level = g.level;
      // A display capped below the budget: the governor gave the quality back
      // (level 0) and counts no more. The return is one more change of the
      // applied ratio, handled below like any other.
      load.capped = g.capped;
    }
    load.level = level;
    // The store hears of a level only when it changes; the first frame counts
    // as a change only when the level is not 0 (the store starts at 0).
    if (level !== sentLevelRef.current) {
      sentLevelRef.current = level;
      useStore.getState().setLoadLevel(level);
    }

    // The start ratio is read every frame, not on 'resize': a move between
    // displays changes devicePixelRatio without a 'resize' event in Chrome
    // (and a device-metrics change in the harness fires neither 'resize' nor
    // the resolution media query), and the read is one property per frame.
    startRef.current = readStart();
    const dpr = dprForLevel(startRef.current, level);
    const composer = sceneRefs.composer;
    // The renderer's ratio can also be set behind this component's back:
    // react-three-fiber re-applies its own ratio whenever the canvas's CSS size
    // changes. So the test is against the renderer, not only against the last
    // value applied here; a re-assertion is not counted as a switch.
    if (dpr !== appliedRef.current || gl.getPixelRatio() !== dpr) {
      const first = appliedRef.current === null;
      if (!first && dpr !== appliedRef.current) sceneRefs.dprState.switches++;
      appliedRef.current = dpr;
      // On the first frame the renderer usually holds this ratio already, and
      // re-applying it would reallocate the buffer for nothing.
      if (gl.getPixelRatio() !== dpr) {
        gl.setPixelRatio(dpr);
        // With no arguments the composer keeps the canvas's CSS size and
        // re-reads the renderer's drawing buffer size for its own buffers and
        // every pass, so the render target follows the ratio.
        composer?.setSize();
        // The change frame is expensive by definition (a reallocation), so
        // neither it nor the half second after it counts against the machine.
        governor.reset();
        sinceChange.current = 0;
      }
      composerRef.current = composer;
    } else if (composer !== composerRef.current) {
      // The composer was published (or rebuilt) after the ratio was applied:
      // bring its buffers to the current drawing buffer size.
      composer?.setSize();
      composerRef.current = composer;
    }

    load.dpr = dpr;
    sceneRefs.dprState.current = dpr;
    sceneRefs.dprState.rest = dpr;
    publish(governor, dpr);
  });

  return null;
}

// The governor's own state, mirrored onto the shared refs for the harness
// (tools/verify-dpr.mjs prints it). The published record is mutated in place
// so the harness holds one stable object.
function publish(governor, dpr) {
  const g = governor.state();
  const out = sceneRefs.dprState.governor;
  out.rest = dpr;
  out.strikes = g.strikes;
  out.lastMeanMs = g.lastMeanMs;
  out.capped = g.capped;
  out.meanAt = g.meanAt;
}
