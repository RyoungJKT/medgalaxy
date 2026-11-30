import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, it, expect, vi } from 'vitest';
import Reconciler from 'react-reconciler';
import { DUR } from '../src/utils/motion';

// The film's captions: no box, a shade behind them, two sentence lines and one
// data line at most, a surviving line keeps its DOM node.
let mockState;
vi.mock('../src/store', () => ({
  default: (selector) => selector(mockState),
}));

const { default: OvertureCaption, joinNumberUnit } = await import('../src/components/ui/OvertureCaption.jsx');
const nb = joinNumberUnit;

const HERO = 'Sepsis kills 11 million people a year.';
const EVERY = 'That is one person every 3 seconds.';
const DIES = 'But this is who actually dies.';
const odometer = { from: 1000, fromUnit: 'papers', to: 2000000, toUnit: 'deaths every year' };

function html(caption, active = true) {
  mockState = { overtureActive: active, overtureCaption: caption };
  return renderToStaticMarkup(React.createElement(OvertureCaption));
}
// The opening tag of the element carrying a marker attribute.
function tagOf(markup, attr) {
  const m = markup.match(new RegExp(`<div[^>]*${attr}[^>]*>`));
  return m ? m[0] : null;
}
const lineCount = (markup) => (markup.match(/class="mg-overture-line"/g) || []).length;

describe('OvertureCaption', () => {
  it('two lines and a counter: two sentences, one counter, no data line', () => {
    const out = html({ lines: [DIES, HERO], data: 'ignored data line', odometer, heroLine: 1 });
    expect(out).toContain(DIES);
    expect(out).toContain(nb(HERO));
    expect(out).not.toContain('ignored data line');
    expect(out).toContain('papers');                 // the counter's unit label
    expect(lineCount(out)).toBe(2);
  });

  it('three lines: the last two are drawn', () => {
    const out = html({ lines: [DIES, HERO, EVERY], odometer });
    expect(out).not.toContain(DIES);
    expect(out).toContain(nb(HERO));
    expect(out).toContain(nb(EVERY));
    expect(lineCount(out)).toBe(2);
  });

  it('a data line and no counter draws the data line, never more than one', () => {
    const out = html({ lines: ['A', 'B', 'C'], data: '153 diseases, sized by research papers on record.' });
    expect(out).toContain('153\u00a0diseases');
    expect(lineCount(out)).toBe(3);                   // two sentences plus the data line
  });

  it('the last line leads (large) and the earlier one is small', () => {
    const out = html({ lines: [HERO, EVERY] });
    const earlier = out.match(new RegExp(`<div[^>]*>${nb(HERO)}</div>`))[0];
    const lead = out.match(new RegExp(`<div[^>]*>${nb(EVERY)}</div>`))[0];
    expect(lead).toContain('font-size:clamp(22px, 3vw, 40px)');
    expect(lead).toContain('font-weight:500');
    expect(lead).toContain('color:#f1f5f9');
    expect(earlier).toContain('font-size:clamp(16px, 2vw, 24px)');
    expect(earlier).toContain('font-weight:400');
    expect(earlier).toContain('color:#cbd5e1');
  });

  it('wrapped lines are balanced', () => {
    expect(html({ lines: [HERO] })).toContain('text-wrap:balance');
  });

  it('the caption element has no box', () => {
    const tag = tagOf(html({ lines: [HERO], odometer }), 'data-mg-overture-caption');
    expect(tag).not.toBeNull();
    expect(tag).not.toMatch(/background|border|box-shadow|backdrop-filter/i);
    expect(tag).toContain('width:max-content');
    expect(tag).toContain('z-index:46');
  });

  it('the shade is present with a caption, absent without, and sits under the words', () => {
    const on = html({ lines: [HERO] });
    const shade = tagOf(on, 'data-mg-overture-shade');
    expect(shade).not.toBeNull();
    expect(shade).toContain('z-index:45');
    expect(shade).toContain('height:38%');
    expect(shade).toContain('pointer-events:none');
    expect(shade).toContain('rgba(3, 4, 9, 0.86) 0%');
    expect(shade).toContain('rgba(3, 4, 9, 0.66) 76%');
    expect(shade).toContain('rgba(3, 4, 9, 0) 100%');
    expect(html(null)).toBe('');
    expect(html(null, false)).not.toContain('data-mg-overture-shade');
  });

  it('reduced motion drops the rise and keeps the fade', () => {
    const out = html({ lines: [HERO] });
    expect(out).toContain('prefers-reduced-motion: reduce');
    expect(out).toContain('overtureLineFade');
  });
});

// A bare host so one component can be re-rendered and its nodes compared by reference.
function mount(element) {
  const host = {
    supportsMutation: true, isPrimaryRenderer: false,
    now: Date.now, scheduleTimeout: setTimeout, cancelTimeout: clearTimeout, noTimeout: -1,
    createInstance: (type, props) => ({ type, props, children: [] }),
    createTextInstance: (text) => ({ text }),
    appendInitialChild: (p, c) => p.children.push(c),
    finalizeInitialChildren: () => false,
    prepareUpdate: () => true,
    shouldSetTextContent: () => false,
    getRootHostContext: () => ({}), getChildHostContext: (c) => c,
    getPublicInstance: (i) => i,
    prepareForCommit: () => null, resetAfterCommit: () => {},
    preparePortalMount: () => {}, clearContainer: (c) => { c.children = []; },
    appendChild: (p, c) => { p.children = p.children.filter((x) => x !== c); p.children.push(c); },
    appendChildToContainer: (p, c) => { p.children = p.children.filter((x) => x !== c); p.children.push(c); },
    insertBefore: (p, c, b) => { p.children = p.children.filter((x) => x !== c); p.children.splice(p.children.indexOf(b), 0, c); },
    insertInContainerBefore: (p, c, b) => { p.children = p.children.filter((x) => x !== c); p.children.splice(p.children.indexOf(b), 0, c); },
    removeChild: (p, c) => { p.children = p.children.filter((x) => x !== c); },
    removeChildFromContainer: (p, c) => { p.children = p.children.filter((x) => x !== c); },
    commitUpdate: (inst, _p, _t, _o, np) => { inst.props = np; },
    commitTextUpdate: (t, _o, n) => { t.text = n; },
    resetTextContent: () => {},
    getCurrentEventPriority: () => 16, detachDeletedInstance: () => {},
  };
  const r = Reconciler(host);
  const container = { children: [] };
  const root = r.createContainer(container, 0, null, false, null, '', () => {}, null);
  const render = (el) => r.updateContainer(el, root, null, () => {});
  render(element);
  return { container, render, flush: () => { r.flushPassiveEffects(); } };
}

function find(node, pred, out = []) {
  if (!node || node.text !== undefined) return out;
  if (pred(node)) out.push(node);
  node.children.forEach((c) => find(c, pred, out));
  return out;
}

describe('OvertureCaption node identity', () => {
  it('keeps the hero line node when the caption moves from [dies, hero] to [hero, every]', () => {
    mockState = { overtureActive: true, overtureCaption: { lines: [DIES, HERO], odometer } };
    const m = mount(React.createElement(OvertureCaption));
    const heroNode = () => find({ children: m.container.children, type: 'root' }, (n) => n.type === 'div' && n.children.length === 1 && n.children[0].text === nb(HERO))[0];
    const before = heroNode();
    expect(before).toBeTruthy();
    mockState = { overtureActive: true, overtureCaption: { lines: [HERO, EVERY], odometer } };
    m.render(React.createElement(OvertureCaption, { tick: 1 }));
    const after = heroNode();
    expect(after).toBe(before);
    // and it stepped down to the earlier-line size on the same node
    expect(after.props.style.fontSize).toBe('clamp(16px, 2vw, 24px)');
  });
});

describe('OvertureCaption exit', () => {
  it('fades out on the same nodes, then unmounts after the exit time', () => {
    vi.useFakeTimers();
    try {
      mockState = { overtureActive: true, overtureCaption: { lines: [HERO], odometer } };
      const m = mount(React.createElement(OvertureCaption));
      const root = () => ({ children: m.container.children, type: 'root' });
      const cap = () => find(root(), (n) => n.props && n.props['data-mg-overture-caption'] !== undefined)[0];
      const shade = () => find(root(), (n) => n.props && n.props['data-mg-overture-shade'] !== undefined)[0];
      const capBefore = cap();
      const shadeBefore = shade();
      expect(capBefore.props.style.opacity).toBe(1);
      expect(shadeBefore.props.style.opacity).toBe(1);

      mockState = { overtureActive: false, overtureCaption: null };
      m.render(React.createElement(OvertureCaption, { tick: 1 }));
      // On the way out: the same nodes, at opacity 0 with a transition.
      expect(cap()).toBe(capBefore);
      expect(shade()).toBe(shadeBefore);
      expect(cap().props.style.opacity).toBe(0);
      expect(shade().props.style.opacity).toBe(0);
      expect(cap().props.style.transition).toContain('opacity');

      vi.advanceTimersByTime(DUR.ui + 50);
      expect(cap()).toBeUndefined();
      expect(shade()).toBeUndefined();
    } finally {
      vi.useRealTimers();
    }
  });

  it('the shade carries no fill-mode that would pin its opacity', () => {
    const out = html({ lines: [HERO] });
    const rule = out.match(/\.mg-overture-shade \{[^}]*\}/)[0];
    expect(rule).not.toMatch(/\bboth\b|\bforwards\b/);
  });
});

describe('joinNumberUnit', () => {
  it('keeps a number with the word after it', () => {
    expect(nb('Sepsis kills 11 million people a year.')).toBe('Sepsis kills 11\u00a0million people a year.');
    expect(nb('That is one person every 3 seconds.')).toBe('That is one person every 3\u00a0seconds.');
    expect(nb('153 diseases, sized by research papers on record.')).toBe('153\u00a0diseases, sized by research papers on record.');
  });
  it('leaves a line without numbers unchanged', () => {
    expect(nb('But this is who actually dies.')).toBe('But this is who actually dies.');
    expect(nb('')).toBe('');
  });
  it('does not join a number to punctuation or to the middle of a word', () => {
    expect(nb('In 2024 - a record.')).toBe('In 2024 - a record.');
    expect(nb('Up 5 , then down.')).toBe('Up 5 , then down.');
    expect(nb('The H100 chip')).toBe('The H100 chip');
  });
});

describe('OvertureCaption counter', () => {
  it('survives [dies, hero] to [hero, every] on the same nodes, without rolling back', () => {
    vi.useFakeTimers();
    try {
      const unit = (m) => find({ children: m.container.children, type: 'root' }, (n) => n.type === 'span' && n.children.length === 1 && n.children[0].text !== undefined && /every year|papers/.test(n.children[0].text)).map((n) => n.children[0].text);
      const cols = (m) => find({ children: m.container.children, type: 'root' }, (n) => n.props && n.props.className === 'mg-odometer-col');
      mockState = { overtureActive: true, overtureCaption: { lines: [DIES, HERO], odometer, heroLine: 1 } };
      const m = mount(React.createElement(OvertureCaption));
      m.flush();
      vi.advanceTimersByTime(100);
      m.flush();
      vi.advanceTimersByTime(400);   // the unit label's crossfade ends
      m.flush();
      const before = cols(m);
      expect(before.length).toBeGreaterThan(0);
      expect(unit(m)).toContain('deaths every year');
      mockState = { overtureActive: true, overtureCaption: { lines: [HERO, EVERY], odometer, heroLine: 0 } };
      m.render(React.createElement(OvertureCaption, { tick: 1 }));
      const after = cols(m);
      expect(after.length).toBe(before.length);
      after.forEach((c, i) => expect(c).toBe(before[i]));
      // never back at the papers end of the roll
      expect(unit(m)).not.toContain('papers');
      expect(unit(m)).toContain('deaths every year');
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('source files avoid regex lookbehind', () => {
  // The build targets Safari 14. A regex literal the engine cannot parse fails
  // the whole script, so lookbehind (Safari 16.4 and later) must not appear.
  const files = import.meta.glob('../src/**/*.{js,jsx}', { query: '?raw', import: 'default', eager: true });
  it('has no lookbehind assertion anywhere under src', () => {
    const bad = Object.entries(files).filter(([, text]) => text.includes('(?<=') || text.includes('(?<!')).map(([f]) => f);
    expect(bad, `${bad.join(', ')}: regex lookbehind fails to parse on Safari before 16.4`).toEqual([]);
  });
});

// "One minute" draws its captions through the same component: while the film
// is not playing and the minute story is active, its caption is drawn in the
// film's style.
const { useMinute } = await import('../src/minuteStore.js');
const M1 = 'Every second, about 2 people die of these diseases.';
const M2 = 'In the same second, 3 new papers appear.';

// zustand serves its initial state to a server render, so these mount on the
// in-memory host (a client render) and read the drawn tree.
function minuteTree(caption, { active = true, overtureActive = false, overtureCaption = null } = {}) {
  useMinute.setState({ active, caption });
  mockState = { overtureActive, overtureCaption };
  try {
    const m = mount(React.createElement(OvertureCaption));
    return { children: m.container.children, type: 'root' };
  } finally {
    useMinute.setState({ active: false, caption: null });
  }
}
const texts = (tree) => {
  const out = [];
  const walk = (n) => { if (!n) return; if (n.text !== undefined) { out.push(n.text); return; } if (n.type === 'style') return; n.children.forEach(walk); };
  walk(tree);
  return out;
};
const byAttr = (tree, attr) => find(tree, (n) => n.props && n.props[attr] !== undefined)[0];
const byText = (tree, text) => find(tree, (n) => n.type === 'div' && n.children.length === 1 && n.children[0].text === text)[0];

describe('OvertureCaption for One minute', () => {
  it('draws the minute caption with the same shade and sizes', () => {
    const tree = minuteTree({ lines: [M1, M2], data: 'deaths: per-disease sources' });
    expect(texts(tree)).toEqual([nb(M1), nb(M2), 'deaths: per-disease sources']);
    expect(byText(tree, nb(M2)).props.style.fontSize).toBe('clamp(22px, 3vw, 40px)');
    expect(byText(tree, nb(M2)).props.style.fontWeight).toBe(500);
    expect(byText(tree, nb(M1)).props.style.fontSize).toBe('clamp(16px, 2vw, 24px)');
    expect(byText(tree, nb(M1)).props.style.color).toBe('#cbd5e1');
    const shade = byAttr(tree, 'data-mg-overture-shade');
    expect(shade.props.style.height).toBe('38%');
    expect(shade.props.style.opacity).toBe(1);
    const cap = byAttr(tree, 'data-mg-overture-caption');
    expect(cap.props.style.opacity).toBe(1);
    expect(Object.keys(cap.props.style).join(' ')).not.toMatch(/background|border|boxShadow|backdropFilter/);
  });

  it('draws nothing while the minute story is not active', () => {
    expect(texts(minuteTree({ lines: [M1] }, { active: false }))).toEqual([]);
  });

  it('the opening wins while it plays', () => {
    const t = texts(minuteTree({ lines: [M1] }, { overtureActive: true, overtureCaption: { lines: [HERO] } }));
    expect(t).toContain(nb(HERO));
    expect(t).not.toContain(nb(M1));
  });

  it('draws nothing of the minute while the opening is active between captions', () => {
    expect(texts(minuteTree({ lines: [M1] }, { overtureActive: true, overtureCaption: null }))).toEqual([]);
  });
});

// A host whose nodes can be measured: a node's top is laid out from the bottom
// of its parent (the caption is anchored at its bottom edge), 30 px a node, and
// every transform written to a node's style is logged.
function mountMeasured(element) {
  const make = (type, props) => {
    const inst = { type, props, children: [], parent: null, log: [] };
    const style = {};
    inst.style = new Proxy(style, { set: (t, k, v) => { t[k] = v; if (k === 'transform') inst.log.push(v); return true; } });
    inst.getBoundingClientRect = () => {
      const p = inst.parent;
      if (!p || !p.children) return { top: 0, bottom: 300 };
      const flow = p.children.filter((c) => c.props && !(c.props['data-mg-overture-leaving'] !== undefined));
      const i = flow.indexOf(inst);
      const top = 300 - (flow.length - i) * 30;
      return { top, bottom: top + 30 };
    };
    return inst;
  };
  const link = (p, c) => { c.parent = p; };
  const host = {
    supportsMutation: true, isPrimaryRenderer: false,
    now: Date.now, scheduleTimeout: setTimeout, cancelTimeout: clearTimeout, noTimeout: -1,
    createInstance: make,
    createTextInstance: (text) => ({ text }),
    appendInitialChild: (p, c) => { p.children.push(c); link(p, c); },
    finalizeInitialChildren: () => false,
    prepareUpdate: () => true,
    shouldSetTextContent: () => false,
    getRootHostContext: () => ({}), getChildHostContext: (c) => c,
    getPublicInstance: (i) => i,
    prepareForCommit: () => null, resetAfterCommit: () => {},
    preparePortalMount: () => {}, clearContainer: (c) => { c.children = []; },
    appendChild: (p, c) => { p.children = p.children.filter((x) => x !== c); p.children.push(c); link(p, c); },
    appendChildToContainer: (p, c) => { p.children = p.children.filter((x) => x !== c); p.children.push(c); link(p, c); },
    insertBefore: (p, c, b) => { p.children = p.children.filter((x) => x !== c); p.children.splice(p.children.indexOf(b), 0, c); link(p, c); },
    insertInContainerBefore: (p, c, b) => { p.children = p.children.filter((x) => x !== c); p.children.splice(p.children.indexOf(b), 0, c); link(p, c); },
    removeChild: (p, c) => { p.children = p.children.filter((x) => x !== c); },
    removeChildFromContainer: (p, c) => { p.children = p.children.filter((x) => x !== c); },
    commitUpdate: (inst, _p, _t, _o, np) => { inst.props = np; },
    commitTextUpdate: (t, _o, n) => { t.text = n; },
    resetTextContent: () => {},
    getCurrentEventPriority: () => 16, detachDeletedInstance: () => {},
  };
  const r = Reconciler(host);
  const container = { children: [] };
  const root = r.createContainer(container, 0, null, false, null, '', () => {}, null);
  // No window here, so the caption's line effect is a passive one: flush it
  // (and the re-render it may ask for) after every render.
  const render = (el) => { r.updateContainer(el, root, null, () => {}); r.flushPassiveEffects(); r.flushPassiveEffects(); };
  render(element);
  return { container, render };
}

describe('OvertureCaption line change', () => {
  const textNode = (m, text) => find({ children: m.container.children, type: 'root' }, (n) => n.type === 'div' && n.children.length === 1 && n.children[0].text === text)[0];

  it('a second minute line arriving slides the first up on the same nodes, without replaying its entrance', () => {
    vi.useFakeTimers();
    try {
      mockState = { overtureActive: false, overtureCaption: null };
      useMinute.setState({ active: true, caption: { lines: [M1] } });
      const m = mountMeasured(React.createElement(OvertureCaption));
      const firstBefore = textNode(m, nb(M1));
      const wrap = firstBefore.parent;
      const animBefore = firstBefore.props.style.animation;
      useMinute.setState({ caption: { lines: [M1, M2] } });
      m.render(React.createElement(OvertureCaption, { tick: 1 }));
      const firstAfter = textNode(m, nb(M1));
      expect(firstAfter).toBe(firstBefore);
      expect(firstAfter.props.style.animation).toBe(animBefore);
      // moved up one row: it starts 30 px below its new place and slides to it
      expect(wrap.log).toEqual(['translateY(30px)', '']);
      expect(wrap.style.transition).toBe(`transform ${DUR.ui}ms ease`);
      // nothing left: no copy fading out
      expect(find({ children: m.container.children, type: 'root' }, (n) => n.props && n.props['data-mg-overture-leaving'] !== undefined)).toEqual([]);
    } finally {
      useMinute.setState({ active: false, caption: null });
      vi.useRealTimers();
    }
  });

  it('a line that leaves fades out as a copy over DUR.ui, then is gone', () => {
    vi.useFakeTimers();
    try {
      mockState = { overtureActive: true, overtureCaption: { lines: [DIES, HERO], odometer } };
      const m = mountMeasured(React.createElement(OvertureCaption));
      mockState = { overtureActive: true, overtureCaption: { lines: [HERO, EVERY], odometer } };
      m.render(React.createElement(OvertureCaption, { tick: 1 }));
      const leaving = () => find({ children: m.container.children, type: 'root' }, (n) => n.props && n.props['data-mg-overture-leaving'] !== undefined);
      expect(leaving().length).toBe(1);
      const copy = leaving()[0];
      expect(textNode(m, DIES)).toBeTruthy();
      expect(copy.children[0].props.style.animation).toContain(`overtureLineOut ${DUR.ui}ms`);
      expect(copy.props.style.position).toBe('absolute');
      vi.advanceTimersByTime(DUR.ui + 20);
      expect(leaving().length).toBe(0);
      expect(textNode(m, DIES)).toBeUndefined();
    } finally {
      vi.useRealTimers();
    }
  });
});

// A caption that arrives while the block is fading out (the stories space two
// captions by 0.2 s, shorter than the exit fade) is a fresh entrance: the old
// caption's lines are not copied back to fade out a second time.
const { lineChange } = await import('../src/components/ui/OvertureCaption.jsx');

describe('lineChange', () => {
  it('plays the line-change motion only for a change of lines on a block visible at the previous commit', () => {
    const A = 'a', AB = 'a\nb', B = 'b';
    // [prevKey, linesKey, visible, wasVisible, play]
    const table = [
      [null, A, true, false, false],     // the first caption: an entrance
      [A, A, true, true, false],         // same lines
      [A, AB, true, true, true],         // a second line arrives, no gap
      [AB, B, true, true, true],         // a line replaced, no gap
      [A, A, false, true, false],        // the exit begins
      [A, B, true, false, false],        // a caption during the exit fade
      ['', B, true, false, false],       // a caption after the block was gone
      [A, B, false, false, false],       // not visible at all
    ];
    for (const [p, k, v, w, play] of table) expect(lineChange(p, k, v, w), JSON.stringify([p, k, v, w])).toBe(play);
  });
});

describe('OvertureCaption caption during the exit fade', () => {
  const root = (m) => ({ children: m.container.children, type: 'root' });
  const leavingOf = (m) => find(root(m), (n) => n.props && n.props['data-mg-overture-leaving'] !== undefined);
  const shadeOf = (m) => find(root(m), (n) => n.props && n.props['data-mg-overture-shade'] !== undefined)[0];
  const textNode = (m, text) => find(root(m), (n) => n.type === 'div' && n.children.length === 1 && n.children[0].text === text)[0];

  it('caption A, then none, then caption B before the exit timer: no copy of A, no slide, the shade eases back', () => {
    vi.useFakeTimers();
    try {
      mockState = { overtureActive: false, overtureCaption: null };
      useMinute.setState({ active: true, caption: { lines: [M1], data: 'the old small line' } });
      const m = mountMeasured(React.createElement(OvertureCaption));
      expect(textNode(m, nb(M1))).toBeTruthy();
      useMinute.setState({ caption: null });
      m.render(React.createElement(OvertureCaption, { tick: 1 }));
      expect(shadeOf(m).props.style.opacity).toBe(0);
      vi.advanceTimersByTime(200);           // E.GAP: shorter than the exit fade
      useMinute.setState({ caption: { lines: [M2], data: 'the new small line' } });
      m.render(React.createElement(OvertureCaption, { tick: 2 }));
      expect(leavingOf(m)).toEqual([]);
      expect(textNode(m, nb(M1))).toBeUndefined();
      expect(textNode(m, nb(M2))).toBeTruthy();
      // The shade comes back up from where its fade stands, not in one frame.
      const shade = shadeOf(m);
      expect(shade.props.style.opacity).toBe(1);
      expect(shade.props.style.transition).toContain(`opacity ${DUR.ui}ms`);
      // and the new line does not slide from the old line's place
      const wrap = textNode(m, nb(M2)).parent;
      expect(wrap.log).toEqual([]);
      vi.advanceTimersByTime(DUR.ui + 50);
      expect(leavingOf(m)).toEqual([]);
      expect(textNode(m, nb(M2))).toBeTruthy();
    } finally {
      useMinute.setState({ active: false, caption: null });
      vi.useRealTimers();
    }
  });

  it('a second line after such an entrance still slides the first up, as with no gap', () => {
    vi.useFakeTimers();
    try {
      mockState = { overtureActive: false, overtureCaption: null };
      useMinute.setState({ active: true, caption: { lines: [HERO] } });
      const m = mountMeasured(React.createElement(OvertureCaption));
      useMinute.setState({ caption: null });
      m.render(React.createElement(OvertureCaption, { tick: 1 }));
      vi.advanceTimersByTime(200);
      useMinute.setState({ caption: { lines: [M1] } });
      m.render(React.createElement(OvertureCaption, { tick: 2 }));
      const wrap = textNode(m, nb(M1)).parent;
      useMinute.setState({ caption: { lines: [M1, M2] } });
      m.render(React.createElement(OvertureCaption, { tick: 3 }));
      expect(wrap.log).toEqual(['translateY(30px)', '']);
      expect(leavingOf(m)).toEqual([]);
    } finally {
      useMinute.setState({ active: false, caption: null });
      vi.useRealTimers();
    }
  });

  it('a line replaced with no gap still leaves as a copy at the old place', () => {
    vi.useFakeTimers();
    try {
      mockState = { overtureActive: false, overtureCaption: null };
      useMinute.setState({ active: true, caption: { lines: [M1] } });
      const m = mountMeasured(React.createElement(OvertureCaption));
      useMinute.setState({ caption: { lines: [M2] } });
      m.render(React.createElement(OvertureCaption, { tick: 1 }));
      const out = leavingOf(m);
      expect(out.length).toBe(1);
      expect(texts({ children: out, type: 'root' })).toEqual([nb(M1)]);
      expect(out[0].children[0].props.style.animation).toContain(`overtureLineOut ${DUR.ui}ms`);
    } finally {
      useMinute.setState({ active: false, caption: null });
      vi.useRealTimers();
    }
  });
});

// The minute's clock and tally (mounted by the story's own task).
const { default: StoryClock, formatClock } = await import('../src/components/ui/StoryClock.jsx');
const { EMBER_RED } = await import('../src/utils/igniteColor.js');

describe('StoryClock', () => {
  it('formats whole seconds as m:ss', () => {
    expect(formatClock(0)).toBe('0:00');
    expect(formatClock(7)).toBe('0:07');
    expect(formatClock(42.9)).toBe('0:42');
    expect(formatClock(60)).toBe('1:00');
  });

  it('draws the clock and the tally only while the minute story is active', () => {
    useMinute.setState({ active: true, clock: 7, tally: { deaths: 37, papers: 1 } });
    try {
      const m = mount(React.createElement(StoryClock));
      const tree = { children: m.container.children, type: 'root' };
      const root = byAttr(tree, 'data-mg-story-clock');
      expect(root.props.style.top).toBeDefined();
      expect(root.props.style.left).toBe('50%');
      const all = texts(tree).join('');
      expect(all.replace(/\s+/g, ' ')).toBe('0:07deaths 37 · new research papers 1');
      const clock = byText(tree, '0:07');
      expect(clock.props.style.fontSize).toBe(28);
      expect(clock.props.style.fontVariantNumeric).toBe('tabular-nums');
      const deaths = find(tree, (n) => n.type === 'span' && n.children[0] && n.children[0].text === 'deaths')[0];
      const papers = find(tree, (n) => n.type === 'span' && n.children[0] && /^new research papers/.test(n.children[0].text || ''))[0];
      expect(deaths.props.style.color).toBe(EMBER_RED);
      expect(papers.props.style.color).toBe('#ffffff');
      // A new paper pulses its count once (keyed on the value; none at 0).
      expect(papers.props.className).toBe('mg-paper-pulse');
      expect(find(tree, (n) => n.children && n.children.includes(deaths))[0].props.style.fontSize).toBe(14);
      expect(byAttr(tree, 'data-mg-paper-line')).toBeFalsy();
      // The paper line's space is kept while no paper is named: the block
      // does not grow and shrink.
      const space = byAttr(tree, 'data-mg-paper-space');
      expect(space).toBeTruthy();
      expect(texts({ children: [space], type: 'root' }).join('')).toBe('');
      // The paper just counted is named under the tally, white, 14 px.
      useMinute.setState({ paper: { k: 1, label: 'Congenital Heart Defects', since: 0.3, held: true } });
      m.render(React.createElement(StoryClock, { tick: 3 }));
      const tp = { children: m.container.children, type: 'root' };
      const line = byAttr(tp, 'data-mg-paper-line');
      expect(texts({ children: [line], type: 'root' }).join('')).toBe('+1 research paper: Congenital Heart Defects');
      expect(line.props.style.color).toBe('#ffffff');
      expect(line.props.style.fontSize).toBe(14);
      expect(byAttr(tp, 'data-mg-paper-space')).toBeFalsy();
      for (const k of ['fontSize', 'lineHeight', 'height', 'marginTop']) expect(line.props.style[k]).toBe(space.props.style[k]);
      // One line always: a long name ends in an ellipsis instead of wrapping.
      expect(line.props.style.whiteSpace).toBe('nowrap');
      expect(line.props.style.textOverflow).toBe('ellipsis');
      expect(line.props.style.overflow).toBe('hidden');
      useMinute.setState({ paper: null, tally: { deaths: 37, papers: 0 } });
      m.render(React.createElement(StoryClock, { tick: 2 }));
      const t2 = { children: m.container.children, type: 'root' };
      const p0 = find(t2, (n) => n.type === 'span' && n.children[0] && /^new research papers/.test(n.children[0].text || ''))[0];
      expect(p0.props.className).toBeUndefined();
      useMinute.setState({ active: false });
      m.render(React.createElement(StoryClock, { tick: 1 }));
      expect(m.container.children.length).toBe(0);
    } finally {
      useMinute.setState({ active: false, clock: 0, tally: { deaths: 0, papers: 0 }, paper: null });
    }
  });
});
