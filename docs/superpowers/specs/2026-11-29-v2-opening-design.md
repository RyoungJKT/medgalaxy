# The v2 flight as the opening story: design

Date: 2026-11-29. Branch `feat/recut-relight`, local only. Nothing here is pushed or deployed.

## The owner's words

"ok i like the v2, but I want to make it to be the detault intro story when visitor enters the site. what would you change if this v2 is to be the default story played for visitors? I think we need to add some context in the beginning of v2 saying where the data is collected from, for example pubmed, what do you think? what else do you think needed to be added as the intro default story"

Shown the proposal below (three stops, a line on PubMed first, the deaths sources at the look back, one named fact, a hand over line, the v2 button off home, the present film kept behind a switch), the owner answered: "Build it".

## Intent

A first-time visitor has not asked for a story and does not know what a sphere is. The opening must say what they are looking at and where the numbers come from, show how the map is arranged, give one reason to care, and hand over to exploring. It replaces the 25 second film as what plays after the title page.

## Goals

- After the title page a first-time visitor sees the opening story (story kind `'intro'`): the v2 flight with three stops and four additions.
- Before the flight: what a sphere is, and that its size is its research papers on PubMed.
- At the look back: the deaths come from the World Health Organization and other worldwide health studies, not from PubMed.
- One named fact: the opening film's hero (Sepsis today) kills the most people and is far from the most studied.
- A last line that hands over to exploring.
- Skip from the first second. A returning visitor goes straight to home. "Replay the opening" plays this story.

## Non-goals

- No change to "One minute", version 1 of "Fly to the edge", the short stories, the title page or the fly-in behind it.
- No change to the film's code: it stays whole behind one switch.
- No sound. No new data.

## Anti-goals

- A dark screen that stays dark, on any path.
- Home's header, buttons or hints flashing between the title and the story.
- Film grain, gradient text, a coloured stripe on one edge of a card.
- Words a general reader cannot follow, or a caption gone before it can be read.

## Approaches considered

1. **A variant of v2's own script (picked).** `'intro'` shares v2's timeline builder, channels, camera plan and effect layers, with options for the three stops and the new captions. v2 (`'edge2'`, four stops) stays in the code and in its tests, with no home button. Lowest risk: the machinery is already checked, and putting the v2 button back is one small change.
2. **Rewrite v2 in place as the opening.** Rejected: every v2 test and check would be rewritten at once, and the four stop version would be lost.
3. **Keep the film and play v2 after it.** Rejected: over a minute before a first-time visitor may explore.

## What the opening shows

| Moment | Picture | Words |
|---|---|---|
| The click on the title | The title and the picture fade to dark (about 0.25 s), then the story fades up (about 0.9 s) on the whole map, turning slowly. The cinema bars close in. | none |
| Before the flight | The whole map, turning slowly. | "Each sphere is a disease." then "Its size is its research papers on PubMed." Small: "PubMed is the public index of medical research." |
| Launch | As v2: the plunge into the most studied disease, the counter block. | "The most studied diseases sit at the centre." then "The least, at the edge." |
| One middle stop | As v2's third stop (the outer half's stop, Sickle Cell Disease today). v2's second stop (the inner half's, Stroke today) is left out. | "{name} kills {deaths} people a year." Small: "{its source}." |
| The edge | As v2. | "The least studied of all {n} diseases." Small: "{its source}." |
| Look back | As v2: the route, the deaths wave. | "Now each sphere is sized by the people it kills." Small: "Deaths: World Health Organization and other worldwide health studies." |
| The named fact (new) | A thin ring draws around the hero's sphere and holds while the lines are read. Its name is on screen. | "{hero} kills {deaths} people a year." then "It is only the {rank} most studied of {n}." Small: "{its source}." |
| What distance means | As v2. | "Far from the centre means little studied, not few deaths." Small: "A disease with no deaths to show has no sphere." |
| Home | The flight home, the bars open. | "Click any sphere to explore." (touch screen: "Tap any sphere to explore.") |

The hero is the opening film's hero (`filmHero(diseases)`, Sepsis today). Every figure comes from the data. When the hero's rank is 10 or better the word "only" is left out.

## The opening's rules

- The title page and the fly-in behind it are unchanged. The click (or Enter or Space; reduced motion: at once, with no title) starts the story where it starts the film today.
- The story is the engine's own (`useMinute`, kind `'intro'`): Escape, "skip intro", Space, a hand on the camera, a resize and a turn of the phone behave as in any story.
- While it plays, home's header, filter bar, legend, buttons and hints stay hidden. When it ends or is left, home arrives as it does after the film today.
- The browser is marked as having seen the opening when the story ends or is left, as the film marks it at its end. A returning visitor goes straight to home.
- "Replay the opening" (the footer and the Methodology panel) keeps its mechanism: the page loads again with `film=1`, the title shows, the click plays the opening.
- If the story cannot start, home arrives at once and the dark sheet is cleared. No path leaves the screen dark.
- Reduced motion: the calm form v2 already has (holds and dips, no streaks, bank, wider view, push in or shockwave; the counter steps; the sizes dissolve; the ring fades in whole).
- The film: `?opening=film` in the address plays the 25 second film exactly as today. One constant in `src/utils/opening.js` makes the film the default again.
- Home loses the "Fly to the edge v2" button. "One minute" and "Fly to the edge" stay.

## Channels added to `sceneRefs.cine`

| Field | Rest | Meaning |
|---|---|---|
| `dip` | 0 | 0..1 the dark sheet of the fade up at the start (the opening only) |
| `markI` | -1 | disease index the ring is drawn around |
| `mark` | 0 | 0..1 that ring's strength |

`sceneRefs.cineData` gains `hero` (the hero's disease index, -1 when there is none). v2 leaves all three at rest.

## Length

v2 runs 41.84 s. Leaving out one stop saves about 6 s; the lines before the flight add about 6.7 s, the named fact about 3.8 s net, the hand over line about 2.5 s. Expected: about 49 s. The measured length is reported; the levers to shorten it are the hand over line (home's own hints say the same) and the small line about PubMed.

## Left to the builder

Exact curves and times within the reading rule, the ring's look within the site's palette, how the seam in the film's component is cut, and the checks' mechanics, provided the plan's interfaces and tests hold.
