# Recut and relight, plan 6: stories for everyone

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A viewer who is not a scientist or a doctor can follow every self-playing piece: the spheres carry names, each disease a story visits says what it is in plain words, every symbol is explained when it first appears, "One minute" is rewritten on that basis, and a third cinematic story, "To the edge", is added.

**Architecture:** One new content file gives every disease a short plain description. The label layer gains a story mode that the cinematic stories drive (who is named, how large, what to stay clear of). "One minute" gets a teaching prologue before its clock starts and plain captions. The minute's engine is generalised to play scripts, and "To the edge" is the second script: a flight from the most studied disease at the centre of the map to the least studied at its rim. Stage 5's gate and close-out run after this plan, so they measure the final code.

**Tech Stack:** React 18, @react-three/fiber 8, three 0.183, zustand 5, Vite 6, vitest 3, puppeteer-core 24. No new dependencies.

**Spec:** the owner's words of 2026-11-23, which are the requirement: "why do you put circle outline here?" (the papers ring on COPD's sphere in "One minute"), then "you have to label and put names so viewers can understand the context, for example put the names of each spheres and what disease they represent. Do not assume audience understand. Please redo the story considering most of our audience are not scientist and doctors. Also please create a third alternative cinematic story please." The design it extends is `docs/superpowers/specs/2026-11-22-recut-and-relight-design.md` (sections 2, 3 and 5.6 still bind). How the code works today: `.superpowers/sdd/2026-11-23-recut-relight-plan-5-m1-check-and-close/scratch/stories-recon.md`.

## Global Constraints

- Local only. Never push, never deploy, never preview-deploy. The branch `feat/recut-relight` has no upstream.
- Implementers do not run `git add`, `git commit`, `git stash` or any branch or worktree command, and never `npm run build`. The controller commits each finished task.
- No tool or model attribution in code, comments, commit messages or docs.
- No new dependencies. Nothing in `data/`, `src/MedGalaxy.jsx` or `src/audio/` changes. Sound stays off.
- The audience rule, binding on every string a viewer reads: a person with no science or medical background can repeat it after one reading. Short sentences. A disease that is the subject of a shot has its name next to its sphere and its plain description on screen. A symbol (ring, flash, spark, glow) is explained in words the first time a piece shows it. Say "research paper" the first time in each piece, "paper" after that is allowed. No abbreviations a general reader may not know without the plain description beside them. Never "papers per death": say "research papers for every death".
- Copy rules: strings quoted in this plan verbatim; no em dashes, no section-sign symbol, "practice" with a c, IBM Plex Mono only, no gradient text, no film grain, no card with a colored stripe on one edge. Literal copy: named groups and numbers.
- No number on screen that is not computed from the data or constants at run time. Tests never pin today's data totals as typed-in numbers.
- A plain description is a simplification of what the site already says about that disease (`description` in `data/diseases.json`, `whatItIs` in `data/disease-insights.json`). It adds no claim those two do not make.
- Meaning rules (design 5.6): rings mean research papers, motes mean papers, embers and ember red mean deaths, bloom means the gap between attention and deaths.
- Phones (`TIER === 'LOW'`) have no particles and no bloom; every feature must read on them. Reduced motion: no camera travel, held frames, 300 ms dips.
- Nothing added may run a per-frame layout read, a per-frame React render, or a per-frame allocation in the scene loop.
- Each implementer touches only the files its task lists. A test or script that pins an old behaviour is updated, never deleted to pass.
- Browser checks use the port the task names, through `tools/with-server.mjs`. Ports 5280, 5281 and 5293 belong to others.

## Calls made in this plan

1. "Redo the story" is read as "One minute"; the same audience rule is then applied, lightly, to the opening film, the 1990 to 2024 tour and the six short stories (words and names only, no change to their timing or camera).
2. Every disease gets a plain description, not only the ones a story visits today, because story subjects are computed from data that changes weekly.
3. "One minute" gains a teaching prologue of about 18 seconds before its clock starts, so the minute itself stays exactly one real minute. Space skips the prologue.
4. The plain description sits beside the sphere, under the name; captions stay short and use the name alone.
5. The third story is "To the edge". The map is arranged by research volume (the most studied disease at the centre, the least studied at the rim), which nothing tells a viewer today. The story flies that distance and names what it passes. The earlier working idea, a flight through groups of diseases, was dropped: the groups are not places on this map.
6. Home gets a third main button, "Fly to the edge". The three buttons' second lines are rewritten in plain words.
7. Names on the wide shots are capped so they never overlap; a sphere that flashes or sparks gets its name while it does.

## Review Focus

1. A story subject chosen by next week's data has no plain description, or one too long for its label: every id in `data/diseases.json` must have one, checked by a test that reads the data file. (Task 1.)
2. Names that cover the caption, the clock or each other, on a 1440 px frame, a 390 px phone and a 3055 px frame: no label box may intersect the caption block or the clock block, checked in the browser at five moments of each story. (Tasks 2, 3, 5, 6.)
3. A viewer who presses Space, Escape, a story chip, or the other story's button at every stage of the prologue and of "To the edge": the picture, the names and home come back clean. (Tasks 3, 5; `tools/verify-minute.mjs`, `tools/verify-edge.mjs`.)
4. A plain description that says something false about a disease: each one is checked against the site's own text by a second reader before it ships. (Task 1.)
5. The phone and reduced motion: three stacked home buttons still clear the hint chips and the legend; both stories play with held frames; names are at least 10 px. (Tasks 2, 5, 6.)

---

### Task 1: Plain words for every disease

**Files:**
- Create: `src/content/plainWords.js`, `docs/content/plain-words.md`
- Test: `tests/plainWords.test.js`

**Interfaces:**
- Produces: `export const PLAIN = { [id]: { gloss, name? } }` for all 153 ids. `gloss`: 12 to 48 characters, lower case except proper nouns, no full stop, reads correctly after "<name>: " (for example `copd: { gloss: 'a long-term lung disease that makes breathing hard' }`, `sepsis: { gloss: "the body's extreme reaction to an infection" }`). `name`: only where the data's `label` is hard to show (a parenthesis, a slash that is not part of the common name): the plainer name to show in story labels (for example "Sleeping Sickness" for "Sleeping Sickness (African Trypanosomiasis)", "Plague" for "Plague (Yersinia pestis)").
- Produces: `export function glossOf(disease)` (the gloss, or the fallback `'a ' + CATEGORY_WORDS[category]` for an id not in `PLAIN`), `export function plainName(disease)` (`PLAIN[id].name` or `label`), `export const CATEGORY_WORDS` (for example `cardiovascular: 'heart or blood vessel disease'`, `tropical: 'tropical disease'`, `mental: 'mental health condition'`), `export function plainSource(disease)` (`'Deaths: ' + mortalitySource` when the row has a global figure, else `'No worldwide death count.'`).
- Consumes: nothing.

- [ ] **Step 1: Write the failing tests.** Every id in `data/diseases.json` has an entry, and `PLAIN` has no id the data lacks. Every gloss is 12 to 48 characters, has no full stop at the end, no em dash, no section sign, no parenthesis, and contains none of the words in a banned list that the test file states (at least: necrotizing, subcutaneous, granuloma, lysosomal, trisomy, dystrophin, methicillin, etiology, idiopathic, pathogen, syndrome used alone as the whole gloss, serotype, hemorrhagic, endemic, zoonotic, febrile, comorbid, autosomal). No gloss contains its own label. `glossOf` falls back for an unknown id. `plainName` returns the label when no `name` is set.
- [ ] **Step 2: See them fail.**
- [ ] **Step 3: Write the 153 entries,** each from that disease's `description` and `whatItIs`, keeping only what a general reader needs to recognise the disease. Where the common lay name differs from the label, put the lay name in the gloss (pertussis: "whooping cough, a severe cough that spreads easily").
- [ ] **Step 4: See the tests pass.**
- [ ] **Step 5: Write `docs/content/plain-words.md`:** one table row per disease, sorted by category then label: label, plain name if any, gloss, and the site's `description` beside it, so the owner can read all 153 in a few minutes.

### Task 2: Names a viewer can read, in every story

**Files:**
- Modify: `src/components/NodeLabels.jsx`, `src/utils/labelLayout.js`, `src/sceneRefs.js`
- Test: `tests/labelLayout.test.js`, `tests/storyLabels.test.js` (create)

**Interfaces:**
- Consumes from Task 1: `glossOf`, `plainName`.
- Produces: `sceneRefs.storyLabels`, `null` at rest, else `{ subject, pinned, cap, capPhone }`: `subject` a disease index or -1 (drawn at 16 px weight 700 with its gloss on a second line at 12 px, phone 14 and 11); `pinned` an array of indices always named when they fit (12 px, phone 10); `cap` and `capPhone` how many further names may show, taken in order of the sphere's radius as drawn this frame (11 px, phone 10, opacity 0.9). A cinematic story sets it; NodeLabels reads it each frame while `useMinute.getState().active`, in place of today's fade to nothing.
- Produces, pure, in `src/utils/labelLayout.js`: `storyLabelPlan({ subject, pinned, cap, live, radii, boxes, keepOut })` returning the indices to show in priority order (subject, pinned, live, then by radius up to the cap), with every box that intersects a `keepOut` rectangle or an earlier box dropped; `live` is the list of indices whose flash or spark is above 0.2 this frame. And `storyKeepOut({ width, height, captionRect, clockRect })` returning the rectangles to stay clear of, each grown by 8 px.
- Produces: outside the cinematic stories, the selected disease's label gains the gloss line (the same two-line form), on desktop and phone.

- [ ] **Step 1: Write the failing tests** for `storyLabelPlan` (the subject always first; a pinned index beats a larger unpinned sphere; a live index is added beyond the cap; a box inside the caption rectangle is dropped, also when it is the subject's, in which case the subject's box is moved above the rectangle first; nothing overlaps) and `storyKeepOut`.
- [ ] **Step 2: See them fail, implement, see them pass.**
- [ ] **Step 3: NodeLabels.** Replace the fade-out during a cinematic story with the story mode: the same frame loop, the same pass structure, the caption and clock rectangles measured when the caption or the frame size changes (never per frame). The radius used for priority and for the label's height above the sphere is the radius drawn this frame (`sceneRefs.nodeFrame` row 0), which is the deaths size during these stories. With `sceneRefs.storyLabels` null while a story is active, no name shows (as today).
- [ ] **Step 4: The gloss line under a selected name** at home and in the six short stories.
- [ ] **Step 5: Check in the browser** on port 5341 with a scratch page script that sets `sceneRefs.storyLabels` by hand during "One minute" (`window.__minute.seek`): stills at 1440 by 900, 390 by 844 and 3055 by 1909; no name touches the caption or the clock; the subject's two lines read. Look at every still.

### Task 3: "One minute", for everyone

**Files:**
- Modify: `src/utils/minuteStory.js`, `src/components/MinuteStory.jsx`, `src/components/ui/StoryClock.jsx`, `src/components/ui/OvertureCaption.jsx` (only if a caption needs it), `tools/verify-minute.mjs`
- Test: `tests/minuteStory.test.js`, `tests/minuteEngine.test.js`, `tests/overtureCaption.test.js`

**Interfaces:**
- Consumes: Task 1 (`glossOf`, `plainName`, `plainSource`), Task 2 (`sceneRefs.storyLabels`).
- Produces: `MINUTE.PRE` (the prologue's length, about 18 s) and every later time moved by it; the clock shown is `clamp(floor(t - PRE), 0, 60)`; flashes and sparks are scheduled inside the 60 s after `PRE`; `MINUTE.END = PRE + 65`. `window.__minute.state()` gains `pre` and `labels` (the current `storyLabels`).

**The script (verbatim; `{...}` computed as today; one caption at a time; each stays up at least `readMs` of its text, the rule in `src/utils/storyTiming.js`):**

Prologue, the clock holding at 0:00:

| Caption | Small line under it | What the picture does |
|---|---|---|
| "Every ball on this map is one disease." | "{n} diseases. The largest ones carry their names." | names fade in on the largest spheres |
| "Now a ball's size shows how many people that disease kills each year." | "Deaths: the latest worldwide estimate for each disease." | the sizes change from papers to deaths during this caption |
| "The thin ring around a ball shows how much it is studied." | "Research papers counted in PubMed, the main index of medical research." | the rings are on screen from the size change; the camera eases toward a sphere whose ring is clearly larger or smaller than it |
| "A red flash: one person has just died of that disease." then "A white spark on a ring: one new research paper." | none | one example flash with the first line and one example spark with the second, both on the named sphere nearest the frame centre; neither is counted |

The minute, the clock running:

| When | Caption | Small line |
|---|---|---|
| clock 0:00 | "One real minute starts now." | none |
| close on A | "{A} kills one person every {interval}." then "A new research paper on it appears every {interval}." | "{plainSource(A)}. Research papers: PubMed, {year}." |
| close on B | "{B} kills one person every {interval}." then "A new research paper on it appears only every {interval}." | the same form; and when B's ring is drawn smaller than its sphere, a third cue replaces the small line with "Its ring is small because it is studied so little." |
| wide | "The same minute, for every disease on the map." | "Each flash is one death. {n} diseases have a worldwide death count." |
| finale | "These {n} diseases get the least research for every death." | "They light up one by one, with their names." |
| end | "In that minute: {d} deaths, across {k} diseases." then "And {p} new research papers." ("1 new research paper" for one) | "Some deaths are counted under more than one disease. Research papers: PubMed, {year}." |

- Under the clock: `deaths {N} · new research papers {N}`, and `+1 research paper: {plainName}` for each spark.
- The phone gets the same captions (its rings do show sparks); the old phone-only opening line goes.
- Names (`sceneRefs.storyLabels`): prologue `{ subject: -1, pinned: [], cap: 14, capPhone: 6 }`; close shots `{ subject: A or B, cap: 6, capPhone: 2 }`; wide `{ subject: -1, cap: 24, capPhone: 8 }`; finale the same with `pinned` holding each finale disease from the moment it lights; `null` from the release on.
- Space still jumps to the next act; the prologue is act 0, so one press goes to "One real minute starts now."
- Reduced motion keeps its held frames, with one more held frame for the prologue.

- [ ] **Step 1: Rewrite the failing tests first:** the times test (every `MINUTE` value restated from `PRE`), the captions test (the strings above, every number recomputed from the data, the order and the reading time of each), the cues test, the counts test (example flash and spark not counted; the tally starts at `PRE`), the engine tests that name act times, and a new test that `storyLabels` follows the acts.
- [ ] **Step 2: See them fail, implement, see them pass.** Run the whole suite once.
- [ ] **Step 3: Update `tools/verify-minute.mjs`** for the new length, the prologue (the clock holds 0:00 until `PRE`; the size change, an example flash and an example spark fall inside their captions), the names (at five moments, at least one name is on screen, the subject's name and description are on screen in both close shots, the finale names appear as each disease lights, no name's box intersects the caption or the clock), and Space, Escape and a story chip during the prologue.
- [ ] **Step 4: Run** `node tools/with-server.mjs --port 5342 -- tools/verify-minute.mjs`, then with `--mobile`. Expected: every check passes.
- [ ] **Step 5: Stills** at the middle of each caption, desktop and phone, to `docs/verify/recut/p6-minute-*.png`. Look at every one: a person who has never seen the site must be able to say what each ball, ring, flash and spark is.

### Task 4: The film, the tour and the six short stories in plain words

**Files:**
- Modify: `src/utils/storyTiming.js`, `src/components/ui/StoryCaption.jsx`, `src/components/OvertureSequence.jsx` (the caption strings only), `src/components/TimeMachine.jsx` (the caption strings only), `tools/verify-film.mjs`, `tools/verify-stories.mjs`
- Test: `tests/storySequences.test.js`, `tests/overtureFilm.test.js`, `tests/timeMachineTour.test.js`, `tests/timeCaptionWrap.test.js`

**Interfaces:**
- Consumes: Task 1 (`glossOf`, `plainName`). Task 2 already puts the gloss under the selected name in the short stories.
- Produces: no new interface. No timing, camera or cue changes: only words, and one small line.

- [ ] **Step 1: The six short stories** (`buildSequences`). Rewrite each line that the recon's section D.5 lists, by these rules: "published papers" becomes "research papers"; a ratio is said as "{n} research papers for every death" (or "1 research paper for every {n} deaths" when it is under 1); "research down 13%" becomes "research down 13% in ten years"; "A 1,326x research gap." becomes a sentence with both computed figures and no multiplier; "wealthy nations" goes unless the data says it; the closing lines stay short and literal. Write the new lines into the report as a before and after table. Tests first, with every figure recomputed.
- [ ] **Step 2: The film.** When the hero caption first names the hero, the small line under it reads "{plainName}: {gloss}." If that slot is taken, say so and propose where it goes instead. Nothing else in the film changes.
- [ ] **Step 3: The tour.** Each pause that names a disease in its caption or data line for the first time carries "{plainName}: {gloss}." as its micro line when that line is free; "papers" becomes "research papers" at its first use in the tour.
- [ ] **Step 4: Update the two check scripts** where they read the changed strings, and run them on port 5343: `tools/verify-film.mjs`, `tools/verify-film.mjs --mobile`, `tools/verify-stories.mjs`. Expected: all pass.

### Task 5: The third story, "To the edge"

**Files:**
- Create: `src/utils/edgeStory.js`
- Modify: `src/components/MinuteStory.jsx`, `src/minuteStore.js`, `src/components/ui/HomeBand.jsx`, `src/components/ui/StoryClock.jsx`, `src/components/ui/SkipPill.jsx` (only if its wording needs the story's name)
- Test: `tests/edgeStory.test.js` (create), `tests/minuteEngine.test.js`, `tests/minuteStore.test.js`, `tests/homeBand.test.js`, `tests/homeBandReturn.test.js`

**Interfaces:**
- Consumes: Tasks 1 and 2; the engine and its helpers in `src/components/MinuteStory.jsx` as Task 3 leaves them.
- Produces: `useMinute` gains `kind` (`'minute'` or `'edge'`, `null` at rest) and `start(kind = 'minute')`; everything that reads `active` (the chrome fade, Escape, the skip pill, the refusals, the takeovers) works for both without change. The clock and tally draw only for `'minute'`.
- Produces: one engine that plays a script. The minute is one script and "To the edge" the second. No block of the engine is copied; what differs between the two (the plan of shots, the captions and cues, the picture channels, the names) comes from the script.
- Produces, `src/utils/edgeStory.js` (pure): `EDGE` (its clock), `edgeStops(diseases)`, `edgeCaptions(diseases, stops)`, `edgeCues(captions)`, `edgeFx(t)`.
- Produces: the third home button, `data-mg-start="edge"`, label "Fly to the edge", second line "From the most studied disease to the least". The other two second lines become "35 years of research in {n} seconds" and "Deaths and new research, as they happen".
- Produces: `window.__minute.state().kind`.

**The stops (computed, never typed in).** Rank every disease by `papers`, most first (this is the order the layout uses: rank 1 at the centre, the last rank at the rim). Stop 1: rank 1. Stop 2: among the diseases with a worldwide death count in the inner half of the ranks, the one with the most deaths that is not the opening film's hero and not stop 1. Stop 3: among those in the outer half, the one with the most deaths. Stop 4: the last rank. If a rule finds no disease, that stop is left out and the story is shorter.

**The script (verbatim; `{rank}` is the disease's place by research papers, `{total}` the number of diseases):**

| Shot | Caption | Small line |
|---|---|---|
| close on stop 1, at the centre | "This map is arranged by attention." then "At its centre: the disease the world studies most." | "{plainName}: {papers} research papers." |
| the camera starts outward | "The further from the centre, the less a disease is studied." | none |
| close on stop 2 | "{plainName} is number {rank} of {total} by research." then "It kills {deaths} people a year." | "{papers} research papers. {plainSource}." |
| close on stop 3 | the same two lines for stop 3 | the same form |
| close on stop 4, at the rim | "And at the very edge: {plainName}." then "{papers} research papers. Number {total} of {total}." | "{plainSource}." |
| the camera turns to face the centre from the rim; the whole map in frame | "From out here, the centre is far away." | none |
| the same shot; the sizes change from papers to deaths | "Now size every disease by the people it kills." then "Distance on this map is attention. It is not how many people a disease kills." | "Deaths: the latest worldwide estimate for each disease." |
| return home | none | none |

- Each stop's sphere carries its name and its plain description (`storyLabels.subject`), with `cap: 6, capPhone: 2` other names; the look-back shot `cap: 20, capPhone: 8`.
- The spheres keep their papers sizes until the last shot, so the rings stay hidden until then; the last shot's size change brings the rings, and its small line under the second sentence is replaced after `readMs` by "The ring around each ball is its research."
- Each close shot uses the engine's close seat search and the same framing as the minute's close shots; the legs between stops are `travelPath` flights that clear every sphere. The whole story runs about 55 seconds; each caption stays up at least `readMs` of its text.
- Space goes to the next stop, Escape leaves, as in the minute. Reduced motion: one held frame per shot with dips. Phone: portrait framing as in the minute.
- The seat searches run in slices after the press, under the first caption, so the press costs no long frame.

- [ ] **Step 1: Tests first for `edgeStory.js`:** the stop rules on the data as it is and on altered copies (the film's hero is skipped; a half with no worldwide count drops its stop); every caption string with every number recomputed; ranks; reading times; cues; `edgeFx` (the size change only in the last shot and back before the end).
- [ ] **Step 2: Tests first for the store and home:** `start('edge')` and `start('minute')` refuse each other; the three buttons in order with their words; every pair in `homeBandReturn`'s table including the new kind; focus returns to the third button.
- [ ] **Step 3: Generalise the engine** with the minute's existing tests green at every step, then add the second script and its engine tests (the whole run to rest; every path clears the spheres; no cut; exits at each shot; a takeover by a story chip, the tour and the other story; reduced motion; the portrait shape).
- [ ] **Step 4: Run the whole suite,** then `node tools/with-server.mjs --port 5344 -- tools/verify-minute.mjs` (the minute must be unchanged by the generalising).
- [ ] **Step 5: Stills** at the middle of every caption, desktop and phone, to `docs/verify/recut/p6-edge-*.png`, and of home with three buttons at 1440 by 900 and 390 by 844. Look at every one.

### Task 6: Checks and recordings for the new story

**Files:**
- Create: `tools/verify-edge.mjs`
- Modify: `tools/record-story.mjs`, `tools/shot.mjs`, `tools/perf-standin.mjs`, `tools/lib/perf-phases.mjs`, `tools/gate.mjs`, `tools/m1/overlay.mjs`, `tools/m1/kit-lib.mjs`
- Test: `tests/perfPhases.test.js`, `tests/m1Kit.test.js`

**Interfaces:**
- Consumes: `window.__minute.state().kind`, the button "Fly to the edge".
- Produces: `tools/verify-edge.mjs [--mobile]`: length; captions on their cues with every number recomputed from the data; the stops by the rules; each stop's name and description beside its sphere; no name over the caption; the sizes change only in the last shot; exits by Escape, Space past the end, a chip, the tour and "Play one minute" at each shot, each ending at home at rest; reduced motion; the phone tier; three home buttons that clear the hint chips and the legend.
- Produces: `tools/record-story.mjs --story edge`; `tools/shot.mjs --at edge:SEC`; `tools/perf-standin.mjs --edge` (a phase `edge`, the frames drawn while the story plays after pressing its button, cut like `minute`); the gate gains `edge-desktop` and `edge-mobile`; the M1 kit's run and its `MUST` list gain the `edge` phase after `minute`.

- [ ] **Step 1: Tests first** for the `edge` phase in `cutPhases` (frames marked by the story's kind) and the kit's `MUST` list.
- [ ] **Step 2: Write the check script and the tool changes.**
- [ ] **Step 3: Run** on port 5345: `tools/verify-edge.mjs`, then `--mobile`; one `record-story.mjs --story edge`; `tools/verify-m1-kit.mjs`. Expected: all pass.

### Task 7: The gate, the recordings and the close-out (the controller)

- [ ] One whole review of plans 5 and 6 together on the most capable model, one fix wave, one scoped re-review.
- [ ] Plan 5's Task 7 (the gate, measured) and Task 8 (the close-out), now with the `edge` phase and the new story in the scorecard.
- [ ] Recordings: "One minute" and "To the edge", desktop and phone; home with three buttons.
- [ ] Rebuild the preview on port 5280.
