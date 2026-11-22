// tools/with-server.mjs
// Runs one harness script against a Vite server that lives exactly as long as
// the script does. The server is started in this process (dev server, or a
// preview of dist/ with --preview) on a strict port, MG_URL is set for the
// child, and the server is closed on every exit path, so no run leaves a port
// listening.
//
//   node tools/with-server.mjs [--port N] [--preview] -- <script> [args]
//
// Each port gets its own dependency cache (node_modules/.vite-<port>), so two
// servers on different ports never rewrite one cache under each other.
import { createServer, preview } from 'vite';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2);
const sep = argv.indexOf('--');
const own = sep >= 0 ? argv.slice(0, sep) : argv;
const rest = sep >= 0 ? argv.slice(sep + 1) : [];
const portArg = own.indexOf('--port');
const port = portArg >= 0 ? Number(own[portArg + 1]) : 5280;
const usePreview = own.includes('--preview');

if (!rest.length || !Number.isInteger(port) || port <= 0) {
  console.error('usage: node tools/with-server.mjs [--port N] [--preview] -- <script> [args]');
  process.exit(2);
}

const cacheDir = resolve(ROOT, `node_modules/.vite-${port}`);
let server = null;
let closing = null;
const closeServer = () => {
  if (!server) return Promise.resolve();
  if (!closing) closing = Promise.resolve(server.close()).catch(() => {});
  return closing;
};

try {
  if (usePreview) {
    server = await preview({
      root: ROOT, cacheDir, logLevel: 'warn',
      preview: { port, strictPort: true, host: 'localhost' },
    });
  } else {
    server = await createServer({
      root: ROOT, cacheDir, logLevel: 'warn',
      server: { port, strictPort: true, host: 'localhost' },
    });
    await server.listen();
  }
} catch (e) {
  console.error(`with-server: could not start on port ${port}: ${e.message}`);
  await closeServer();
  process.exit(1);
}

const url = `http://localhost:${port}`;
console.log(`with-server: ${usePreview ? 'preview of dist/' : 'dev server'} at ${url}`);

const child = spawn(process.execPath, rest, {
  cwd: ROOT, stdio: 'inherit', env: { ...process.env, MG_URL: url },
});

const finish = async (code) => {
  await closeServer();
  process.exit(code);
};
for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
  process.on(sig, () => {
    try { child.kill(sig); } catch {}
    // The child's exit handler closes the server; this is the fallback when
    // the child ignores the signal.
    setTimeout(() => finish(130), 5000).unref();
  });
}
child.on('error', (e) => { console.error(`with-server: ${e.message}`); finish(1); });
child.on('exit', (code, signal) => finish(code ?? (signal ? 1 : 0)));
