// tools/m1/kit-lib.mjs
// Pure helpers of the M1 run kit (tools/m1-kit.mjs): no file, network or
// process access, so they are tested on their own (tests/m1Kit.test.js).
import { resolve, sep } from 'node:path';
import { BASE_PHASES } from '../lib/perf-phases.mjs';

// Every phase the M1 run must give frames for.
export const MUST = [...BASE_PHASES, 'selected', 'deaths', 'minute'];

export const FLOOR = 55;
const PROBE_MARK = 'data-m1-probe';
const OVERLAY_TAG = '<script type="module" src="/__m1/overlay.mjs"></script>';

// The built page with, as the first children of <head>, the probe (a classic
// inline script, so it runs before any other script) and the overlay module.
// Html that already holds the probe comes back unchanged.
export function injectProbe(html, probe) {
  if (typeof probe !== 'string' || /<\/script/i.test(probe)) {
    throw new Error('injectProbe: the probe must be a string with no closing script tag');
  }
  if (html.includes(PROBE_MARK)) return html;
  const m = /<head(\s[^>]*)?>/i.exec(html);
  if (!m) throw new Error('injectProbe: the page has no <head>');
  const at = m.index + m[0].length;
  return `${html.slice(0, at)}\n<script ${PROBE_MARK}>${probe}</script>\n${OVERLAY_TAG}${html.slice(at)}`;
}

// One of chrome, safari, firefox, other. Chrome's user agent also names
// Safari, so Chrome is tested first; Edge and Opera are "other".
export function browserOf(userAgent) {
  const ua = String(userAgent || '');
  if (/Edg\/|OPR\//.test(ua)) return 'other';
  if (/Firefox\/|FxiOS\//.test(ua)) return 'firefox';
  if (/Chrome\/|CriOS\/|Chromium\//.test(ua)) return 'chrome';
  if (/Safari\//.test(ua) && /Version\//.test(ua)) return 'safari';
  return 'other';
}

const two = (n) => String(n).padStart(2, '0');

// <YYYYMMDD-HHMMSS>-<browser>.json in this Mac's local time; -2, -3 and so on
// when that name is already in `taken` (an array or a Set of file names).
export function resultName(date, browser, taken = []) {
  const has = (n) => (taken instanceof Set ? taken.has(n) : taken.includes(n));
  const stamp = `${date.getFullYear()}${two(date.getMonth() + 1)}${two(date.getDate())}-${two(date.getHours())}${two(date.getMinutes())}${two(date.getSeconds())}`;
  let name = `${stamp}-${browser}.json`;
  for (let k = 2; has(name); k++) name = `${stamp}-${browser}-${k}.json`;
  return name;
}

// The absolute file for a request path (the raw path, before any
// normalisation), or null when it would leave `root`, is not decodable or
// holds a null byte.
export function safePath(root, urlPath) {
  if (typeof urlPath !== 'string' || !urlPath.startsWith('/')) return null;
  let p;
  try { p = decodeURIComponent(urlPath); } catch { return null; }
  if (p.includes('\0')) return null;
  const base = resolve(root);
  const file = resolve(base, `.${p}`);
  if (file !== base && !file.startsWith(base + sep)) return null;
  return file;
}

// The non-internal IPv4 addresses of os.networkInterfaces(), once each.
export function lanAddresses(interfaces) {
  const out = [];
  for (const list of Object.values(interfaces || {})) {
    for (const a of list || []) {
      const v4 = a.family === 'IPv4' || a.family === 4;
      if (v4 && !a.internal && !out.includes(a.address)) out.push(a.address);
    }
  }
  return out;
}

// The certificate's subjectAltName: localhost, 127.0.0.1, <host>.local and
// every local address.
export function altNames(addresses, hostname) {
  const host = String(hostname || '').replace(/\.local$/i, '');
  const names = ['DNS:localhost', 'IP:127.0.0.1'];
  if (host) names.push(`DNS:${host}.local`);
  for (const a of addresses) if (a !== '127.0.0.1') names.push(`IP:${a}`);
  return names.join(',');
}

// What the kit prints for the tester, one entry per line.
export function testerSteps(address) {
  return [
    'Open this address on the M1 MacBook:',
    `  ${address}`,
    '',
    'On the M1 MacBook:',
    '1. Plug in the charger. Turn Low Power Mode off (System Settings, Battery). In Chrome turn Energy Saver off (Settings, Performance). Close other apps and tabs.',
    '2. Open the address above in Chrome. The browser warns about the certificate, which this Mac made for this one test: choose Advanced, then Proceed. In Safari choose Show Details, then "visit this website"; Safari asks for that Mac\'s password to remember the certificate.',
    '3. Make the window fill the screen. When the title is up, click it once.',
    '4. Hands off the mouse and keyboard until the panel says Done. It takes about 4 minutes.',
    '5. Do the same in Safari.',
    'The results arrive on this Mac by themselves. Afterwards the certificate can be removed on the M1 in Keychain Access: search for "MedGalaxy M1 kit".',
  ];
}

// Why a run's numbers cannot be used, or null. The same rule as the overlay's.
export function invalidReason(flags) {
  const why = [];
  if (flags && flags.hiddenMs > 500) why.push(`the window was hidden for ${(flags.hiddenMs / 1000).toFixed(1)} seconds`);
  if (flags && flags.inputs > 0) why.push('the mouse or keyboard was used during the run');
  return why.length ? why.join('; ') : null;
}

// The verdict lines a person reads, and whether the run passed. The same
// wording as the overlay's panel.
export function verdictLines({ rows, flags, invalid, reducedMotion, tier, must = MUST, floor = FLOOR }) {
  const lines = [];
  if (invalid) lines.push(`Not valid: ${invalid}. Run it again without touching the mouse or keyboard.`);
  if (flags && flags.capped) {
    lines.push(`This browser is capped at about ${flags.refreshHz} frames a second. Turn Low Power Mode or Energy Saver off and run again.`);
  }
  if (reducedMotion) lines.push('Reduced motion is on in this browser.');
  if (tier === 'LOW') lines.push('This is the phone tier.');
  const has = (r) => r && r.frames > 0;
  const missing = must.filter((p) => !has(rows.find((r) => r.phase === p)));
  const failed = rows.filter((r) => must.includes(r.phase) && has(r) && !(r.fps >= floor));
  if (failed.length) lines.push(`Under ${floor} fps: ${failed.map((r) => `${r.phase} ${r.fps.toFixed(1)}`).join(', ')}.`);
  if (missing.length) lines.push(`No frames in: ${missing.join(', ')}.`);
  const pass = !invalid && !failed.length && !missing.length;
  if (pass) lines.push(`Every phase held ${floor} fps or more.`);
  return { pass, failed: failed.map((r) => ({ phase: r.phase, fps: r.fps })), missing, lines };
}
