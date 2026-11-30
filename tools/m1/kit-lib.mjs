// tools/m1/kit-lib.mjs
// Helpers of the M1 run kit (tools/m1-kit.mjs): no network or process access
// and no writes (safePath only reads where a link points), so they are tested
// on their own (tests/m1Kit.test.js).
import { resolve, sep } from 'node:path';
import { realpathSync } from 'node:fs';
import { BASE_PHASES, verdict } from '../lib/perf-phases.mjs';
import { PROBE_KEYS } from '../lib/perf-probe.mjs';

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
// The other reasons a run cannot be used, each with its own words.
export const RESIZED = 'the window changed size after the panel said Ready';
export const LOST = 'the graphics context was lost, so the page stopped drawing';
export const REDUCED = 'reduced motion is on, so the page plays no fly-in and no title';
export const PHONE = 'the site treated this as a phone (its phone tier): the window is narrower than 768 px or the screen is a touch screen';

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
    '1. Plug in the charger. Turn Low Power Mode off (System Settings, Battery). In Chrome turn Energy Saver off (Settings, Performance). Close other apps and tabs. If the panel says the wake lock was refused, set the display to stay on for ten minutes or more (System Settings, Lock Screen).',
    '2. Open Chrome and make its window fill the screen.',
    '3. In that window, open the address above. The browser warns about the certificate, which this Mac made for this one test: choose Advanced, then Proceed. In Safari choose Show Details, then "visit this website"; Safari asks for that Mac\'s password to remember the certificate.',
    '4. Wait until the small panel at the top left says Ready, then click the title once.',
    '5. Hands off the mouse and keyboard until the panel says Done. It takes about 5 minutes.',
    '6. Do the same in Safari.',
    'The results arrive on this Mac by themselves. Afterwards the certificate can be removed on the M1 in Keychain Access: search for "MedGalaxy M1 kit".',
  ];
}

// Why a run's numbers cannot be used, or null. `m` is the machine as saved
// (tier, reducedMotion). The same rule as the overlay's.
export function invalidReason(flags, early, m = {}) {
  const why = [];
  const fl = flags || {};
  const mm = m || {};
  if (early) why.push(EARLY_CLICK);
  if (fl.hiddenMs > 500) why.push(`the window was hidden for ${(fl.hiddenMs / 1000).toFixed(1)} seconds`);
  if (fl.inputs > 0) why.push('the mouse or keyboard was used during the run');
  if (fl.resizesAfterReady > 0) why.push(RESIZED);
  if (fl.lost > 0) why.push(LOST);
  if (mm.reducedMotion) why.push(REDUCED);
  if (mm.tier === 'LOW') why.push(PHONE);
  return why.length ? why.join('; ') : null;
}

// The verdict lines a person reads, and whether the run passed. The same
// wording as the overlay's panel. The failed and missing phases come from the
// shared verdict() in tools/lib/perf-phases.mjs.
export function verdictLines({ rows, flags, invalid, machine, error, must = MUST, floor = FLOOR }) {
  const lines = [];
  const fl = flags || {};
  const m = machine || {};
  if (error) lines.push(`The run ended with an error: ${error}.`);
  const errs = fl.pageErrors > 0 ? fl.pageErrors : 0;
  if (errs) lines.push(`${errs} page error${errs === 1 ? '' : 's'} during the run. The first: ${String(fl.firstError || 'no message').replace(/\.+$/, '')}.`);
  if (invalid) lines.push(`Not valid: ${invalid}. Run it again.`);
  if (fl.capped) {
    lines.push(`This browser is capped at about ${fl.refreshHz} frames a second. Turn Low Power Mode or Energy Saver off and run again.`);
  }
  if (Array.isArray(m.inner) && Array.isArray(m.avail) && m.inner[0] < 0.9 * m.avail[0]) {
    lines.push(`The window was ${m.inner[0]} px wide on a screen ${m.avail[0]} px wide. Make it fill the screen next time.`);
  }
  const v = verdict(rows, { floor, must });
  if (v.failed.length) lines.push(`Under ${floor} fps: ${v.failed.map((r) => `${r.phase} ${r.fps.toFixed(1)}`).join(', ')}.`);
  if (v.missing.length) lines.push(`No frames in: ${v.missing.join(', ')}.`);
  const pass = !error && !errs && !invalid && v.pass;
  if (pass) lines.push(`Every phase held ${floor} fps or more.`);
  return { pass, failed: v.failed, missing: v.missing, lines };
}

// ── the server's rules, as pure functions ─────────────────────────────────

export const USAGE = [
  'usage: node tools/m1-kit.mjs [--port 5443] [--http] [--host <address>] [--dir dist]',
  '                             [--out docs/verify/recut/m1] [--openssl <file>] [--once] [--report]',
].join('\n');
const VALUED = { '--port': 'port', '--dir': 'dir', '--out': 'out', '--host': 'host', '--openssl': 'openssl' };
const SWITCHES = { '--http': 'http', '--once': 'once', '--report': 'report' };

// The kit's options, or { error } for an unknown option, an option with no
// value, or a port that is not one.
export function parseKitArgs(argv) {
  const opts = { port: 5443, dir: 'dist', out: 'docs/verify/recut/m1', host: null, openssl: 'openssl', http: false, once: false, report: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (SWITCHES[a]) { opts[SWITCHES[a]] = true; continue; }
    if (!VALUED[a]) return { error: `unknown option ${a}` };
    const v = argv[i + 1];
    if (v === undefined || v === '' || v.startsWith('--')) return { error: `${a} expects a value` };
    opts[VALUED[a]] = v;
    i++;
  }
  if (typeof opts.port === 'string') {
    const n = Number(opts.port);
    if (!/^\d+$/.test(opts.port) || !(n > 0 && n <= 65535)) return { error: '--port expects a port number' };
    opts.port = n;
  }
  return { opts };
}

// True when a request came from this Mac: the loopback address, or one of
// `own` (every address of this Mac's interfaces), in either IPv4 form.
export function isLocalAddress(addr, own = []) {
  if (typeof addr !== 'string' || !addr) return false;
  const a = addr.replace(/^::ffff:/i, '');
  if (a === '::1' || /^127\./.test(a)) return true;
  return own.some((o) => String(o).replace(/^::ffff:/i, '') === a);
}

// The file name of the built page's entry script (its module script), or null.
export function entryOf(html) {
  const m = /<script\b[^>]*type="module"[^>]*\bsrc="([^"]+)"/i.exec(String(html || ''))
    || /<script\b[^>]*\bsrc="([^"]+)"[^>]*type="module"/i.exec(String(html || ''));
  return m ? m[1].split('/').pop() : null;
}

// What a saved result is besides a run on another machine: never a bare PASS
// for a result made on this Mac, by the automatic click, or from part of the run.
export function originNotes(r) {
  const notes = [];
  if (r.local === undefined) notes.push('sender not recorded');
  else if (r.local) notes.push('made on this Mac');
  const f = r.addressFlags || {};
  if (f.m1auto) notes.push('automatic click');
  if (f.m1steps) notes.push('only some steps (m1steps)');
  if (f.m1fail) notes.push('a step failed on purpose (m1fail)');
  return notes;
}
export const verdictWord = (pass, notes) => `${pass ? 'PASS' : 'FAIL'}${notes && notes.length ? ` (${notes.join('; ')})` : ''}`;

// How many results one start of the kit saves at most.
export const MAX_RESULTS = 50;

// The most entries an upload may hold in each list. 400000 frames is 55
// minutes at 120 frames a second; the run is about 5.
export const LIMITS = { frames: 400000, log: 20000, levels: 2000, programs: 20000, rb: 2000, vis: 10000, input: 20000, resize: 10000, lost: 1000 };

const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const isNum = (v) => num(v) !== null;
const isNums = (a) => Array.isArray(a) && a.every(isNum);
const isPair = (p) => Array.isArray(p) && p.length === 2 && isNums(p);
const tuple = (e, n) => Array.isArray(e) && e.length === n && isNum(e[0]);
const plainValue = (v) => v === null || typeof v === 'boolean' || isNum(v) || (typeof v === 'string' && v.length <= 100);
const VIS = ['visible', 'hidden'];
const INPUTS = ['pointerdown', 'keydown', 'wheel'];
const WAKE = ['granted', 'refused', 'not available'];
const over = (k, n) => `${k} holds ${n} entries, over the limit of ${LIMITS[k]}`;

// Why an upload is refused, or null. Sizes are checked before any entry is
// looked at, so a large body costs no more than its length.
export function checkRaw(b) {
  if (!b || typeof b !== 'object' || Array.isArray(b)) return 'the body is not an object';
  const F = b.frames;
  if (!F || typeof F !== 'object') return 'no frames';
  if (Array.isArray(F.t) && F.t.length > LIMITS.frames) return over('frames', F.t.length);
  if (!isNums(F.t) || !isNums(F.dt) || F.t.length !== F.dt.length) return 'frames.t and frames.dt must be number arrays of one length';
  for (const k of ['js', 'draws', 'vp', 'cb', 'mn']) if (!Array.isArray(F[k]) || F[k].length !== F.t.length) return `frames.${k} must be an array as long as frames.t`;
  if (!isNums(F.js) || !isNums(F.draws)) return 'frames.js and frames.draws must be numbers';
  if (!F.vp.every(isPair)) return 'frames.vp must be [w, h] pairs';
  if (!F.cb.every((p) => p === null || isPair(p))) return 'frames.cb must be [w, h] pairs or null';
  if (!F.mn.every((x) => typeof x === 'boolean')) return 'frames.mn must be true or false';
  const sk = storyKindsProblem(F.sk, F.t.length);
  if (sk) return sk;
  if (!Array.isArray(b.log)) return 'log must be an array of [time, key, value]';
  if (b.log.length > LIMITS.log) return over('log', b.log.length);
  if (!b.log.every((e) => tuple(e, 3) && PROBE_KEYS.includes(e[1]) && plainValue(e[2]))) return 'log must be an array of [time, key, value] with the probe\'s own keys and plain values';
  for (let i = 1; i < b.log.length; i++) if (b.log[i][0] < b.log[i - 1][0]) return 'log must be in time order';
  if (typeof b.tClick !== 'number' || !Number.isFinite(b.tClick)) return 'tClick must be a number';
  if (typeof b.end !== 'number' || !Number.isFinite(b.end)) return 'end must be a number';
  for (const k of ['levels', 'programs', 'rb', 'vis', 'input', 'resize', 'lost']) {
    if (b[k] == null) continue;
    if (!Array.isArray(b[k])) return `${k} must be an array`;
    if (b[k].length > LIMITS[k]) return over(k, b[k].length);
  }
  if (b.levels != null && !b.levels.every((e) => tuple(e, 2) && isNums(e))) return 'levels must be [time, level] pairs';
  if (b.programs != null && !isNums(b.programs)) return 'programs must be numbers';
  if (b.rb != null && !b.rb.every((e) => tuple(e, 4) && isNums(e))) return 'rb must be [time, samples, w, h] numbers';
  if (b.vis != null && !b.vis.every((e) => tuple(e, 2) && VIS.includes(e[1]))) return 'vis must be [time, state] pairs, the state visible or hidden';
  if (b.input != null && !b.input.every((e) => tuple(e, 2) && INPUTS.includes(e[1]))) return 'input must be [time, type] pairs, the type pointerdown, keydown or wheel';
  if (b.resize != null && !b.resize.every((e) => tuple(e, 3) && isNums(e))) return 'resize must be [time, w, h] numbers';
  if (b.lost != null && !isNums(b.lost)) return 'lost must be numbers';
  if (b.errors != null && !(typeof b.errors === 'object' && !Array.isArray(b.errors) && isNum(b.errors.count) && b.errors.count >= 0)) return 'errors must be { count, first }';
  return null;
}

// The machine as saved: only the known fields, each of its own type.
export function savedMachine(m) {
  if (!m || typeof m !== 'object') return null;
  return {
    cores: num(m.cores), memoryGb: num(m.memoryGb), screen: numPair(m.screen), avail: numPair(m.avail), devicePixelRatio: num(m.devicePixelRatio),
    inner: numPair(m.inner), gpu: m.gpu == null ? null : clean(m.gpu), tier: m.tier == null ? null : clean(m.tier, 12),
    reducedMotion: !!m.reducedMotion, secure: !!m.secure,
  };
}
const numPair = (a) => (isPair(a) ? a.slice() : null);

// The step start times and the load snapshot as saved: known shapes only.
export function stepsOf(st) {
  if (!st || typeof st !== 'object') return null;
  const out = {};
  for (const k of SAVED_STEPS) if (num(st[k]) !== null) out[k] = st[k];
  return out;
}
export function loadOf(l) {
  if (!l || typeof l !== 'object') return null;
  const out = { level: num(l.level), dpr: num(l.dpr), locked: !!l.locked };
  if (l.capped !== undefined) out.capped = !!l.capped;
  return out;
}
export const wakeLockOf = (v) => (WAKE.includes(v) ? v : null);
function addressFlagsOf(f) {
  if (!f || typeof f !== 'object') return null;
  return {
    m1auto: !!f.m1auto,
    m1steps: f.m1steps == null || f.m1steps === '' ? null : clean(f.m1steps, 100),
    m1fail: f.m1fail == null || f.m1fail === '' ? null : clean(f.m1fail, 20),
  };
}

// The upload as it is cut and saved, after checkRaw: only the known keys, each
// in its known shape, every text cleaned. Nothing else of the body is kept.
export function rawOf(b) {
  const F = b.frames;
  const frames = { t: F.t, dt: F.dt, js: F.js, draws: F.draws, vp: F.vp.map((p) => [p[0], p[1]]), cb: F.cb.map((p) => (p ? [p[0], p[1]] : null)), mn: F.mn };
  if (F.sk !== undefined) frames.sk = F.sk;
  const list = (a, map) => (Array.isArray(a) ? a.map(map) : []);
  const er = b.errors && typeof b.errors === 'object' ? b.errors : null;
  return {
    frames,
    log: b.log.map(([t, k, v]) => [t, k, typeof v === 'string' ? clean(v, 100) : v]),
    levels: list(b.levels, (e) => [e[0], e[1]]),
    programs: list(b.programs, (t) => t),
    rb: list(b.rb, (e) => [e[0], e[1], e[2], e[3]]),
    vis: list(b.vis, (e) => [e[0], e[1]]),
    input: list(b.input, (e) => [e[0], e[1]]),
    resize: list(b.resize, (e) => [e[0], e[1], e[2]]),
    lost: list(b.lost, (t) => t),
    errors: er ? { count: Math.floor(er.count), first: er.count > 0 && er.first != null ? clean(er.first, 300) : null } : { count: 0, first: null },
    secure: !!b.secure, maxSamples: num(b.maxSamples), hooked: !!b.hooked,
    tClick: b.tClick, end: b.end,
    steps: stepsOf(b.steps),
    early: b.early === true,
    wakeLock: wakeLockOf(b.wakeLock),
    addressFlags: addressFlagsOf(b.addressFlags),
  };
}
