import { describe, it, expect } from 'vitest';
import { resolve, sep } from 'node:path';
import {
  injectProbe, browserOf, resultName, safePath, lanAddresses, altNames, MUST, testerSteps, verdictLines,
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
  it('is every base phase plus selected, deaths and minute', () => {
    expect(MUST).toEqual([...BASE_PHASES, 'selected', 'deaths', 'minute']);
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
  it('an invalid run does not pass', () => {
    const v = verdictLines({ rows, flags: { capped: false }, invalid: 'the mouse or keyboard was used during the run' });
    expect(v.pass).toBe(false);
    expect(v.lines[0]).toContain('the mouse or keyboard was used during the run');
  });
});
