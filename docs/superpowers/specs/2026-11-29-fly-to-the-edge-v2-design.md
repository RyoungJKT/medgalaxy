# Fly to the edge v2: design

Date: 2026-11-29. Branch `feat/recut-relight`, local only. Nothing here is pushed or deployed.

## The owner's words

"can you create v2 of the Fly to the edge story to make them faster and more dynamic, more animated, more motion graphics, movie like special effects, make it more galactic and cinematic"

Shown the treatment below, the owner answered: "build it with another button that says v2".

## Intent

"Fly to the edge" (version 1) runs 79 s: the camera stops and holds at four diseases while twelve caption lines are read. Version 2 tells the same story in about 40 to 45 s as one fast flight with motion graphics and effects. Version 1 stays exactly as it is, on its own button. Version 2 gets a third button on home whose label says v2.

## Goals

- About half the length of version 1, the same four stops, the same facts.
- A flight that reads as one move: fast legs, a camera that banks and widens its view in flight, and never stands dead still at a stop.
- Motion graphics that carry information: a rank counter and a research paper counter, orbit rings that light as they are crossed, the route drawn as a line, a wave that changes the sizes from research papers to deaths.
- Film effects: star streaks in flight, a shockwave on arrival, cinema bars.
- Every figure on screen comes from the live data, as in version 1.

## Non-goals

- No change to version 1, to "One minute", to the opening film or to the six short stories.
- No sound. No new data. No new camera path engine.
- No larger caption type (the caption block's height is part of the camera framing; the large type is the counters).

## Anti-goals

- Film grain or speckle, gradient text, a coloured stripe on one edge of a card.
- Effects that hide what a sphere is, or leave anything changed after the story ends (field of view, camera tilt, sizes, bars).
- Words a general reader cannot follow, or a caption gone before it can be read.

## Approaches considered

1. **Re-time and dress version 1's flight (picked).** Version 2 uses version 1's stops, seats and flight paths, which are already checked for clearance and framing, with a shorter timeline and new effect layers driven by one clock. Lowest risk, and everything stays seekable and testable.
2. **A new free camera path (one spline through the map).** Rejected: it needs its own clearance and framing work, a second thing to verify, for a look the first approach already gives.
3. **A rendered video.** Rejected: it would not show the live data, and a film file is heavy.

## What version 2 shows

| Shot | What happens |
|---|---|
| Launch | Cinema bars close in. The camera plunges from home into the most studied disease with star streaks and a widened view. The counter block lands: rank 1 of 153 and its research paper count. |
| The run outward | Three fast legs. The camera banks through each. Orbit rings light as the counter passes their rank; the rank counts up and the paper count falls through real figures. At each stop a shockwave ring leaves the sphere, the counters land, and the camera keeps a slow push in. |
| The edge | The least studied disease. Counter: rank 153 of 153. |
| The turn | A fast banking pull out to look back at the whole map. The route is drawn as a line from the centre to the rim. A wave leaves the centre and each sphere takes its deaths size as the wave passes it. |
| The jump home | Streaks, the sizes go back, the bars open, home. |

## Words

Caption sentences stay in version 1's caption block and follow the reading rule (`readMs`). The counter block carries rank and research papers, so the captions do not repeat them. The sphere's own label still names the disease and says what it is.

| Id | When | Lines | Small line |
|---|---|---|---|
| centre | 0.3 s | The most studied diseases sit at the centre. The least, at the edge. | none |
| inner | stop 2 | {name} kills {deaths} people a year. | Deaths: {source}. |
| outer | stop 3 | {name} kills {deaths} people a year. | Deaths: {source}. |
| edge | stop 4 | The least studied of all {n} diseases. | {source line of that disease}. |
| deaths | look back | Now each sphere is sized by the people it kills. | Deaths: the latest worldwide estimate for each disease. Then swapped for the "no sphere" line version 1 uses. |
| distance | after it | Far from the centre means little studied, not few deaths. | none |

The last caption stays up while the flight home begins. A stop with no worldwide death figure in a middle role cannot happen (the stop rule picks diseases with one); the edge stop uses its own source line as version 1 does.

## Channels

One object, `sceneRefs.cine`, is written every frame of a version 2 play, each field a pure function of the story clock (`edge2Cine` in `src/utils/edgeStory2.js`). Effect components only read it. At rest every field has the value below.

| Field | Rest | Meaning |
|---|---|---|
| `on` | false | true from a play's begin until everything is back at rest |
| `t` | 0 | the story clock in seconds; during the glide home after a release it runs on by the time since the release, so the streaks keep moving while they fade |
| `warp` | 0 | 0..1 star streak strength, flights only |
| `roll` | 0 | radians, camera bank about its view axis, flights only |
| `fovAdd` | 0 | degrees added to the resting field of view, flights only |
| `push` | 0 | 0..1 the slow push in during a close hold, easing back to 0 just after it |
| `bars` | 0 | 0..1 cinema bars |
| `hud` | 0 | 0..1 counter block opacity |
| `rank` | 1 | the counter's rank; whole at a stop, fractional while it spins |
| `papers` | 0 | research papers of the disease at round(rank) |
| `land` | 0 | 1 at the instant a counter lands on a stop, decaying to 0 |
| `rings` | 0 | 0..1 orbit rings opacity |
| `ringRank` | 0 | rings of rank up to this are lit |
| `shockI` | -1 | disease index whose arrival shockwave plays |
| `shockK` | 0 | 0..1 that shockwave's progress; a release runs it on to 1 (the ring runs out and fades), never back |
| `route` | 0 | 0..1 how much of the route line is drawn |
| `wave` | -1 | -1 no wave; 0..1 the wave's progress, linear from `morph0` to `morph1`. The front is drawn at `wave * (1 + WAVE_WIDTH)` of the rim's distance from the centre (`waveFrontShare`), and a sphere at share `s` of that distance has progress `smooth01((wave * (1 + WAVE_WIDTH) - s) / WAVE_WIDTH)` (`edge2WaveProgress`), so wave 1 has every sphere in its deaths size |

`sceneRefs.cineData` holds what does not change during a play: `{ stops, n, rankOrder, ringRanks, ringTimes, T, papersByRank, hero }` (`edge2Data`): `papersByRank[k]` the research papers of the disease at rank k + 1, which the counter's `papers` reads; `hero` the opening's named disease, -1 for version 2. It is null at rest.

## Exits and rest

Every exit version 1 has (the end, Escape or "skip story", Space past the last act, a hand on the camera, something else taking the scene, unmount) leaves `sceneRefs.cine` at rest, `sceneRefs.cineData` null, the camera's field of view at its resting value and the camera's bank at zero. During the glide home after Escape the channels ease out with the grade (`edge2Release`): each from its value at the release, the arrival ring running on out, the story clock running on, the wave easing to the visitor's own sizes.

A claim (a sphere click, a view change, another story) puts the channels at rest in one frame. If it comes during the size wave, the spheres let go of the wave's sizes over 0.4 s into the plain morph's instead of jumping (`waveHandoffStep`, drawn in `DiseaseNodes.jsx`). The same hand-off runs at the settle that ends a glide home begun during the wave, where it changes nothing seen: the wave has already eased to the visitor's own sizes. Inside a play it never applies, so a held clock shows what a playing one does. Space during the wave blends the wave's front into the next act's, done by the time the sizes start back. A second press of the story's button during its own glide home carries the bank and the widened view into the new run and eases them out over the jump blend.

The look back's slow push in (`LOOK_PUSH`, 0.18) is as deep as the frame allows: the plan finds the largest push up to it for which every sphere, at its largest size, stays inside the frame's sides, under the top bar and above the caption block over the whole hold (about 0.08 to 0.12 on the frames the checks play).

## Reduced motion and phone

Reduced motion: version 1's calm camera (holds and dips), no streaks, bank, widened view, push in or shockwave; counters step instead of spinning; the sizes dissolve instead of the wave; the rings and route line fade in whole. Phone: fewer streaks, thinner bars, the counter block centred under the top bar, the third home button laid out so all three stay readable.

## Left to the builder

Exact curves, colours within the site's palette, counts and sizes of streaks and rings, the layout of three home buttons on a phone, and how the effect components are drawn, provided the plan's interfaces and tests hold.
