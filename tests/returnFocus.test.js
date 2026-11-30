// Focus returns to the control that started a story, the tour or the minute
// when the band is back, only if focus fell to the body meanwhile.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { markStarter, clearStarter, restoreStarter } from '../src/utils/returnFocus';

function fakeDom(activeIsBody) {
  const body = { id: 'body' };
  const focused = [];
  const btn = { disabled: false, focus: () => focused.push('btn') };
  globalThis.document = { body, documentElement: {}, activeElement: activeIsBody ? body : { id: 'search' } };
  const root = { querySelector: (sel) => (sel === '[data-mg-start="minute"]' ? btn : null) };
  return { root, focused };
}

beforeEach(() => { clearStarter(); });
afterEach(() => { delete globalThis.document; });

describe('restoreStarter', () => {
  it('focuses the control that started it when focus is on the body', () => {
    const { root, focused } = fakeDom(true);
    markStarter('minute');
    expect(restoreStarter(root)).toBe(true);
    expect(focused).toEqual(['btn']);
  });
  it('never takes focus from where the visitor moved', () => {
    const { root, focused } = fakeDom(false);
    markStarter('minute');
    expect(restoreStarter(root)).toBe(false);
    expect(focused).toEqual([]);
  });
  it('is used once: a later return of the band does nothing', () => {
    const { root, focused } = fakeDom(true);
    markStarter('minute');
    restoreStarter(root);
    expect(restoreStarter(root)).toBe(false);
    expect(focused).toEqual(['btn']);
  });
  it('a refused start leaves nothing to come back to', () => {
    const { root, focused } = fakeDom(true);
    markStarter('minute');
    clearStarter();
    expect(restoreStarter(root)).toBe(false);
    expect(focused).toEqual([]);
  });
});
