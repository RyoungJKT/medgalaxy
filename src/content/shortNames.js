// Which diseases a story shows under a bare abbreviation a general reader may
// not know (ALS, COPD, C. difficile): the name layer puts the plain
// description under such a name when the story pins it (NodeLabels.jsx).
//
// The rule, over the name the story shows (plainName):
// - an initial followed by a full stop ("C. difficile"), or
// - mostly capital letters (at least two thirds of its letters), with no
//   word in it that reads as a spoken word: a run of three or more letters
//   with at least two vowels, and at least two fifths of it vowels. That keeps
//   HIV/AIDS ("AIDS") and COVID-19 ("COVID"), names a general reader knows,
//   as they are.
// Anything the rule cannot catch is listed by id in EXTRA (none today).
import { plainName } from './plainWords';

const EXTRA = new Set([]);
const VOWEL = /[AEIOUaeiou]/;

function spokenWord(w) {
  if (w.length < 3) return false;
  let v = 0;
  for (let k = 0; k < w.length; k++) if (VOWEL.test(w[k])) v += 1;
  return v >= 2 && v / w.length >= 0.4;
}

/** True when the shown name of `disease` is an abbreviation a general reader may not know. */
export function isShortName(disease) {
  if (!disease) return false;
  if (EXTRA.has(disease.id)) return true;
  const name = plainName(disease) || '';
  if (/^[A-Z]\.\s/.test(name)) return true;
  const letters = name.replace(/[^A-Za-z]/g, '');
  if (!letters) return false;
  const caps = letters.replace(/[^A-Z]/g, '').length;
  if (caps * 3 < letters.length * 2) return false;
  const words = name.split(/[^A-Za-z]+/);
  for (const w of words) if (spokenWord(w)) return false;
  return true;
}

export default isShortName;
