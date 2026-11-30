// Shared mutable refs for cross-component access (not reactive).
// These are plain module-level variables — no re-renders on assignment.
import { STAGE } from './utils/stage';

export const sceneRefs = {
  instancedMesh: null,
  edgeMesh: null,
  camera: null,
  controls: null,      // OrbitControls instance, published by CameraRig
  cameraJump: null,    // (x,y,z) => void: kills camera tweens and seats the camera, orbit centre at the origin
  // (px,py,pz, tx,ty,tz) => void, set by CameraRig: kills camera tweens and
  // sets the camera position and the orbit centre in one call. The opening
  // film writes its pose with it every frame.
  cameraPose: null,
  // The reduced-motion film's dip to the stage colour: `a` is its opacity,
  // 0..1, written by the film and drawn by src/components/ui/FilmDip.jsx.
  filmDip: { a: 0 },
  // performance.now() of the latest press or key (App's capture listener): the
  // title's press, which the film's clock is measured from.
  pressAt: 0,
  canvasElement: null,
  introScales: null, // Float32Array from DiseaseNodes intro animation
  // Overture grade channels, driven by the cinematic sequence and copied into
  // the node shader uniforms every frame by DiseaseNodes.
  //   morphOverride: null | 0..1 papers→deaths radius blend owned by the overture
  //   ignite/desat/ember: 0..1 shader amounts (see plasma.frag.glsl section 8)
  //   glowSuppress: 0..1 fade on the additive glow sprites, which the shader
  //     desaturation path cannot reach (they would float as saturated halos
  //     over a graphite galaxy during beat 2).
  //   pulse: 0..1, this frame's death pulse on the hero (0 outside the hold).
  //   ground: the stage color this frame (src/utils/stage.js), read by
  //     StageGround (clear color) and DiseaseNodes (fog color).
  fx: { morphOverride: null, ignite: 0, desat: 0, ember: 0, glowSuppress: 0, pulse: 0, ground: STAGE.base },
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
  // Whether the camera is gliding back to home's viewing height under the
  // idle turn (src/utils/idleLevel.js), published by CameraRig every frame.
  // Read by the checks.
  idleLevelling: false,
  // Read by the harness (tools/verify-dpr.mjs, tools/perf-standin.mjs): the
  // pixel ratio AdaptiveDpr applies. Since Task 3 (2026-11-22 plan) there is
  // one ratio in every phase, so `current` and `rest` both hold it; `switches`
  // counts its changes this session; `governor` mirrors the load governor as
  // `{ rest: applied ratio, strikes, lastMeanMs, capped, meanAt, meanBack }`
  // (src/utils/loadLevel.js), written in place every frame.
  dprState: { current: 1, rest: 1, switches: 0, governor: { rest: 1, strikes: 0, lastMeanMs: null, capped: false, meanAt: null, meanBack: null } },
  // Read by the harness: the DepthOfField bokehScale PostFX applied this frame.
  postfx: { bokeh: 0 },
  // The load level (src/utils/loadLevel.js), published by AdaptiveDpr every
  // frame: `level` 0..2 only rises within a session, except on a capped
  // display (one return to 0, re-checked once), `dpr` is the ratio it gives (dprForLevel), `locked` is true when
  // ?level=N pinned it. `capped` turns true when the governor found that
  // giving up quality did not shorten the frame (a browser held to 30 frames
  // a second, a 50 Hz panel) and returned to level 0; it turns false again
  // only if the one re-check sends the level back to 2. It stays false under
  // ?level=N.
  load: { level: 0, dpr: 1, locked: false, capped: false },
  // Trailing one-second frame statistics, written by AdaptiveDpr once a second.
  frame: { fps: 0, ms: 0, worstMs: 0 },
  // The postprocessing EffectComposer, published by PostFX and read by
  // AdaptiveDpr, which resizes its buffers when the pixel ratio changes. Stays
  // null on the LOW tier, where PostFX renders nothing.
  composer: null,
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
  // The top edge of a short story's caption from the top of the overlay, CSS
  // px, written by StoryCaption.jsx when it lays out; -1 while none is up.
  // StoryLift.jsx moves the scene up by it.
  storyCaptionTop: -1,
  // The haze range DiseaseNodes applied to the spheres this frame, written
  // every frame: `near`/`far` in view depth, `on` false on the LOW tier, whose
  // spheres carry no fog term. Rings and particles take the same haze.
  haze: { near: 0, far: 1, on: false },
  // The rings and the particles: `{ mesh }` from Rings.jsx and the particle
  // ref from DataParticles.jsx, each set while its component is mounted and
  // null otherwise (the particles are not built on the LOW tier; at load
  // level 2 they stay built and draw none, `drawn` 0).
  rings: null,
  // { mesh }: the white glints of a story's sparks (Sparks.jsx), or null.
  sparks: null,
  particles: null,
  // The self-playing story's per-disease channels ("One minute"), written by
  // its engine every frame while `on`, each 0..1 per disease:
  //   flash: one death, the sphere and its embers toward ember red
  //   spark: one new paper, a white glint on its sphere (Sparks.jsx) and its motes white
  //   lit:   the ignition, the film hero's resting look without the pulse
  // DiseaseNodes sizes the arrays to the disease list on mount, uploads them
  // (one small attribute and node frame row 3) only while `on`, and keeps
  // `litMax` (the largest `lit`) for the bloom gate. With `on` false nothing
  // is read and nothing is uploaded.
  //   litGain: the story's ignition gain, 1 = the film hero's resting look
  //     exactly; above 1 a lit sphere's ignition core reaches the bloom from
  //     far (scaled down on spheres drawn large). The film's hero never reads
  //     it, and the phone tier (colour only) ignores it.
  story: { on: false, flash: new Float32Array(0), spark: new Float32Array(0), lit: new Float32Array(0), litMax: 0, litGain: 1 },
  // The story reveal's channels (src/utils/revealStyles.js), written by
  // SupernovaReveal each frame while Dust gathers reveals disease `idx`, and
  // at rest (idx -1) otherwise:
  //   key        the reveal in hand, or the last one (kept after it ends: the
  //              orbiting dust reads it for as long as a story holds)
  //   dark, p    the sphere shader's uRevealDark and uRevealP
  //   presence   the strength of its ring, halo, dots and embers (1 at rest)
  //   gather, gatherDim   the disease's dots flying in (particle.vert.glsl)
  reveal: { key: 'burst', idx: -1, dark: 0, p: 0, presence: 1, gather: -1, gatherDim: 0 },
  // The names a cinematic story shows, set by the story and read by
  // NodeLabels each frame while a cinematic story (useMinute.active) or the
  // opening film plays. Each owner (the minute engine, the film) sets its own
  // object and clears it only while that object is still the one here (an
  // identity check), on its exits and its unmount; the tour harness ending
  // the film clears the film's. null at rest, and null during a story means
  // no names at all. Else
  // `{ subject, pinned, cap, capPhone }`: `subject` a disease index or -1,
  // drawn large with its plain description on a second line; `pinned` the
  // indices always named when they fit; `cap` (phone: `capPhone`) how many
  // further names may show, the spheres drawn largest this frame first. A
  // sphere whose flash or spark is above 0.2 is named beyond the cap. No name
  // touches the caption or the clock, and no name but the subject's shows
  // when its sphere is outside the frame (labelLayout.js storyLabelPlan); the
  // subject's waits until its sphere has entered the frame once (subjectGate).
  // A pinned name that is a bare abbreviation carries its plain description.
  // The disc rule: a live or further name that would lie on another sphere
  // is dropped (it would read as that sphere's name). A pinned name is never
  // dropped for that: it moves below its own sphere when that place is clear,
  // else keeps its usual place on the other sphere. A pinned name on a name
  // already placed also tries below its sphere, and is dropped if that is not
  // clear; on the caption or the clock it is dropped.
  storyLabels: null,
  // null, or Float32Array(count * 3): added to every sphere's position while
  // set (DiseaseNodes, before the matrix and the node frame, so the rings and
  // the particles follow). Written and cleared by its owner.
  nodeOffset: null,
  // "One minute" owns the camera: true from the frame its engine begins until
  // its channels are back at rest (MinuteStory.jsx writes it). CameraRig
  // leaves the camera, the drift and the controls' turn to the engine while
  // it is set.
  minuteLive: false,
  // null, or the minute engine's claim(): registered by MinuteStory.jsx while
  // it is mounted. The store calls it (endMinute) before anything else takes
  // the scene, so the minute is at rest and the story row back first.
  minuteEnd: null,
  // null, or StoryEngine.jsx's endStoryNow(opts): ends a story that is
  // playing or leaving at once (timers stopped, caption and selection
  // cleared, the row handed back) and returns whether there was one. The
  // store calls it (endStory) before anything else takes the scene, and on a
  // pick or a view mode press during a story.
  storyEnd: null,
  // "Fly to the edge v2" (src/utils/edgeStory2.js) and the opening story
  // built on it (kind 'intro'): their effect channels, written every frame of
  // a play by the minute engine (edge2Cine) and only read by the effect
  // components. These values are CINE_REST, the rest every exit leaves; `on`
  // is true from a play's begin until all is back at rest. The opening's own:
  // `dip` its fade up from dark, `markI` and `mark` the ring around its hero
  // (v2 leaves all three at rest).
  cine: {
    on: false, t: 0, warp: 0, roll: 0, fovAdd: 0, push: 0, bars: 0, hud: 0,
    rank: 1, papers: 0, land: 0, rings: 0, ringRank: 0, shockI: -1, shockK: 0, route: 0, wave: -1,
    dip: 0, markI: -1, mark: 0,
  },
  // What does not change during a v2 or opening play (edge2Data): { stops, n,
  // rankOrder, ringRanks, ringTimes, T, papersByRank, hero }. null at rest.
  cineData: null,
};

// Dev hooks: let the verify harness and console drive the grade directly and
// inspect the shared refs (camera, controls, handover state).
if (typeof window !== 'undefined') {
  window.__fx = sceneRefs.fx;
  window.__scene = sceneRefs;
}
