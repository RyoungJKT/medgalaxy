import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, it, expect, vi } from 'vitest';
import { perParticle } from '../src/utils/lookState';

// The legend root is a single non-wrapping flex row, and its trailing credit
// span is over 100 characters, so it shrinks and wraps its own text before the
// row runs out of space. Legend.jsx already records twice (the comments above
// the counts span and above the credit span) that this is why earlier work was
// scoped out of the narrow widths: at 768-820px an extra item plus its 16px gap
// takes the row 43px to 57px, which is 8px into the gutter the TimeRail's own
// bottom offset is tuned against. The Methodology link is therefore gated on
// the rail being down rather than measured and accepted: while the rail owns
// the bottom of the frame, the legend must stay the height the rail was tuned
// against. There is no resize listener here, so a width read would be stale the
// moment the window changed; the rail's own store phase cannot go stale.
let mockState;
vi.mock('../src/store', () => ({
  default: (selector) => selector(mockState),
}));

const { default: Legend } = await import('../src/components/ui/Legend.jsx');

const NBSP = '\u00a0';
// The key's items carry no-break spaces; read the copy with plain spaces.
const plain = (h) => h.split(NBSP).join(' ');
const n = (v) => v.toLocaleString('en-US');

function stateWith(state) {
  return {
    sizeMode: 'papers',
    uiRevealed: true,
    diseases: [{ id: 'a' }, { id: 'b' }],
    displayEdges: [{}, {}, {}],
    setMethodologyOpen: () => {},
    tmPhase: 'idle',
    tmExitAt: 0,
    storyView: null,
    loadLevel: 0,
    ...state,
  };
}

function renderWith(state, Component = Legend) {
  mockState = stateWith(state);
  return plain(renderToStaticMarkup(React.createElement(Component)));
}

// The text of each key item as rendered (the first item, then each
// legend-key-more span without its leading separator).
function keyItemsOf(raw) {
  const first = raw.match(/<span>([^<]*)(?:<span class="legend-key-more">|<\/span>)/);
  const more = [...raw.matchAll(/<span class="legend-key-more"> · ([^<]*)<\/span>/g)].map((x) => x[1]);
  return [first ? first[1] : '', ...more];
}

describe('Legend Methodology link (gated on the Time Machine rail)', () => {
  it('offers the desktop route into the panel while the rail is down', () => {
    const html = renderWith({ tmPhase: 'idle' });
    expect(html).toContain('Methodology');
  });

  it('stands down while the rail is up on the tour', () => {
    expect(renderWith({ tmPhase: 'tour' })).not.toContain('Methodology');
  });

  it('stands down while the rail is up on a manual scrub', () => {
    expect(renderWith({ tmPhase: 'scrub' })).not.toContain('Methodology');
  });

  it('never drops the credit line, whichever way the gate falls', () => {
    for (const tmPhase of ['idle', 'tour', 'scrub']) {
      const html = renderWith({ tmPhase });
      expect(html, tmPhase).toContain('Data: PubMed, refreshed weekly');
      expect(html, tmPhase).toContain('Created by Russell James Young');
    }
  });

  it('adds exactly two items while the rail is down: Methodology (a span) and the Replay the opening button, both gated on the rail', () => {
    // The two states that matter: with the rail up the row is exactly what it
    // was before either link existed, and the two links (Methodology, then
    // Replay the opening) are the only difference when it is down.
    const up = renderWith({ tmPhase: 'tour' });
    const down = renderWith({ tmPhase: 'idle' });
    // The key's inner legend-key-more spans depend on the view (the rail's own
    // key has one item, the others two or three), so they are left out of the
    // count; they are not row items.
    // The replay link is a <button>, so buttons count as row items too.
    const items = (h) => (h.replace(/<span class="legend-key-more"/g, '').match(/<span|<button/g) || []).length;
    expect(items(down) - items(up)).toBe(2);
    expect(down).toContain('Replay the opening');
    expect(up).not.toContain('Replay the opening');
  });
});

describe('Legend key (changes with the view)', () => {
  it('keeps each item whole: no-break spaces inside an item, breakable separators', () => {
    mockState = stateWith({ sizeMode: 'mortality' });
    const raw = renderToStaticMarkup(React.createElement(Legend));
    const items = keyItemsOf(raw);
    expect(items.length).toBe(3);
    for (const it2 of items) {
      expect(it2, it2).not.toContain(' ');
      expect(it2, it2).toContain(NBSP);
    }
    // The separator before each later item keeps its ordinary spaces.
    expect(raw).toContain('<span class="legend-key-more"> · ');
  });

  it('states the level 1 counts, computed from perParticle(1)', () => {
    const p = perParticle(1);
    expect(renderWith({ sizeMode: 'papers', loadLevel: 1 })).toContain(`1 mote = ${n(p.papers)} papers`);
    expect(renderWith({ sizeMode: 'mortality', loadLevel: 1 })).toContain(`1 ember = ${n(p.deaths)} deaths a year`);
  });

  it('drops the mote and ember items at level 2', () => {
    for (const sizeMode of ['papers', 'mortality']) {
      const html = renderWith({ sizeMode, loadLevel: 2 });
      expect(html, sizeMode).toContain('Sphere = ');
      expect(html, sizeMode).not.toContain('1 mote =');
      expect(html, sizeMode).not.toContain('1 ember =');
    }
  });

  it('drops the mote and ember items on the phone tier, even in a wide window', async () => {
    vi.resetModules();
    vi.doMock('../src/utils/tiers', async (orig) => ({ ...(await orig()), TIER: 'LOW' }));
    try {
      const { default: LowLegend } = await import('../src/components/ui/Legend.jsx');
      for (const sizeMode of ['papers', 'mortality']) {
        const html = renderWith({ sizeMode, loadLevel: 0 }, LowLegend);
        expect(html, sizeMode).toContain('Sphere = ');
        expect(html, sizeMode).not.toContain('1 mote =');
        expect(html, sizeMode).not.toContain('1 ember =');
      }
    } finally {
      vi.doUnmock('../src/utils/tiers');
      vi.resetModules();
    }
  });


  const papersKey = 'Sphere = papers on record';
  const deathsKey = 'Sphere = deaths a year';

  it('shows the papers key in the Papers view', () => {
    const html = renderWith({ sizeMode: 'papers' });
    expect(html).toContain(papersKey);
    expect(html).toContain('1 mote = 1,000 papers');
  });

  it('shows the deaths key in the Mortality view', () => {
    const html = renderWith({ sizeMode: 'mortality' });
    expect(html).toContain(deathsKey);
    expect(html).toContain('Ring = papers on record');
    expect(html).toContain('1 ember = 10,000 deaths a year');
  });

  it('shows the deaths key when the story view is deaths', () => {
    const html = renderWith({ sizeMode: 'papers', storyView: 'deaths' });
    expect(html).toContain(deathsKey);
  });

  it('shows the Time Machine key while the rail is up', () => {
    expect(renderWith({ tmPhase: 'scrub' })).toContain('Sphere = papers that year');
  });

  it('never says Node size', () => {
    for (const sizeMode of ['papers', 'mortality']) {
      expect(renderWith({ sizeMode })).not.toContain('Node size');
    }
  });

  it('leaves the phone legend unchanged', () => {
    const g = globalThis;
    const prevWindow = g.window;
    const prevMM = g.matchMedia;
    g.window = { innerWidth: 390 };
    g.matchMedia = () => ({ matches: true });
    try {
      const html = renderWith({ sizeMode: 'mortality' });
      expect(html).toContain('Tap to explore');
      expect(html).not.toContain('Sphere =');
      expect(html).not.toContain('legend-key-more');
    } finally {
      if (prevWindow === undefined) delete g.window; else g.window = prevWindow;
      if (prevMM === undefined) delete g.matchMedia; else g.matchMedia = prevMM;
    }
  });
});
