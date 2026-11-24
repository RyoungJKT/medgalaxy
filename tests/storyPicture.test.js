import { describe, it, expect } from 'vitest';
import caption from '../src/components/ui/StoryCaption.jsx?raw';
import card from '../src/components/ui/CompareCards.jsx?raw';
import engine from '../src/components/StoryEngine.jsx?raw';
import { storyPicture, storySymbolSize, storyRows, STORY_ROW_MAX, STORY_ROW_MAX_PHONE } from '../src/utils/storyPicture.js';
import { buildSequences, perDeath } from '../src/utils/storyTiming.js';
import { cardModel, pictureOf, PICTURE_MAX } from '../src/utils/cardPicture.js';
import { processData } from '../src/utils/helpers.js';
import raw from '../data/diseases.json';
import connections from '../data/connections.json';

const { diseases } = processData(raw, connections);
const idMap = {};
diseases.forEach((d, i) => { idMap[d.id] = i; });
const seqs = buildSequences(idMap, diseases);

// A short story's caption draws the disease's research papers against its
// deaths, one symbol each: the card's own picture, in place of the white ring.
describe('which story steps draw the picture', () => {
  it('every disease step of Silent Killers, Rich vs Poor and Mismatch', () => {
    for (const id of ['silent', 'richpoor', 'mismatch']) {
      const subjects = seqs[id].filter((s) => s.id != null);
      expect(subjects.length).toBeGreaterThan(1);
      for (const s of subjects) expect(s.picture, `${id}: ${diseases[s.id].label}`).toBe(true);
    }
  });
  it('no step of the stories about one figure alone, and no closing line', () => {
    for (const id of ['researched', 'killers', 'forgotten']) {
      for (const s of seqs[id]) expect(s.picture).toBeUndefined();
    }
    for (const id of Object.keys(seqs)) {
      const last = seqs[id][seqs[id].length - 1];
      expect(last.id).toBeUndefined();
      expect(storyPicture(last, diseases)).toBe(null);
    }
  });
});

describe('what the picture draws', () => {
  it('is the card\'s picture for the same disease: same counts, same words', () => {
    for (const id of ['silent', 'richpoor', 'mismatch']) {
      for (const s of seqs[id].filter((x) => x.id != null)) {
        const d = diseases[s.id];
        const pic = storyPicture(s, diseases);
        expect(pic, d.label).not.toBe(null);
        expect(pic).toEqual(cardModel(d).picture);
        expect({ papers: pic.papers, deaths: pic.deaths }).toEqual(pictureOf(d));
        expect(pic.papersLabel).toMatch(/research papers?$/);
        expect(pic.deathsLabel).toMatch(/deaths?$/);
      }
    }
  });
  it('matches the sentence of a Rich vs Poor step', () => {
    const cf = seqs.richpoor[0];
    const d = diseases[cf.id];
    const pic = storyPicture(cf, diseases);
    expect(cf.caption).toContain(perDeath(d, true));
    expect(perDeath(d, true)).toContain(String(Math.max(pic.papers, pic.deaths)));
  });
  it('is nothing for a step that does not ask for it, or a disease without both figures', () => {
    expect(storyPicture(seqs.killers[0], diseases)).toBe(null);
    const bare = diseases.findIndex((d) => !(d.mortality > 0));
    expect(storyPicture({ id: bare, picture: true }, diseases)).toBe(null);
    expect(storyPicture(null, diseases)).toBe(null);
  });
});

describe('how much room the picture takes', () => {
  it('draws small symbols, smaller past thirty', () => {
    expect(storySymbolSize(19)).toEqual({ w: 12, h: 15, gap: 4 });
    expect(storySymbolSize(70)).toEqual({ w: 9, h: 11, gap: 3 });
  });
  it('never runs past three rows on a computer for a story\'s disease, nor past six on a phone', () => {
    for (const id of ['silent', 'richpoor', 'mismatch']) {
      for (const s of seqs[id].filter((x) => x.id != null)) {
        const pic = storyPicture(s, diseases);
        const most = Math.max(pic.papers, pic.deaths);
        expect(most).toBeLessThanOrEqual(PICTURE_MAX);
        expect(storyRows(most, STORY_ROW_MAX), diseases[s.id].label).toBeLessThanOrEqual(3);
        expect(storyRows(most, STORY_ROW_MAX_PHONE), diseases[s.id].label).toBeLessThanOrEqual(6);
      }
    }
  });
});

describe('the wiring', () => {
  it('the caption draws the picture the player names, with the card\'s own symbols', () => {
    expect(caption).toMatch(/const \{ step, steps, pic \} = useSyncExternalStore\(subscribeStory, storySnapshot\);/);
    expect(caption).toMatch(/cardModel\(diseases\[pic\]\)\.picture/);
    expect(caption).toMatch(/from '\.\/PictureSymbols';/);
    expect(card).toMatch(/from '\.\/PictureSymbols';/);
    expect(caption).toMatch(/role="img"/);
  });
  it('the player names the picture only on a disease step that asks for it', () => {
    expect(engine).toMatch(/const pic = s && s\.picture && isSubjectStep\(s\) \? s\.id : -1;/);
  });
});
