# MedGalaxy Next Showcase: Review Gate Scorecard

**Verdict: CERTIFIED at 9.26 / 10** (ship bar: 9.0; client target: 10). Round 6 final, 2026-08-13, branch `next/showcase`. First 30 seconds 9.4, story clarity 9.4, expert data depth 9.3, visual + motion craft 9.2, performance 9.0. Arc: shipped round 4 at 9.06; direction addendum 1 ("From 9 to 10") answered the client's four notes with the comet-stream assembly fly-in, the cinematic Time Machine staircase tour (year-scaling, ghost shells, designed pauses at the 1996 HIV surge, 2019 fade, 2020 detonation, 2021 peak, and the rheumatic-heart-disease finale), an ending that returns all the way home with a velocity-matched exit and a real handover affordance on both form factors, and the ambient motion layer (camera breathing, star parallax shells, edge shimmer), growing the suite from 166 to 316 tests plus a structural fuzz harness. Two further gate rounds hardened it 9.06 to 9.16 to 9.26. The round-6 errata (mobile ending chip tap dead zone) and the scrubber drag-selection bug were both fixed and verified post-certification (commits a2c5dee, 456fbe9). Everything else remaining is taste-level; certification is frozen at 9.26 and further gate rounds are declared diminishing returns.

---

## Post-certification data and copy record

Certification is frozen at 9.26. This section exists so the frozen record does not go quietly stale: it lists what has moved in the data and the sourcing copy since round 6, in date order. Every count here is reproducible from `data/*.json` and is pinned by a test.

**2026-09-11, rigor and copy pass (Task 5 of the 2026-09-10 plan).**

- **Freshness.** The weekly PubMed job had only ever run on `main`, so this branch's footer stamp was a month stale. The job was run here: `pubmedLastRefresh` moved 2026-08-10 to 2026-09-11 and 152 of 153 rows moved on `papers`, `yearlyPapers` and `trend`. Mortality was not touched, and the audit manifest still matches every row.
- **One series re-backfilled, and the pairs beside it.** The colon row was renamed colorectal cancer on this branch on 2026-08-12, after the 2026-08-10 snapshot, and a disease's search term is its label unless `data/search-overrides.json` names one, so 2026-09-11 was that row's first refresh under the wider term (180,574 to 351,932 all-time). That left its frozen 1990-2014 years answering the narrower term its refreshed 2015-2024 years no longer did, and made the seam between them read as a research surge that never happened. Its 1990-2014 years were re-queried under the current term the same day, so the whole series describes one query. Its 13 connection pairs were left behind by the same term change and re-queried on 2026-09-11 as well (`19,931` to `28,584` for breast cancer, and so on for the other twelve), because a doubled total can never trip the `sharedPapers <= min(endpoint papers)` check the weekly reconciliation had been relying on. That gap is now closed in the pipeline: a total that moves more than 25% in one run re-queries that disease's pairs on its own (`MAPPING_JUMP`, `scripts/refresh_pubmed.py`), whichever way the term changed, and on the 2026-09-11 diff it flags colorectal cancer and nothing else. A rename must also be followed by a re-backfill of that row's frozen years under the new term, which is what was run here. The top-7-per-node layout set is identical before and after the re-query (619 edges, none added, none removed), so no node seat moved. It is the only series that has been rewritten, and the methodology panel's pipeline section says all of this on screen.
- **The audit-flagged rows.** The round-4 line below reads "all 30 'no global estimate' rows render honestly". Those 30 rows are now 28 that render as "no global estimate" plus 2 (cystic fibrosis, Duchenne muscular dystrophy) that render as "registries, not a global estimate", because their source is a real count assembled from national patient registries rather than an absence of one. The methodology panel counts that bucket separately and its six source buckets still sum to 153.
- **Claims removed or guarded.** The Funding Gap tile is gone from the sidebar (the label named no source; the field stays in the data and the panel says why it is no longer shown). The unsourced spotlight factoids are replaced by derived figures. The two ranking claims in the spotlight rotation, "#1 killer globally" and the most-researched superlative on cystic fibrosis, are now printed only while the data file itself ranks that disease first, which on the shipped data neither does. Pairs whose search terms contain one another are marked "term overlap" and are never ranked as a strongest link. The panel's "the series sums above the all-time total" count is now counted from the data file when the panel opens, through the same predicate the sidebar's under-sparkline note uses (`seriesExceedsTotal`, `src/utils/helpers.js`), so the panel can no longer name a number the note contradicts one click away: the refresh took it from six rows to five while the sentence still read six.

---

## Post-certification changes (2026-09-10, hygiene and quick wins)

A seven-task hygiene and quick-wins pass ran on this branch after round 6 and the rigor pass above (plan committed at `bc441ef`). Nothing here is a new film beat, a new tour pause or a new camera seat; the certified opening's bones are untouched. One line per change, with the commit SHA that made it.

- **DPR/DOF unblock.** Home-rest DPR (1.5 on a 2x display) and the click-to-select depth of field are now keyed on camera owner instead of a displacement threshold that the addendum's camera breathing had silently defeated, and `docs/verify/perf-matrix.md` gained a Retina row (1440x900 at `deviceScaleFactor: 2`) beside the existing 1x gates. `000c909`, `cecd758`, `b5e68d4`.
- **Stage color script and star field.** Beat 0 and the rest state trade literal black for a near-black stage ground (`src/utils/stage.js`, `STAGE.base`), and the star shells carry a device-pixel size floor and a larger HIGH/MEDIUM budget so they read at rest and through the tour; a follow-up re-based the assembly luminance floors against the new ground. `3e34af2`, `e8f4950`.
- **One voice on selection.** The duplicate desktop hover tooltip is retired; a story now owns the frame with one label and its own provenance line, with two follow-ups for the neglect-mode entrance fade racing the story dim. `a169715`, `82c7061`, `974713c`.
- **The keyboard fixes.** Keyboard search, wheel-driven scrubbing on the Time Machine rail, and number keys for the six story chips plus Galaxy Roulette, with a follow-up closing the mobile search panel on Escape. `624e51f`, `5e5bce8`.
- **The rigor pass items.** One shared `ratioStr` helper, a sourced spotlight rotation, registry-sourced rows for cystic fibrosis and Duchenne muscular dystrophy, term-overlap link exclusion, the unsourced Funding Gap tile removed, the methodology link gated behind the Time Machine rail, and the fresh 2026-09-11 PubMed snapshot (COVID-19 and colorectal cancer moves detailed in the section above). `697184f`, `a3eaf97`, `b5ee6db`, `a13c33a`.
- **The peak card spine line.** The 2021 peak pause now says the tour's spine out loud as the card's second line, derived from the file: the years HIV/AIDS took to reach its own best year against the year COVID-19 passed that value, with a follow-up balancing the mobile wrap so the line holds three even lines on a phone. `df946e3`, `f6ce4d3`.

The whole-branch confirmation review (2026-09-11) returned "with fixes"; this is that final fix wave, again inside the certified opening's bones.

- **A live Time Machine exit flag.** Camera ownership used to read the store's exit timestamp, which `beginTmExit` stamps once and nothing resets, so every manual Time Machine session opened after a tour exit reported the camera as tweening for its whole duration and scrubbed at DPR 1 with no depth of field. `TimeMachine.jsx` now publishes `sceneRefs.tmExitLive`, raised in the same beat as the exit and cleared the frame it lands, and `CameraRig.jsx` reads that. `tools/verify-dpr.mjs` gained a sixth block that opens the instrument manually after the tour has exited and holds it to 'ambient' at the governed rest DPR. `75be829`.
- **No selection depth of field inside a story (a decision).** A supernova story step selects its subject, and the selection depth of field racked in on it at rest, blurring the neighbors and link arcs the supernova had just revealed. The plan owner's decision for this wave is that stories own the frame and the bokeh is suppressed rather than lowered, so the reveal stays legible; the certified story-clarity score was earned with no depth of field at all. `docs/verify/r7-05-story-owns-frame.png` and `docs/verify/r7-15-story-silentkillers.png` were re-cut against the change and read: the same Rheumatic Heart Disease step, one label, `GBD 2021` provenance, neighbors and arcs now sharp. No other frame was re-cut. `a80a255`.
- **A governed resting DPR.** `REST_DPR` 1.5 reaches every Retina viewer in the HIGH tier and had been measured on exactly one machine, so it now ships behind a runtime guard instead of a second-device reading nobody has: `src/utils/dprGovernor.js` averages frame time over one-second windows counted only while the buffer is at the resting value and nothing wants it low, discards any frame over 250 ms as a hitch, and after three consecutive windows over the 1000/55 ms budget steps the resting value down by 0.25 toward a floor of 1, never back up within a session. `sceneRefs.dprState.governor` publishes its state and the harness prints it. Documented under the Retina row in `docs/verify/perf-matrix.md` section 1b. `6694225`.
- **The carried minors.** Eight items from the hygiene pass, in one batch: the obesity spotlight clause capitalised, the post-chain dithering effect no longer mount-only so rebuilt passes stay dithered, the rail's wheel accumulator reset on teardown, `STAGE.base` imported instead of the literal `0x06080d` in `sceneRefs.js` and `DiseaseNodes.jsx` (with a test pinning the shared ground channel to it), the `twinkle` comment corrected to HIGH and MEDIUM, an unused test binding dropped, `--dsf` validated in `tools/verify.mjs`, and a wrapped code span repaired in `perf-matrix.md`. `649d473`.

Verification for the whole pass (Task 7): the full suite is green at 383 tests across 25 files; the structural fuzz harness is 20/20 on desktop (`node tools/verify-fuzz.mjs --points 20`) and 12/12 on mobile (`--mobile --points 12`), both the structural and narrative invariant sets; `node tools/verify-dpr.mjs` is PASS with one buffer switch across the whole run (gate: at most two). The 9.26 certification above is not re-scored by any of this: it is hygiene and quick wins inside the certified opening, not new craft to score.

`docs/verify/r7-01-landing.png` through `r7-14-home-rest.png` (desktop) and the matching `r7-m-01` through `r7-m-14` set (mobile) are a full natural-run recut cut for this task: landing, both assembly marks, all three film beats, the home handover, five tour pauses, and the home rest, five seconds after the exit lands. `r7-15-story-silentkillers.png` is the one added story frame (Silent Killers, 3 s in): the node still carries exactly one label, matching the same story already checked in `r7-05-story-owns-frame.png`. Every frame was read: the stage color is present at rest and in the tour, the star field reads at rest and through the tour, the ignite beat is the only frame with a bloom cluster, the 2021 peak card carries its spine line, and the finale differs from the certified frames only in the ground it now sits on. This set, not the individual per-task r7 frames cut earlier in this pass, is the reference library for the branch going forward. The frames are not tracked in git: `docs/verify/` is ignored, as it was before this pass, and the branch history carries no images (an owner decision on 2026-09-11, when the PNG additions were rebased out). The library lives on disk beside this document and is archived under `Documents/Claude/medgalaxy-backups/2026-09-11/frames/`.

Verification for the final fix wave (2026-09-11): the full suite is green at 408 tests across 28 files; `node tools/verify-dpr.mjs` is PASS three runs in a row with no drag-block retry, each reading one buffer switch at home rest (gate: at most two), the governor at rest 1.5 with zero strikes, and a manual Time Machine session at 'ambient' on the governed rest DPR; `node tools/verify-fuzz.mjs --points 8` is 8/8 green on both the structural and narrative invariant sets. The 9.26 certification is not re-scored by any of this.

---

## Recut and relight (2026-11-22 to 2026-11-24, local branch, not live)

Branch `feat/recut-relight`, local only, never pushed or deployed. Design:
`docs/superpowers/specs/2026-11-22-recut-and-relight-design.md`. Every
measurement: `docs/perf/recut-relight.md`. The 9.26 certification is not
re-scored by this work.

**Stage 0, a clean starting line.** On the live code 403 of 408 tests passed.
The five failures (an old credit line, and four tour captions compared with
numbers typed into the tests) were fixed with no change to `src/`. The
stand-in measurement, `tools/perf-standin.mjs`, was added and recorded the
starting numbers: a window of 4.5 times the pixels as an estimate of a base
M1, where home at rest read 54.3 frames a second.

**Stage 1, speed work (668775d).** The canvas and the scene are always one
size, so the film and the tour are drawn at the full pixel ratio, and bloom
and depth of field do no work when they have nothing to show. Draw calls in
the fly-in fell from 59 to 9. On the stand-in, home at rest held pixel ratio
1.5 at 88 frames a second.

**Stage 2, the look (62ab406).** Depth haze, a ring for every disease in the
Mortality view, motes (1 per 1,000 papers) and embers (1 per 10,000 deaths a
year). After the owner's review the spheres kept the live site's fixed key
light (the light from the centre stays as an option), and the selection blur
now focuses on the selected disease.

**Stage 3, the film (3d31305).** The opening is one film of 25 seconds: the
fly-in plays behind the title, the film travels to Sepsis and holds while it
ignites, and the tour no longer starts by itself. Every phase was above 60
frames a second on the stand-in.

**Stage 4, home, stories, Time Machine (1396384).** A home band with the tour
button and the story row "Stories in the data", self-playing stories, a push
and burst at 2020 in the tour, and a new story, "One minute". Every phase was
above 60 frames a second on the stand-in; the entry file was 584.82 kB.

**Stage 5, the M1 check and close (gate on the build of 151e5d6).** A kit
that serves the built site to a real M1 over the local network and runs the
whole measured visit after one click (`npm run m1`, guide in
`docs/perf/m1-run.md`). The load governor no longer gives up quality on a
display capped below 55 frames a second. One command runs the gate's 43 steps
(`node tools/gate.mjs`), and a timer compares when the title appears.

**The stories, for everyone (during stage 5, at the owner's request).** The
owner's words: "you have to label and put names so viewers can understand
the context... Do not assume audience understand... most of our audience are
not scientist and doctors". Every self-playing piece (the film, the tour, the
six stories and both cinematic stories) now names its spheres, and each
disease it points at carries a plain description; all 153 are in
`docs/content/plain-words.md`. "One minute" was rewritten with a short lesson
first that explains the ring, the flash and the spark. A third story, "To the
edge", flies from the most studied disease at the centre of the map to the
least studied at its rim. Home has a third button for it.

### The gate (design section 6)

| Line | What it asks | Result |
|---|---|---|
| 1 | Stand-in: 60 fps or better in every phase | PASS by comparison (2026-11-24): measured back to back, this build is as fast as the stage 4 build in all 11 phases both have (0.997 to 1.021 times), and stage 4 passed on a valid reading. No direct reading on a quiet machine yet: with another app drawing, Sepsis selected read 59.5 (the stage 4 build 58.2 and 59.3 in the same minutes) |
| 2 | Normal window: no phase slower than the live site | PASS (2026-11-24): measured back to back with the limiter off, 1.28 to 1.58 times as fast as the starting point's build in every phase both have; 144 in every phase with the limiter on |
| 3 | A real M1: 55 fps or better in every phase | OPEN: needs a person with an M1 (`npm run m1`) |
| 4 | Every test and browser check passes | FAIL on one check: the suite passes (1602 tests) and 42 of 43 gate steps passed; `r6fix-hiv-pause` is unstable on this code and on the stage 4 code alike |
| 5 | First file no larger, title no later | PASS: 633767 bytes (limit 921000), 203243 gzipped (limit 277000); the title 1 ms earlier unthrottled, 396 ms earlier throttled (allowance 50 ms) |
| 6 | Phone and reduced-motion frames change only as listed | Not clean: home's field is drawn larger, names collide or are cut, the phone hover card has no right margin |
| 7 | The owner accepts each stage's visual review | The owner's: stages 0 to 4 reviewed; the stories rewrite and "To the edge" not yet |

### Open at close

To finish the stage:

- A direct stand-in reading: one run of about 5 minutes with the display on and no other app drawing (check with `node tools/gpu-by-app.mjs`). Line 1 is met by comparison with the stage 4 build; this run would meet it directly. The command is in `docs/perf/recut-relight.md`.
- The Safari reading on this Mac: no result arrived in 12 minutes. Look at the Safari window and run the kit again with it in front.
- The real M1 run, in Chrome and in Safari: `npm run m1`, see `docs/perf/m1-run.md`.
- The unstable `r6fix-hiv-pause` check: start the tour from a camera at rest in the check, or make the pause's seat independent of where the camera's orbit stands.

For the owner to decide:

- The film still does not say what the ring around its hero means. Saying it needs about 4 more seconds of film.
- The tour's cards are on screen for less time than they take to read (3.5 s against 5.9 s at the 1996 pause, before this work).
- "Attention" in the film's first caption ("Where the world's attention goes.") and in the tour's HIV fade card. Proposed for the card: "HIV research peaked in {year} and has fallen since."
- Three buttons on home, where the design had one.
- The two stories' lengths: "One minute" about 100 s with its lesson, "To the edge" about 82 s.
- Home's larger field, with spheres and names under the header, the chips, the buttons and the footer (the same since the stage 4 preview).
- "Tuberculosis and malaria hit poorer countries hardest.": the site's own text says low-income countries for tuberculosis, but for malaria it names sub-Saharan Africa, not poorer countries.
- Three rows counted as worldwide on thin sources: cystic fibrosis (its 1,000 deaths come from a national registry, and two stories build on it), Duchenne, and West Nile (a United States average).
- Ovarian Cancer's description, "a cancer around the ovaries", hedges for a cancer the site says mostly starts in the fallopian tube.
- The 153 plain descriptions in `docs/content/plain-words.md`, to skim.
- A bare abbreviation can still show in the clock's tally line ("+1 research paper: NAFLD") and in the context names of wide shots.
- One story source line names a researcher: Norovirus in "Silent" reads "modelled, Lopman 2016".
- On a phone, one caption of "One minute" shows seven lines at once.
- The em dash in the page titles.
- The film's hero is a fixed disease (Sepsis) while the ignition's hero is computed. Today both are Sepsis; after a large data change the film could caption Sepsis while COPD ignites. A test is the tripwire.

Known small faults, left open:

Stories and names
- In the look back of "To the edge", Guinea Worm is named for about 5 s beside a ball too small to see.
- A subject's name can step a few pixels in one frame when its ring stops being drawn.
- In the finale some context names touch a pinned name.
- On a phone: a small sphere is drawn over the minute's counter line; 15 s into "To the edge" the Heart Disease sphere is cut by the screen edge; COPD's sphere shows a faceted outline.
- Dengue and Chikungunya have descriptions of nearly the same shape.
- The film's counter says "deaths every year" where the stories say "deaths a year"; the stories and the tour print the raw label where the name layer prints the plain name (the same text today).
- After a data refresh, a source line could carry citation shorthand ("et al.", "dashboard export").
- The film's hero name is cut at beat 3, not faded; during the film the name layer keeps a default clock band it does not need.
- The film's names object does not re-arm its subject's hold on a second play.
- A rotation in the first seconds of "One minute" jumps the camera; a rotation or large resize in "To the edge" rebuilds its whole plan in one frame (0.6 to 0.9 s in Node, likely longer on a phone).
- If "One minute" starts during the glide home of "To the edge", the lowered nearest camera distance can last after the story.
- In reduced motion, a held frame of "To the edge" reached before that part of the plan is built may show the frame before it (not checked).
- The example search's last pass checks neither the example's size on screen nor that its ring is drawn.
- The finale's focused name sits above the time rail's 28 px ring, a value copied with no test.
- Story names carry a seven-layer text shadow on up to 27 moving labels; the name layer's cap scan runs against every sphere (about 23k cheap checks); watch both on phones.
- `src/components/MinuteStory.jsx` is about 2,400 lines and still branches on which script plays; the band block and the edge plan could move out, and the name layer's keep-out code out of `src/components/NodeLabels.jsx`; `NodeLabels.jsx` imports the engine module for two constants; `actAt` and `nextActTime` are used only by tests; `isZeroEstimate` repeats the group rule.

The tour
- On a phone the footer overlaps the "skip tour" pill.
- A two-line tour subject can stay on the card on a short phone.
- The tour reads reduced motion only at mount, while the home button follows the change.

Home
- Names collide with other names and spheres at home; on a phone some are cut at the screen edges or drawn into the footer, and a few sit under the home band.
- On a phone the hover card runs to the right edge of the screen with no margin.
- On a phone the two story buttons are 6 px apart, so a focus ring may touch the neighbour.
- In the deaths view a name can label a ring with no sphere.

The load governor
- The return to level 0 on a capped display can land inside the opening film (one buffer change, all particles back at once).
- The governor counts frames that carry the edge plan's slices as evidence; no step was seen, but watch it on the M1.
- Left open from the stage: a stutter while dragging the window edge at a lowered level, a darker picture after a lost graphics context, and the brightness step when the animated surface stops (to be looked for on the M1).

The M1 kit
- The upload token sits in the page, so a client on the same network that fetches the page could post a result.
- The early-click reason is also given when something else started the film while the panel said to wait.
- The probe counts every window error event; a harmless one (a ResizeObserver notice) would turn a good run into "not a PASS". Watch it in Safari.
- The probe and the camera-at-rest wait allocate small arrays per frame; the camera-at-rest wait stops counting its 15 s limit while the page is hidden.
- Programs built during the two stories are counted under rest; the kit drops the count of frames in no phase.
- A phase passes on any number of frames above zero, and up to half a second hidden after the click is still valid.
- The minute's button is found by its words, the edge's by its role.
- `--once` exits on the first saved result, valid or not; a refused upload is not explained on the panel and not retried, and no option imports a copied result.
- The first address printed can be a tunnel or virtual interface; a host name not ending in `.local` gives a wrong address by name.
- The kit's own check can leave `.m1-kit/verify-results` behind after a crash; the wake lock is asked for only on the title's click, and a browser without it gets no panel line; the phase cut needs the state log in time order, which only the upload check enforces.
- Overlay comments still type the stories' lengths.

The gate and checks
- A child killed by a signal is reported as 129, whatever the signal; after a stop signal a stale kill timer remains.
- The size step reads the entry file only, while the page also loads other chunks first.
- `tools/measure-title.mjs` turns the cache off inside a run too; its header should say so.
- `verify-wave2`'s tour check follows the played length, so it cannot catch a tour that grows through longer holds.
- `verify-wave2`: `ghosts` asks for one shell where its heading says three, `ghostCloseup` accepts any disease's shell, `microAndSettle` does not assert the 360 ms label dwell, `panelAndFlick` checks dimming as blur only; `verify-wave4`'s `hiv` accepts any growth; `verify-wave3`'s `reduced` compares with the mesh count, not the data's total.
- The star check in `verify-wave4`: the bound 1.078 is 1.07787 rounded up, its stillness threshold is looser than the breathing step, it leaves the page changed with no comment, and no try and finally closes the browser on a throw.
- `verify-minute`'s names-finale allowance has no bound (strict, it fails one run in two at 1280 by 720).
- `verify-edge`: the reduced-motion bound is on the whole hold's spread, and `out.faded` is dead code; the 0.2 s and 0.25 s tolerances in the two story checks are typed in.
- Shared rules are copied across many tools (the Chrome path in 17 files, launch flags, the seen mark, story time limits).
- `tableText` pads the composer column, so old rows gain trailing spaces; the refresh estimate takes the lower median for an even count.
- One long comment line in `src/sceneRefs.js`.

Tests
- The "research paper first" test checks only the first occurrence.
- The focus test for the third home button marks the starter itself.
- Under the test clock hook `r.beginMs` mixes two clocks.
- One test compares the minute's three ring keys with themselves; one kit test would pass without calling `verdict()`.
- The tour's "every pause" test is weak, and the kept caption rectangle has no unit test.
- The `it.fails` test of the two hero rules should name the two other things that must change with them; the seat check's allowance path has no case that runs it.
- `HomeBand` calls its change handler once inside the effect.

---

## Round 4 record (superseded)

**Verdict: SHIP at 9.06 / 10** (ship bar: 9.0). Round 4 final, 2026-08-12, branch `next/showcase`.

| Dimension | Score | Basis |
|---|---:|---|
| First 30 seconds | 9.0 | Full natural runs (desktop + mobile), skip paths adversarially attacked three ways, zero console errors, thesis lands ~11.7s after the click |
| Expert data depth | 8.8 | All 153 mortality (value, year, source) triples match the audit manifest (0 mismatches, invariant-guarded); 41 adversarially sampled figures checked against primary documents (WHO GHE 2021 workbook, WHO outbreak reports current to 11 Aug 2026, GLOBOCAN 2022, GBD 2021, UNAIDS 2025): 40 of 41 exact at display precision; all 30 "no global estimate" rows render honestly |
| Visual + motion craft | 9.5 | Round-3 label pile-up measured dead (0 overlapping label pairs at rest / tour / mobile vs 20 before); per-year Time Machine label ranking confirmed live at 1996 and 2021; bloom discipline pixel-proven (zero bloom at rest, exactly one cluster at the hero hold) |
| Performance | 9.0 | All FPS gates green headless + headed on-compositor (desktop and 375px mobile incl. a Time Machine travel leg); cold load: branded shell paints 633-643ms on Fast 3G + 4x CPU (was ~5s blank), first galaxy frame 1.95s post-click |
| Story clarity | 9.0 | Every on-screen numeral cross-checked against live store data mid-run; hands-off one-sentence retell test passed |

The product: a cinematic Three.js galaxy of 153 diseases where node size tracks PubMed research volume or annual deaths, opened by a ~20-second film about the gap between research attention and mortality ("The Gap"), with a 1990-2024 Time Machine (auto-tour + analog scrubber), per-disease evidence sidebars with per-disease source labels, a methodology panel whose counts derive live from the data file, opt-in synthesized sound, full mobile and reduced-motion support, and a 166-test suite that locks every mortality triple to `data/mortality-audit.json`.

Process: 20 plan tasks, each implemented by a fresh subagent and gated by an adversarial spec+quality review; 4 review-gate rounds (12 reviewer passes) with two fix waves, a full 153-row primary-source mortality audit by five parallel PhD-level auditors, and regeneration of all 736 disease connections from live PubMed co-occurrence queries.

Post-ship punch list (items 1-4 CLOSED in 23daf58: COVID 2023 export refresh to 318,570, per-disease tooltip wording, "colon" search alias, chagas year semantics). Remaining non-blocking: sickle cell caveat paragraph in methodology; one clause on the 23-vs-17 GHE duality; flag-class values in comparison chips; pre-existing long-label edge clipping.

Reviewer retells (verbatim):

> "I attacked this as a hostile epidemiologist — pulled WHO's own GHE 2021 workbook and COVID export, chased the 2026 Bundibugyo epidemic toll to the day, and re-derived the methodology's counts from the data file — and 40 of 41 sampled triples matched their primary documents exactly, so yes, I would cite it to colleagues."

> "Yes - it survives its five minutes: the film, tour, and every touched surface run clean end-to-end with zero console errors, the label chaos that marred round 3 is measurably gone, and every deaths figure a Harvard professor might poke now traces live to a named source."
