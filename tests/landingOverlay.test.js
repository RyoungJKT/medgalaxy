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
// The components get a spy for replayOpening; replayHref stays real. The real
// replayOpening is tested through vi.importActual.
vi.mock('../src/utils/replay', async (importOriginal) => ({
  ...(await importOriginal()),
  replayOpening: vi.fn(),
}));

const { replayHref, replayOpening: replaySpy } = await import('../src/utils/replay');
const { replayOpening } = await vi.importActual('../src/utils/replay');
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
    createInstance: (type, props) => ({
      type, props, children: [], focusCalls: [],
      focus(opts) { this.focusCalls.push(opts); },
    }),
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

// strict: a concurrent root in strict mode, where React 18 (development
// build) runs each mount effect twice, as it does in the dev server.
function mount(element, { strict = false } = {}) {
  const container = { children: [] };
  const root = R.createContainer(container, strict ? 1 : 0, null, strict, null, '', console.error, null);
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
function key(k, target) {
  const e = { key: k, code: k === ' ' ? 'Space' : k, target, prevented: false, preventDefault() { this.prevented = true; } };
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

describe('replayOpening', () => {
  let prev;
  beforeEach(() => { prev = globalThis.window; });
  afterEach(() => { if (prev === undefined) delete globalThis.window; else globalThis.window = prev; });
  const fakeLocation = (href) => ({ href, assign: vi.fn(), reload: vi.fn() });

  it('assigns the film=1 address', () => {
    const location = fakeLocation('https://example.org/?level=1#home');
    globalThis.window = { location };
    replayOpening();
    expect(location.assign).toHaveBeenCalledWith('https://example.org/?level=1&film=1#home');
    expect(location.reload).not.toHaveBeenCalled();
  });

  it('reloads when the address already is that one (assigning it would only move to the hash)', () => {
    const location = fakeLocation('https://example.org/?film=1#home');
    globalThis.window = { location };
    replayOpening();
    expect(location.reload).toHaveBeenCalledTimes(1);
    expect(location.assign).not.toHaveBeenCalled();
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
    expect(html).toContain('Research papers on PubMed, deaths,<br/>and what the world overlooks');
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

  it('Enter on the focused title, or with focus on the body, calls startFilm', () => {
    overlayState();
    const body = {};
    globalThis.document = { body, documentElement: {} };
    try {
      const m = mount(React.createElement(LandingOverlay));
      key('Enter', body);
      expect(mock.state.startFilm).toHaveBeenCalledTimes(1);
      m.unmount();
      overlayState();
      const m2 = mount(React.createElement(LandingOverlay));
      key(' ', root200(m2.container));
      expect(mock.state.startFilm).toHaveBeenCalledTimes(1);
      m2.unmount();
    } finally {
      delete globalThis.document;
    }
  });

  it('ignores Enter and Space aimed at any other element, and leaves them to it', () => {
    overlayState();
    globalThis.document = { body: {}, documentElement: {} };
    try {
      const m = mount(React.createElement(LandingOverlay));
      const other = { tagName: 'BUTTON' };
      const e1 = key('Enter', other);
      const e2 = key(' ', other);
      expect(mock.state.startFilm).not.toHaveBeenCalled();
      expect(e1.prevented).toBe(false);
      expect(e2.prevented).toBe(false);
      m.unmount();
    } finally {
      delete globalThis.document;
    }
  });

  it('takes the focus on mount, without scrolling', () => {
    overlayState();
    const m = mount(React.createElement(LandingOverlay));
    expect(root200(m.container).focusCalls).toEqual([{ preventScroll: true }]);
    m.unmount();
  });

  it('Tab and Shift+Tab on the title are held there and do not start the film', () => {
    overlayState();
    const m = mount(React.createElement(LandingOverlay));
    for (const shiftKey of [false, true]) {
      const e = { key: 'Tab', shiftKey, prevented: false, preventDefault() { this.prevented = true; } };
      act(() => { root200(m.container).props.onKeyDown(e); });
      expect(e.prevented, `shift ${shiftKey}`).toBe(true);
    }
    expect(mock.state.startFilm).not.toHaveBeenCalled();
    m.unmount();
  });

  it('Enter and Space on the focused title still start the film once', () => {
    overlayState();
    const m = mount(React.createElement(LandingOverlay));
    const el = root200(m.container);
    const press = (k) => {
      const e = { key: k, code: k === ' ' ? 'Space' : k, target: root200(m.container), preventDefault() {} };
      act(() => { root200(m.container).props.onKeyDown(e); });
      key(k, el);
    };
    press('Enter');
    press(' ');
    expect(mock.state.startFilm).toHaveBeenCalledTimes(1);
    m.unmount();
  });

  it('draws the focus ring only after a key press on the title', () => {
    overlayState();
    const m = mount(React.createElement(LandingOverlay));
    expect(root200(m.container).props['data-keyed']).toBeUndefined();
    act(() => { root200(m.container).props.onKeyDown({ key: 'Tab', preventDefault() {} }); });
    expect(root200(m.container).props['data-keyed']).toBe('');
    const html = renderToStaticMarkup(React.createElement(LandingOverlay));
    expect(html).toContain('[data-title-root][data-keyed]:focus-visible [data-title-block]');
    m.unmount();
  });

  it('is a button to assistive technology, keyboard-focusable while up', () => {
    overlayState();
    const m = mount(React.createElement(LandingOverlay));
    const el = root200(m.container);
    expect(el.props.role).toBe('button');
    expect(el.props.tabIndex).toBe(0);
    expect(el.props['aria-label']).toBe('Begin: The Cartography of Human Disease');
    m.unmount();
  });

  it('the subtitle and the prompt share #94a3b8, the prompt never brighter', () => {
    overlayState();
    const html = renderToStaticMarkup(React.createElement(LandingOverlay));
    const colours = [...html.matchAll(/<p style="[^"]*?color:([^;"]+)/g)].map((x) => x[1]);
    expect(colours).toEqual(['#94a3b8', '#94a3b8']);
    expect(html).toMatch(/0%, 100% \{ opacity: 1; \}/);
    expect(html).toMatch(/50% \{ opacity: 0\.82; \}/);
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

  it('under reduced motion a second mount effect run does not call them again', () => {
    reducedMotion = true;
    overlayState();
    const m = mount(React.createElement(React.StrictMode, null, React.createElement(LandingOverlay)), { strict: true });
    expect(calls).toEqual(['skipIntro', 'startFilm']);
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

  it('the scrim sits behind the text block only, with no border, blur or shadow in any spelling', () => {
    overlayState();
    const m = mount(React.createElement(LandingOverlay));
    const find = (n, pred) => (pred(n) ? n : (n.children || []).map((c) => find(c, pred)).find(Boolean));
    const root = root200(m.container);
    const block = find(root, (n) => n.props && n.props['data-title-block'] !== undefined);
    const scrim = find(block, (n) => n.props && n.props['data-title-scrim'] !== undefined);
    expect(scrim, 'scrim inside the text block').toBeTruthy();
    for (const node of [root, block, scrim]) {
      const st = node.props.style || {};
      for (const [k, v] of Object.entries(st)) {
        expect(k, k).not.toMatch(/border|shadow|filter|blur/i);
        expect(String(v), k).not.toMatch(/blur\(|shadow/i);
      }
    }
    // No full-frame backdrop on the root.
    expect(root.props.style.background).toBeUndefined();
    m.unmount();
  });
});

describe('SkipPill waits for the click', () => {
  it('does not show "skip intro" before filmStarted', () => {
    mock.state = { overtureActive: true, overtureBeat: 0, filmStarted: false, tmPhase: 'idle', skipOverture: () => {}, requestTmTourSkip: () => {} };
    expect(renderToStaticMarkup(React.createElement(SkipPill))).not.toContain('skip intro');
  });

  it('does not show when overtureActive is false, even with filmStarted true', () => {
    mock.state = { overtureActive: false, overtureBeat: 3, filmStarted: true, tmPhase: 'idle', skipOverture: () => {}, requestTmTourSkip: () => {} };
    expect(renderToStaticMarkup(React.createElement(SkipPill))).toBe('');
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

  const findText = (n, text) => {
    if (n.type === 'button' && (n.children || []).some((c) => c.text === text)) return n;
    for (const c of n.children || []) { const f = findText(c, text); if (f) return f; }
    return null;
  };
  const withWindow = (fn) => {
    const pw = globalThis.window; const pm = globalThis.matchMedia;
    globalThis.window = { innerWidth: 1440, matchMedia: () => ({ matches: false }), addEventListener: () => {}, removeEventListener: () => {} };
    globalThis.matchMedia = globalThis.window.matchMedia;
    try { fn(); } finally {
      if (pw === undefined) delete globalThis.window; else globalThis.window = pw;
      if (pm === undefined) delete globalThis.matchMedia; else globalThis.matchMedia = pm;
    }
  };

  it('the legend button is a real button and calls replayOpening', () => {
    withWindow(() => {
      replaySpy.mockClear();
      mock.state = legendState({ tmPhase: 'idle' });
      const m = mount(React.createElement(Legend));
      const b = m.container.children.map((c) => findText(c, 'Replay the opening')).find(Boolean);
      expect(b, 'button').toBeTruthy();
      expect(b.props.type).toBe('button');
      act(() => { b.props.onClick(); });
      expect(replaySpy).toHaveBeenCalledTimes(1);
      m.unmount();
    });
  });

  it('the panel button is a real button and calls replayOpening', () => {
    withWindow(() => {
      replaySpy.mockClear();
      mock.state = { methodologyOpen: true, setMethodologyOpen: () => {}, diseases, displayEdges: [], loadLevel: 0 };
      const m = mount(React.createElement(MethodologyPanel));
      const b = m.container.children.map((c) => findText(c, 'Replay the opening')).find(Boolean);
      expect(b, 'button').toBeTruthy();
      expect(b.props.type).toBe('button');
      act(() => { b.props.onClick(); });
      expect(replaySpy).toHaveBeenCalledTimes(1);
      m.unmount();
    });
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
