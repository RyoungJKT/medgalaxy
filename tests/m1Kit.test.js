import { describe, it, expect } from 'vitest';
import { resolve, sep, join } from 'node:path';
import { mkdtempSync, mkdirSync, writeFileSync, symlinkSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import {
  injectProbe, browserOf, resultName, safePath, lanAddresses, altNames, MUST, FLOOR, testerSteps, verdictLines,
  invalidReason, clean, EARLY_CLICK, RUN_STEPS, SAVED_STEPS, storyKindsProblem,
} from '../tools/m1/kit-lib.mjs';
import { BASE_PHASES } from '../tools/lib/perf-phases.mjs';

const HTML = `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <script>try{document.documentElement.classList.add('x')}catch(e){}</script>
    <script type="application/ld+json">{"a":1}</script>
    <script type="module" crossorigin src="/assets/index-abc.js"></script>
  </head>
  <body><div id="root"></div></body>
</html>`;
const PROBE = '(() => { window.__probe = { t: [] }; })();';

const count = (s, sub) => s.split(sub).length - 1;

describe('injectProbe', () => {
  it('puts the probe first in head, then the overlay module, before every other script', () => {
    const out = injectProbe(HTML, PROBE);
    const probeAt = out.indexOf(PROBE);
    const overlayAt = out.indexOf('<script type="module" src="/__m1/overlay.mjs"></script>');
    expect(probeAt).toBeGreaterThan(out.indexOf('<head>'));
    expect(overlayAt).toBeGreaterThan(probeAt);
    // nothing but the probe's own tag between <head> and the probe
    const firstScript = out.indexOf('<script');
    expect(firstScript).toBeLessThan(probeAt);
    expect(out.slice(firstScript, probeAt)).not.toContain('</script>');
    expect(overlayAt).toBeLessThan(out.indexOf("classList.add('x')"));
    expect(overlayAt).toBeLessThan(out.indexOf('/assets/index-abc.js'));
    expect(count(out, PROBE)).toBe(1);
    expect(count(out, '/__m1/overlay.mjs')).toBe(1);
  });
  it('injects exactly once when called on already injected html', () => {
    const once = injectProbe(HTML, PROBE);
    const twice = injectProbe(once, PROBE);
    expect(twice).toBe(once);
    expect(count(twice, PROBE)).toBe(1);
    expect(count(twice, '/__m1/overlay.mjs')).toBe(1);
  });
  it('works with attributes on <head>', () => {
    const out = injectProbe(HTML.replace('<head>', '<head data-x="1">'), PROBE);
    expect(out.indexOf(PROBE)).toBeGreaterThan(out.indexOf('<head data-x="1">'));
    expect(out.indexOf(PROBE)).toBeLessThan(out.indexOf('<meta charset'));
  });
  it('refuses a probe that would close its own script tag', () => {
    expect(() => injectProbe(HTML, 'var a = "</script>";')).toThrow();
    expect(() => injectProbe(HTML, 'var a = "</SCRIPT >";')).toThrow();
  });
  it('refuses html with no head', () => {
    expect(() => injectProbe('<html><body></body></html>', PROBE)).toThrow();
  });
  it('puts the token in a meta tag, once, before the overlay module', () => {
    const tok = 'a'.repeat(32);
    const out = injectProbe(HTML, PROBE, tok);
    const meta = `<meta name="m1-token" content="${tok}">`;
    expect(count(out, meta)).toBe(1);
    expect(out.indexOf(meta)).toBeLessThan(out.indexOf('/__m1/overlay.mjs'));
    expect(injectProbe(out, PROBE, tok)).toBe(out);
  });
  it('refuses a token that is not hex', () => {
    expect(() => injectProbe(HTML, PROBE, '"><script>')).toThrow();
  });
});

describe('browserOf', () => {
  it('reads Chrome, Safari, Firefox and anything else', () => {
    const chrome = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
    const safari = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15';
    const firefox = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:133.0) Gecko/20100101 Firefox/133.0';
    expect(chrome).toContain('Safari');
    expect(browserOf(chrome)).toBe('chrome');
    expect(browserOf(safari)).toBe('safari');
    expect(browserOf(firefox)).toBe('firefox');
    expect(browserOf('curl/8.7.1')).toBe('other');
    expect(browserOf('')).toBe('other');
    expect(browserOf(undefined)).toBe('other');
  });
});

describe('resultName', () => {
  const d = new Date(2026, 10, 24, 9, 15, 2);
  it('names a result by local date, time and browser', () => {
    expect(resultName(d, 'safari', [])).toBe('20261124-091502-safari.json');
  });
  it('adds -2 (then -3) when the name is taken', () => {
    expect(resultName(d, 'safari', ['20261124-091502-safari.json'])).toBe('20261124-091502-safari-2.json');
    expect(resultName(d, 'safari', new Set(['20261124-091502-safari.json', '20261124-091502-safari-2.json'])))
      .toBe('20261124-091502-safari-3.json');
  });
});

describe('safePath', () => {
  const root = resolve('/tmp/m1-root/dist');
  it('resolves a file inside the root', () => {
    expect(safePath(root, '/assets/a.js')).toBe(`${root}${sep}assets${sep}a.js`);
    expect(safePath(root, '/assets/a%20b.js')).toBe(`${root}${sep}assets${sep}a b.js`);
  });
  it('refuses anything that leaves the root', () => {
    expect(safePath(root, '/../package.json')).toBeNull();
    expect(safePath(root, '/%2e%2e/package.json')).toBeNull();
    expect(safePath(root, '/%2E%2E/package.json')).toBeNull();
    expect(safePath(root, '/assets/../../x')).toBeNull();
    expect(safePath(root, '/assets/a\0.js')).toBeNull();
    expect(safePath(root, '/assets/a%00.js')).toBeNull();
    expect(safePath(root, '/%E0%A4%A')).toBeNull();
    expect(safePath(root, 'relative')).toBeNull();
  });
  it('a path that is a sibling folder with the same prefix is outside', () => {
    expect(safePath(root, '/../dist2/a.js')).toBeNull();
  });
  it('a symbolic link that points out of the root is refused, one inside is kept', () => {
    const tmp = mkdtempSync(join(tmpdir(), 'm1kit-'));
    try {
      const r = join(tmp, 'dist');
      mkdirSync(join(r, 'assets'), { recursive: true });
      writeFileSync(join(tmp, 'secret.txt'), 'secret');
      writeFileSync(join(r, 'assets', 'a.js'), 'a');
      symlinkSync(join(tmp, 'secret.txt'), join(r, 'leak.txt'));
      symlinkSync(tmp, join(r, 'up'));
      symlinkSync(join(r, 'assets', 'a.js'), join(r, 'inside.js'));
      expect(safePath(r, '/leak.txt')).toBeNull();
      expect(safePath(r, '/up/secret.txt')).toBeNull();
      expect(safePath(r, '/inside.js')).toBe(join(resolve(r), 'inside.js'));
      expect(safePath(r, '/assets/a.js')).toBe(join(resolve(r), 'assets', 'a.js'));
      expect(realpathSync(safePath(r, '/inside.js'))).toBe(realpathSync(join(r, 'assets', 'a.js')));
    } finally { rmSync(tmp, { recursive: true, force: true }); }
  });
});

describe('clean', () => {
  it('strips control characters, cuts to the limit and takes any value', () => {
    const osc52 = 'Apple\x1b]52;c;ZWNobyBoaQ==\x07 GPU';
    expect(clean(osc52)).toBe('Apple]52;c;ZWNobyBoaQ== GPU');
    expect(clean('a\nb\r\tc\x9b')).toBe('abc');
    expect(clean('x'.repeat(5000))).toHaveLength(200);
    expect(clean('x'.repeat(5000), 10)).toBe('xxxxxxxxxx');
    expect(clean(8)).toBe('8');
    expect(clean(null)).toBe('');
    expect(clean(undefined)).toBe('');
  });
});

describe('lanAddresses and altNames', () => {
  const ifs = {
    lo0: [
      { address: '127.0.0.1', family: 'IPv4', internal: true },
      { address: '::1', family: 'IPv6', internal: true },
    ],
    en0: [
      { address: 'fe80::1', family: 'IPv6', internal: false },
      { address: '192.168.1.5', family: 'IPv4', internal: false },
    ],
    en1: [{ address: '10.0.0.7', family: 4, internal: false }],
    utun3: [{ address: '192.168.1.5', family: 'IPv4', internal: false }],
  };
  it('keeps only non-internal IPv4 addresses, once each', () => {
    expect(lanAddresses(ifs)).toEqual(['192.168.1.5', '10.0.0.7']);
    expect(lanAddresses({})).toEqual([]);
  });
  it('names localhost, 127.0.0.1, the .local host and every address', () => {
    expect(altNames(['192.168.1.5', '10.0.0.7'], 'darwins-mac'))
      .toBe('DNS:localhost,IP:127.0.0.1,DNS:darwins-mac.local,IP:192.168.1.5,IP:10.0.0.7');
    expect(altNames(['192.168.1.5'], 'darwins-mac.local'))
      .toBe('DNS:localhost,IP:127.0.0.1,DNS:darwins-mac.local,IP:192.168.1.5');
  });
});

describe('MUST', () => {
  it('is every base phase plus selected, deaths, minute and edge', () => {
    expect(MUST).toEqual([...BASE_PHASES, 'selected', 'deaths', 'minute', 'edge']);
  });
  it('is the overlay\'s own list too, and the overlay runs the edge step after the minute', () => {
    const src = readFileSync(resolve(__dirname, '../tools/m1/overlay.mjs'), 'utf8');
    const m = /const MUST = \[\.\.\.BASE_PHASES, ([^\]]*)\];/.exec(src);
    expect(m).not.toBe(null);
    expect(m[1].split(',').map((s) => s.trim().replace(/'/g, ''))).toEqual(['selected', 'deaths', 'minute', 'edge']);
    const steps = /const ALL_STEPS = \[([^\]]*)\];/.exec(src);
    expect(steps[1].split(',').map((s) => s.trim().replace(/'/g, ''))).toEqual(['film', 'home', 'tour', 'selected', 'deaths', 'minute', 'edge']);
  });
});

describe('testerSteps', () => {
  const lines = testerSteps('https://192.168.1.5:5443/?fps=1&film=1');
  it('is an array of lines that names the address and the steps', () => {
    expect(Array.isArray(lines)).toBe(true);
    const text = lines.join('\n');
    expect(text).toContain('https://192.168.1.5:5443/?fps=1&film=1');
    expect(text).toContain('On the M1 MacBook:');
    expect(text).toContain('5. Do the same in Safari.');
    expect(text).toContain('3. Make the window fill the screen. Wait until the small panel at the top left says Ready, then click the title once.');
    expect(text).toContain('search for "MedGalaxy M1 kit"');
  });
  it('holds no em dash and no section sign', () => {
    const text = lines.join('\n');
    expect(text).not.toContain('—');
    expect(text).not.toContain('§');
  });
});

describe('verdictLines', () => {
  const rows = MUST.map((phase) => ({ phase, frames: 100, fps: 60 }));
  it('passes when every phase holds 55', () => {
    const v = verdictLines({ rows, flags: { capped: false, refreshHz: 60 }, invalid: null });
    expect(v.pass).toBe(true);
    expect(v.lines.join(' ')).toContain('55');
  });
  it('names a capped browser with its refresh', () => {
    const v = verdictLines({ rows, flags: { capped: true, refreshHz: 30 }, invalid: null });
    expect(v.lines).toContain('This browser is capped at about 30 frames a second. Turn Low Power Mode or Energy Saver off and run again.');
  });
  it('names reduced motion and the phone tier', () => {
    const v = verdictLines({ rows, flags: { capped: false }, invalid: null, reducedMotion: true, tier: 'LOW' });
    expect(v.lines).toContain('Reduced motion is on in this browser.');
    expect(v.lines).toContain('This is the phone tier.');
  });
  it('names slow and missing phases', () => {
    const r2 = rows.map((r) => (r.phase === 'beat1' ? { ...r, fps: 50.04 } : r.phase === 'minute' ? { ...r, frames: 0, fps: NaN } : r));
    const v = verdictLines({ rows: r2, flags: { capped: false }, invalid: null });
    expect(v.pass).toBe(false);
    const text = v.lines.join('\n');
    expect(text).toContain('beat1 50.0');
    expect(text).toContain('minute');
  });
  it('an early click makes the run invalid with its own reason', () => {
    expect(invalidReason({ hiddenMs: 0, inputs: 0 }, true)).toBe(EARLY_CLICK);
    expect(EARLY_CLICK).toBe('the title was clicked before the panel said Ready');
    expect(invalidReason({ hiddenMs: 0, inputs: 0 }, false)).toBeNull();
    expect(invalidReason({ hiddenMs: 2500, inputs: 1 }, false)).toBe('the window was hidden for 2.5 seconds; the mouse or keyboard was used during the run');
  });
  it('a run that ended with an error does not pass and says so', () => {
    const v = verdictLines({ rows, flags: { capped: false }, invalid: null, error: 'the end of the tour did not happen within 240 s' });
    expect(v.pass).toBe(false);
    expect(v.lines[0]).toBe('The run ended with an error: the end of the tour did not happen within 240 s.');
  });
  it('an invalid run does not pass', () => {
    const v = verdictLines({ rows, flags: { capped: false }, invalid: 'the mouse or keyboard was used during the run' });
    expect(v.pass).toBe(false);
    expect(v.lines[0]).toContain('the mouse or keyboard was used during the run');
  });
});

// The overlay keeps its own copy of the wording (the page cannot load
// kit-lib.mjs); both copies must give the same lines and pass flag.
describe('the overlay copy of the verdict wording', () => {
  const src = readFileSync(resolve(__dirname, '../tools/m1/overlay.mjs'), 'utf8');
  const a = src.indexOf('function invalidReason');
  const b = src.indexOf('async function finish');
  const page = new Function('MUST', 'FLOOR', `${src.slice(a, b)}; return { invalidReason, verdictLines };`)(MUST, FLOOR);
  const rows = MUST.map((phase) => ({ phase, frames: 100, fps: 60 }));
  const slow = rows.map((r) => (r.phase === 'beat1' ? { ...r, fps: 50.04 } : r));
  const missing = rows.map((r) => (r.phase === 'minute' ? { ...r, frames: 0, fps: NaN } : r));
  const cases = {
    pass: { rows, flags: { hiddenMs: 0, inputs: 0, capped: false, refreshHz: 60 } },
    capped: { rows, flags: { hiddenMs: 0, inputs: 0, capped: true, refreshHz: 30 } },
    'reduced motion and the phone tier': { rows, flags: { hiddenMs: 0, inputs: 0, capped: false }, reducedMotion: true, tier: 'LOW' },
    slow: { rows: slow, flags: { hiddenMs: 0, inputs: 0, capped: false } },
    missing: { rows: missing, flags: { hiddenMs: 0, inputs: 0, capped: false } },
    invalid: { rows, flags: { hiddenMs: 4000, inputs: 2, capped: false } },
    early: { rows, flags: { hiddenMs: 0, inputs: 0, capped: false }, early: true },
    error: { rows: missing, flags: { hiddenMs: 0, inputs: 0, capped: false }, error: 'One minute starting did not happen within 10 s' },
  };
  for (const [name, c] of Object.entries(cases)) {
    it(`gives the same lines: ${name}`, () => {
      const invalid = invalidReason(c.flags, !!c.early);
      expect(page.invalidReason(c.flags, !!c.early)).toBe(invalid);
      const lib = verdictLines({ rows: c.rows, flags: c.flags, invalid, reducedMotion: !!c.reducedMotion, tier: c.tier, error: c.error || null });
      const pg = page.verdictLines(c.rows, c.flags, invalid, { reducedMotion: !!c.reducedMotion, tier: c.tier }, c.error || null);
      expect(pg.lines).toEqual(lib.lines);
      expect(pg.pass).toBe(lib.pass);
    });
  }
});

// The run's steps: one list in kit-lib, the overlay's own copy (the page
// cannot load kit-lib) the same, and the step times the server saves read
// from it, the edge's beside the minute's.
describe('the run steps', () => {
  const src = readFileSync(resolve(__dirname, '../tools/m1/overlay.mjs'), 'utf8');
  it('kit-lib and the overlay list the same steps, edge after minute', () => {
    const m = /const ALL_STEPS = \[([^\]]*)\];/.exec(src);
    expect(m[1].split(',').map((x) => x.trim().replace(/'/g, ''))).toEqual(RUN_STEPS);
    expect(RUN_STEPS.slice(-2)).toEqual(['minute', 'edge']);
  });
  it('the saved step times are the wait, the ready, every run step and the end', () => {
    expect(SAVED_STEPS).toEqual(['wait', 'ready', ...RUN_STEPS, 'done']);
  });
  it('the server reads the saved step names from kit-lib, not a list of its own', () => {
    const kit = readFileSync(resolve(__dirname, '../tools/m1-kit.mjs'), 'utf8');
    const body = kit.slice(kit.indexOf('function stepsOf'), kit.indexOf('function loadOf'));
    expect(body).toContain('SAVED_STEPS');
    expect(body).not.toMatch(/'minute'/);
  });
});

// frames.sk (which story a frame belongs to), checked as frames.mn is.
describe('storyKindsProblem', () => {
  it('accepts no sk (an older page) and an array of null, minute and edge as long as the frames', () => {
    expect(storyKindsProblem(undefined, 3)).toBeNull();
    expect(storyKindsProblem([null, 'minute', 'edge'], 3)).toBeNull();
    expect(storyKindsProblem([], 0)).toBeNull();
  });
  it('refuses anything else with a message in the form of the mn refusal', () => {
    expect(storyKindsProblem(null, 2)).toBe('frames.sk must be an array as long as frames.t');
    expect(storyKindsProblem('edge', 2)).toBe('frames.sk must be an array as long as frames.t');
    expect(storyKindsProblem([null], 2)).toBe('frames.sk must be an array as long as frames.t');
    expect(storyKindsProblem([null, 'tour'], 2)).toBe('frames.sk must be null, minute or edge');
    expect(storyKindsProblem([true, null], 2)).toBe('frames.sk must be null, minute or edge');
    expect(storyKindsProblem([null, undefined], 2)).toBe('frames.sk must be null, minute or edge');
  });
  it('is what the server checks the upload with', () => {
    const kit = readFileSync(resolve(__dirname, '../tools/m1-kit.mjs'), 'utf8');
    const body = kit.slice(kit.indexOf('function checkRaw'), kit.indexOf('function stepsOf'));
    expect(body).toContain('storyKindsProblem(F.sk, F.t.length)');
  });
});
