// tools/gate.mjs
// One command for the whole gate: the unit suite, every browser check, then
// the build and its size check. Steps run strictly one at a time: 26 in all
// (the suite, 24 browser steps, the build); --list prints their names.
//
//   node tools/gate.mjs [--port 5293] [--only a,b] [--skip-build] [--list]
//
// Each step's output (stdout and stderr) goes to docs/verify/recut/gate/<name>.log.
// A summary line per step is printed, and the same is written to
// docs/verify/recut/gate.json. Exit 0 when every step passed, 1 when any failed,
// 2 for a usage error (unknown step, bad option).
// A browser step that exits 3 (a run made invalid by a reload) is run once more.
import { spawn, execFileSync } from 'node:child_process';
import { createWriteStream, mkdirSync, readFileSync, readdirSync, writeFileSync, statSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const OUT_DIR = resolve(ROOT, 'docs/verify/recut');
const LOG_DIR = resolve(OUT_DIR, 'gate');
const MAX_BYTES = 921000;
const MAX_GZIP = 277000;

const BROWSER = [
  ['minute-desktop', 'tools/verify-minute.mjs'],
  ['minute-mobile', 'tools/verify-minute.mjs', '--mobile'],
  // The size at which the finale's names once failed (the band follows the frame).
  ['minute-720', 'tools/verify-minute.mjs', '--size', '1280x720', '--only', 'names'],
  ['edge-desktop', 'tools/verify-edge.mjs'],
  ['edge-mobile', 'tools/verify-edge.mjs', '--mobile'],
  ['stories', 'tools/verify-stories.mjs'],
  ['film-desktop', 'tools/verify-film.mjs'],
  ['film-mobile', 'tools/verify-film.mjs', '--mobile'],
  ['contrast-desktop', 'tools/verify-film-contrast.mjs'],
  ['contrast-mobile', 'tools/verify-film-contrast.mjs', '--mobile'],
  ['fuzz', 'tools/verify-fuzz.mjs'],
  ['r6fix', 'tools/verify-r6fix.mjs'],
  ['ring', 'tools/verify-ring.mjs'],
  ['wave2', 'tools/verify-wave2.mjs'],
  ['wave3', 'tools/verify-wave3.mjs'],
  ['wave4', 'tools/verify-wave4.mjs'],
  ['wave4-stars', 'tools/verify-wave4.mjs', 'stars'],
  ['dpr', 'tools/verify-dpr.mjs'],
  ['edges', 'tools/verify-edges.mjs'],
  ['look-light', 'tools/verify-look-light.mjs'],
  ['look-rings', 'tools/verify-look-rings.mjs'],
  ['look-particles', 'tools/verify-look-particles.mjs'],
  ['bloom-handsoff', 'tools/scan-bloom.mjs'],
  ['bloom-states', 'tools/scan-bloom.mjs', '--states'],
];
const NAMES = ['suite', ...BROWSER.map((b) => b[0]), 'build'];

function usage(msg) {
  console.error(msg);
  console.error('usage: node tools/gate.mjs [--port 5293] [--only a,b] [--skip-build] [--list]');
  process.exit(2);
}

const argv = process.argv.slice(2);
let port = 5293;
let only = null;
let skipBuild = false;
let list = false;
for (let i = 0; i < argv.length; i++) {
  const a = argv[i];
  if (a === '--port') {
    port = Number(argv[++i]);
    if (!Number.isInteger(port) || port <= 0) usage('bad --port value');
  } else if (a === '--only') {
    const v = argv[++i];
    if (!v) usage('--only needs a comma-separated list of step names');
    only = v.split(',').map((s) => s.trim()).filter(Boolean);
  } else if (a === '--skip-build') skipBuild = true;
  else if (a === '--list') list = true;
  else usage(`unknown option ${a}`);
}

if (list) {
  console.log(NAMES.join('\n'));
  process.exit(0);
}
if (only) {
  const unknown = only.filter((n) => !NAMES.includes(n));
  if (unknown.length) usage(`unknown step name: ${unknown.join(', ')} (known: ${NAMES.join(', ')})`);
}

let selected = NAMES.filter((n) => !only || only.includes(n));
if (skipBuild) selected = selected.filter((n) => n !== 'build');

// The command for one step, as a program and an argument array.
function commandFor(name) {
  if (name === 'suite') return ['npx', ['vitest', 'run', '--exclude', '.superpowers/**']];
  if (name === 'build') return ['npm', ['run', 'build']];
  const [, script, ...args] = BROWSER.find((b) => b[0] === name);
  return ['node', ['tools/with-server.mjs', '--port', String(port), '--', script, ...args]];
}

// Start one child, send both streams to the log, wait for it to exit.
function runChild(name) {
  const [cmd, args] = commandFor(name);
  const log = createWriteStream(resolve(LOG_DIR, `${name}.log`), { flags: 'w' });
  return new Promise((done) => {
    const child = spawn(cmd, args, { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] });
    child.stdout.pipe(log, { end: false });
    child.stderr.pipe(log, { end: false });
    let settled = false;
    const finish = (code) => {
      if (settled) return;
      settled = true;
      log.end(() => done(code));
    };
    child.on('error', (e) => {
      log.write(`gate: could not start ${cmd}: ${e.message}\n`);
      finish(127);
    });
    child.on('close', (code, signal) => finish(code === null ? 128 + (signal ? 1 : 0) : code));
  });
}

// The size check: the one entry file dist/assets/index-*.js, raw and gzipped.
function sizeCheck() {
  let files;
  try {
    files = readdirSync(resolve(ROOT, 'dist/assets')).filter((f) => /^index-.*\.js$/.test(f));
  } catch (e) {
    return { ok: false, line: `size: cannot read dist/assets (${e.message})` };
  }
  if (files.length !== 1) {
    return { ok: false, line: `size: expected one dist/assets/index-*.js, found ${files.length}` };
  }
  const buf = readFileSync(resolve(ROOT, 'dist/assets', files[0]));
  const bytes = buf.length;
  const gz = gzipSync(buf).length;
  const ok = bytes <= MAX_BYTES && gz <= MAX_GZIP;
  return {
    ok,
    line: `size: ${files[0]} ${bytes} bytes (max ${MAX_BYTES}), ${gz} gzipped (max ${MAX_GZIP})`,
  };
}

function lastLine(name) {
  let text = '';
  try {
    text = readFileSync(resolve(LOG_DIR, `${name}.log`), 'utf8');
  } catch {
    return '';
  }
  const lines = text
    .split('\n')
    .map((l) => l.trimEnd())
    .filter((l) => l.trim() && !l.startsWith('with-server'));
  return (lines[lines.length - 1] || '').slice(0, 160);
}

mkdirSync(LOG_DIR, { recursive: true });

let commit = 'unknown';
try {
  commit = execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: ROOT }).toString().trim();
} catch {}

const results = [];
for (const name of selected) {
  const t0 = Date.now();
  let code = await runChild(name);
  let rerun = false;
  if (code === 3 && name !== 'suite' && name !== 'build') {
    rerun = true;
    code = await runChild(name);
  }
  let pass = code === 0;
  let detail = lastLine(name);
  if (name === 'build' && pass) {
    const s = sizeCheck();
    pass = s.ok;
    detail = s.line;
    // keep the numbers with the build log too
    writeFileSync(resolve(LOG_DIR, 'build.log'), readFileSync(resolve(LOG_DIR, 'build.log'), 'utf8') + `\n${s.line}\n`);
  }
  const seconds = Math.round((Date.now() - t0) / 100) / 10;
  const r = { name, pass, exit: code, seconds, rerun, last: detail.slice(0, 160) };
  results.push(r);
  console.log(
    `${name.padEnd(17)} ${pass ? 'pass' : 'FAIL'} ${String(seconds).padStart(7)}s  ${r.last}${rerun ? '  (exit 3, run once more)' : ''}`
  );
}

const failed = results.filter((r) => !r.pass);
writeFileSync(
  resolve(OUT_DIR, 'gate.json'),
  JSON.stringify({ commit, time: new Date().toISOString(), port, ok: failed.length === 0, steps: results }, null, 2) + '\n'
);
console.log(failed.length ? `gate: ${failed.length} of ${results.length} FAILED` : `gate: all ${results.length} passed`);
process.exit(failed.length ? 1 : 0);
