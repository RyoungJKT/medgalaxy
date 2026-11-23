// tools/m1-kit.mjs
// The M1 run kit: serves the built site to a MacBook on the same network,
// with the frame probe and the run overlay (tools/m1/overlay.mjs) put into the
// page, and saves each result the page sends back in the results folder
// (docs/verify/recut/m1/ unless --out names another). Nothing here enters the
// site itself.
//
//   node tools/m1-kit.mjs [--port 5443] [--http] [--host <address>] [--dir dist]
//                         [--out docs/verify/recut/m1] [--openssl <file>] [--once] [--report]
//
// Default: a self-signed certificate is made with openssl (kept in .m1-kit/
// and reused while it has more than a day left and names today's addresses),
// the site is served over https on --host (default 0.0.0.0, every interface)
// and the address to open on the M1 is printed with the tester's steps.
// --http     plain http, always on 127.0.0.1, no certificate (a browser on
//            this same Mac, and tools/verify-m1-kit.mjs).
// --host     the address to bind in https mode (automated runs pass 127.0.0.1).
// --dir      the built site to serve (default dist).
// --out      the results folder (default docs/verify/recut/m1); the only
//            place results are written.
// --openssl  the openssl binary (default: openssl on the PATH).
// --once     exit 0 once the first result is saved.
// --report   no server: print a markdown block for every saved result, exit.
// An unknown option, or one of --port, --dir, --out, --host, --openssl with
// no value, prints the usage and exits 2.
//
// The built page (dir/index.html) is read once at start, so a rebuild while
// the kit serves cannot mix two builds in one result; its entry script, the
// commit and whether the tree was clean are printed at start and saved with
// every result, beside the sender's address, the mode (http or https),
// whether the sender is this Mac, and the page's address flags. A result
// made on this Mac or by the automatic click never prints as a bare PASS.
//
// What is cleaned: a body is refused unless every list is within LIMITS and
// of its known shape (tools/m1/kit-lib.mjs checkRaw); what is saved is built
// by rawOf from the known keys only (frames, the log with the probe's own
// keys and plain values, vis and input as their known words, rb and the other
// lists as numbers), with every text from the request cleaned of control
// characters and cut to a length. One start saves at most MAX_RESULTS results.
//
// The server writes only inside the results folder and .m1-kit/, and runs no
// shell command: openssl and git are called with fixed argument arrays.
import http from 'node:http';
import https from 'node:https';
import os from 'node:os';
import { execFileSync } from 'node:child_process';
import { X509Certificate, randomBytes, timingSafeEqual } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync, createReadStream, chmodSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, extname, relative, resolve } from 'node:path';
import { PROBE } from './lib/perf-probe.mjs';
import { cutPhases, runFlags, tableText, tableMarkdown, errorsLine } from './lib/perf-phases.mjs';
import {
  MUST, injectProbe, browserOf, resultName, safePath, lanAddresses, altNames, testerSteps, invalidReason, verdictLines, clean,
  parseKitArgs, USAGE, isLocalAddress, entryOf, checkRaw, rawOf, savedMachine, loadOf, originNotes, verdictWord, MAX_RESULTS,
} from './m1/kit-lib.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const KIT = resolve(ROOT, '.m1-kit');
const MAX_BODY = 25 * 1024 * 1024;
// Put into the page this server sends; a result without it is refused, so
// only a page served by this run of the kit can add results.
const TOKEN = randomBytes(16).toString('hex');
const CN = 'MedGalaxy M1 kit (local test)';
const rel = (p) => relative(ROOT, p) || '.';

const parsed = parseKitArgs(process.argv.slice(2));
if (parsed.error) {
  console.error(`m1-kit: ${parsed.error}\n${USAGE}`);
  process.exit(2);
}
const opt = parsed.opts;
const useHttp = opt.http;
const once = opt.once;
const port = opt.port;
const dir = resolve(ROOT, opt.dir);
const OUT = resolve(ROOT, opt.out);
const opensslBin = opt.openssl;
const host = useHttp ? '127.0.0.1' : (opt.host || '0.0.0.0');
if (useHttp && opt.host && opt.host !== '127.0.0.1') {
  console.log(`m1-kit: --http always binds 127.0.0.1 (ignoring --host ${opt.host})`);
}

// ── printing a result (the terminal and --report) ─────────────────────────
const fmt = (n, d = 1) => (Number.isFinite(n) ? n.toFixed(d) : 'n/a');

// Every value below may come from a request or an older file: each one goes
// through clean() before it is printed.
function loadLine(load) {
  if (!load || typeof load !== 'object') return 'not reported';
  const capped = load.capped === undefined ? 'not reported' : load.capped ? 'yes' : 'no';
  return `level ${clean(load.level, 20)}, pixel ratio ${clean(load.dpr, 20)}, locked ${load.locked ? 'yes' : 'no'}, gave up lowering quality (load.capped): ${capped}`;
}
function flagsLine(f, wake) {
  if (!f) return 'not reported';
  const resizes = f.resizes === undefined ? 'not recorded' : `${clean(f.resizes, 20)} (after Ready: ${clean(f.resizesAfterReady, 20)})`;
  return [
    `hidden ${fmt(f.hiddenMs / 1000)} s from the first frame`, `inputs ${clean(f.inputs, 20)}`, `resizes ${resizes}`,
    `graphics context lost ${f.lost === undefined ? 'not recorded' : clean(f.lost, 20)}`,
    `refresh about ${Number.isFinite(f.refreshHz) ? f.refreshHz : 'n/a'} Hz, refresh under 55 (flags.capped): ${f.capped ? 'yes' : 'no'}`,
    `wake lock ${wake ? clean(wake, 20) : 'not recorded'}`,
  ].join(', ');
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
    `screen ${pair(m.screen)} (free ${pair(m.avail)})`, `pixel ratio ${clean(m.devicePixelRatio, 12)}`, `window ${pair(m.inner)}`,
    `GPU ${clean(m.gpu) || 'n/a'}`, `tier ${clean(m.tier, 12) || 'n/a'}`, `reduced motion ${m.reducedMotion ? 'on' : 'off'}`, `secure ${m.secure ? 'yes' : 'no'}`,
  ].join(', ');
}
function fromLine(r) {
  if (r.local === undefined) return 'not recorded (saved before the kit recorded the sender)';
  const f = r.addressFlags || {};
  const flags = [f.m1auto ? 'm1auto=1' : null, f.m1steps ? `m1steps=${clean(f.m1steps, 100)}` : null, f.m1fail ? `m1fail=${clean(f.m1fail, 20)}` : null].filter(Boolean);
  return `${clean(r.from, 60) || 'unknown'} over ${clean(r.mode, 8)}${r.local ? ' (made on this Mac)' : ' (another machine)'}; address flags: ${flags.length ? flags.join(' ') : 'none'}`;
}
function buildLine(b) {
  if (!b || typeof b !== 'object') return 'not recorded';
  const tree = b.clean === true ? 'tree clean' : b.clean === false ? `tree not clean (${clean(b.changed, 12)} changed files)` : 'tree state unknown';
  return `entry ${clean(b.entry, 80) || 'unknown'}, commit ${clean(b.commit, 40) || 'unknown'}, ${tree}`;
}

// The lines that describe one result: errors above the table, the verdict
// with its origin notes last. `md` picks the markdown table.
function describe(r, md) {
  const errs = r.flags ? errorsLine(r.flags.pageErrors, clean(r.flags.firstError, 300)) : null;
  const v = r.verdict || {};
  return [
    `- From: ${fromLine(r)}`,
    `- Build: ${buildLine(r.build)}`,
    ...(r.error ? [`- RUN ENDED WITH AN ERROR: ${clean(r.error, 300)}`] : []),
    ...(errs ? [`- PAGE ERRORS: ${errs}`] : []),
    ...(r.flags && r.flags.lost > 0 ? [`- GRAPHICS CONTEXT LOST: ${clean(r.flags.lost, 12)} time(s); the page drew nothing after it`] : []),
    `- Machine: ${machineLine(r.machine)}`,
    '', md ? tableMarkdown(r.rows || []) : tableText(r.rows || []), '',
    `- Load level: ${stepsLine(r.levelSteps)}`,
    `- Load governor: ${loadLine(r.load)}`,
    `- Flags: ${flagsLine(r.flags, r.wakeLock)}`,
    `- Invalid: ${clean(r.invalid, 400) || 'no'}`,
    `- Verdict: ${verdictWord(!!v.pass, originNotes(r))}. ${(v.lines || []).map((x) => clean(x, 400)).join(' ')}`,
  ];
}

if (opt.report) {
  const files = existsSync(OUT) ? readdirSync(OUT).filter((n) => n.endsWith('.json')).sort() : [];
  if (!files.length) console.log(`No results in ${rel(OUT)}.`);
  const blocks = [];
  let away = 0, here = 0, unknown = 0;
  for (const name of files) {
    let r;
    try { r = JSON.parse(readFileSync(resolve(OUT, name), 'utf8')); } catch (e) { blocks.push(`### ${name}\n\nUnreadable: ${clean(e.message)}\n`); continue; }
    if (r.local === undefined) unknown++; else if (r.local) here++; else away++;
    blocks.push([
      `### ${rel(resolve(OUT, name))}`, '',
      `- Browser: ${clean(r.browser, 12)} (${clean(r.userAgent, 400)})`,
      `- When: ${clean(r.when, 40)}`,
      ...describe(r, true),
      '',
    ].join('\n'));
  }
  if (files.length) {
    console.log(`${files.length} result(s) in ${rel(OUT)}: ${away} from another machine, ${here} made on this Mac, ${unknown} with the sender not recorded.\n`);
  }
  for (const b of blocks) console.log(b);
  process.exit(0);
}

// ── the build, read once ──────────────────────────────────────────────────
let INDEX;
try { INDEX = readFileSync(resolve(dir, 'index.html'), 'utf8'); } catch {
  console.error(`m1-kit: no index.html in ${rel(dir)} (the built site; run npm run build first)`);
  process.exit(2);
}
let PAGE;
try { PAGE = injectProbe(INDEX, PROBE, TOKEN); } catch (e) {
  console.error(`m1-kit: could not put the probe into ${rel(dir)}/index.html: ${e.message}`);
  process.exit(2);
}
function git(argv) {
  try { return execFileSync('git', argv, { cwd: ROOT, stdio: ['ignore', 'pipe', 'ignore'] }).toString(); } catch { return null; }
}
const BUILD = (() => {
  const commit = git(['rev-parse', '--short', 'HEAD']);
  const status = git(['status', '--porcelain']);
  const changed = status == null ? null : status.split('\n').filter((l) => l.trim()).length;
  return { entry: entryOf(INDEX), commit: commit ? commit.trim() : null, clean: changed == null ? null : changed === 0, changed };
})();
console.log(`build: ${buildLine(BUILD)} (${rel(dir)}/index.html read once, at start)`);
console.log(`results: ${rel(OUT)} (at most ${MAX_RESULTS} for this start)`);

// ── certificate ───────────────────────────────────────────────────────────
const IFS = os.networkInterfaces();
const lan = lanAddresses(IFS);
const OWN = Object.values(IFS).flat().filter(Boolean).map((a) => a.address);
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

let saved = 0;
function saveResult(body, req) {
  const raw = rawOf(body);
  const { rows, levelSteps, unclassified } = cutPhases(raw, { phases: MUST });
  const flags = runFlags(raw, rows);
  const machine = savedMachine(body.machine);
  const invalid = invalidReason(flags, raw.early, machine || {});
  const error = body.error == null ? null : clean(body.error, 300) || 'unknown';
  const v = verdictLines({ rows, flags, invalid, error, machine });
  const userAgentHeader = req.headers['user-agent'];
  const browser = browserOf(userAgentHeader);
  const from = clean(req.socket.remoteAddress, 60);
  mkdirSync(OUT, { recursive: true });
  const now = new Date();
  const name = resultName(now, browser, new Set(readdirSync(OUT)));
  const result = {
    kit: 1,
    when: now.toISOString(),
    from, mode: useHttp ? 'http' : 'https', local: isLocalAddress(req.socket.remoteAddress, OWN),
    build: BUILD,
    userAgent: clean(typeof body.userAgent === 'string' ? body.userAgent : userAgentHeader, 400),
    browser,
    machine,
    ...raw,
    rows, levelSteps, unclassified, flags, load: loadOf(body.load),
    error, verdict: v, invalid, capped: !!flags.capped,
  };
  const file = resolve(OUT, name);
  writeFileSync(file, JSON.stringify(result), { flag: 'wx' });
  saved++;
  console.log(`\n== result from ${browser}: ${rel(file)} (${saved} of at most ${MAX_RESULTS})`);
  console.log(describe(result, false).map((l) => l.replace(/^- /, '')).join('\n'));
  return { file: rel(file), verdict: v, flags };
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
  if (saved >= MAX_RESULTS) return refuse(req, res, 429, `this kit has saved ${MAX_RESULTS} results; start it again to save more`);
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
    if (saved >= MAX_RESULTS) return sendJson(res, 429, { ok: false, error: `this kit has saved ${MAX_RESULTS} results; start it again to save more` });
    let out;
    try { out = saveResult(body, req); } catch (e) {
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
    // Read once at start; without it the kit would not have started.
    if (!PAGE) return send(res, 503, 'The built site is not ready.', { 'Content-Type': TYPES['.txt'] });
    return send(res, 200, head ? undefined : PAGE, { 'Content-Type': TYPES['.html'] });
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

// One unexpected throw answers 500 with a short line (the detail goes to this
// terminal only, never to the client) and the server goes on.
function safeHandle(req, res) {
  try { handle(req, res); } catch (e) {
    console.error(`m1-kit: a request failed: ${clean(e && e.message)}`);
    try {
      if (!res.headersSent) send(res, 500, 'The kit could not answer this request.', { 'Content-Type': TYPES['.txt'] });
      else res.destroy();
    } catch { /* the connection is gone */ }
  }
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
  server = http.createServer(safeHandle);
} else {
  let c;
  try { c = certificate(); } catch (e) {
    console.error(`m1-kit: openssl (${opensslBin}) could not make the certificate: ${e.stderr ? String(e.stderr).trim() : e.message}`);
    process.exit(1);
  }
  console.log(`certificate: ${c.reused ? 'reused' : 'made'} .m1-kit/cert.pem (${CN}, names ${SAN})`);
  server = https.createServer({ key: c.key, cert: c.cert }, safeHandle);
}
// A request (a result upload included) must arrive within 120 s.
server.requestTimeout = 120000;
server.on('error', (e) => { console.error(`m1-kit: ${e.message}`); process.exit(1); });
server.listen(port, host, () => {
  const scheme = useHttp ? 'http' : 'https';
  console.log(`m1-kit: serving ${rel(dir)} over ${scheme} on ${host}:${port}`);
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
