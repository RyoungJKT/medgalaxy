// tools/m1-kit.mjs
// The M1 run kit: serves the built site to a MacBook on the same network,
// with the frame probe and the run overlay (tools/m1/overlay.mjs) put into the
// page, and saves each result the page sends back in docs/verify/recut/m1/.
// Nothing here enters the site itself.
//
//   node tools/m1-kit.mjs [--port 5443] [--http] [--host <address>] [--dir dist]
//                         [--openssl <file>] [--once] [--report]
//
// Default: a self-signed certificate is made with openssl (kept in .m1-kit/
// and reused while it has more than a day left and names today's addresses),
// the site is served over https on --host (default 0.0.0.0, every interface)
// and the address to open on the M1 is printed with the tester's steps.
// --http     plain http, always on 127.0.0.1, no certificate (a browser on
//            this same Mac, and tools/verify-m1-kit.mjs).
// --host     the address to bind in https mode (automated runs pass 127.0.0.1).
// --openssl  the openssl binary (default: openssl on the PATH).
// --once     exit 0 once the first result is saved.
// --report   no server: print a markdown block for every saved result, exit.
//
// The server writes only inside docs/verify/recut/m1/ and .m1-kit/, and runs
// no shell command: openssl is called with a fixed argument array.
import http from 'node:http';
import https from 'node:https';
import os from 'node:os';
import { execFileSync } from 'node:child_process';
import { X509Certificate, randomBytes, timingSafeEqual } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync, createReadStream, chmodSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, extname, resolve } from 'node:path';
import { PROBE } from './lib/perf-probe.mjs';
import { cutPhases, runFlags, tableText, tableMarkdown } from './lib/perf-phases.mjs';
import {
  MUST, injectProbe, browserOf, resultName, safePath, lanAddresses, altNames, testerSteps, invalidReason, verdictLines, clean,
  SAVED_STEPS, storyKindsProblem,
} from './m1/kit-lib.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = resolve(ROOT, 'docs/verify/recut/m1');
const KIT = resolve(ROOT, '.m1-kit');
const MAX_BODY = 25 * 1024 * 1024;
// Put into the page this server sends; a result without it is refused, so
// only a page served by this run of the kit can add results.
const TOKEN = randomBytes(16).toString('hex');
const CN = 'MedGalaxy M1 kit (local test)';

const args = process.argv.slice(2);
const get = (f) => { const i = args.indexOf(f); return i >= 0 ? args[i + 1] : null; };
const useHttp = args.includes('--http');
const once = args.includes('--once');
const port = Number(get('--port') || 5443);
const dir = resolve(ROOT, get('--dir') || 'dist');
const opensslBin = get('--openssl') || 'openssl';
let host = useHttp ? '127.0.0.1' : (get('--host') || '0.0.0.0');
if (useHttp && get('--host') && get('--host') !== '127.0.0.1') {
  console.log(`m1-kit: --http always binds 127.0.0.1 (ignoring --host ${get('--host')})`);
}

// ── --report ──────────────────────────────────────────────────────────────
const fmt = (n, d = 1) => (Number.isFinite(n) ? n.toFixed(d) : 'n/a');

// Every value below may come from a request: each one goes through clean()
// before it is printed.
function loadLine(load) {
  if (!load || typeof load !== 'object') return 'not reported';
  const capped = load.capped === undefined ? 'not reported' : load.capped ? 'yes' : 'no';
  return `level ${clean(load.level, 20)}, pixel ratio ${clean(load.dpr, 20)}, locked ${load.locked ? 'yes' : 'no'}, gave up lowering quality (load.capped): ${capped}`;
}
function flagsLine(f) {
  if (!f) return 'not reported';
  return `hidden ${fmt(f.hiddenMs / 1000)} s, inputs ${clean(f.inputs, 20)}, refresh about ${Number.isFinite(f.refreshHz) ? f.refreshHz : 'n/a'} Hz, refresh under 55 (flags.capped): ${f.capped ? 'yes' : 'no'}`;
}
function stepsLine(levelSteps) {
  const l = levelSteps || [];
  if (!l.length) return 'not reported';
  const later = l.slice(1);
  return `start ${clean(l[0].level, 20)}; steps: ${later.length ? later.map((x) => `${clean(x.level, 20)} at ${fmt(x.sinceClickSec, 2)} s`).join(', ') : 'none'}`;
}
const pair = (a) => (Array.isArray(a) ? a.slice(0, 2).map((x) => clean(x, 12)).join('x') : 'n/a');
function machineLine(m) {
  if (!m || typeof m !== 'object') return 'not reported';
  return [
    `${clean(m.cores, 12)} cores`, `memory ${m.memoryGb == null ? 'n/a' : `${clean(m.memoryGb, 12)} GB`}`,
    `screen ${pair(m.screen)}`, `pixel ratio ${clean(m.devicePixelRatio, 12)}`, `window ${pair(m.inner)}`,
    `GPU ${clean(m.gpu) || 'n/a'}`, `tier ${clean(m.tier, 12) || 'n/a'}`, `reduced motion ${m.reducedMotion ? 'on' : 'off'}`, `secure ${m.secure ? 'yes' : 'no'}`,
  ].join(', ');
}
// The machine as saved: only the known fields, each of its own type.
const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const numPair = (a) => (Array.isArray(a) && a.length === 2 && a.every((x) => num(x) !== null) ? a.slice() : null);
function savedMachine(m) {
  if (!m || typeof m !== 'object') return null;
  return {
    cores: num(m.cores), memoryGb: num(m.memoryGb), screen: numPair(m.screen), devicePixelRatio: num(m.devicePixelRatio),
    inner: numPair(m.inner), gpu: m.gpu == null ? null : clean(m.gpu), tier: m.tier == null ? null : clean(m.tier, 12),
    reducedMotion: !!m.reducedMotion, secure: !!m.secure,
  };
}

if (args.includes('--report')) {
  const files = existsSync(OUT) ? readdirSync(OUT).filter((n) => n.endsWith('.json')).sort() : [];
  if (!files.length) console.log(`No results in ${OUT}.`);
  for (const name of files) {
    let r;
    try { r = JSON.parse(readFileSync(resolve(OUT, name), 'utf8')); } catch (e) { console.log(`### ${name}\n\nUnreadable: ${clean(e.message)}\n`); continue; }
    console.log([
      `### ${name}`, '',
      `- Browser: ${clean(r.browser, 12)} (${clean(r.userAgent, 400)})`,
      `- When: ${clean(r.when, 40)}`,
      ...(r.error ? [`- RUN ENDED WITH AN ERROR: ${clean(r.error, 300)}`] : []),
      `- Machine: ${machineLine(r.machine)}`,
      '', tableMarkdown(r.rows || []), '',
      `- Load level: ${stepsLine(r.levelSteps)}`,
      `- Load governor: ${loadLine(r.load)}`,
      `- Flags: ${flagsLine(r.flags)}`,
      `- Invalid: ${clean(r.invalid, 300) || 'no'}`,
      `- Verdict: ${r.verdict && r.verdict.pass ? 'PASS' : 'FAIL'}. ${((r.verdict && r.verdict.lines) || []).map((x) => clean(x, 400)).join(' ')}`,
      '',
    ].join('\n'));
  }
  process.exit(0);
}

if (!Number.isInteger(port) || port <= 0 || port > 65535) { console.error('m1-kit: --port expects a port number'); process.exit(2); }
if (!existsSync(resolve(dir, 'index.html'))) { console.error(`m1-kit: no index.html in ${dir} (the built site)`); process.exit(2); }

// ── certificate ───────────────────────────────────────────────────────────
const lan = lanAddresses(os.networkInterfaces());
const hostname = os.hostname();
const SAN = altNames(lan, hostname);

function certificate() {
  mkdirSync(KIT, { recursive: true });
  const key = resolve(KIT, 'key.pem'), cert = resolve(KIT, 'cert.pem'), cnf = resolve(KIT, 'openssl.cnf');
  if (existsSync(key) && existsSync(cert)) {
    try {
      const x = new X509Certificate(readFileSync(cert));
      const left = new Date(x.validTo).getTime() - Date.now();
      const have = (x.subjectAltName || '').split(',').map((s) => s.trim().replace(/^IP Address:/, 'IP:'));
      const covers = SAN.split(',').every((n) => have.includes(n));
      if (left > 24 * 3600 * 1000 && covers) return { key: readFileSync(key), cert: readFileSync(cert), reused: true };
    } catch { /* make a new one */ }
  }
  writeFileSync(cnf, [
    '[req]', 'prompt = no', 'distinguished_name = dn', 'x509_extensions = m1_ext', '',
    '[dn]', `CN = ${CN}`, '',
    '[m1_ext]',
    'basicConstraints = CA:FALSE',
    'keyUsage = digitalSignature, keyEncipherment',
    'extendedKeyUsage = serverAuth',
    'subjectKeyIdentifier = hash',
    `subjectAltName = ${SAN}`, '',
  ].join('\n'));
  execFileSync(opensslBin, [
    'req', '-x509', '-newkey', 'rsa:2048', '-sha256', '-nodes', '-days', '7',
    '-keyout', key, '-out', cert, '-config', cnf, '-extensions', 'm1_ext',
  ], { stdio: ['ignore', 'ignore', 'pipe'] });
  chmodSync(key, 0o600);
  return { key: readFileSync(key), cert: readFileSync(cert), reused: false };
}

// ── serving ───────────────────────────────────────────────────────────────
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.webp': 'image/webp', '.woff': 'font/woff',
  '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml; charset=utf-8', '.wasm': 'application/wasm',
  '.bin': 'application/octet-stream', '.glb': 'model/gltf-binary', '.mp4': 'video/mp4', '.webm': 'video/webm',
};
const KIT_FILES = {
  '/__m1/overlay.mjs': resolve(ROOT, 'tools/m1/overlay.mjs'),
  '/__m1/perf-phases.mjs': resolve(ROOT, 'tools/lib/perf-phases.mjs'),
};

function send(res, code, body, headers = {}) {
  res.writeHead(code, { 'Cache-Control': 'no-store', ...headers });
  res.end(body);
}
const sendJson = (res, code, obj) => send(res, code, JSON.stringify(obj), { 'Content-Type': 'application/json; charset=utf-8' });

const isNums = (a) => Array.isArray(a) && a.every((v) => typeof v === 'number' && Number.isFinite(v));
function checkRaw(b) {
  if (!b || typeof b !== 'object' || Array.isArray(b)) return 'the body is not an object';
  const F = b.frames;
  if (!F || typeof F !== 'object') return 'no frames';
  if (!isNums(F.t) || !isNums(F.dt) || F.t.length !== F.dt.length) return 'frames.t and frames.dt must be number arrays of one length';
  for (const k of ['js', 'draws', 'vp', 'cb', 'mn']) if (!Array.isArray(F[k]) || F[k].length !== F.t.length) return `frames.${k} must be an array as long as frames.t`;
  if (!isNums(F.js) || !isNums(F.draws)) return 'frames.js and frames.draws must be numbers';
  const isPair = (p) => Array.isArray(p) && p.length === 2 && isNums(p);
  if (!F.vp.every(isPair)) return 'frames.vp must be [w, h] pairs';
  if (!F.cb.every((p) => p === null || isPair(p))) return 'frames.cb must be [w, h] pairs or null';
  if (!F.mn.every((x) => typeof x === 'boolean')) return 'frames.mn must be true or false';
  const sk = storyKindsProblem(F.sk, F.t.length);
  if (sk) return sk;
  if (!Array.isArray(b.log) || !b.log.every((e) => Array.isArray(e) && typeof e[0] === 'number' && typeof e[1] === 'string')) return 'log must be an array of [time, key, value]';
  if (typeof b.tClick !== 'number' || !Number.isFinite(b.tClick)) return 'tClick must be a number';
  if (typeof b.end !== 'number' || !Number.isFinite(b.end)) return 'end must be a number';
  for (const k of ['levels', 'programs', 'rb', 'vis', 'input']) if (b[k] != null && !Array.isArray(b[k])) return `${k} must be an array`;
  if (b.levels != null && !b.levels.every((e) => Array.isArray(e) && isNums(e))) return 'levels must be [time, level] pairs';
  if (b.programs != null && !isNums(b.programs)) return 'programs must be numbers';
  if (b.vis != null && !b.vis.every((e) => Array.isArray(e) && typeof e[0] === 'number' && typeof e[1] === 'string')) return 'vis must be [time, state] pairs';
  if (b.input != null && !b.input.every((e) => Array.isArray(e) && typeof e[0] === 'number')) return 'input must be [time, type] pairs';
  return null;
}

// The step start times and the load snapshot as saved: known shapes only.
function stepsOf(st) {
  if (!st || typeof st !== 'object') return null;
  const out = {};
  for (const k of SAVED_STEPS) if (num(st[k]) !== null) out[k] = st[k];
  return out;
}
function loadOf(l) {
  if (!l || typeof l !== 'object') return null;
  const out = { level: num(l.level), dpr: num(l.dpr), locked: !!l.locked };
  if (l.capped !== undefined) out.capped = !!l.capped;
  return out;
}

function saveResult(body, userAgentHeader) {
  const raw = body;
  const { rows, levelSteps } = cutPhases(raw, { phases: MUST });
  const flags = runFlags(raw, rows);
  const invalid = invalidReason(flags, raw.early === true);
  const machine = savedMachine(raw.machine);
  const error = raw.error == null ? null : clean(raw.error, 300) || 'unknown';
  const v = verdictLines({ rows, flags, invalid, error, reducedMotion: !!(machine && machine.reducedMotion), tier: machine && machine.tier });
  const browser = browserOf(userAgentHeader);
  mkdirSync(OUT, { recursive: true });
  const now = new Date();
  const name = resultName(now, browser, new Set(readdirSync(OUT)));
  const result = {
    kit: 1,
    when: now.toISOString(),
    userAgent: clean(typeof raw.userAgent === 'string' ? raw.userAgent : userAgentHeader, 400),
    browser,
    machine,
    frames: raw.frames, levels: raw.levels || [], programs: raw.programs || [], rb: raw.rb || [], log: raw.log,
    vis: raw.vis || [], input: raw.input || [], secure: raw.secure, maxSamples: raw.maxSamples, hooked: raw.hooked,
    tClick: raw.tClick, end: raw.end, steps: stepsOf(raw.steps),
    rows, levelSteps, flags, load: loadOf(raw.load),
    early: raw.early === true, error, verdict: v, invalid, capped: !!flags.capped,
  };
  const file = resolve(OUT, name);
  writeFileSync(file, JSON.stringify(result), { flag: 'wx' });
  console.log(`\n== result from ${browser}: ${file}`);
  if (error) console.log(`RUN ENDED WITH AN ERROR: ${error}`);
  console.log(`machine: ${machineLine(result.machine)}`);
  console.log(tableText(rows));
  console.log(`load level: ${stepsLine(levelSteps)}`);
  console.log(`load governor: ${loadLine(result.load)}`);
  console.log(`flags: ${flagsLine(flags)}`);
  if (invalid) console.log(`INVALID: ${invalid}`);
  console.log(`verdict: ${v.pass ? 'PASS' : 'FAIL'}. ${v.lines.join(' ')}`);
  return { file: `docs/verify/recut/m1/${name}`, verdict: v, flags };
}

// Answers at once and closes the connection without reading the rest of the
// body. The close waits one second after the answer, so a client still
// sending gets to read the answer before its write fails.
function refuse(req, res, code, error) {
  if (res.headersSent) return;
  req.pause();
  res.writeHead(code, { 'Cache-Control': 'no-store', 'Content-Type': 'application/json; charset=utf-8', Connection: 'close' });
  res.end(JSON.stringify({ ok: false, error }), () => setTimeout(() => req.destroy(), 1000).unref());
}
const refuseTooBig = (req, res) => refuse(req, res, 413, 'the body is over 25 MB');
function tokenOk(req) {
  const got = Buffer.from(String(req.headers['x-m1-token'] || ''));
  const want = Buffer.from(TOKEN);
  return got.length === want.length && timingSafeEqual(got, want);
}

function handleResult(req, res) {
  if (!tokenOk(req)) return refuse(req, res, 403, 'this result was not sent by a page this kit served');
  const declared = Number(req.headers['content-length']);
  if (Number.isFinite(declared) && declared > MAX_BODY) return refuseTooBig(req, res);
  let size = 0, tooBig = false;
  const chunks = [];
  req.on('data', (c) => {
    if (tooBig) return;
    size += c.length;
    if (size > MAX_BODY) { tooBig = true; chunks.length = 0; refuseTooBig(req, res); return; }
    chunks.push(c);
  });
  req.on('error', () => {});
  req.on('end', () => {
    if (tooBig) return;
    let body;
    try { body = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { return sendJson(res, 400, { ok: false, error: 'the body is not JSON' }); }
    const bad = checkRaw(body);
    if (bad) return sendJson(res, 400, { ok: false, error: bad });
    let out;
    try { out = saveResult(body, req.headers['user-agent']); } catch (e) {
      console.error(`m1-kit: could not save a result: ${clean(e.message)}`);
      return sendJson(res, 400, { ok: false, error: 'the result could not be read' });
    }
    sendJson(res, 200, { ok: true, ...out });
    if (once) res.on('finish', () => { console.log('m1-kit: --once, first result saved, exiting'); stop(0); });
  });
}

function handle(req, res) {
  const rawPath = String(req.url || '/').split('?')[0].split('#')[0];
  if (req.method === 'POST' && rawPath === '/__m1/result') return handleResult(req, res);
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    req.resume();
    return sendJson(res, 405, { ok: false, error: 'method not allowed' });
  }
  const head = req.method === 'HEAD';
  if (rawPath === '/' || rawPath === '/index.html') {
    let html;
    try { html = injectProbe(readFileSync(resolve(dir, 'index.html'), 'utf8'), PROBE, TOKEN); } catch (e) { return send(res, 500, `index.html: ${e.message}`); }
    return send(res, 200, head ? undefined : html, { 'Content-Type': TYPES['.html'] });
  }
  if (KIT_FILES[rawPath]) {
    return send(res, 200, head ? undefined : readFileSync(KIT_FILES[rawPath]), { 'Content-Type': TYPES['.mjs'] });
  }
  const file = safePath(dir, rawPath);
  let st = null;
  try { st = file && statSync(file); } catch { st = null; }
  if (!st || !st.isFile()) return send(res, 404, 'not found', { 'Content-Type': TYPES['.txt'] });
  res.writeHead(200, {
    'Content-Type': TYPES[extname(file).toLowerCase()] || 'application/octet-stream',
    'Content-Length': st.size,
    'Cache-Control': 'no-store',
  });
  if (head) return res.end();
  createReadStream(file).on('error', () => res.destroy()).pipe(res);
}

let server;
function stop(code) {
  if (!server) process.exit(code);
  server.close(() => process.exit(code));
  server.closeAllConnections?.();
  setTimeout(() => process.exit(code), 1500).unref();
}
process.on('SIGINT', () => stop(0));
process.on('SIGTERM', () => stop(0));

if (useHttp) {
  server = http.createServer(handle);
} else {
  let c;
  try { c = certificate(); } catch (e) {
    console.error(`m1-kit: openssl (${opensslBin}) could not make the certificate: ${e.stderr ? String(e.stderr).trim() : e.message}`);
    process.exit(1);
  }
  console.log(`certificate: ${c.reused ? 'reused' : 'made'} .m1-kit/cert.pem (${CN}, names ${SAN})`);
  server = https.createServer({ key: c.key, cert: c.cert }, handle);
}
// A request (a result upload included) must arrive within 120 s.
server.requestTimeout = 120000;
server.on('error', (e) => { console.error(`m1-kit: ${e.message}`); process.exit(1); });
server.listen(port, host, () => {
  const scheme = useHttp ? 'http' : 'https';
  console.log(`m1-kit: serving ${dir} over ${scheme} on ${host}:${port}`);
  if (useHttp) {
    console.log(`open: http://127.0.0.1:${port}/?fps=1&film=1  (this Mac only)`);
    return;
  }
  const pick = lan[0] || '127.0.0.1';
  const address = `https://${pick}:${port}/?fps=1&film=1`;
  if (host === '127.0.0.1' || host === 'localhost') console.log('note: bound to 127.0.0.1 only, so another Mac cannot reach it.');
  if (lan.length > 1) console.log(`other addresses of this Mac: ${lan.slice(1).map((a) => `https://${a}:${port}/?fps=1&film=1`).join('  ')}`);
  console.log(`or by name: https://${hostname.replace(/\.local$/i, '')}.local:${port}/?fps=1&film=1\n`);
  console.log(testerSteps(address).join('\n'));
  console.log('\nWaiting for results. Press Ctrl+C to stop.');
});
