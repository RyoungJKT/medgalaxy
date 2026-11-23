import React, { Suspense, useEffect, useCallback } from 'react';
import { Canvas } from '@react-three/fiber';
import * as THREE from 'three';
import { TIER, CFG } from './utils/tiers';
import { isMob } from './utils/helpers';
import useStore from './store';
import DiseaseNodes from './components/DiseaseNodes';
import Rings from './components/Rings';
import DataParticles from './components/DataParticles';
import StageGround from './components/StageGround';
import TimeMachine from './components/TimeMachine';
import EdgeNetwork from './components/EdgeNetwork';
import GlowSprites from './components/GlowSprites';
import CameraRig from './components/CameraRig';
import IdleDrift from './components/IdleDrift';
import BackgroundParticles from './components/BackgroundParticles';
import HtmlOverlay from './components/HtmlOverlay';
import HighlightSystem from './components/HighlightSystem';
import StoryEngine, { leaveStory, isControl } from './components/StoryEngine';
import ExplodeView from './components/ExplodeView';
import ConnectionsView from './components/ConnectionsView';
import VelocityMap from './components/VelocityMap';
import Spotlight from './components/Spotlight';
import PostFX from './components/PostFX';
import SelectionRipple from './components/SelectionRipple';
import GhostShells from './components/GhostShells';
import IntroSequence from './components/IntroSequence';
import AssemblyFlight from './components/AssemblyFlight';
import OvertureSequence, { skipGesture } from './components/OvertureSequence';
import MinuteStory from './components/MinuteStory';
import { useMinute } from './minuteStore';
import AdaptiveDpr from './components/AdaptiveDpr';
import SceneReady from './components/SceneReady';
import GravityLens from './components/GravityLens';
import GalaxyRoulette from './components/GalaxyRoulette';
import RouletteDust from './components/RouletteDust';
import SupernovaReveal from './components/SupernovaReveal';
import SupernovaDust from './components/SupernovaDust';
import { sceneRefs } from './sceneRefs';

export default function App() {
  const rawMax = useStore(s => s.rawMax);
  const mob = isMob();
  const camDist = rawMax ? rawMax * (mob ? 2.4 : 1.4) : 900;

  // Single click on blank area: deselect + fly back (only on clean click, not drag)
  const pointerDownRef = React.useRef({ x: 0, y: 0, time: 0 });
  const handlePointerMissed = useCallback((e) => {
    const dx = e.clientX - pointerDownRef.current.x;
    const dy = e.clientY - pointerDownRef.current.y;
    const dt = Date.now() - pointerDownRef.current.time;
    // Only treat as click if mouse barely moved and was quick
    if (Math.abs(dx) > 5 || Math.abs(dy) > 5 || dt > 300) return;
    // Only left click
    if (e.button !== 0) return;
    const s = useStore.getState();
    if (s.overtureActive) return;
    if (s.roulettePhase !== 'idle') return;
    if (s.activeMode === 'connections') {
      s.setConnFocusIdx(-1);
      s.setActiveMode(null);
      s.deselect();
      return;
    }
    if (s.selectedNode) s.deselect();
  }, []);

  // Double-click to reset view (deselect + fly back to origin)
  const handleDoubleClick = useCallback(() => {
    const { deselect, setActiveMode, activeMode, selectedNode,
      spotlightActive, setSpotlightActive, setSpotlightCaption,
      storyActive, setStoryActive,
      setStoryCaption, setStoryStep, setStoryVisible,
      setNeglectMode, neglectMode, setConnFocusIdx,
      roulettePhase, stopRoulette, overtureActive } = useStore.getState();
    // The film owns the scene; a double-click there is a skip, nothing else
    if (overtureActive) return;
    // Cancel roulette if active
    if (roulettePhase !== 'idle') { deselect(); stopRoulette(); return; }
    // Stop spotlight
    if (spotlightActive) { setSpotlightActive(false); setSpotlightCaption(''); }
    // Stop story
    if (storyActive) { setStoryActive(null); setStoryCaption(''); setStoryStep(0); setStoryVisible(true); }
    // Close overlays
    if (activeMode) setActiveMode(null);
    // Exit neglect mode
    if (neglectMode) setNeglectMode(false);
    // Reset connection focus
    setConnFocusIdx(-1);
    // Deselect node and fly back
    deselect();
  }, []);

  // Any input during the film asks to skip. Capture phase so it fires before
  // anything else can consume the event; never preventDefault, the gesture
  // still belongs to the page (and to OrbitControls).
  // One gesture is one ask (skipGesture): a held key, a wheel stream, a
  // double click and the two events of one touch each count once.
  useEffect(() => {
    const st = {};
    const ask = (e) => {
      if (e.type !== 'wheel') sceneRefs.pressAt = performance.now();
      const s = useStore.getState();
      if (!s.overtureActive) return;
      // A key pressed on a focused control (the home buttons that arrive in
      // the film's last seconds) belongs to that control, not to the skip.
      if (e.type === 'keydown' && isControl(e.target)) return;
      if (skipGesture(e, st, performance.now())) s.skipOverture();
    };
    const opts = { capture: true, passive: true };
    window.addEventListener('pointerdown', ask, opts);
    window.addEventListener('keydown', ask, opts);
    window.addEventListener('wheel', ask, opts);
    window.addEventListener('touchstart', ask, opts);
    return () => {
      window.removeEventListener('pointerdown', ask, opts);
      window.removeEventListener('keydown', ask, opts);
      window.removeEventListener('wheel', ask, opts);
      window.removeEventListener('touchstart', ask, opts);
    };
  }, []);

  // Escape key to exit focus view, close overlays, stop tours
  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key !== 'Escape') return;
      const s = useStore.getState();
      // Escape during the film asks to leave; it still gets the thesis
      if (s.overtureActive) { s.skipOverture(); return; }
      // "One minute" leaves at once: the camera glides home, the channels
      // ease to rest (MinuteStory.jsx answers the stop).
      if (useMinute.getState().active) { useMinute.getState().stop(); return; }
      // A story leaves through its one exit, mid-reveal included: nothing
      // selected, the camera home, the chips back.
      if (s.storyActive) { leaveStory(); return; }
      // Cancel supernova
      if (s.supernovaPhase !== 'idle' && s.supernovaPhase !== 'complete') {
        s.cancelSupernova();
        return;
      }
      // Cancel roulette (highest priority)
      if (s.roulettePhase !== 'idle') {
        if (!s.selectedNode) s.deselect(); // only deselect if no winner selected yet
        s.stopRoulette();
        return;
      }
      // Exit connections hub view — reset everything at once
      if (s.activeMode === 'connections') {
        s.setConnFocusIdx(-1);
        s.setActiveMode(null);
        s.deselect();
        return;
      }
      // Close sidebar (deselect node) first
      if (s.selectedNode) { s.deselect(); return; }
      // Close overlay modals
      if (s.activeMode) { s.setActiveMode(null); return; }
      // Stop spotlight
      if (s.spotlightActive) { s.setSpotlightActive(false); s.setSpotlightCaption(''); return; }
      // Exit neglect mode
      if (s.neglectMode) { s.setNeglectMode(false); return; }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  return (
    <div
      style={{ width: '100%', height: '100%', position: 'relative' }}
      onPointerDown={(e) => { pointerDownRef.current = { x: e.clientX, y: e.clientY, time: Date.now() }; }}
      onDoubleClick={handleDoubleClick}
    >
      <Canvas
        dpr={[1, CFG.dprCap]}
        camera={{
          fov: 60,
          near: 1,
          // 8 R0, not 4 (ADDENDUM 1 section 3). Beat 0's spawn shell reaches
          // 4.3 R0 from the origin with the camera 2.9 R0 out behind it, so at
          // 4 R0 fifty-two of the 153 instances began the assembly beyond the
          // far plane: hard-clipped, then popping into existence as they
          // crossed it, which is precisely what "nothing appears from nothing"
          // forbids. It also un-clips the background star shell, which lives at
          // 4.0 to 5.2 R0 from the origin and had always been partly cut.
          //
          // 9.6 R0, not 8 (ADDENDUM 1 section 4 item 2). The star field is now
          // three shells and the outermost reaches 6.57 R0 from the origin, so
          // from beat 0's 2.9 R0 seat its far hemisphere needs 9.47 R0 of
          // depth; at 8 R0 thirty-odd of its hundred points were cut, and a
          // backdrop with a hole in it during the assembly is the one frame
          // where the eye has nothing else to look at. Near stays 1, so the
          // depth ratio moves 12,000:1 to 14,400:1 — no measurable change to
          // the precision the nodes (all inside 2 R0) actually use.
          far: camDist * 9.6,
          position: [0, 0, camDist],
        }}
        gl={{
          antialias: true,
          alpha: true,
          toneMapping: THREE.ACESFilmicToneMapping,
          toneMappingExposure: mob ? 1.4 : 1.1,
        }}
        style={{ background: '#06080d' }}
        onCreated={({ gl }) => { sceneRefs.canvasElement = gl.domElement; }}
        onPointerMissed={handlePointerMissed}
      >
        <ambientLight intensity={mob ? 0.6 : 0.3} />
        <pointLight intensity={mob ? 1.2 : 0.6} position={[0, 0, 0]} />
        <directionalLight
          color={mob ? 0xffffff : 0x6699cc}
          intensity={mob ? 1.0 : 0.3}
          position={[-200, 250, 300]}
        />
        {mob && (
          <directionalLight
            color={0xffffff}
            intensity={0.5}
            position={[200, -100, -200]}
          />
        )}

        <Suspense fallback={null}>
          <AdaptiveDpr />
          {/* Counts steady frames inside the same Suspense as the scene, so the
              fly-in never starts behind a frame that is still compiling. */}
          <SceneReady />
          <StageGround />
          <TimeMachine camDist={camDist} />
          {/* Beat 0's flight driver mounts before DiseaseNodes on purpose: its
              effect publishes sceneRefs.assembly, which DiseaseNodes' own init
              effect reads to place all 153 instances at their spawns on the
              very first frame (ADDENDUM 1 section 3, first-frame integrity). */}
          <AssemblyFlight camDist={camDist} />
          <DiseaseNodes />
          <Rings />
          <DataParticles />
          <EdgeNetwork />
          <GlowSprites />
          <CameraRig camDist={camDist} />
          <IdleDrift />
          <GravityLens />
          <BackgroundParticles camDist={camDist} />
          <HighlightSystem />
          <StoryEngine />
          <ExplodeView />
          <ConnectionsView />
          <VelocityMap />
          <Spotlight />
          <PostFX />
          <SelectionRipple />
          <GhostShells />
          <IntroSequence />
          <OvertureSequence camDist={camDist} />
          <MinuteStory camDist={camDist} />
          <GalaxyRoulette />
          <RouletteDust />
          <SupernovaReveal />
          <SupernovaDust />
        </Suspense>
      </Canvas>

      <HtmlOverlay />
    </div>
  );
}
