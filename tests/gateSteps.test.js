// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { NAMES, BROWSER, parseGateArgs, selectSteps, gateOk, DEFAULT_STEP_MINUTES } from '../tools/gate.mjs';

describe('the gate steps', () => {
  it('names every task of the three wave scripts but their fps tasks, one step each', () => {
    const wave = BROWSER.filter((b) => /^wave[234]-/.test(b[0]));
    for (const [name, script, task] of wave) {
      const [w, t] = name.split(/-(.+)/);
      expect(script).toBe(`tools/verify-${w}.mjs`);
      expect(task).toBe(t);
    }
    expect(wave.some((b) => b[2] === 'fps')).toBe(false);
    expect(NAMES).not.toContain('wave2');
    expect(NAMES).not.toContain('wave3');
    expect(NAMES).not.toContain('wave4');
    expect(NAMES).toContain('wave4-stars');
    // The reduced-motion tasks run with the setting they check.
    expect(BROWSER.find((b) => b[0] === 'wave2-reducedCheck')).toContain('--reduced');
    expect(BROWSER.find((b) => b[0] === 'wave3-reduced')).toContain('--reduced');
    expect(new Set(NAMES).size).toBe(NAMES.length);
    expect(NAMES[0]).toBe('suite');
    expect(NAMES[NAMES.length - 1]).toBe('build');
  });

  it('runs the opening story and v2 at both sizes', () => {
    expect(BROWSER.find((b) => b[0] === 'opening-desktop')).toEqual(['opening-desktop', 'tools/verify-opening.mjs']);
    expect(BROWSER.find((b) => b[0] === 'opening-mobile')).toEqual(['opening-mobile', 'tools/verify-opening.mjs', '--mobile']);
    expect(BROWSER.find((b) => b[0] === 'edge2-desktop')).toEqual(['edge2-desktop', 'tools/verify-edge2.mjs']);
    expect(BROWSER.find((b) => b[0] === 'edge2-mobile')).toEqual(['edge2-mobile', 'tools/verify-edge2.mjs', '--mobile']);
  });

  it('every tool it runs that clicks the title for the film opens the page with opening=film', () => {
    const code = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    const scripts = [...new Set(BROWSER.map((b) => b[1]))].filter((f) => f !== 'tools/verify-opening.mjs');
    const film = scripts.filter((f) => /data-title-root|z-index: 200/.test(code(f)));
    expect(film.length).toBeGreaterThan(10);
    for (const f of film) expect(code(f), f).toMatch(/withFilm\(/);
  });

  it('reads its options and refuses bad ones', () => {
    expect(parseGateArgs([]).stepMinutes).toBe(DEFAULT_STEP_MINUTES);
    expect(parseGateArgs(['--step-timeout', '0.5']).stepMinutes).toBe(0.5);
    expect(parseGateArgs(['--step-timeout', '0']).error).toBeTruthy();
    expect(parseGateArgs(['--step-timeout']).error).toBeTruthy();
    expect(parseGateArgs(['--only', 'nope']).error).toMatch(/unknown step name/);
    expect(parseGateArgs(['--skip', 'nope']).error).toMatch(/unknown step name/);
    expect(parseGateArgs(['--only']).error).toBeTruthy();
    expect(parseGateArgs(['--bogus']).error).toMatch(/unknown option/);
    expect(parseGateArgs(['--skip-build']).skip).toEqual(['build']);
  });

  it('marks any selection short of the whole list as partial, and refuses an empty one', () => {
    expect(selectSteps(parseGateArgs([]))).toEqual({ selected: NAMES, left: [], partial: false });
    const one = selectSteps(parseGateArgs(['--only', 'suite']));
    expect(one.partial).toBe(true);
    expect(one.selected).toEqual(['suite']);
    expect(one.left.length).toBe(NAMES.length - 1);
    expect(selectSteps(parseGateArgs(['--skip-build'])).partial).toBe(true);
    expect(selectSteps(parseGateArgs(['--only', ','])).error).toBeTruthy();
    expect(selectSteps(parseGateArgs(['--only', 'suite', '--skip', 'suite'])).error).toBeTruthy();
  });

  it('is ok only when every step of the full list ran and passed', () => {
    const all = NAMES.map((name) => ({ name, pass: true }));
    expect(gateOk(all)).toBe(true);
    expect(gateOk(all.slice(1))).toBe(false);
    expect(gateOk([])).toBe(false);
    expect(gateOk(all.map((r, i) => (i === 3 ? { ...r, pass: false } : r)))).toBe(false);
  });

  it('runs every task each wave script accepts but fps, and no other', () => {
    // The scripts start a browser when imported, so their task tables are
    // read from the source: the one `const tasks|TASKS = { ... };` line.
    for (const wave of ['wave2', 'wave3', 'wave4']) {
      const src = readFileSync(new URL(`../tools/verify-${wave}.mjs`, import.meta.url), 'utf8');
      const m = /^const (?:tasks|TASKS) = \{([^}]*)\};$/m.exec(src);
      expect(m, `the task table of verify-${wave}.mjs`).not.toBeNull();
      const accepted = m[1].split(',').map((e) => e.split(':')[0].trim()).filter(Boolean);
      const inGate = BROWSER.filter((b) => b[1] === `tools/verify-${wave}.mjs`).map((b) => b[2]);
      expect([...inGate].sort()).toEqual(accepted.filter((t) => t !== 'fps').sort());
    }
  });
});
