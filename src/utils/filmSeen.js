// Every page load opens on the title page and then the opening story. Nothing
// is remembered between loads, so a refresh always goes back to the intro
// (the owner's request, 2026-12-01). Until then a browser that had seen the
// opening went straight to home on its next load, under the local storage key
// 'medgalaxy.opening.seen'. That key is no longer read or written: a browser
// that still holds it gets the intro like any other.
//
// One switch is left, for the test harness and the tools only: the key below
// set to '1' in local storage lands the page straight on home, as a returning
// visitor's page did. The site itself never writes it. The tools read the
// key's string from this file by the constant's name, so the constant keeps
// the name it had. `?film=1` plays the opening even with the switch set.
//
// The key string is repeated on purpose in the inline script in index.html,
// which hides the loading shell before any module runs (a test compares the
// two). The storage access sits inside a try: private windows, blocked site
// data and sandboxed frames can throw on the property itself.
import { FLAGS } from './urlFlags';

export const FILM_SEEN_KEY = 'medgalaxy.harness.home';

// The key the site wrote until 2026-12-01. Named here so a test can hold the
// page and this file to never reading it again.
export const RETIRED_SEEN_KEY = 'medgalaxy.opening.seen';

export function readFilmSeen(storage) {
  try {
    const s = storage || window.localStorage;
    return s.getItem(FILM_SEEN_KEY) === '1';
  } catch (e) {
    return false;
  }
}

export function shouldPlayFilm(flagFilm, seen) {
  return !!flagFilm || !seen;
}

// Decided once per page load: true for every visitor.
export const PLAY_FILM = shouldPlayFilm(FLAGS.film, readFilmSeen());
