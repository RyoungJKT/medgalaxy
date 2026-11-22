// "Replay the opening": the same address with film=1 set, which plays the
// film even for a browser that has already seen it (src/utils/filmSeen.js).
//
// The query is edited as text rather than through URLSearchParams, so every
// other parameter keeps its exact spelling (URLSearchParams would rewrite
// %20 as + and re-encode the rest). The first film entry is replaced in place
// and any further one dropped, so the parameter never appears twice.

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
  if (next === loc.href) loc.reload();
  else loc.assign(next);
}
