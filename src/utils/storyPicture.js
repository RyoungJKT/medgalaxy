// The symbols a short story's caption draws: the disease's research papers
// against its deaths, one symbol each. It is the picture of the card beside a
// selected disease (cardPicture.js), with the same counts and the same words,
// so a story and the card never say two things about one disease. Pure.
import { cardModel } from './cardPicture';

// Symbol sizes in the caption, smaller than the card's: the caption stands
// under the sphere and must not grow up into it.
export function storySymbolSize(count) {
  return count <= 30 ? { w: 12, h: 15, gap: 4 } : { w: 9, h: 11, gap: 3 };
}

// The widest a row of symbols runs before it wraps, px.
export const STORY_ROW_MAX = 429;
export const STORY_ROW_MAX_PHONE = 300;

// How many rows `count` symbols take within `maxWidth`.
export function storyRows(count, maxWidth = STORY_ROW_MAX) {
  const { w, gap } = storySymbolSize(count);
  const perRow = Math.max(1, Math.floor((maxWidth + gap) / (w + gap)));
  return Math.ceil(count / perRow);
}

// The picture for a story step, or null: the step must ask for it
// (storyTiming.js marks the steps of the stories that compare research with
// deaths) and the disease must have both figures.
export function storyPicture(step, diseases) {
  if (!step || !step.picture || step.id == null) return null;
  const d = diseases ? diseases[step.id] : null;
  return d ? cardModel(d).picture || null : null;
}
