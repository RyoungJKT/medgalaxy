import React, { useRef, useEffect } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { EffectComposer, Bloom, DepthOfField, Vignette } from '@react-three/postprocessing';
import * as THREE from 'three';
import gsap from 'gsap';
import useStore from '../store';
import { sceneRefs } from '../sceneRefs';
import { TIER, CFG } from '../utils/tiers';
import { DUR } from '../utils/motion';
import { FLAGS } from '../utils/urlFlags';
import { bloomWanted, dofWanted, createBloomLatch, makeRestable } from '../utils/postfxGate';
import { focusFor } from '../utils/dofFocus';
import { nR } from '../utils/helpers';
import { VIGNETTE } from '../utils/sharpLinks';

const _target = new THREE.Vector3();
const _camPos = new THREE.Vector3();
const _focus = { distance: 0, range: 1 };

// Tier-based bokeh caps
const MAX_BOKEH = TIER === 'HIGH' ? 3.0 : 2.0;
// Render DOF at reduced resolution (half for MEDIUM, two-thirds for HIGH)
const DOF_RES_SCALE = FLAGS.dofres !== null ? FLAGS.dofres : (TIER === 'HIGH' ? 0.667 : 0.5);
// Between the scene's frame callbacks (priority 0) and the composer's render
// (EffectComposer renderPriority 1). Rendering is already manual because the
// composer's callback has a positive priority, so this changes no render path.
const POSTFX_PRIORITY = 0.5;
// It relies on the composer rendering at priority 1: with enabled={false} on
// the composer, nothing would draw the scene at all.

export default function PostFX() {
  const dofRef = useRef();
  const curBokeh = useRef(0);
  const composerRef = useRef();
  const bloomRef = useRef();
  const bloomLatch = useRef(null);
  if (!bloomLatch.current) bloomLatch.current = createBloomLatch();
  const gateIn = useRef({ ignite: 0, flash: false, litMax: 0 });
  const gl = useThree((st) => st.gl);

  // Development aid for tools/scan-bloom.mjs: the largest colour value in the
  // finest bloom blur level (the half-resolution map the pass adds to the
  // frame, before intensity), read back from the GPU. Holds the last frame
  // bloom rendered. Slow (a full read of a float buffer); never called by the
  // page itself.
  useEffect(() => {
    sceneRefs.postfx.bloomPeak = () => {
      const e = bloomRef.current;
      if (!e) return 0;
      const rt = e.mipmapBlurPass && e.mipmapBlurPass.enabled ? e.mipmapBlurPass.renderTarget : e.renderTarget;
      const ctx = gl.getContext();
      const w = rt.width, h = rt.height;
      const buf = new Float32Array(w * h * 4);
      const prev = gl.getRenderTarget();
      gl.setRenderTarget(rt);
      ctx.readPixels(0, 0, w, h, ctx.RGBA, ctx.FLOAT, buf);
      gl.setRenderTarget(prev);
      let peak = 0;
      for (let i = 0; i < buf.length; i += 4) {
        const m = buf[i] > buf[i + 1] ? (buf[i] > buf[i + 2] ? buf[i] : buf[i + 2]) : (buf[i + 1] > buf[i + 2] ? buf[i + 1] : buf[i + 2]);
        if (m > peak) peak = m;
      }
      return peak;
    };
    return () => {
      delete sceneRefs.postfx.bloomPeak;
      sceneRefs.composer = null;
    };
  }, [gl]);

  useEffect(() => {
    const c = composerRef.current;
    sceneRefs.composer = c ?? null;
    if (!c || !c.passes) return;
    // Task 2 (2026-09-10 plan): the warm ignite gradient bands in 8-bit; the
    // post chain's own dithering removes it for free.
    for (const p of c.passes) {
      if ('dithering' in p) p.dithering = true;
      else if (p.fullscreenMaterial) p.fullscreenMaterial.dithering = true;
    }
    // No dependency array on purpose: the composer rebuilds its passes when
    // its children change, and a mount-only effect would leave those fresh
    // passes undithered. The loop is idempotent, so running it on every render
    // costs a walk of three passes and always leaves the chain dithered.
  });

  if (TIER === 'LOW') return null;

  useFrame((state, delta) => {
    // Task 4 (2026-11-22 plan): bloom and depth of field rest while they have
    // nothing to show. Both stay in the one EffectPass (toggling an effect
    // would rebuild the merged shader): a resting effect skips its own update
    // and an existing uniform makes its share exact. Bloom: intensity 0, so
    // the ADD blend adds exactly 0. Depth of field: blend opacity 0, so the
    // NORMAL blend returns exactly its input whatever the stale buffers hold.
    // setSize is never skipped, so a resize while resting is kept.
    // This callback runs at priority 0.5 (see below): after every scene
    // callback at 0, including OvertureSequence (which writes `fx.ignite` and
    // mounts after PostFX) and TimeMachine (`postfx.flash`), and before the
    // composer renders at 1. So the gate sees this frame's inputs, and bloom
    // is awake on the first frame of the ignition and of the 2020 flash.
    const pfx = sceneRefs.postfx;
    const gin = gateIn.current;
    gin.ignite = sceneRefs.fx.ignite;
    gin.flash = !!pfx.flash;
    const story = sceneRefs.story;
    gin.litMax = story.on ? story.litMax : 0;
    const bloomGate = bloomLatch.current.step(bloomWanted(useStore.getState(), gin), state.clock.elapsedTime);
    // forceBloom: harness only (tools/scan-bloom.mjs --always), keeps bloom
    // rendering so bloomPeak() stays meaningful while the gate is recorded.
    const bloomRun = bloomGate || !!pfx.forceBloom;
    const bloom = bloomRef.current;
    const bloomCtl = makeRestable(bloom);
    if (bloomCtl) {
      bloomCtl.set(bloomRun);
      bloom.intensity = bloomRun ? CFG.bloom.intensity : 0;
    }
    pfx.bloomGate = bloomGate;
    pfx.bloomOn = bloomRun;

    const effect = dofRef.current;
    if (!effect) return;

    const { selectedNode, curPos, spotlightActive, storyActive } = useStore.getState();
    const cam = sceneRefs.camera;

    // Task 1 (2026-09-10 plan): the DOF used to be suppressed whenever the
    // camera had moved more than 0.01 units since last frame, or whenever a
    // flyTarget was set (and flyTarget is never cleared after a fly lands).
    // Camera breathing tripped the first test every frame, so the rack never
    // happened on a plain click. Ownership is the test now: a hand on the
    // controls or a live tween suppresses it; ambient motion does not.
    // A running story owns the frame: its supernova has just revealed the
    // subject's neighbors and link arcs, and racking the bokeh in on the
    // subject alone would blur the very thing the step is making visible.
    const tweening = cam ? gsap.isTweening(cam.position) : false;
    const suppress = sceneRefs.cameraOwner === 'user' || tweening || spotlightActive || !!storyActive;

    // Critically damped approach with a 160 ms time constant: 95 percent of the
    // rack lands inside DUR.slow (480 ms), the sanctioned instrument duration.
    const dt = delta > 0.05 ? 0.05 : delta;
    const k = 1 - Math.exp(-dt / (DUR.slow / 3000));

    if (selectedNode && cam && !suppress) {
      const pos = curPos[selectedNode.index];
      _target.set(pos[0], pos[1], pos[2]);
      // Focus on the selected disease. The effect has no target of its own
      // (the component is given none), so the focus distance and range are
      // set here every frame; left at the component's defaults the focus sat
      // at the camera and the whole frame was blurred, the subject included.
      const nf = sceneRefs.nodeFrame;
      const rRing = selectedNode.disease ? nR(selectedNode.disease.papers) : 0;
      const rDrawn = nf ? nf.data[selectedNode.index * 4 + 3] : rRing;
      focusFor(cam.getWorldPosition(_camPos).distanceTo(_target), rDrawn, rRing, _focus);
      effect.cocMaterial.focusDistance = _focus.distance;
      effect.cocMaterial.focusRange = _focus.range;
      curBokeh.current += (MAX_BOKEH - curBokeh.current) * k;
    } else {
      curBokeh.current += (0 - curBokeh.current) * k;
    }

    if (curBokeh.current < 0.01) curBokeh.current = 0;
    effect.bokehScale = curBokeh.current;
    sceneRefs.postfx.bokeh = curBokeh.current;

    const dofRun = dofWanted(curBokeh.current);
    const dofCtl = makeRestable(effect);
    dofCtl.set(dofRun);
    effect.blendMode.opacity.value = dofRun ? 1 : 0;
    pfx.dofOn = dofRun;
  }, POSTFX_PRIORITY);

  return (
    <EffectComposer ref={composerRef} resolutionScale={DOF_RES_SCALE}>
      <Bloom ref={bloomRef} mipmapBlur intensity={CFG.bloom.intensity} levels={CFG.bloom.levels}
        luminanceThreshold={1.0} luminanceSmoothing={0.05} />
      <DepthOfField ref={dofRef} focusDistance={0} focusRange={1}
        bokehScale={0} resolutionScale={DOF_RES_SCALE} />
      <Vignette eskil={false} offset={VIGNETTE.offset} darkness={VIGNETTE.darkness} />
    </EffectComposer>
  );
}
