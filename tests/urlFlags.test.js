import { describe, it, expect } from 'vitest';
import { readFlags, FLAGS } from '../src/utils/urlFlags';

describe('readFlags', () => {
  it('reads every flag that is set', () => {
    expect(readFlags('?fps=1&level=2&film=1')).toEqual({ fps: true, level: 2, film: true, light: null, links: null, dofres: null, hold: false, reveal: null, revealPick: false });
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
    expect(readFlags('')).toEqual({ fps: false, level: null, film: false, light: null, links: null, dofres: null, hold: false, reveal: null, revealPick: false });
  });

  it('reads a search without the leading question mark', () => {
    expect(readFlags('fps=1')).toEqual({ fps: true, level: null, film: false, light: null, links: null, dofres: null, hold: false, reveal: null, revealPick: false });
  });

  it('treats a flag as on only when it is 1', () => {
    expect(readFlags('?fps=0&film=yes')).toEqual({ fps: false, level: null, film: false, light: null, links: null, dofres: null, hold: false, reveal: null, revealPick: false });
  });

  it('reads light as 1 only for the exact value 1', () => {
    expect(readFlags('?light=1').light).toBe(1);
    expect(readFlags('?light=0').light).toBe(null);
    expect(readFlags('').light).toBe(null);
  });

  it('reads links as 1 only for the exact value 1', () => {
    expect(readFlags('?links=1').links).toBe(1);
    expect(readFlags('?links=0').links).toBe(null);
    expect(readFlags('').links).toBe(null);
  });

  it('reads dofres as a number from 0.25 to 1', () => {
    expect(readFlags('?dofres=0.5').dofres).toBe(0.5);
    expect(readFlags('?dofres=0.25').dofres).toBe(0.25);
    expect(readFlags('?dofres=1').dofres).toBe(1);
    expect(readFlags('?dofres=2').dofres).toBe(null);
    expect(readFlags('?dofres=0.1').dofres).toBe(null);
    expect(readFlags('?dofres=abc').dofres).toBe(null);
    expect(readFlags('?dofres=').dofres).toBe(null);
  });

  it('reads hold as true only for the exact value 1', () => {
    expect(readFlags('?hold=1').hold).toBe(true);
    expect(readFlags('?hold=0').hold).toBe(false);
    expect(readFlags('').hold).toBe(false);
    expect(readFlags('?hold=true').hold).toBe(false);
  });

  it('exports the flags of the current page', () => {
    expect(FLAGS).toEqual(readFlags(typeof window !== 'undefined' ? window.location.search : ''));
  });
});

describe('readFlags: the story reveal', () => {
  it('reads a known reveal, and shows the picker for any ?reveal', () => {
    expect(readFlags('?reveal=dust')).toMatchObject({ reveal: 'dust', revealPick: true });
    expect(readFlags('?reveal')).toMatchObject({ reveal: null, revealPick: true });
    expect(readFlags('?reveal=fireworks')).toMatchObject({ reveal: null, revealPick: true });
  });
  it('is off without it', () => {
    expect(readFlags('?fps=1')).toMatchObject({ reveal: null, revealPick: false });
  });
});
