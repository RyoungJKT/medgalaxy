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
