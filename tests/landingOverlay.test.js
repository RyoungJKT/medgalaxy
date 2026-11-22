// The title screen (LandingOverlay), the "Replay the opening" link and the
// address it goes to (src/utils/replay.js), and the skip pill's wait for the
// click. The overlay is rendered by a small in-memory React renderer below
// (there is no DOM in this test environment), so effects run and handlers can
// be called on the rendered tree.
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import Reconciler from 'react-reconciler';
import { DefaultEventPriority } from 'react-reconciler/constants';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import diseases from '../data/diseases.json';

const mock = vi.hoisted(() => ({ play: true, state: {} }));

vi.mock('../src/store', () => {
  const useStore = (selector) => selector(mock.state);
  useStore.getState = () => mock.state;
  return { default: useStore };
});
vi.mock('../src/utils/filmSeen', () => ({
  get PLAY_FILM() { return mock.play; },
}));

const { replayHref } = await import('../src/utils/replay.js');
const { default: LandingOverlay } = await import('../src/components/ui/LandingOverlay.jsx');
const { default: Legend } = await import('../src/components/ui/Legend.jsx');
const { default: MethodologyPanel } = await import('../src/components/ui/MethodologyPanel.jsx');
const { default: SkipPill } = await import('../src/components/ui/SkipPill.jsx');

// ─── A minimal renderer: host nodes are plain objects ───────────────────────
function makeRenderer() {
  const remove = (list, c) => { const i = list.indexOf(c); if (i >= 0) list.splice(i, 1); };
  const insert = (list, c, before) => { remove(list, c); const i = list.indexOf(before); list.splice(i < 0 ? list.length : i, 0, c); };
  return Reconciler({
    supportsMutation: true, supportsPersistence: false, supportsHydration: false,
    isPrimaryRenderer: false, noTimeout: -1,
    scheduleTimeout: setTimeout, cancelTimeout: clearTimeout,
    createInstance: (type, props) => ({ type, props, children: [] }),
    createTextInstance: (text) => ({ text }),
    appendInitialChild: (p, c) => p.children.push(c),
    appendChild: (p, c) => { remove(p.children, c); p.children.push(c); },
    appendChildToContainer: (ct, c) => { remove(ct.children, c); ct.children.push(c); },
    insertBefore: (p, c, b) => insert(p.children, c, b),
    insertInContainerBefore: (ct, c, b) => insert(ct.children, c, b),
    removeChild: (p, c) => remove(p.children, c),
    removeChildFromContainer: (ct, c) => remove(ct.children, c),
    finalizeInitialChildren: () => false,
    prepareUpdate: () => true,
    commitUpdate: (inst, _u, _t, _o, next) => { inst.props = next; },
    commitTextUpdate: (t, _o, next) => { t.text = next; },
    shouldSetTextContent: () => false,
    resetTextContent: () => {},
    getRootHostContext: () => null,
    getChildHostContext: () => null,
    getPublicInstance: (i) => i,
    prepareForCommit: () => null,
    resetAfterCommit: () => {},
    clearContainer: (ct) => { ct.children = []; },
    getCurrentEventPriority: () => DefaultEventPriority,
    preparePortalMount: () => {},
    detachDeletedInstance: () => {},
    commitMount: () => {},
    hideInstance: () => {}, unhideInstance: () => {},
    hideTextInstance: () => {}, unhideTextInstance: () => {},
    getInstanceFromNode: () => null,
    beforeActiveInstanceBlur: () => {}, afterActiveInstanceBlur: () => {},
    prepareScopeUpdate: () => {}, getInstanceFromScope: () => null,
  });
}
const R = makeRenderer();
const act = React.act || React.unstable_act;

function mount(element) {
  const container = { children: [] };
  const root = R.createContainer(container, 0, null, false, null, '', console.error, null);
  act(() => { R.updateContainer(element, root, null, null); });
  return {
    container,
    unmount: () => act(() => { R.updateContainer(null, root, null, null); }),
  };
}

// ─── A fake window: media queries and window listeners ──────────────────────
let listeners;
let reducedMotion;
let prevWindow;
let prevMM;
function installWindow() {
  listeners = {};
  const matchMedia = (q) => ({ matches: q.includes('prefers-reduced-motion') ? reducedMotion : false });
  prevWindow = globalThis.window;
  prevMM = globalThis.matchMedia;
  globalThis.window = {
    innerWidth: 1440,
    matchMedia,
    addEventListener: (t, fn) => { (listeners[t] ||= []).push(fn); },
    removeEventListener: (t, fn) => { listeners[t] = (listeners[t] || []).filter((f) => f !== fn); },
  };
  globalThis.matchMedia = matchMedia;
}
function restoreWindow() {
  if (prevWindow === undefined) delete globalThis.window; else globalThis.window = prevWindow;
  if (prevMM === undefined) delete globalThis.matchMedia; else globalThis.matchMedia = prevMM;
}
function key(k) {
  const e = { key: k, code: k === ' ' ? 'Space' : k, prevented: false, preventDefault() { this.prevented = true; } };
  act(() => { for (const fn of [...(listeners.keydown || [])]) fn(e); });
  return e;
}

let calls;
function overlayState(extra = {}) {
  calls = [];
  mock.state = {
    filmStarted: false,
    overtureDone: false,
    startFilm: vi.fn(() => calls.push('startFilm')),
    skipIntro: vi.fn(() => calls.push('skipIntro')),
    ...extra,
  };
  return mock.state;
}

const root200 = (container) => container.children.find((c) => c.props && c.props.style && c.props.style.zIndex === 200);

describe('replayHref', () => {
  it('sets film=1 and keeps the path', () => {
    expect(replayHref('https://example.org/')).toBe('https://example.org/?film=1');
    expect(replayHref('http://localhost:5306/a/b')).toBe('http://localhost:5306/a/b?film=1');
  });

  it('keeps every other parameter and the hash, byte for byte', () => {
    expect(replayHref('https://example.org/?level=1&q=a%20b#home'))
      .toBe('https://example.org/?level=1&q=a%20b&film=1#home');
    expect(replayHref('https://example.org/#x')).toBe('https://example.org/?film=1#x');
  });

  it('does not duplicate film, whatever value it had', () => {
    expect(replayHref('https://example.org/?film=1&level=2')).toBe('https://example.org/?film=1&level=2');
    expect(replayHref('https://example.org/?film=0&level=2')).toBe('https://example.org/?film=1&level=2');
    expect(replayHref('https://example.org/?level=2&film=0&film=1#h')).toBe('https://example.org/?level=2&film=1#h');
    const once = replayHref('https://example.org/?a=1');
    expect(replayHref(once)).toBe(once);
  });
});

describe('LandingOverlay (the title screen)', () => {
  beforeEach(() => { reducedMotion = false; mock.play = true; installWindow(); });
  afterEach(() => { restoreWindow(); });

  it('renders nothing for a returning visitor (PLAY_FILM false)', () => {
    mock.play = false;
    overlayState();
    const m = mount(React.createElement(LandingOverlay));
    expect(m.container.children.length).toBe(0);
    expect(mock.state.startFilm).not.toHaveBeenCalled();
    m.unmount();
  });

  it('decides at first render: the server markup is empty when PLAY_FILM is false', () => {
    mock.play = false;
    overlayState();
    expect(renderToStaticMarkup(React.createElement(LandingOverlay))).toBe('');
  });

  it('keeps the three lines on a first visit, root findable by z-index 200', () => {
    overlayState();
    const html = renderToStaticMarkup(React.createElement(LandingOverlay));
    expect(html).toContain('z-index:200');
    expect(html).toContain('The Cartography<br/>of Human Disease');
    expect(html).toContain('Papers, deaths, and what the world overlooks');
    expect(html).toContain('Click anywhere to begin');
    // No opaque full-frame backdrop on the root any more.
    expect(html).not.toContain('rgba(2,4,10,0.98)');
  });

  it('a click calls startFilm once, and a second click does not call it again', () => {
    overlayState();
    const m = mount(React.createElement(LandingOverlay));
    const el = root200(m.container);
    expect(el).toBeTruthy();
    expect(el.props.style.pointerEvents).toBe('auto');
    act(() => { el.props.onClick(); });
    expect(mock.state.startFilm).toHaveBeenCalledTimes(1);
    const after = root200(m.container);
    expect(after, 'still findable while it fades').toBeTruthy();
    expect(after.props.style.opacity).toBe(0);
    expect(after.props.style.pointerEvents).toBe('none');
    act(() => { after.props.onClick(); });
    key('Enter');
    expect(mock.state.startFilm).toHaveBeenCalledTimes(1);
    m.unmount();
  });

  it('Enter calls startFilm', () => {
    overlayState();
    const m = mount(React.createElement(LandingOverlay));
    const e = key('Enter');
    expect(mock.state.startFilm).toHaveBeenCalledTimes(1);
    expect(e.prevented).toBe(true);
    m.unmount();
  });

  it('Space calls startFilm', () => {
    overlayState();
    const m = mount(React.createElement(LandingOverlay));
    key(' ');
    expect(mock.state.startFilm).toHaveBeenCalledTimes(1);
    m.unmount();
  });

  it('other keys do not start the film', () => {
    overlayState();
    const m = mount(React.createElement(LandingOverlay));
    key('a');
    key('Escape');
    expect(mock.state.startFilm).not.toHaveBeenCalled();
    m.unmount();
  });

  it('fades out over DUR.mid', async () => {
    const { DUR } = await import('../src/utils/motion.js');
    overlayState();
    const m = mount(React.createElement(LandingOverlay));
    act(() => { root200(m.container).props.onClick(); });
    expect(root200(m.container).props.style.transition).toContain(`opacity ${DUR.mid}ms`);
    m.unmount();
  });

  it('under reduced motion the mount calls skipIntro then startFilm and renders nothing', () => {
    reducedMotion = true;
    overlayState();
    const m = mount(React.createElement(LandingOverlay));
    expect(calls).toEqual(['skipIntro', 'startFilm']);
    expect(m.container.children.length).toBe(0);
    m.unmount();
  });

  it('the scrim sits behind the text block only, with no border and no blur', () => {
    overlayState();
    const html = renderToStaticMarkup(React.createElement(LandingOverlay));
    expect(html).toContain('data-title-scrim');
    expect(html).not.toMatch(/backdrop-filter|blur\(|border:/);
  });
});

describe('SkipPill waits for the click', () => {
  it('does not show "skip intro" before filmStarted', () => {
    mock.state = { overtureActive: true, overtureBeat: 0, filmStarted: false, tmPhase: 'idle', skipOverture: () => {}, requestTmTourSkip: () => {} };
    expect(renderToStaticMarkup(React.createElement(SkipPill))).not.toContain('skip intro');
  });

  it('shows it once the film has started', () => {
    mock.state = { overtureActive: true, overtureBeat: 0, filmStarted: true, tmPhase: 'idle', skipOverture: () => {}, requestTmTourSkip: () => {} };
    expect(renderToStaticMarkup(React.createElement(SkipPill))).toContain('skip intro');
  });
});

describe('Replay the opening link', () => {
  const legendState = (extra) => ({
    sizeMode: 'papers', uiRevealed: true, diseases: [{ id: 'a' }], displayEdges: [],
    setMethodologyOpen: () => {}, tmPhase: 'idle', tmExitAt: 0, storyView: null, loadLevel: 0,
    ...extra,
  });

  it('is in the legend bar while the rail is down', () => {
    mock.state = legendState({ tmPhase: 'idle' });
    expect(renderToStaticMarkup(React.createElement(Legend))).toContain('Replay the opening');
  });

  it('stands down with Methodology while the rail is up', () => {
    for (const tmPhase of ['tour', 'scrub']) {
      mock.state = legendState({ tmPhase });
      expect(renderToStaticMarkup(React.createElement(Legend)), tmPhase).not.toContain('Replay the opening');
    }
  });

  it('is at the foot of the Methodology panel', () => {
    mock.state = { methodologyOpen: true, setMethodologyOpen: () => {}, diseases, displayEdges: [], loadLevel: 0 };
    const html = renderToStaticMarkup(React.createElement(MethodologyPanel));
    const at = html.indexOf('Replay the opening');
    expect(at).toBeGreaterThan(html.indexOf('All audio is synthesized'));
  });

  it('is in the panel on a phone too', () => {
    const g = globalThis;
    const pw = g.window; const pm = g.matchMedia;
    g.window = { innerWidth: 390 };
    g.matchMedia = () => ({ matches: true });
    try {
      mock.state = { methodologyOpen: true, setMethodologyOpen: () => {}, diseases, displayEdges: [], loadLevel: 0 };
      expect(renderToStaticMarkup(React.createElement(MethodologyPanel))).toContain('Replay the opening');
    } finally {
      if (pw === undefined) delete g.window; else g.window = pw;
      if (pm === undefined) delete g.matchMedia; else g.matchMedia = pm;
    }
  });
});
