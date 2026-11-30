// tools/with-server.mjs
// Runs one harness script against a Vite server that lives exactly as long as
// the script does. The server is started in this process (dev server, or a
// preview of dist/ with --preview) on a strict port, MG_URL is set for the
// child, and the server is closed on every exit path, so no run leaves a port
// listening.
//
//   node tools/with-server.mjs [--port N] [--preview] -- <script> [args]
//
// Dev mode:
// - uses Vite's default dependency cache (node_modules/.vite), shared by every
//   port; nothing in this project changes dependencies, so concurrent servers
//   only read it;
// - runs with hot module replacement and the file watcher off, so an edit to
//   src/ made while a check runs never reloads or hot-swaps the page the check
//   is driving: the page keeps the modules it loaded;
// - before the child starts, transforms the entry and its static imports and
//   lets the dependency optimiser settle (one 60 s deadline), so a cold cache
//   never makes Vite reload the page under the script;
// - counts page reloads the dev server asks for while the child runs (the
//   optimiser does this when dependencies change under the page); any such
//   request makes the run invalid (exit 3 when the child itself exited 0).
//   Real page reloads are detected page-side, by perf-standin and shot.
//
// Exit codes: the child's own code; 128 + signal number when the child was
// killed by a signal; 1 when the server could not start or warm up; 3 for a
// run invalidated by a reload request from the dev server.
import { createServer, preview } from 'vite';
import { spawn } from 'node:child_process';
import { constants } from 'node:os';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const ENTRY = '/src/main.jsx';
const WARMUP_DEADLINE_MS = 60000;
const CLOSE_DEADLINE_MS = 3000;
const SETTLE_CHECKS_MAX = 100;
const argv = process.argv.slice(2);
const sep = argv.indexOf('--');
const own = sep >= 0 ? argv.slice(0, sep) : argv;
const rest = sep >= 0 ? argv.slice(sep + 1) : [];
const portArg = own.indexOf('--port');
const port = portArg >= 0 ? Number(own[portArg + 1]) : 5280;
const usePreview = own.includes('--preview');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

if (!rest.length || !Number.isInteger(port) || port <= 0) {
  console.error('usage: node tools/with-server.mjs [--port N] [--preview] -- <script> [args]');
  process.exit(2);
}

let server = null;
let closing = null;
// A hung close must not block the exit: race it against 3 s.
const closeServer = () => {
  if (!server) return Promise.resolve();
  if (!closing) {
    let timer;
    closing = Promise.race([
      Promise.resolve().then(() => server.close()).catch(() => {}),
      new Promise((r) => {
        timer = setTimeout(() => {
          console.error(`with-server: server close did not finish in ${CLOSE_DEADLINE_MS / 1000} s; exiting anyway`);
          r();
        }, CLOSE_DEADLINE_MS);
      }),
    ]).finally(() => clearTimeout(timer));
  }
  return closing;
};

// Vite installs its own SIGTERM (and stdin end) handler that closes the server
// and exits at once, which would orphan the child. Remember what was there
// before Vite started and remove whatever Vite added; this script closes the
// server itself on every path.
const before = {
  sigterm: new Set(process.listeners('SIGTERM')),
  stdinEnd: new Set(process.stdin.listeners('end')),
};
const dropViteSignalHandlers = () => {
  for (const l of process.listeners('SIGTERM')) if (!before.sigterm.has(l)) process.off('SIGTERM', l);
  for (const l of process.stdin.listeners('end')) if (!before.stdinEnd.has(l)) process.stdin.off('end', l);
};

// Waits until the client environment's dependency optimiser has nothing left
// in flight: the initial scan done, every discovered dependency bundled, and
// that state holding across two checks 300 ms apart (a commit after the crawl
// can discover more). Promises already seen to settle stop counting.
const settleOptimizer = async (env) => {
  const opt = env.depsOptimizer;
  if (!opt) { console.error('with-server: warning: environments.client.depsOptimizer is missing; not waiting for the optimiser'); return; }
  // Vite creates scanProcessing only when it starts without a current
  // dependency cache, and sets it back to undefined once the scan ends, so an
  // undefined value is normal. The field is missing (API drift) only when the
  // key was never created on a cold start.
  if (opt.scanProcessing) await opt.scanProcessing;
  else if (!cacheWasWarm && !('scanProcessing' in opt)) console.error('with-server: warning: depsOptimizer.scanProcessing is missing on a cold cache; not waiting for the initial scan');
  if (!opt.metadata || !opt.metadata.discovered) {
    console.error('with-server: warning: depsOptimizer.metadata.discovered is missing; not waiting for discovered dependencies');
    return;
  }
  const settled = new WeakSet();
  let quiet = 0, checks = 0;
  for (; checks < SETTLE_CHECKS_MAX && quiet < 2; checks++) {
    const pending = Object.values(opt.metadata.discovered)
      .map((d) => d && d.processing)
      .filter((p) => p && typeof p.then === 'function' && !settled.has(p));
    if (pending.length) {
      quiet = 0;
      await Promise.all(pending.map((p) => p.catch(() => {}).then(() => settled.add(p))));
    } else quiet++;
    await wait(300);
  }
  if (quiet < 2) console.error(`with-server: warning: optimiser still busy after ${SETTLE_CHECKS_MAX} checks; starting the script anyway`);
};

let reloads = 0;
let childRunning = false;
let cacheWasWarm = true;
try {
  if (usePreview) {
    server = await preview({
      root: ROOT, logLevel: 'warn',
      preview: { port, strictPort: true, host: 'localhost' },
    });
  } else {
    server = await createServer({
      root: ROOT, logLevel: 'warn',
      server: { port, strictPort: true, host: 'localhost', hmr: false, watch: null },
    });
    // The optimiser initialises in listen(), so the cache is still as it was.
    cacheWasWarm = existsSync(resolve(server.config.cacheDir, 'deps/_metadata.json'));
    await server.listen();
    const env = server.environments.client;
    // Count every page reload the dev server asks for while the script runs;
    // there should be none.
    const send = env.hot.send.bind(env.hot);
    env.hot.send = (payload, ...more) => {
      if (childRunning && payload && payload.type === 'full-reload') reloads++;
      return send(payload, ...more);
    };
    let timer;
    const deadline = new Promise((_, rej) => {
      timer = setTimeout(() => rej(new Error(`warm-up did not finish within ${WARMUP_DEADLINE_MS / 1000} s`)), WARMUP_DEADLINE_MS);
    });
    try {
      await Promise.race([
        (async () => {
          await server.warmupRequest(ENTRY);
          await env.waitForRequestsIdle();
          await settleOptimizer(env);
        })(),
        deadline,
      ]);
    } finally {
      clearTimeout(timer);
    }
  }
  dropViteSignalHandlers();
} catch (e) {
  console.error(`with-server: could not start on port ${port}: ${e.message}`);
  await closeServer();
  process.exit(1);
}

const url = `http://localhost:${port}`;
console.log(`with-server: ${usePreview ? 'preview of dist/' : 'dev server (no HMR, no file watcher)'} at ${url}`);

childRunning = true;
const child = spawn(process.execPath, rest, {
  cwd: ROOT, stdio: 'inherit', env: { ...process.env, MG_URL: url },
});

const finish = async (code) => {
  childRunning = false;
  let out = code;
  if (!usePreview) {
    console.log(`with-server: page reloads requested by the dev server while the script ran: ${reloads}`);
    if (reloads > 0) {
      console.error(`RUN INVALID: the dev server asked for ${reloads} page reload(s) during the run (dependencies changed under the page)`);
      if (code === 0) out = 3;
    }
  }
  await closeServer();
  process.exit(out);
};
// A child killed by a signal exits 128 plus the signal number, as a shell does.
const signalCode = (sig) => 128 + (constants.signals[sig] || 0);
for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
  process.on(sig, () => {
    try { child.kill(sig); } catch {}
    // The child's exit handler closes the server; this is the fallback when
    // the child ignores the signal: kill it outright so no browser run is
    // orphaned, then close the server.
    setTimeout(() => {
      try { child.kill('SIGKILL'); } catch {}
      finish(signalCode(sig));
    }, 5000).unref();
  });
}
child.on('error', (e) => { console.error(`with-server: ${e.message}`); finish(1); });
child.on('exit', (code, signal) => finish(code ?? (signal ? signalCode(signal) : 0)));
