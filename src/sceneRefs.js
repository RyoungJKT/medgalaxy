// Shared mutable refs for cross-component access (not reactive).
// These are plain module-level variables — no re-renders on assignment.
import { STAGE } from './utils/stage';

export const sceneRefs = {
  instancedMesh: null,
  edgeMesh: null,
  camera: null,
  controls: null,      // OrbitControls instance, published by CameraRig
  cameraJump: null,    // (x,y,z) => void — kills camera tweens and seats the camera
  canvasElement: null,
  introScales: null, // Float32Array from DiseaseNodes intro animation
  // Overture grade channels, driven by the cinematic sequence and copied into
  // the node shader uniforms every frame by DiseaseNodes.
  //   morphOverride: null | 0..1 papers→deaths radius blend owned by the overture
  //   ignite/desat/ember: 0..1 shader amounts (see plasma.frag.glsl section 8)
  //   glowSuppress: 0..1 fade on the additive glow sprites, which the shader
  //     desaturation path cannot reach (they would float as saturated halos
  //     over a graphite galaxy during beat 2).
  //   igniteContrast: exponent applied to each node's own ignite weight before
  //     the black-body ramp (1 = the raw weights). The hero's weight is exactly
  //     1.0, so raising the exponent leaves it untouched and pulls every other
  //     node's burn down — that is what keeps beat 2 a single flare instead of
  //     two comparable ones (review gate F4). Only meaningful while
  //     `ignite > 0`, i.e. inside the film.
  //   ground: the stage color this frame (src/utils/stage.js), read by
  //     StageGround (clear color) and DiseaseNodes (fog color).
  fx: { morphOverride: null, ignite: 0, desat: 0, ember: 0, glowSuppress: 0, igniteContrast: 1, ground: STAGE.base },
  // Velocity-matched handover: the overture's final glide writes its terminal
  // angular velocity here and CameraRig feeds it to the orbit controls, so the
  // film's motion continues into the instrument with no dead frame. `cancelled`
  // flips the moment the user grabs the controls.
  handover: { speed: null, cancelled: false },
  // Time Machine engine, owned + assigned by TimeMachine.jsx (Task 12). null
  // until that component mounts; DiseaseNodes guards with `tm && tm.active`
  // so a not-yet-mounted or inactive Time Machine is a no-op, falling back to
  // the normal papers/mortality morph radius.
  tm: null,
  // Beat 0's fly-in (ADDENDUM 1 section 3), owned + assigned by
  // AssemblyFlight.jsx. Null until that component mounts and inert once
  // `active` goes false, which is the whole rest of the session: DiseaseNodes
  // guards with `assembly && assembly.active` and otherwise composes matrices
  // exactly as it did before this wave. While active it carries this frame's
  // per-node flight position, scale multiplier, comet quaternion + stretch and
  // brightness, plus `t`/`seekT` so IntroSequence's phases share the flight's
  // clock and the verify harness can freeze beat 0 the way it freezes the film.
  assembly: null,
  // Kills the 5.2 s beat-0 camera drift tween, so a harness seek can seat the
  // camera analytically without the tween walking away from it.
  killAssemblyDrift: null,
  // nodeRadius(i): node i's radius as it stands on screen this frame, owned +
  // assigned by DiseaseNodes (the only component that holds both the smoothed
  // papers/mortality morph position and the per-node lag table, and that knows
  // when the Time Machine has taken radius over). null until that component
  // mounts; callers fall back to nR(papers). Read by the supernova reveal
  // (camera framing, tremble amplitude) and the burst ring (start radius), all
  // of which used to re-derive nR(papers) and so were wrong by up to 13x
  // whenever the size toggle sat on Mortality.
  nodeRadius: null,
  // Who is moving the camera this frame, published by CameraRig every frame:
  //   'user'    a hand on the controls, plus the damping tail after it lets go
  //   'tween'   a gsap tween on camera.position, the film, the tour, the exit
  //             or the handover's decaying autoRotate
  //   'ambient' breathing, autoRotate, cursor parallax: the camera is "at rest"
  //             for every fidelity decision (DPR, depth of field)
  // Replaces the old per-frame displacement heuristic, which the addendum's
  // camera breathing tripped on every frame.
  cameraOwner: 'ambient',
  // Read by the harness (tools/verify-dpr.mjs, tools/perf-standin.mjs): the
  // pixel ratio AdaptiveDpr applies. Since Task 3 (2026-11-22 plan) there is
  // one ratio in every phase, so `current` and `rest` both hold it; `switches`
  // counts its changes this session; `governor` mirrors the load governor as
  // `{ rest: applied ratio, strikes, lastMeanMs }` (src/utils/loadLevel.js).
  dprState: { current: 1, rest: 1, switches: 0, governor: { rest: 1, strikes: 0, lastMeanMs: null } },
  // Read by the harness: the DepthOfField bokehScale PostFX applied this frame.
  postfx: { bokeh: 0 },
  // The load level (src/utils/loadLevel.js), published by AdaptiveDpr every
  // frame: `level` 0..2 only ever rises within a session, `dpr` is the ratio
  // it gives (dprForLevel), `locked` is true when ?level=N pinned it.
  load: { level: 0, dpr: 1, locked: false },
  // Trailing one-second frame statistics, written by AdaptiveDpr once a second.
  frame: { fps: 0, ms: 0, worstMs: 0 },
  // The postprocessing EffectComposer, published by PostFX and read by
  // AdaptiveDpr, which resizes its buffers when the pixel ratio changes. Stays
  // null on the LOW tier, where PostFX renders nothing.
  composer: null,
  // Fix round (2026-09-10, Task 1 review): true while TimeMachine's own
  // auto-tour arming timer (TOUR_ARM_DELAY, 1.5 s after the film hands over
  // or after a deselect frees the field) is pending, published by
  // TimeMachine.jsx. The camera reads 'ambient' for that whole pause since
  // nothing has claimed it yet, but the tour is about to. AdaptiveDpr used it
  // to hold the rest DPR back for that gap; since Task 3 (2026-11-22 plan)
  // there is one ratio in every phase and nothing reads it. TimeMachine still
  // writes it until a later stage removes it.
  tourArmPending: false,
  // Fix round (2026-09-11, whole-branch review): true only while the Time
  // Machine's 2.6 s exit choreography is actually running, published by
  // TimeMachine.jsx from the same `exiting` term its frame loop already
  // computes. CameraRig used to key camera ownership on the store's
  // `tmExitAt` instead, which beginTmExit stamps once and nothing ever
  // resets, so after the first tour exit every later manual session read
  // 'tween' for its whole duration and lost both the rest DPR and the
  // selection depth of field.
  tmExitLive: false,
  // The look (2026-11-22 plan 2). The per-disease state of the spheres this
  // frame, `{ count, data, texture }` from src/utils/nodeFrame.js: written
  // every frame by DiseaseNodes on every tier (null until it mounts), read by
  // the rings and the particles and by the sphere pick (ring visibility).
  nodeFrame: null,
  // Float32Array(count): each sphere's highlight factor, 0..1 (its largest
  // colour channel after the highlight multiplies over before them). Written
  // by HighlightSystem whenever it repaints; DiseaseNodes copies it into the
  // node frame's `dim`. null until HighlightSystem first runs (read as 1).
  nodeDim: null,
  // The haze range DiseaseNodes applied to the spheres this frame, written
  // every frame: `near`/`far` in view depth, `on` false on the LOW tier, whose
  // spheres carry no fog term. Rings and particles take the same haze.
  haze: { near: 0, far: 1, on: false },
  // The rings and the particles: `{ mesh }` from Rings.jsx and the particle
  // ref from DataParticles.jsx, each set while its component is mounted and
  // null otherwise (the particles are not built on the LOW tier; at load
  // level 2 they stay built and draw none, `drawn` 0).
  rings: null,
  particles: null,
};

// Dev hooks: let the verify harness and console drive the grade directly and
// inspect the shared refs (camera, controls, handover state).
if (typeof window !== 'undefined') {
  window.__fx = sceneRefs.fx;
  window.__scene = sceneRefs;
}
