import { describe, it, expect } from 'vitest';
import { edgesLive } from '../src/utils/edgesLive';

// ─── The link mesh rests when nothing is lit ────────────────────────────────
// The edge shader discards every fragment unless a link's own visibility or
// the film's standing net lights it, so the mesh is only worth rebuilding and
// drawing while its fade-in opacity is up AND one of those two is live.

describe('edgesLive', () => {
  // Each condition just past its threshold (on) and exactly at it (off).
  const OPACITY = { on: 0.0101, off: 0.01 };
  const FILM = { on: 1e-6, off: 0 };

  for (const op of ['on', 'off']) {
    for (const film of ['on', 'off']) {
      for (const any of [true, false]) {
        const expected = op === 'on' && (film === 'on' || any);
        it(`opacity ${op}, film ${film}, anyVisible ${any} -> ${expected}`, () => {
          expect(
            edgesLive({ opacity: OPACITY[op], filmAlpha: FILM[film], anyVisible: any }),
          ).toBe(expected);
        });
      }
    }
  }
});
