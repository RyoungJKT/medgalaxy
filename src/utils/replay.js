// "Replay the opening": the same address with film=1 set, which plays the
// film even for a browser that has already seen it (src/utils/filmSeen.js).
//
// The query is edited as text rather than through URLSearchParams, so every
// other parameter keeps its exact spelling (URLSearchParams would rewrite
// %20 as + and re-encode the rest). The first film entry is replaced in place
// and any further one dropped, so the parameter never appears twice.
//
// A replay is marked in session storage (the address it went to), so when the
// film it started ends the address loses film=1 again and a reload lands on
// home. A hand-typed ?film=1 has no mark and keeps its parameter.
import useStore from '../store';

export const REPLAY_KEY = 'medgalaxy.opening.replay';

/**
 * @param {string} href an absolute address
 * @returns {string} the same address with film=1, other parameters and the hash kept
 */
export function replayHref(href) {
  const s = String(href);
  const hashAt = s.indexOf('#');
  const hash = hashAt >= 0 ? s.slice(hashAt) : '';
  const noHash = hashAt >= 0 ? s.slice(0, hashAt) : s;
  const qAt = noHash.indexOf('?');
  const base = qAt >= 0 ? noHash.slice(0, qAt) : noHash;
  const query = qAt >= 0 ? noHash.slice(qAt + 1) : '';

  const parts = query ? query.split('&').filter((p) => p !== '') : [];
  const out = [];
  let set = false;
  for (const p of parts) {
    const name = p.split('=')[0];
    if (name === 'film') {
      if (!set) { out.push('film=1'); set = true; }
    } else {
      out.push(p);
    }
  }
  if (!set) out.push('film=1');
  return `${base}?${out.join('&')}${hash}`;
}

/**
 * Loads the page again at replayHref. When the address already is that one,
 * assigning it would only move to the hash without loading, so it reloads.
 */
export function replayOpening() {
  const loc = window.location;
  const next = replayHref(loc.href);
  try { window.sessionStorage.setItem(REPLAY_KEY, noHash(next)); } catch (e) { /* storage blocked: no mark */ }
  if (next === loc.href) loc.reload();
  else loc.assign(next);
}

function noHash(href) {
  const s = String(href);
  const at = s.indexOf('#');
  return at >= 0 ? s.slice(0, at) : s;
}

/**
 * @param {string} href an absolute address
 * @returns {string} the same address without any film parameter, other
 *   parameters (spelled as they were) and the hash kept
 */
export function withoutFilm(href) {
  const s = String(href);
  const hashAt = s.indexOf('#');
  const hash = hashAt >= 0 ? s.slice(hashAt) : '';
  const bare = hashAt >= 0 ? s.slice(0, hashAt) : s;
  const qAt = bare.indexOf('?');
  if (qAt < 0) return s;
  const base = bare.slice(0, qAt);
  const kept = bare.slice(qAt + 1).split('&').filter((p) => p !== '' && p.split('=')[0] !== 'film');
  return `${base}${kept.length ? `?${kept.join('&')}` : ''}${hash}`;
}

/**
 * On a load that a replay started (the mark names this address), waits for
 * the film's end (overtureDone) and then takes film=1 out of the address with
 * history.replaceState and clears the mark. Does nothing on any other load.
 * @returns {Function|null} an unsubscribe, or null when nothing is watched
 */
export function watchReplayEnd(store = useStore, win = typeof window !== 'undefined' ? window : null) {
  if (!win || !store || typeof store.subscribe !== 'function' || typeof store.getState !== 'function') return null;
  let mark = null;
  try { mark = win.sessionStorage.getItem(REPLAY_KEY); } catch (e) { return null; }
  if (!mark || mark !== noHash(win.location.href)) return null;
  const clean = () => {
    try { win.sessionStorage.removeItem(REPLAY_KEY); } catch (e) { /* storage blocked */ }
    try {
      const next = withoutFilm(win.location.href);
      if (next !== win.location.href) win.history.replaceState(win.history.state, '', next);
    } catch (e) { /* history blocked */ }
  };
  if (store.getState().overtureDone) { clean(); return null; }
  let unsub = null;
  unsub = store.subscribe((s) => {
    if (!s.overtureDone) return;
    if (unsub) { unsub(); unsub = null; }
    clean();
  });
  return () => { if (unsub) { unsub(); unsub = null; } };
}

watchReplayEnd();
