// tools/with-server.mjs
// Runs one harness script against a Vite server that lives exactly as long as
// the script does. The server is started in this process (dev server, or a
// preview of dist/ with --preview) on a strict port, MG_URL is set for the
// child, and the server is closed on every exit path, so no run leaves a port
// listening.
//
//   node tools/with-server.mjs [--port N] [--preview] -- <script> [args]
//
// Dev mode uses Vite's default dependency cache (node_modules/.vite), shared by
// every port; nothing in this project changes dependencies, so concurrent
// servers only read it. Before the child starts, the entry module and its
// static imports are transformed and the dependency optimiser is left to
// settle, so a cold cache never makes Vite reload the page under the script.
import { createServer, preview } from 'vite';
import { spawn } from 'node:child_process';
import { constants } from 'node:os';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const ENTRY = '/src/main.jsx';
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
const closeServer = () => {
  if (!server) return Promise.resolve();
  if (!closing) closing = Promise.resolve(server.close()).catch(() => {});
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
// can discover more).
const settleOptimizer = async (env) => {
  const opt = env.depsOptimizer;
  if (!opt) return;
  if (opt.scanProcessing) await opt.scanProcessing;
  let quiet = 0;
  for (let i = 0; i < 100 && quiet < 2; i++) {
    const pending = Object.values(opt.metadata.discovered || {}).map((d) => d.processing).filter(Boolean);
    if (pending.length) { quiet = 0; await Promise.all(pending).catch(() => {}); }
    else quiet++;
    await wait(300);
  }
};

let reloads = 0;
let childRunning = false;
try {
  if (usePreview) {
    server = await preview({
      root: ROOT, logLevel: 'warn',
      preview: { port, strictPort: true, host: 'localhost' },
    });
  } else {
    server = await createServer({
      root: ROOT, logLevel: 'warn',
      server: { port, strictPort: true, host: 'localhost' },
    });
    await server.listen();
    const env = server.environments.client;
    // Count every full reload Vite pushes to the browser while the script
    // runs; there should be none.
    const send = env.hot.send.bind(env.hot);
    env.hot.send = (payload, ...more) => {
      if (childRunning && payload && payload.type === 'full-reload') reloads++;
      return send(payload, ...more);
    };
    await server.warmupRequest(ENTRY);
    await env.waitForRequestsIdle();
    await settleOptimizer(env);
  }
  dropViteSignalHandlers();
} catch (e) {
  console.error(`with-server: could not start on port ${port}: ${e.message}`);
  await closeServer();
  process.exit(1);
}

const url = `http://localhost:${port}`;
console.log(`with-server: ${usePreview ? 'preview of dist/' : 'dev server'} at ${url}`);

childRunning = true;
const child = spawn(process.execPath, rest, {
  cwd: ROOT, stdio: 'inherit', env: { ...process.env, MG_URL: url },
});

const finish = async (code) => {
  childRunning = false;
  if (!usePreview) console.log(`with-server: full reloads sent while the script ran: ${reloads}`);
  await closeServer();
  process.exit(code);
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
