// The record that this browser has already seen the opening film. A returning
// visitor goes straight to home; `?film=1` plays the film anyway.
//
// The key string is repeated on purpose in the inline script in index.html,
// which hides the loading shell before any module runs (a test compares the
// two). Every storage access sits inside a try: private windows, blocked site
// data and sandboxed frames can throw on the property itself.
import { FLAGS } from './urlFlags';

export const FILM_SEEN_KEY = 'medgalaxy.opening.seen';

export function readFilmSeen(storage) {
  try {
    const s = storage || window.localStorage;
    return s.getItem(FILM_SEEN_KEY) === '1';
  } catch (e) {
    return false;
  }
}

export function writeFilmSeen(storage) {
  try {
    const s = storage || window.localStorage;
    s.setItem(FILM_SEEN_KEY, '1');
    return true;
  } catch (e) {
    return false;
  }
}

export function shouldPlayFilm(flagFilm, seen) {
  return !!flagFilm || !seen;
}

// Decided once per page load.
export const PLAY_FILM = shouldPlayFilm(FLAGS.film, readFilmSeen());
