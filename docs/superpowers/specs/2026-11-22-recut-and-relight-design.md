# MedGalaxy: recut and relight

Date: 2026-11-22
Branch: `feat/recut-relight`, local only, no upstream, cut from live `origin/main` at 9974cf3
Status: approved by the owner on 2026-11-22; stages 0 to 4 built; stage 5 done except the run on a real M1; the stand-in line is met by comparison with the stage 4 build, and a direct reading on a quiet machine has not been taken.

## 1. Why

The request, in the requester's words: "review the story and animation of
medgalaxy.org and suggest how we can upgrade and make it more impressive while
keeping it accessible to apple's m1 processor macbooks". After the review they
chose: "lets proceed with option B locally first".

Who it is for is unchanged from the showcase design of 2026-08-11: a first-time
visitor with no walkthrough who should be stunned inside 30 seconds, and an
expert who should still be convinced after 10 minutes. This design adds one
machine to that sentence: it has to hold on a base Apple M1 MacBook.

What the review found, in short:

- The thesis is told in words and not shown. At the sentence "Sepsis kills
  11 million people a year." sepsis is a small white dot in a grey field, and a
  disease's papers and its deaths are never on screen together.
- The visitor is held for 56 seconds: a film that ends at 22 s with "Explore
  the gap.", then a Time Machine tour that takes the screen back 1.5 s later
  for 33 s more. It replays in full on every visit.
- The first seconds after the click are near-black.
- Home has about 30 controls and no first step. The stories sit behind seven
  chips with no heading and need a click for every step.
- The spheres are lit from one fixed corner like objects on a turntable, with
  little depth, so the field does not read as a galaxy.
- Measured on this Mac (M2 Max) the live site holds 144 fps. Rendered at 4.5
  times the pixels as a stand-in for an M1 it gives: assembly 77, beat 1 60,
  beat 2 69, beat 3 65, tour 59, home at rest 55 fps. An M1 is probably at
  about 60 with no spare room. The 4.5 ratio comes from published benchmark
  figures as remembered, not from a measurement. No real M1 and no Safari run
  exists yet.
- A large share of each frame is waste (section 5.1), which is what pays for
  the upgrade.

## 2. Goals, non-goals, anti-goals

Goals

1. A first-time visitor is free at home within 25 seconds of the click (today
   56), and no frame after the page loads is near-black.
2. The gap is visible without reading: for every disease the picture shows its
   papers and its deaths together.
3. The field reads as lit space with depth.
4. Every phase holds 60 fps or better on a base M1 MacBook (section 6).
5. Home offers one obvious next step, and the stories play by themselves.

Non-goals

- New data, new diseases, or any change to the weekly PubMed refresh.
- Sound. It was removed at the owner's request on 2026-08-28 and stays off.
- The paused "Dark Matter" redesign. Nothing here resumes or borrows from it.
- A redesign of the header, the sidebar, the panels, the fonts or the colours.
- A phone redesign. Section 5.7 lists the shared changes phones receive.
- Going live. This work stays on the local branch.

Anti-goals (the work fails if any of these happens, even if it runs)

- The picture suggests that research on a disease that disables people but
  rarely kills them is wasted.
- A number on screen that is not computed from the data files at run time.
- A slower first paint, or a lower frame rate on today's hardware.
- A broken phone layout or a broken reduced-motion path.
- Film grain, gradient text, a card with a coloured stripe on one edge, or a
  typeface other than IBM Plex Mono.

## 3. Constraints

- Local only. No push, no deploy, no preview deploy without the owner's
  explicit written word. The branch has no upstream on purpose.
- Commits carry the owner's git identity and no tool attribution of any kind.
- Copy rules: no em dashes, no section-sign symbol, "practice" spelled with a
  c, comparisons stated directly with named groups and numbers.
- The direction board (`docs/direction/2026-08-11-cinematic-direction.md` and
  its addendum) still governs. Where this design changes it, section 5.6 says
  so. The rest stands: bloom means something and is rare, durations come from
  the sanctioned set in `src/utils/motion.js`, the camera is still when the
  ignition lands.
- No new dependencies. The stack stays React, react-three-fiber, three,
  postprocessing, gsap, zustand, Vite.
- Tests live in `tests/` (28 files, 408 tests). The browser checks are the
  seven scripts `tools/verify-*.mjs` (`npm run verify` itself only loads the
  page and asserts nothing). Both stay in use. A test or script that pins an
  old timing or the automatic tour is updated in the same change that moves
  it, never deleted to pass.
- The quick-reference file at the repo root (it opens with "Artifact
  Constraints Quick Reference") describes the first single-file build: three
  r128, no browser storage, no post-processing. It no longer matches the code
  and does not govern this work. It is left as it is.

## 4. Approaches

Three were put to the owner.

- A. Tune-up only. Remove the waste and keep the look. Small, safe, and the
  site gets sharper and cooler. It does not fix the story.
- B. Recut and relight, which includes A. Shorter opening, the gap shown in
  the picture, a lit galaxy. A project in stages.
- C. Resume the paused "Dark Matter" redesign. A different look, about 55
  percent built, with an unknown M1 cost.

The owner picked B. Inside B, three further choices were made by the writer of
this design and are open to correction:

- How to show the gap. Chosen: a ring at each disease's papers size around a
  sphere at its deaths size, because it puts both numbers on every disease at
  once and costs one draw call. Rejected: two galaxies side by side (halves
  the size of everything and loses the single field), and bars in a panel
  (already exists as the Research Gap table and is not a picture).
- How to open. Chosen: the existing comet fly-in plays behind the title before
  the click, so the click starts the story at once. Rejected: dropping the
  fly-in (it was asked for and is good), and keeping it after the click (it is
  the 5 near-black seconds).
- How to stay inside an M1's budget. Chosen: remove waste first, then add.
  Rejected: lowering resolution or switching M1s to the phone tier, because
  both make the site look worse on the machine the request names.

## 5. The design

Work is in six stages. Each ends with something the owner can look at, and the
next stage does not start until the owner has seen it.

### 5.0 Stage 0: a clean starting line

On the live code, 403 of 408 tests pass and 5 fail before any change:

- `tests/legendMethodology.test.js` still expects the old credit line
  "Project by Russell J. Young". The live credit is "Created by Russell James
  Young".
- Four cases in `tests/timeMachineTour.test.js` compare captions with numbers
  typed into the test (for example "289 papers in 2019"). The weekly refresh
  moved the data (it is 290 now), so these fail after most refreshes.

Fix both first: the credit expectation is updated, and the four caption cases
compute what they expect from the data files. Nothing in `src/` changes in
this stage. Also in this stage the stand-in measurement used for the review is
added to the repo as `tools/perf-standin.mjs`, so the gate in section 6 can be
re-run by anyone, and it is run once to record the starting numbers on this
branch. It does not exist in the repo yet. What it does:

- Drives a visible Chrome window over the DevTools protocol. A covered or
  headless window stops animation frames, so Chrome is started with
  `--disable-backgrounding-occluded-windows`, `--disable-renderer-backgrounding`,
  `--disable-background-timer-throttling` and
  `--disable-features=CalculateNativeWinOcclusion`.
- Normal run: a 1440 by 900 window at device pixel ratio 2. Stand-in run: a
  3055 by 1909 window at device pixel ratio 2, which is 4.5 times the pixels.
- Loads the page, makes the one click on the title screen, then touches
  nothing. To measure the tour it starts it the way a visitor would.
- Records the time between animation frames and reports, for each phase, the
  mean frames per second, the median and 95th percentile frame time, GL draw
  calls per frame, and the canvas and render target sizes.
- Takes the phase boundaries from the app's own state (`window.__overture`,
  `window.__tour`, `window.__scene`), not from fixed seconds, so it keeps
  working when the film is recut.

### 5.1 Stage 1: speed work

Nothing in this stage changes what the visitor sees, except that the opening
gets sharper. Each item names the waste and what "done" means.

1. One size for the canvas and the scene. Today, through the film and the
   tour, the canvas is 1440 by 900 while the scene is drawn into a 2160 by
   1350 target, because `AdaptiveDpr.jsx` resizes the canvas and the effect
   chain in `PostFX.jsx` never follows. Done: the two are always the same
   size, checked by the harness in every phase. Which size the film uses
   (pixel ratio 1.5, 1.25 or 1) is decided by the measurement at the end of
   this stage: the sharpest one that passes the gate.
2. Bloom and depth of field do no work when they have nothing to show. Today
   both run on every frame, about 25 full-screen draws. Depth of field is only
   visible while a disease is selected. Bloom is only visible where something
   is brighter than its threshold, which by the direction board is the
   ignition alone. The highlight boost on a story's subject (colour times 1.6
   in `HighlightSystem.jsx`) may also cross it, so the first step is a harness
   pass that records which moments put any pixel over the threshold on the
   live code. Bloom then runs on exactly those moments. Stage 1 does not
   change what blooms. Done: draw calls per frame at rest drop by about 25,
   and turning either effect on causes no shader compile and no dropped frame
   (checked by frame timings across the ignition and across a selection).
3. The 153 glow halos become one draw call. Today `GlowSprites.jsx` makes 153
   sprites with 153 materials. Done: one instanced draw, same look in a
   side-by-side still.
4. The crater pattern is computed once and stored in a texture. Today
   `plasma.frag.glsl` evaluates four cell-noise lookups (about 320 hashes) for
   every pixel of every sphere on the high tier. Done: the fragment shader
   reads a baked texture instead, each sphere still has its own pattern, and a
   side-by-side still of three spheres at selection distance is accepted by
   the owner.
5. The link mesh stops rebuilding when no link is visible. Today
   `EdgeNetwork.jsx` rewrites about 16,000 vertices every frame at rest while
   every pixel of it is discarded. Done: no buffer upload on frames with no
   visible link.
6. Per-frame page work is cut: `NodeLabels.jsx` positions labels with
   transforms and stops measuring the canvas every frame, `CompareCards.jsx`
   stops setting React state every frame, and hover picking runs at most once
   per frame.
7. A load level that follows measurement. Today the quality tier is chosen
   once from window width (`src/utils/tiers.js`), so an M1 gets the same
   settings as an M2 Max. The tier stays as the starting point. A new load
   level (0 full, 1 lighter, 2 lightest) is lowered by measured frame time,
   using the rule the existing rest governor already uses (three consecutive
   one-second windows over budget, only ever down, never back up in a
   session), now active in the film and the tour as well as at rest. Level 1
   lowers the pixel ratio one step, halves the particles of stage 2 and turns
   the animated surface noise off. Level 2 uses pixel ratio 1 and no
   particles. The measurement starts while the title is on screen, so the
   level is usually settled before the story begins.
8. A frame counter for checks. Adding `?fps=1` to the address shows frames per
   second, frame time, load level and canvas size in a corner. It is how a
   person with an M1 reads the result off the screen.
9. May be done if it stays simple, may be dropped: load
   `data/disease-insights.json` (494 KB, about half of the entry file) when the
   sidebar first opens instead of at start, and render at 60 instead of 120 or
   144 fps while the scene is at rest on a fast display.

Stage 1 target in the stand-in run: 70 fps or better in every phase (today the
lowest are tour 59 and home 55), so that stages 2 to 4 have room. If the
target is missed, stop and report before stage 2.

The owner sees: a before and after table of the stand-in numbers, and a pair
of stills showing the opening at the old and the new sharpness.

### 5.2 Stage 2: the look

1. Light from the centre. In `plasma.frag.glsl` the key light is a fixed
   direction, the same for every sphere. It becomes the direction from each
   sphere toward the galaxy's centre, so every sphere has a bright side facing
   in and a dark side facing out. Heart Disease sits at the centre itself and
   keeps the present light. The fill and ambient terms stay high enough that
   no sphere's dark side goes black. No extra texture reads.
2. Depth haze. The shader already fades far spheres toward the stage colour.
   The range is retuned so that at the home view the far side of the field is
   clearly dimmer than the near side. Fading uses the stage colour and
   transparency only.
3. Rings. One instanced draw of 153 camera-facing rings.
   - Radius: the disease's papers size, `nR(papers)` from
     `src/utils/helpers.js`, the size the sphere has in the papers view. The
     sphere keeps using `nRM(mortality)` in the deaths view. Each scale is
     relative to its own largest value, as it is on the live site today, and
     the Methodology panel says so.
   - Visibility: a ring fades in as its sphere leaves its papers size and is
     invisible when the two match. So rings appear in the film's second beat
     and under the Papers and Mortality toggle, and never clutter the default
     papers view. Stories use the same driver: a story step whose caption is
     about deaths or about papers per death shows the whole field in the
     deaths view for that step, and a step about papers shows the papers view.
     When the story ends the field returns to what the toggle says.
   - The data sorts the 153 diseases into four groups, using the rule the
     sidebar already uses (`isNoGlobalEstimate` in
     `src/utils/mortalityLabel.js`). The picture follows that rule and never
     its own:
     - 87 have a global death figure. They get a solid ring, a sphere and
       embers. On 78 the sphere ends smaller than its ring (Breast Cancer:
       ring 32.2, sphere 13.8). On 9 it ends larger (Sepsis: ring 21.1, sphere
       55.0). In that case the ring is drawn on the face of its own sphere,
       in front of it and behind anything nearer. The line must be readable
       in both cases.
     - 21 have a stored figure that the site itself labels "no global
       estimate" (Heart Failure's 86,000 is a United States count). In the
       deaths view they get a dashed ring, no embers, and a sphere at its
       stored size but dimmed, so they step out of the comparison instead of
       looking over-researched.
     - 23 have no figure and the same label. Dashed ring, no sphere.
     - 22 have a named source that attributes no deaths to the cause
       directly (Depression in WHO's estimates, Obesity as a risk factor).
       Solid ring, no sphere.
   - Legend lines for the deaths view: "Dashed ring: no global death
     estimate." and "Ring with no sphere: no deaths attributed directly to
     this cause." These two lines are the guard against the first anti-goal.
   - Rings are hidden while the Time Machine is open, which has its own year
     shells.
   - No caption or count is ever derived from "sphere larger than ring",
     because that comparison depends on the two scales.
4. Particles. One draw call for all of them.
   - One dust mote per 1,000 papers for every disease, and one ember per
     10,000 deaths a year for the 87 diseases with a global death figure,
     each rounded with `Math.round`. On today's data that is 20,039 motes and
     5,839 embers. Sepsis has 253 motes and 1,100 embers. Breast Cancer has
     597 motes and 67 embers.
   - Motes drift in a band around the ring radius, in the disease's category
     colour, and are visible in the papers view and the deaths view. Embers
     rise off the sphere and fade, in the existing ember colour, and are
     visible only when rings are. Neither is bright enough to bloom.
   - Each particle follows its disease through every mode. The 153 positions
     and radii reach the shader as one small texture written once per frame.
   - Motes are hidden while the Time Machine is open, because they count
     all-time papers and the tour shows one year at a time.
   - Load level 1 draws every second particle. Level 2 and the phone tier draw
     none.
   - The legend gains "1 mote = 1,000 papers" and, when embers show, "1 ember
     = 10,000 deaths a year".
5. Where the new legend lines go. On desktop the legend bar is one row that
   does not wrap. Its "Node size = ..." item becomes a short key that changes
   with the view. Papers view: "Sphere = papers on record · 1 mote = 1,000
   papers". Deaths view: "Sphere = deaths a year · Ring = papers on record ·
   1 ember = 10,000 deaths a year". The two ring lines from item 3, the red
   rim line and the note that each scale is relative to its own largest value
   go in the Methodology panel, which the legend already links to. If the
   deaths-view key does not fit one row at 1280 wide, the ember item moves to
   the panel too. The phone legend has no key today and gets none. On a phone
   all of it lives in the Methodology panel.
6. Links at rest. The 736 links are invisible at rest today. Stage 2 produces
   the home still twice, with the links drawn very faintly and without, and
   the owner picks.

The owner sees: stills of home, of the deaths view with rings and embers, and
of one selected disease, each beside the same frame from the live site, plus
the stand-in numbers with the new look on.

### 5.3 Stage 3: the film

The opening becomes one film of at most 25 seconds that ends at home.

Before the click. The title screen keeps its words. Behind it, as soon as the
scene is ready, the comet fly-in plays and the field then turns slowly. The
dark backdrop of `LandingOverlay.jsx` becomes a soft scrim behind the text
only, and the title must keep a contrast of at least 4.5 to 1 over the moving
field. A click during the fly-in lands it quickly, as a skip does today.

After the click, on the film's clock:

| Seconds | Picture | Words on screen |
|---|---|---|
| 0 to 5 | Camera moves in. Spheres at papers size, motes around them. | "Where the world's attention goes." and "153 diseases, sized by research papers on record." |
| 5 to 11 | Colour drains. Each sphere changes to its deaths size and leaves its ring behind. The camera travels toward sepsis and stops. | "But this is who actually dies." |
| 11 to 20 | The camera is still. Sepsis spans 30 to 36 percent of the frame's height. The ignition lands on it alone. From second 14 it gives one soft pulse every 2.9 seconds. | "Sepsis kills 11 million people a year." with the papers-to-deaths counter, then at second 14 "That is one person every 3 seconds." |
| 20 to 25 | Camera pulls back to the home view, colour returns, spheres return to papers size and the rings fade, the controls appear. | "Explore the gap." |

- All numbers come from the data at run time, including the 3 (the number of
  seconds in a year divided by the yearly deaths, rounded) and the pulse
  interval.
- No more than two sentence lines and one data line are on screen at once.
  "But this is who actually dies." leaves as the "every 3 seconds" line
  arrives.
- The hold from 11 to 20 may be shortened if it reads slow in review. The
  total never exceeds 25 seconds.
- Skipping keeps today's rule: any input shortens the film to the thesis
  (about 3 seconds) and then releases. Nobody leaves without the sepsis line.
- Reduced motion keeps today's rule: held frames and 300 ms dissolves, no
  camera travel. Rings and the new line appear the same way.
- The film no longer starts the Time Machine. The 1.5 second arming timer in
  `TimeMachine.jsx`, its re-arm, and `sceneRefs.tourArmPending` are removed.
- A returning visitor goes straight to the settled home view: no title
  screen, no click, no fly-in, controls on. The instant title in `index.html`
  must not flash first for them. The film records that it was
  seen in the browser's local storage (read and written inside try and catch,
  so a browser that refuses storage simply behaves as a first visit). Adding
  `?film=1` to the address always plays the film, for demos. There is no
  replay control for the film today (the store latches it once per page
  load), so a new "Replay the opening" link in the bottom legend bar reloads
  the page with `?film=1`.
- With reduced motion set, the title screen and the fly-in are skipped as
  they are today.
- Captions lose their boxes and get larger. They must hold a contrast of at
  least 4.5 to 1 against the frame behind them, measured on harness frames.

Most of this is a change to the timeline tables in
`src/components/OvertureSequence.jsx` (beat times, one new camera seat, one
new caption) and to when `AssemblyFlight.jsx` runs.

The owner sees: a screen recording of the new opening from page load to home,
at normal speed, plus the skipped and reduced-motion versions.

### 5.4 Stage 4: home, stories, Time Machine

Home

- The bottom band holds one primary button that starts the Time Machine tour,
  and under it the story row with the heading "Stories in the data". Proposed
  button words: "Play 1990 to 2024" with the smaller line "35 years of papers
  in 30 seconds". The owner approves the words at review.
- The hint chip "Try the Time Machine" goes, since the button replaces it.
- While a disease is selected the story row and hint chips are hidden.
- A selected disease is framed from further back, eight sphere radii instead
  of five on desktop, so it spans about a fifth of the frame's height instead
  of a third, and its link lines are thinner.

Stories

- A story plays by itself. Each step holds for its reveal plus reading time
  (at least 3.5 seconds, longer for longer captions), then moves on. Space,
  the right arrow or a click moves on at once, Escape leaves. Small dots show
  which step is playing. "Click to continue" is replaced by "space for next,
  esc to exit".
- "Biggest Killers" opens with Sepsis, the largest deaths figure in the data,
  under its existing source line, "GBD 2017, sepsis-associated". The full
  source in the data says these deaths overlap other causes, so the story's
  closing line "Each of these alone outranks entire categories of disease."
  is checked against the data with Sepsis included, and reworded if it no
  longer holds. "Most Researched" opens with Heart Disease, the largest
  papers figure.
- The unused description strings in `StoryChips.jsx` are deleted. One of them
  hard-codes "2,000:1".

Time Machine

- The 2020 COVID-19 moment gets a real detonation: the nearest spheres are
  pushed outward and spring back, the existing white flash is larger, and a
  burst of motes equal to that year's papers at one per 1,000 flies outward.
  It gets its force from motion. It still does not bloom, because on this
  site bloom means the gap between attention and deaths and nothing else.
- At most 12 labels are on screen during the tour. The subject of the current
  pause always keeps its label, and no label may cover the subject or the
  caption.

Loose ends

- The header button "Research Gap" opens a panel titled "Research Intensity".
  The panel takes the button's name.
- The "Sound" section of `MethodologyPanel.jsx` is removed.
- The red rim is explained in the Methodology panel: "Red rim: the lowest
  tenth by papers per death, among diseases with a death figure." The rule is
  the one in `src/utils/igniteWeights.js` (11 diseases on today's data).

The owner sees: a recording of home, one story playing by itself, and the tour
through 2020.

### 5.5 Stage 5: the M1 check and close

- Run the stand-in gate and the full test suite and harness.
- One run on a real M1 MacBook with `?fps=1`, in Chrome and in Safari, from
  page load to home, then the tour. This needs a person with an M1. The local
  build has to reach that machine either over the local network with an https
  address (plain http makes Safari slow and would give a false reading) or by
  a private preview deploy, which needs the owner's written word.
- Write the results into `docs/verify/` and update the scorecard.

### 5.6 Changes to the direction board

1. Bloom stays reserved for the ignition. This design adds no second bloom.
2. The camera used to hold the wide field through the ignition. It now travels
   to sepsis first and is still before the ignition lands. The rule "still for
   the ignition" is kept.
3. The opening used to be film, then tour. It is now film only, and the tour
   is started by the visitor.
4. Rings and particles are new picture elements. Rings mean papers. Motes mean
   papers. Embers mean deaths. None of them may be used as decoration with a
   different meaning.

### 5.7 Phones

The request is about MacBooks, and phones are not redesigned. They do share
code with the desktop, so this is what they get and what they do not:

- They get the recut film (with a portrait camera seat for the sepsis
  close-up, as the present film has one for its second beat), no automatic
  tour, the primary button, self-playing stories, and rings, which are one
  cheap draw call.
- They get no particles. The centre light does not apply, because the phone
  tier uses a different material that the scene's centre lamp already lights.
- Every stage that touches shared code captures phone frames with the harness
  and compares them with today's.

## 6. The gate

The work is done when all of these hold on the branch:

1. Stand-in run (`tools/perf-standin.mjs` as described in 5.0, on this Mac):
   a mean of 60 fps or better in every phase at load level 0.
2. The same tool at the normal window: no phase slower than the live site.
3. One real M1 run as in 5.5, 55 fps or better in every phase at whatever load
   level the machine settles on, with the level reported.
4. `npm test` passes in full, and each `tools/verify-*.mjs` script passes.
5. The production build's first file is no larger than today's (921 kB, 277 kB
   compressed) and the title screen appears no later than it does today.
6. Phone and reduced-motion frames from the harness show no layout change
   other than the ones this design lists.
7. The owner has accepted the visual review at the end of each stage.

## 7. Risks and unknowns

- The M1 figure is an estimate. If the real run in 5.5 is worse than the
  stand-in predicts, the order of cuts is: particles to half, film pixel ratio
  down one step, animated surface noise off. Rings and the recut stay.
- Stage 1 might not free enough room. That is why it has its own target and a
  stop before stage 2.
- Turning bloom on and off can cost a compile. Item 2 of stage 1 has to prove
  there is no dropped frame at the ignition.
- Rings could be read as orbits. The film teaches them in the second beat, and
  the legend names them. The stage 2 stills are the check.
- An M1 MacBook Air has no fan. A long session may slow it in a way a short
  run does not show. The load level is the guard, and it is untested on real
  hardware.

## 8. Calls made without the owner

These were decided by the writer of this design. Each can be changed at the
review of its stage.

- Rings and embers show only in the deaths view. Motes show in both views.
- The four-group rule for rings in 5.2, including dimming the 21 spheres
  whose stored figure is not a global estimate. That last part changes how
  the Mortality toggle looks for those 21 today.
- Story steps about deaths or papers per death switch the field to the deaths
  view for that step.
- Returning visitors skip the title, the click and the film, and land on the
  settled home view. `?film=1` forces the film, and a "Replay the opening"
  link reloads with it.
- Phones receive the shared changes listed in 5.7 and no particles.
- The legend key on desktop, with the longer lines in the Methodology panel.
- The 2020 detonation does not bloom.
- The "every 3 seconds" line and the 2.9 second pulse.
- Sepsis added to "Biggest Killers" and Heart Disease to "Most Researched".
- The primary button's words and the heading "Stories in the data".
- Selection distance of eight radii.
- The stage 1 target of 70 fps in the stand-in.
- The five failing tests are fixed in stage 0 rather than left.

## 9. Left to the builder

- How bloom and depth of field are switched off without a compile.
- The baked crater texture's layout and size, and how each sphere gets its own
  pattern.
- The ring line's colour and width in the two cases, and the dash pattern.
- Particle motion, size and brightness, within "does not bloom" and the
  meaning rules of 5.6.
- Exact camera seats and easing for the travel to sepsis, within the timeline
  table and the sanctioned durations.
- The frame counter's look.
- The exact reading-time formula for story steps.
- Whether the two "may" items of stage 1 are worth doing.

## 10. Noticed, not in scope

- `MAX_PAPERS` in `src/utils/constants.js` is 1,750,000 and Heart Disease now
  has 1,750,112 papers, so the largest sphere and ring are capped and further
  growth will not show.
- `src/MedGalaxy.jsx` (1,403 lines) is imported by nothing.
  `src/audio/engine.js` is imported only by two test files.
  `public/og-image.png` (2 MB) is referenced by nothing.
- In the deaths view the live site sizes 21 spheres from figures its own
  sidebar labels "no global estimate". Section 5.2 dims them. It does not
  change their size.
- The page title in `index.html` contains an em dash.
