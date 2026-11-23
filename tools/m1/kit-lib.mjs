// tools/m1/kit-lib.mjs
// Helpers of the M1 run kit (tools/m1-kit.mjs): no network or process access
// and no writes (safePath only reads where a link points), so they are tested
// on their own (tests/m1Kit.test.js).
import { resolve, sep } from 'node:path';
import { realpathSync } from 'node:fs';
import { BASE_PHASES } from '../lib/perf-phases.mjs';

// Every phase the M1 run must give frames for.
export const MUST = [...BASE_PHASES, 'selected', 'deaths', 'minute', 'edge'];

// The measured run's steps, in order (tools/m1/overlay.mjs keeps its own
// copy, ALL_STEPS, since the page cannot load this file; a test keeps the two
// the same), and the step times a saved result keeps: the wait, the ready,
// each step and the end.
export const RUN_STEPS = ['film', 'home', 'tour', 'selected', 'deaths', 'minute', 'edge'];
export const SAVED_STEPS = ['wait', 'ready', ...RUN_STEPS, 'done'];

// Why an upload's frames.sk (which cinematic story each frame belongs to) is
// refused, or null. Absent is an older page; otherwise an array as long as
// the frames, each entry null, 'minute' or 'edge'.
export function storyKindsProblem(sk, frames) {
  if (sk === undefined) return null;
  if (!Array.isArray(sk) || sk.length !== frames) return 'frames.sk must be an array as long as frames.t';
  for (let i = 0; i < sk.length; i++) {
    if (!(i in sk) || !(sk[i] === null || sk[i] === 'minute' || sk[i] === 'edge')) return 'frames.sk must be null, minute or edge';
  }
  return null;
}

export const FLOOR = 55;
const PROBE_MARK = 'data-m1-probe';
const OVERLAY_TAG = '<script type="module" src="/__m1/overlay.mjs"></script>';

// The reason a run is invalid when the title was clicked during the fly-in.
export const EARLY_CLICK = 'the title was clicked before the panel said Ready';

// The built page with, as the first children of <head>, the probe (a classic
// inline script, so it runs before any other script), the server's token for
// sending results (a meta tag, when given) and the overlay module. Html that
// already holds the probe comes back unchanged.
export function injectProbe(html, probe, token) {
  if (typeof probe !== 'string' || /<\/script/i.test(probe)) {
    throw new Error('injectProbe: the probe must be a string with no closing script tag');
  }
  if (token != null && !/^[0-9a-f]{16,128}$/.test(token)) throw new Error('injectProbe: the token must be hex');
  if (html.includes(PROBE_MARK)) return html;
  const m = /<head(\s[^>]*)?>/i.exec(html);
  if (!m) throw new Error('injectProbe: the page has no <head>');
  const at = m.index + m[0].length;
  const meta = token != null ? `<meta name="m1-token" content="${token}">\n` : '';
  return `${html.slice(0, at)}\n<script ${PROBE_MARK}>${probe}</script>\n${meta}${OVERLAY_TAG}${html.slice(at)}`;
}

// Any value as a printable string: control characters (C0, DEL, C1) removed,
// at most `max` characters. For every value taken from a request before it is
// printed or put in a file.
export function clean(value, max = 200) {
  if (value == null) return '';
  return String(value).replace(/[\x00-\x1f\x7f-\x9f]/g, '').slice(0, max);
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
  const inside = (f, b) => f === b || f.startsWith(b + sep);
  if (!inside(file, base)) return null;
  // A symbolic link must not lead out of the root either. A file that does
  // not exist is returned as it is (the server answers 404 for it).
  let real;
  try { real = realpathSync(file); } catch { return file; }
  let realBase;
  try { realBase = realpathSync(base); } catch { return null; }
  return inside(real, realBase) ? file : null;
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

// What the kit prints for the tester, one entry per line. The run's length,
// from the steps the overlay takes after the click (tools/m1/overlay.mjs):
// the film (25 s), 15 s of home, the tour (about 35 s, its exit and 3 s),
// a selected disease (12 s and the camera's return), the deaths view (16 s),
// "One minute" (about 94 s with its prologue, its glide home and 2 s) and
// "To the edge" (about 79 s, its glide home and 2 s): about 5 minutes. The
// stories' lengths follow the data, so the sentence rounds.
export function testerSteps(address) {
  return [
    'Open this address on the M1 MacBook:',
    `  ${address}`,
    '',
    'On the M1 MacBook:',
    '1. Plug in the charger. Turn Low Power Mode off (System Settings, Battery). In Chrome turn Energy Saver off (Settings, Performance). Close other apps and tabs.',
    '2. Open the address above in Chrome. The browser warns about the certificate, which this Mac made for this one test: choose Advanced, then Proceed. In Safari choose Show Details, then "visit this website"; Safari asks for that Mac\'s password to remember the certificate.',
    '3. Make the window fill the screen. Wait until the small panel at the top left says Ready, then click the title once.',
    '4. Hands off the mouse and keyboard until the panel says Done. It takes about 5 minutes.',
    '5. Do the same in Safari.',
    'The results arrive on this Mac by themselves. Afterwards the certificate can be removed on the M1 in Keychain Access: search for "MedGalaxy M1 kit".',
  ];
}

// Why a run's numbers cannot be used, or null. The same rule as the overlay's.
export function invalidReason(flags, early) {
  const why = [];
  if (early) why.push(EARLY_CLICK);
  if (flags && flags.hiddenMs > 500) why.push(`the window was hidden for ${(flags.hiddenMs / 1000).toFixed(1)} seconds`);
  if (flags && flags.inputs > 0) why.push('the mouse or keyboard was used during the run');
  return why.length ? why.join('; ') : null;
}

// The verdict lines a person reads, and whether the run passed. The same
// wording as the overlay's panel.
export function verdictLines({ rows, flags, invalid, reducedMotion, tier, error, must = MUST, floor = FLOOR }) {
  const lines = [];
  if (error) lines.push(`The run ended with an error: ${error}.`);
  if (invalid) lines.push(`Not valid: ${invalid}. Run it again.`);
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
  const pass = !error && !invalid && !failed.length && !missing.length;
  if (pass) lines.push(`Every phase held ${floor} fps or more.`);
  return { pass, failed: failed.map((r) => ({ phase: r.phase, fps: r.fps })), missing, lines };
}
