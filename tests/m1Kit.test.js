import { describe, it, expect } from 'vitest';
import { resolve, sep, join } from 'node:path';
import { mkdtempSync, mkdirSync, writeFileSync, symlinkSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import {
  injectProbe, browserOf, resultName, safePath, lanAddresses, altNames, MUST, FLOOR, testerSteps, verdictLines,
  invalidReason, clean, EARLY_CLICK, RUN_STEPS, SAVED_STEPS, storyKindsProblem,
  parseKitArgs, USAGE, isLocalAddress, entryOf, checkRaw, rawOf, LIMITS, originNotes, verdictWord, wakeLockOf, MAX_RESULTS,
  RESIZED, LOST, REDUCED, PHONE,
} from '../tools/m1/kit-lib.mjs';
import { BASE_PHASES, verdict } from '../tools/lib/perf-phases.mjs';
import { PROBE_KEYS, PROBE as REAL_PROBE } from '../tools/lib/perf-probe.mjs';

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
    expect(text).toContain('6. Do the same in Safari.');
    expect(text).toContain('search for "MedGalaxy M1 kit"');
  });
  it('fills the screen before the address is opened, and waits for Ready after', () => {
    const at = (re) => lines.findIndex((l) => re.test(l));
    const fill = at(/fill the screen/);
    const open = at(/open the address above/i);
    const ready = at(/says Ready, then click the title once/);
    expect(fill).toBeGreaterThan(0);
    expect(open).toBeGreaterThan(fill);
    expect(ready).toBeGreaterThan(open);
    expect(lines[open]).toContain('choose Advanced, then Proceed');
    expect(lines[open]).toContain('Show Details, then "visit this website"');
  });
  it('step 1 says what to do when the wake lock is refused', () => {
    const one = lines.find((l) => l.startsWith('1. '));
    expect(one).toContain('Plug in the charger.');
    expect(one).toContain('Low Power Mode off');
    expect(one).toContain('Energy Saver off');
    expect(one).toContain('wake lock was refused');
    expect(one).toContain('ten minutes');
  });
  it('is the block the M1 guide prints, word for word', () => {
    const doc = readFileSync(resolve(__dirname, '../docs/perf/m1-run.md'), 'utf8');
    const m = /```\n(Open this address on the M1 MacBook:[\s\S]*?)\n```/.exec(doc);
    expect(m).not.toBe(null);
    expect(m[1]).toBe(testerSteps('<the address>').join('\n'));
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
  it('reduced motion and the phone tier make the run not valid, never a pass', () => {
    expect(invalidReason({ hiddenMs: 0, inputs: 0 }, false, { reducedMotion: true })).toBe(REDUCED);
    expect(invalidReason({ hiddenMs: 0, inputs: 0 }, false, { tier: 'LOW' })).toBe(PHONE);
    expect(PHONE).toContain('768');
    const invalid = invalidReason({ hiddenMs: 0, inputs: 0 }, false, { tier: 'LOW' });
    const v = verdictLines({ rows, flags: { capped: false }, invalid, machine: { tier: 'LOW' } });
    expect(v.pass).toBe(false);
    expect(v.lines[0]).toBe(`Not valid: ${PHONE}. Run it again.`);
  });
  it('a resize after Ready and a lost graphics context make the run not valid', () => {
    expect(invalidReason({ hiddenMs: 0, inputs: 0, resizes: 2, resizesAfterReady: 0 }, false)).toBeNull();
    expect(invalidReason({ hiddenMs: 0, inputs: 0, resizes: 2, resizesAfterReady: 1 }, false)).toBe(RESIZED);
    expect(invalidReason({ hiddenMs: 0, inputs: 0, lost: 1 }, false)).toBe(LOST);
  });
  it('a page error is never a pass and is named with its count', () => {
    const v = verdictLines({ rows, flags: { capped: false, pageErrors: 2, firstError: 'TypeError: x' }, invalid: null });
    expect(v.pass).toBe(false);
    expect(v.lines).toContain('2 page errors during the run. The first: TypeError: x.');
  });
  it('a window clearly smaller than the screen gets a line, not a failure', () => {
    const v = verdictLines({ rows, flags: { capped: false }, invalid: null, machine: { inner: [1200, 800], avail: [1440, 875] } });
    expect(v.pass).toBe(true);
    expect(v.lines).toContain('The window was 1200 px wide on a screen 1440 px wide. Make it fill the screen next time.');
    const full = verdictLines({ rows, flags: { capped: false }, invalid: null, machine: { inner: [1440, 800], avail: [1440, 875] } });
    expect(full.lines.join(' ')).not.toContain('px wide');
  });
  it('takes its failed and missing phases from the shared verdict()', () => {
    const r2 = rows.map((r) => (r.phase === 'beat1' ? { ...r, fps: 50.04 } : r.phase === 'minute' ? { ...r, frames: 0, fps: NaN } : r));
    const v = verdictLines({ rows: r2, flags: { capped: false }, invalid: null });
    const shared = verdict(r2, { floor: FLOOR, must: MUST });
    expect(v.failed).toEqual(shared.failed);
    expect(v.missing).toEqual(shared.missing);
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
  const page = new Function('MUST', 'FLOOR', 'verdict', `${src.slice(a, b)}; return { invalidReason, verdictLines };`)(MUST, FLOOR, verdict);
  const rows = MUST.map((phase) => ({ phase, frames: 100, fps: 60 }));
  const slow = rows.map((r) => (r.phase === 'beat1' ? { ...r, fps: 50.04 } : r));
  const missing = rows.map((r) => (r.phase === 'minute' ? { ...r, frames: 0, fps: NaN } : r));
  const cases = {
    pass: { rows, flags: { hiddenMs: 0, inputs: 0, capped: false, refreshHz: 60 } },
    capped: { rows, flags: { hiddenMs: 0, inputs: 0, capped: true, refreshHz: 30 } },
    'reduced motion': { rows, flags: { hiddenMs: 0, inputs: 0, capped: false }, m: { reducedMotion: true } },
    'the phone tier': { rows, flags: { hiddenMs: 0, inputs: 0, capped: false }, m: { tier: 'LOW' } },
    'a resize after Ready': { rows, flags: { hiddenMs: 0, inputs: 0, capped: false, resizes: 3, resizesAfterReady: 1 } },
    'a resize before Ready only': { rows, flags: { hiddenMs: 0, inputs: 0, capped: false, resizes: 3, resizesAfterReady: 0 } },
    'a lost context': { rows, flags: { hiddenMs: 0, inputs: 0, capped: false, lost: 1 } },
    'page errors': { rows, flags: { hiddenMs: 0, inputs: 0, capped: false, pageErrors: 1, firstError: 'boom' } },
    'a small window': { rows, flags: { hiddenMs: 0, inputs: 0, capped: false }, m: { inner: [1000, 700], avail: [1512, 944] } },
    'everything at once': { rows: slow, flags: { hiddenMs: 900, inputs: 1, capped: true, refreshHz: 30, resizesAfterReady: 2, lost: 1, pageErrors: 4, firstError: 'x' }, early: true, m: { reducedMotion: true, tier: 'LOW', inner: [500, 400], avail: [1440, 875] }, error: 'e' },
    slow: { rows: slow, flags: { hiddenMs: 0, inputs: 0, capped: false } },
    missing: { rows: missing, flags: { hiddenMs: 0, inputs: 0, capped: false } },
    invalid: { rows, flags: { hiddenMs: 4000, inputs: 2, capped: false } },
    early: { rows, flags: { hiddenMs: 0, inputs: 0, capped: false }, early: true },
    error: { rows: missing, flags: { hiddenMs: 0, inputs: 0, capped: false }, error: 'One minute starting did not happen within 10 s' },
  };
  for (const [name, c] of Object.entries(cases)) {
    it(`gives the same lines: ${name}`, () => {
      const m = c.m || {};
      const invalid = invalidReason(c.flags, !!c.early, m);
      expect(page.invalidReason(c.flags, !!c.early, m)).toBe(invalid);
      const lib = verdictLines({ rows: c.rows, flags: c.flags, invalid, machine: m, error: c.error || null });
      const pg = page.verdictLines(c.rows, c.flags, invalid, m, c.error || null);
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
  it('the saved step names come from SAVED_STEPS, not a list of their own', () => {
    const lib = readFileSync(resolve(__dirname, '../tools/m1/kit-lib.mjs'), 'utf8');
    const body = lib.slice(lib.indexOf('function stepsOf'), lib.indexOf('function loadOf'));
    expect(body).toContain('SAVED_STEPS');
    expect(body).not.toMatch(/'minute'/);
    const kit = readFileSync(resolve(__dirname, '../tools/m1-kit.mjs'), 'utf8');
    expect(kit).not.toContain('function stepsOf');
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
    const lib = readFileSync(resolve(__dirname, '../tools/m1/kit-lib.mjs'), 'utf8');
    const body = lib.slice(lib.indexOf('export function checkRaw'), lib.indexOf('export function rawOf'));
    expect(body).toContain('storyKindsProblem(F.sk, F.t.length)');
    expect(checkRaw({ ...good(), frames: { ...good().frames, sk: [null, 'tour'] } })).toBe('frames.sk must be null, minute or edge');
  });
});

// A body the server takes: two frames, a log of the probe's own keys.
const good = () => ({
  frames: { t: [1, 2], dt: [16, 16], js: [1, 1], draws: [1, 1], vp: [[1, 1], [1, 1]], cb: [null, [2, 2]], mn: [false, true], sk: [null, 'edge'] },
  log: [[0, 'introPhase', 5], [0, 'tmPhase', 'idle'], [1, 'selectedNode', null], [1, 'heroUp', false]],
  levels: [[0, 0]], programs: [1], rb: [[1, 4, 100, 50]], vis: [[0, 'visible']], input: [[1, 'keydown']],
  resize: [[1, 1440, 900]], lost: [], errors: { count: 1, first: 'boom' },
  tClick: 0, end: 3, secure: true, maxSamples: 4, hooked: true,
  steps: { wait: 0, ready: 0.5, film: 1, bogus: 2 }, early: false, wakeLock: 'granted',
  addressFlags: { m1auto: true, m1steps: 'film', m1fail: null },
});

describe('checkRaw', () => {
  it('takes a body of the probe\'s shapes', () => {
    expect(checkRaw(good())).toBeNull();
    const old = good();
    for (const k of ['resize', 'lost', 'errors', 'levels', 'programs', 'rb', 'vis', 'input', 'wakeLock', 'addressFlags', 'steps']) delete old[k];
    delete old.frames.sk;
    expect(checkRaw(old)).toBeNull();
  });
  it('refuses more frames, log entries or other entries than the limits', () => {
    expect(LIMITS.frames).toBe(400000);
    expect(LIMITS.log).toBe(20000);
    const n = LIMITS.frames + 1;
    const F = { t: new Array(n).fill(1), dt: new Array(n).fill(1), js: new Array(n).fill(1), draws: new Array(n).fill(1), vp: new Array(n).fill([1, 1]), cb: new Array(n).fill(null), mn: new Array(n).fill(false) };
    expect(checkRaw({ ...good(), frames: F })).toBe(`frames holds ${n} entries, over the limit of ${LIMITS.frames}`);
    const log = Array.from({ length: LIMITS.log + 1 }, () => [0, 'introPhase', 1]);
    expect(checkRaw({ ...good(), log })).toBe(`log holds ${LIMITS.log + 1} entries, over the limit of ${LIMITS.log}`);
    for (const k of ['levels', 'programs', 'rb', 'vis', 'input', 'resize', 'lost']) {
      expect(LIMITS[k]).toBeGreaterThan(0);
      const one = good()[k][0] !== undefined ? good()[k][0] : 1;
      const arr = new Array(LIMITS[k] + 1).fill(one);
      expect(checkRaw({ ...good(), [k]: arr })).toBe(`${k} holds ${LIMITS[k] + 1} entries, over the limit of ${LIMITS[k]}`);
    }
  });
  it('takes log keys only from the probe\'s own list, with plain values, in time order', () => {
    expect(PROBE_KEYS).toContain('tmPhase');
    expect(REAL_PROBE).toContain(JSON.stringify(PROBE_KEYS));
    expect(checkRaw({ ...good(), log: [[0, 'evil', 1]] })).toMatch(/^log must be/);
    expect(checkRaw({ ...good(), log: [[0, 'tmPhase', { a: 1 }]] })).toMatch(/^log must be/);
    expect(checkRaw({ ...good(), log: [[0, 'tmPhase', 'idle', 'extra']] })).toMatch(/^log must be/);
    expect(checkRaw({ ...good(), log: [[5, 'tmPhase', 'idle'], [1, 'tmPhase', 'tour']] })).toBe('log must be in time order');
  });
  it('takes vis and input only as their known words, rb only as numbers', () => {
    expect(checkRaw({ ...good(), vis: [[0, 'gone']] })).toMatch(/^vis must be/);
    expect(checkRaw({ ...good(), input: [[0, 'pointermove']] })).toMatch(/^input must be/);
    expect(checkRaw({ ...good(), rb: [[0, 4, 'x', 1]] })).toMatch(/^rb must be/);
    expect(checkRaw({ ...good(), resize: [[0, 1]] })).toMatch(/^resize must be/);
    expect(checkRaw({ ...good(), lost: ['x'] })).toMatch(/^lost must be/);
    expect(checkRaw({ ...good(), errors: { count: 'many' } })).toMatch(/^errors must be/);
  });
});

describe('rawOf', () => {
  it('keeps only known keys in known shapes, cleaned', () => {
    const b = good();
    b.frames.extra = [1, 2];
    b.junk = 'x'.repeat(100);
    b.errors.first = 'bad\x1b[2Jthing'.padEnd(2000, 'y');
    b.addressFlags.m1steps = 'film\x07,tour';
    b.wakeLock = 'maybe';
    const r = rawOf(b);
    expect(Object.keys(r.frames).sort()).toEqual(['cb', 'draws', 'dt', 'js', 'mn', 'sk', 't', 'vp']);
    expect(r.junk).toBeUndefined();
    expect(r.errors.count).toBe(1);
    expect(r.errors.first.startsWith('bad[2Jthing')).toBe(true);
    expect(r.errors.first.length).toBeLessThanOrEqual(300);
    expect(r.addressFlags).toEqual({ m1auto: true, m1steps: 'film,tour', m1fail: null });
    expect(r.wakeLock).toBeNull();
    expect(r.steps).toEqual({ wait: 0, ready: 0.5, film: 1 });
    expect(r.resize).toEqual([[1, 1440, 900]]);
    expect(r.secure).toBe(true);
    const old = good();
    delete old.resize; delete old.errors; delete old.lost;
    const ro = rawOf(old);
    expect(ro.resize).toEqual([]);
    expect(ro.lost).toEqual([]);
    expect(ro.errors).toEqual({ count: 0, first: null });
  });
  it('the wake lock is one of three words', () => {
    expect(wakeLockOf('granted')).toBe('granted');
    expect(wakeLockOf('refused')).toBe('refused');
    expect(wakeLockOf('not available')).toBe('not available');
    expect(wakeLockOf('yes')).toBeNull();
    expect(wakeLockOf(undefined)).toBeNull();
  });
});

describe('parseKitArgs', () => {
  it('reads every option and the defaults', () => {
    expect(parseKitArgs([])).toEqual({ opts: { port: 5443, dir: 'dist', out: 'docs/verify/recut/m1', host: null, openssl: 'openssl', http: false, once: false, report: false } });
    expect(parseKitArgs(['--http', '--port', '5332', '--out', '.m1-kit/x', '--once', '--dir', 'd', '--host', '127.0.0.1', '--openssl', 'o', '--report']).opts)
      .toEqual({ port: 5332, dir: 'd', out: '.m1-kit/x', host: '127.0.0.1', openssl: 'o', http: true, once: true, report: true });
  });
  it('refuses an unknown option and an option with no value', () => {
    expect(parseKitArgs(['--onse']).error).toBe('unknown option --onse');
    expect(parseKitArgs(['stray']).error).toBe('unknown option stray');
    for (const f of ['--port', '--dir', '--out', '--host', '--openssl']) {
      expect(parseKitArgs([f]).error).toBe(`${f} expects a value`);
      expect(parseKitArgs([f, '--http']).error).toBe(`${f} expects a value`);
    }
    expect(parseKitArgs(['--port', 'x']).error).toBe('--port expects a port number');
    expect(parseKitArgs(['--port', '70000']).error).toBe('--port expects a port number');
  });
  it('the usage text names every option', () => {
    for (const f of ['--port', '--http', '--host', '--dir', '--out', '--openssl', '--once', '--report']) expect(USAGE).toContain(f);
  });
});

describe('isLocalAddress', () => {
  const own = ['192.168.1.5', 'fe80::1'];
  it('is true for the loopback address and this Mac\'s own, in either form', () => {
    expect(isLocalAddress('127.0.0.1', own)).toBe(true);
    expect(isLocalAddress('::ffff:127.0.0.1', own)).toBe(true);
    expect(isLocalAddress('::1', own)).toBe(true);
    expect(isLocalAddress('192.168.1.5', own)).toBe(true);
    expect(isLocalAddress('::ffff:192.168.1.5', own)).toBe(true);
  });
  it('is false for another machine', () => {
    expect(isLocalAddress('192.168.1.9', own)).toBe(false);
    expect(isLocalAddress('::ffff:10.0.0.2', own)).toBe(false);
    expect(isLocalAddress(undefined, own)).toBe(false);
  });
});

describe('entryOf', () => {
  it('is the file name of the built page\'s module script', () => {
    expect(entryOf(HTML)).toBe('index-abc.js');
    expect(entryOf('<html><head></head></html>')).toBeNull();
  });
});

describe('originNotes and verdictWord', () => {
  it('a local or automatic result never reads as a bare PASS', () => {
    expect(originNotes({ local: false, addressFlags: { m1auto: false } })).toEqual([]);
    expect(originNotes({ local: true, addressFlags: { m1auto: true } })).toEqual(['made on this Mac', 'automatic click']);
    expect(originNotes({ local: false, addressFlags: { m1auto: false, m1steps: 'film', m1fail: 'tour' } })).toEqual(['only some steps (m1steps)', 'a step failed on purpose (m1fail)']);
    expect(originNotes({})).toEqual(['sender not recorded']);
    expect(verdictWord(true, [])).toBe('PASS');
    expect(verdictWord(true, ['made on this Mac', 'automatic click'])).toBe('PASS (made on this Mac; automatic click)');
    expect(verdictWord(false, ['made on this Mac'])).toBe('FAIL (made on this Mac)');
  });
  it('the kit keeps at most 50 results per start', () => {
    expect(MAX_RESULTS).toBe(50);
  });
});
