// The 25 second opening film now plays only behind ?opening=film (OPENING in
// src/utils/opening.js); the title click plays the opening story by default.
// The checks that test the film, or that reach home through it, open the page
// with the flag, so they keep testing the film exactly as before.
export const FILM_QUERY = 'opening=film';

/** The address `href` with opening=film set, its other parameters kept. */
export function withFilm(href) {
  const u = new URL(href);
  u.searchParams.set('opening', 'film');
  return u.href;
}
