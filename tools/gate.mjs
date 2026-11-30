// tools/gate.mjs
// One command for the whole gate: the unit suite, every browser check, then
// the build and its size check. Steps run strictly one at a time; --list
// prints their names, and the summary line counts them.
//
//   node tools/gate.mjs [--port 5293] [--only a,b] [--skip a,b] [--skip-build]
//     [--step-timeout <minutes>] [--list]
//
// Each step's output (stdout and stderr) goes to docs/verify/recut/gate/<name>.log.
// A summary line per step is printed. The record:
// - a run of the whole list writes docs/verify/recut/gate.json, whose `ok` is
//   true only when every step of the full list ran and passed;
// - a run with --only, --skip or --skip-build is partial: it writes
//   docs/verify/recut/gate-partial.json (with the names left out) and never
//   touches gate.json;
// - both say whether the tree was clean (`dirty` and the count of changed
//   files from `git status --porcelain`), and the last line prints it.
// Exit 0 when every selected step passed, 1 when any failed, 2 for a usage
// error (unknown step, bad option, a selection that leaves no step), 130 when
// the gate was stopped by SIGINT, SIGTERM or SIGHUP (the running step gets the
// signal, the gate waits for it and writes the partial record).
//
// A step has a time limit (--step-timeout, 20 minutes by default): after it
// the step's process group gets SIGTERM, then SIGKILL 5 s later, and the step
// is a FAIL that says "timed out". Each step runs in its own process group, so
// a signal reaches all of it (with-server, the dev server, the script and its
// Chrome).
// A browser step that exits 3 (a run made invalid by a reload) is run once
// more; the first run's log is kept as <name>.first.log.
import { spawn, execFileSync } from 'node:child_process';
import { createWriteStream, mkdirSync, readFileSync, readdirSync, writeFileSync, renameSync, existsSync, rmSync } from 'node:fs';
import { constants } from 'node:os';
import { gzipSync } from 'node:zlib';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, resolve } from 'node:path';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const OUT_DIR = resolve(ROOT, 'docs/verify/recut');
const LOG_DIR = resolve(OUT_DIR, 'gate');
const MAX_BYTES = 921000;
const MAX_GZIP = 277000;
export const DEFAULT_STEP_MINUTES = 20;
const KILL_GRACE_MS = 5000;

// The three wave scripts own their session per task ("run them one at a
// time"), so each task is its own step and its own page load. Their `fps`
// tasks are left out: frame rate is measured alone, by the stand-in tool
// (tools/perf-standin.mjs), not inside a gate that runs other work around it.
// The two reduced-motion tasks run with --reduced, the setting they check.
const WAVE2 = ['hivRatio', 'covid2020', 'ghosts', 'ghostCloseup', 'stairAndSweep', 'microAndSettle', 'panelAndFlick', 'reducedCheck', 'tourTiming', 'delta1'];
const WAVE3 = ['seeks', 'firstFrame', 'skip', 'reduced', 'film', 'delta1'];
const WAVE4 = ['breathe', 'hiv', 'microbreathe', 'shimmer'];
const REDUCED_TASKS = new Set(['wave2:reducedCheck', 'wave3:reduced']);
const waveSteps = (wave, tasks) => tasks.map((t) => [
  `${wave}-${t}`, `tools/verify-${wave}.mjs`, t, ...(REDUCED_TASKS.has(`${wave}:${t}`) ? ['--reduced'] : []),
]);

export const BROWSER = [
  ['minute-desktop', 'tools/verify-minute.mjs'],
  ['minute-mobile', 'tools/verify-minute.mjs', '--mobile'],
  // The size at which the finale's names once failed (the band follows the frame).
  ['minute-720', 'tools/verify-minute.mjs', '--size', '1280x720', '--only', 'names'],
  ['edge-desktop', 'tools/verify-edge.mjs'],
  ['edge-mobile', 'tools/verify-edge.mjs', '--mobile'],
  ['edge2-desktop', 'tools/verify-edge2.mjs'],
  ['edge2-mobile', 'tools/verify-edge2.mjs', '--mobile'],
  // The opening story (what the title click plays by default).
  ['opening-desktop', 'tools/verify-opening.mjs'],
  ['opening-mobile', 'tools/verify-opening.mjs', '--mobile'],
  ['stories', 'tools/verify-stories.mjs'],
  // The film steps, and every tool below that starts the film through the
  // title, open the page with ?opening=film (tools/lib/opening-film.mjs).
  ['film-desktop', 'tools/verify-film.mjs'],
  ['film-mobile', 'tools/verify-film.mjs', '--mobile'],
  ['contrast-desktop', 'tools/verify-film-contrast.mjs'],
  ['contrast-mobile', 'tools/verify-film-contrast.mjs', '--mobile'],
  ['fuzz', 'tools/verify-fuzz.mjs'],
  ['r6fix', 'tools/verify-r6fix.mjs'],
  ['ring', 'tools/verify-ring.mjs'],
  ...waveSteps('wave2', WAVE2),
  ...waveSteps('wave3', WAVE3),
  ...waveSteps('wave4', WAVE4),
  ['wave4-stars', 'tools/verify-wave4.mjs', 'stars'],
  ['dpr', 'tools/verify-dpr.mjs'],
  ['edges', 'tools/verify-edges.mjs'],
  ['look-light', 'tools/verify-look-light.mjs'],
  ['look-rings', 'tools/verify-look-rings.mjs'],
  ['look-particles', 'tools/verify-look-particles.mjs'],
  ['bloom-handsoff', 'tools/scan-bloom.mjs'],
  ['bloom-states', 'tools/scan-bloom.mjs', '--states'],
];
export const NAMES = ['suite', ...BROWSER.map((b) => b[0]), 'build'];

export const USAGE = 'usage: node tools/gate.mjs [--port 5293] [--only a,b] [--skip a,b] [--skip-build] [--step-timeout <minutes>] [--list]';

// The options, or { error } for a usage error. Pure, so a test can reach it.
export function parseGateArgs(argv) {
  const o = { port: 5293, only: null, skip: [], list: false, stepMinutes: DEFAULT_STEP_MINUTES };
  const names = (v, flag) => {
    if (!v || v.startsWith('--')) return { error: `${flag} needs a comma-separated list of step names` };
    return v.split(',').map((s) => s.trim()).filter(Boolean);
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--port') {
      o.port = Number(argv[++i]);
      if (!Number.isInteger(o.port) || o.port <= 0) return { error: 'bad --port value' };
    } else if (a === '--only') {
      const v = names(argv[++i], '--only');
      if (v.error) return v;
      o.only = v;
    } else if (a === '--skip') {
      const v = names(argv[++i], '--skip');
      if (v.error) return v;
      o.skip.push(...v);
    } else if (a === '--skip-build') o.skip.push('build');
    else if (a === '--step-timeout') {
      o.stepMinutes = Number(argv[++i]);
      if (!Number.isFinite(o.stepMinutes) || o.stepMinutes <= 0) return { error: 'bad --step-timeout value (minutes, above 0)' };
    } else if (a === '--list') o.list = true;
    else return { error: `unknown option ${a}` };
  }
  const unknown = [...(o.only || []), ...o.skip].filter((n) => !NAMES.includes(n));
  if (unknown.length) return { error: `unknown step name: ${unknown.join(', ')} (known: ${NAMES.join(', ')})` };
  return o;
}

// Which steps run, which are left out, and whether the run is partial. A
// selection that leaves no step is a usage error.
export function selectSteps(o) {
  const selected = NAMES.filter((n) => (!o.only || o.only.includes(n)) && !o.skip.includes(n));
  if (!selected.length) return { error: 'the selection leaves no step to run' };
  const left = NAMES.filter((n) => !selected.includes(n));
  return { selected, left, partial: left.length > 0 };
}

// `ok` is true only when every name of the full list ran and passed.
export function gateOk(results) {
  return NAMES.every((n) => results.some((r) => r.name === n && r.pass));
}

// The exit code a child reports: its own code, or 128 + the signal's number.
function exitOf(code, signal) {
  if (code !== null) return code;
  return 128 + ((signal && constants.signals[signal]) || 0);
}

function main() {
  const o = parseGateArgs(process.argv.slice(2));
  const usage = (msg) => {
    console.error(msg);
    console.error(USAGE);
    process.exit(2);
  };
  if (o.error) usage(o.error);
  if (o.list) {
    console.log(NAMES.join('\n'));
    process.exit(0);
  }
  const sel = selectSteps(o);
  if (sel.error) usage(sel.error);
  const { selected, left, partial } = sel;
  const { port } = o;
  const stepMs = Math.round(o.stepMinutes * 60000);

  // The command for one step, as a program and an argument array.
  function commandFor(name) {
    if (name === 'suite') return ['npx', ['vitest', 'run', '--exclude', '.superpowers/**']];
    if (name === 'build') return ['npm', ['run', 'build']];
    const [, script, ...args] = BROWSER.find((b) => b[0] === name);
    return ['node', ['tools/with-server.mjs', '--port', String(port), '--', script, ...args]];
  }

  // The running step, so a signal to the gate can be passed on to it.
  let running = null;
  const killGroup = (child, sig) => {
    try { process.kill(-child.pid, sig); } catch { try { child.kill(sig); } catch { /* gone */ } }
  };

  // Start one child in its own process group, send both streams to the log,
  // wait for it to exit or for the time limit.
  function runChild(name) {
    const [cmd, args] = commandFor(name);
    const log = createWriteStream(resolve(LOG_DIR, `${name}.log`), { flags: 'w' });
    return new Promise((done) => {
      const child = spawn(cmd, args, { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], detached: true });
      const run = { child, timedOut: false, killTimer: null };
      running = run;
      child.stdout.pipe(log, { end: false });
      child.stderr.pipe(log, { end: false });
      const limit = setTimeout(() => {
        run.timedOut = true;
        log.write(`\ngate: timed out after ${o.stepMinutes} min; SIGTERM to the step's process group\n`);
        killGroup(child, 'SIGTERM');
        run.killTimer = setTimeout(() => {
          log.write(`gate: still running ${KILL_GRACE_MS / 1000} s later; SIGKILL\n`);
          killGroup(child, 'SIGKILL');
        }, KILL_GRACE_MS);
      }, stepMs);
      let settled = false;
      const finish = (code) => {
        if (settled) return;
        settled = true;
        clearTimeout(limit);
        clearTimeout(run.killTimer);
        running = null;
        log.end(() => done({ code, timedOut: run.timedOut }));
      };
      child.on('error', (e) => {
        log.write(`gate: could not start ${cmd}: ${e.message}\n`);
        finish(127);
      });
      child.on('close', (code, signal) => {
        // Anything left in the group (a grandchild that outlived its parent).
        killGroup(child, 'SIGKILL');
        finish(exitOf(code, signal));
      });
    });
  }

  // The size check: the one entry file dist/assets/index-*.js, raw and gzipped.
  function sizeCheck() {
    let files;
    try {
      files = readdirSync(resolve(ROOT, 'dist/assets')).filter((f) => /^index-.*\.js$/.test(f));
    } catch (e) {
      return { ok: false, line: `size: cannot read dist/assets (${e.code || 'error'})` };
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
      .filter((l) => l.trim() && !l.startsWith('with-server') && !l.startsWith('gate:'));
    return (lines[lines.length - 1] || '').slice(0, 160);
  }

  mkdirSync(LOG_DIR, { recursive: true });

  let commit = 'unknown';
  try {
    commit = execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: ROOT }).toString().trim();
  } catch {}
  // Whether the tree was clean when the gate started.
  let changed = null;
  try {
    changed = execFileSync('git', ['status', '--porcelain'], { cwd: ROOT }).toString().split('\n').filter((l) => l.trim()).length;
  } catch {}
  const dirty = changed === null ? null : changed > 0;
  const treeLine = changed === null ? 'tree state unknown' : dirty ? `tree dirty (${changed} changed files)` : 'tree clean';

  const results = [];
  const started = new Date().toISOString();
  function writeRecord(extra = {}) {
    const full = !partial && !extra.interrupted;
    const rec = {
      commit, dirty, changed, time: started, port, stepMinutes: o.stepMinutes,
      partial: !full, left: left, ok: full && gateOk(results), ...extra, steps: results,
    };
    if (!full) {
      const ran = results.map((r) => r.name);
      rec.left = NAMES.filter((n) => !ran.includes(n));
    }
    writeFileSync(resolve(OUT_DIR, full ? 'gate.json' : 'gate-partial.json'), JSON.stringify(rec, null, 2) + '\n');
    return full ? 'gate.json' : 'gate-partial.json';
  }

  // A signal to the gate goes to the running step's whole group; the gate
  // waits for the step to end, writes the partial record and exits 130.
  let stopping = null;
  for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
    process.on(sig, () => {
      if (stopping) {
        // A second signal: no more waiting.
        if (running) killGroup(running.child, 'SIGKILL');
        return;
      }
      stopping = sig;
      console.log(`gate: ${sig}, stopping`);
      if (running) {
        const r = running;
        killGroup(r.child, sig);
        r.killTimer = setTimeout(() => killGroup(r.child, 'SIGKILL'), KILL_GRACE_MS);
        // runChild's close handler resolves; the loop below sees `stopping`.
      } else {
        const file = writeRecord({ interrupted: sig });
        console.log(`gate: stopped by ${sig}; ${results.length} of ${selected.length} steps ran; ${file} written; ${treeLine}`);
        process.exit(130);
      }
    });
  }

  return (async () => {
    for (const name of selected) {
      const t0 = Date.now();
      let { code, timedOut } = await runChild(name);
      let rerun = false;
      if (!stopping && !timedOut && code === 3 && name !== 'suite' && name !== 'build') {
        rerun = true;
        const first = resolve(LOG_DIR, `${name}.first.log`);
        renameSync(resolve(LOG_DIR, `${name}.log`), first);
        ({ code, timedOut } = await runChild(name));
      } else if (existsSync(resolve(LOG_DIR, `${name}.first.log`))) {
        // An older run's first log would read as this run's.
        rmSync(resolve(LOG_DIR, `${name}.first.log`));
      }
      let pass = code === 0 && !timedOut && !stopping;
      let detail = timedOut ? `timed out after ${o.stepMinutes} min` : stopping ? `stopped by ${stopping}` : lastLine(name);
      if (name === 'build' && pass) {
        const s = sizeCheck();
        pass = s.ok;
        detail = s.line;
        // keep the numbers with the build log too
        writeFileSync(resolve(LOG_DIR, 'build.log'), readFileSync(resolve(LOG_DIR, 'build.log'), 'utf8') + `\n${s.line}\n`);
      }
      const seconds = Math.round((Date.now() - t0) / 100) / 10;
      const r = { name, pass, exit: code, seconds, rerun, timedOut, last: detail.slice(0, 160) };
      results.push(r);
      console.log(
        `${name.padEnd(22)} ${pass ? 'pass' : 'FAIL'} ${String(seconds).padStart(7)}s  ${r.last}${rerun ? '  (exit 3, run once more; first log kept)' : ''}`
      );
      if (stopping) {
        const file = writeRecord({ interrupted: stopping });
        console.log(`gate: stopped by ${stopping}; ${results.length} of ${selected.length} steps ran; ${file} written; ${treeLine}`);
        process.exit(130);
      }
    }

    const failed = results.filter((r) => !r.pass);
    const file = writeRecord();
    const what = partial ? `partial run (${left.length} of ${NAMES.length} steps left out), ${file}` : file;
    console.log(
      (failed.length ? `gate: ${failed.length} of ${results.length} FAILED` : `gate: all ${results.length} passed`) + `; ${what}; ${treeLine}`
    );
    process.exit(failed.length ? 1 : 0);
  })();
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) await main();
