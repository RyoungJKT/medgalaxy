import { describe, it, expect } from 'vitest';
import { readFlags, FLAGS } from '../src/utils/urlFlags';

describe('readFlags', () => {
  it('reads every flag that is set', () => {
    expect(readFlags('?fps=1&level=2&film=1')).toEqual({ fps: true, level: 2, film: true });
  });

  it('reads each level that is exactly 0, 1 or 2', () => {
    expect(readFlags('?level=0').level).toBe(0);
    expect(readFlags('?level=1').level).toBe(1);
    expect(readFlags('?level=2').level).toBe(2);
  });

  it('gives a null level for anything that is not exactly 0, 1 or 2', () => {
    expect(readFlags('?level=9').level).toBe(null);
    expect(readFlags('?level=').level).toBe(null);
    expect(readFlags('?level=1.5').level).toBe(null);
    expect(readFlags('?level=-1').level).toBe(null);
    expect(readFlags('?level=01').level).toBe(null);
    expect(readFlags('?level= 1').level).toBe(null);
  });

  it('gives all off for an empty search', () => {
    expect(readFlags('')).toEqual({ fps: false, level: null, film: false });
  });

  it('reads a search without the leading question mark', () => {
    expect(readFlags('fps=1')).toEqual({ fps: true, level: null, film: false });
  });

  it('treats a flag as on only when it is 1', () => {
    expect(readFlags('?fps=0&film=yes')).toEqual({ fps: false, level: null, film: false });
  });

  it('exports the flags of the current page', () => {
    expect(FLAGS).toEqual(readFlags(typeof window !== 'undefined' ? window.location.search : ''));
  });
});
