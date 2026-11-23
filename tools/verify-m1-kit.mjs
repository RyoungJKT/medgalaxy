// tools/verify-m1-kit.mjs
// Checks the M1 run kit (tools/m1-kit.mjs) end to end on this Mac. It starts
// the kit itself as a child process, always bound to 127.0.0.1, and stops it
// on every exit path.
//
//   node tools/verify-m1-kit.mjs [--only server,upload,https,run,input]
//
// server  --http --port 5332: GET / holds the probe before the first module
//         script, /__m1/overlay.mjs is 200, /../package.json is 404, PUT is 405.
// upload  POST /__m1/result of "not json" is 400, of 26 MB is 413, neither
//         writes a file, and the server still answers.
// https   without --http on port 5333: GET / over https is 200 and the
//         certificate names every address of lanAddresses.
// run     headed Chrome opens ?fps=1&film=1&m1auto=1 and waits (7 min at
//         most) for the panel to say done: one new result file, every phase
//         of MUST has frames in the page's result and in the file, the two
//         agree on every fps to 0.1, no hidden time, no input, one panel line
//         per phase. Stills: docs/verify/recut/m1-kit-running.png, m1-kit-done.png.
// input   a short run (m1steps=film) with a key pressed 8 s after the click:
//         the state ends invalid, the reason names the keyboard, the saved
//         file has invalid set.
// The result files the check saved are deleted at the end.
import puppeteer from 'puppeteer-core';
import { spawn } from 'node:child_process';
import http from 'node:http';
import https from 'node:https';
import os from 'node:os';
import { existsSync, readdirSync, readFileSync, rmSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { PROBE } from './lib/perf-probe.mjs';
import { MUST, lanAddresses } from './m1/kit-lib.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = resolve(ROOT, 'docs/verify/recut/m1');
const STILLS = resolve(ROOT, 'docs/verify/recut');
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const HTTP_PORT = 5332, HTTPS_PORT = 5333;
const args = process.argv.slice(2);
const onlyArg = args.includes('--only') ? args[args.indexOf('--only') + 1].split(',') : null;
const want = (name) => !onlyArg || onlyArg.includes(name);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const results = [];
const check = (name, ok, detail) => { results.push({ name, ok }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `: ${detail}` : ''}`); };

const kids = new Set();
function startKit(extra) {
  return new Promise((res, rej) => {
    const kid = spawn(process.execPath, [resolve(ROOT, 'tools/m1-kit.mjs'), ...extra], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] });
    kids.add(kid);
    let out = '';
    const to = setTimeout(() => rej(new Error(`kit did not start: ${out}`)), 30000);
    kid.stdout.on('data', (d) => { out += d; if (/m1-kit: serving/.test(out)) { clearTimeout(to); res(kid); } });
    kid.stderr.on('data', (d) => { out += d; process.stderr.write(`[kit] ${d}`); });
    kid.on('exit', (code) => { kids.delete(kid); clearTimeout(to); rej(new Error(`kit exited ${code}: ${out}`)); });
    kid.log = () => out;
  });
}
function stopKit(kid) {
  if (!kid || kid.exitCode !== null) return Promise.resolve();
  return new Promise((res) => {
    kid.once('exit', res);
    kid.kill('SIGTERM');
    setTimeout(() => { if (kid.exitCode === null) kid.kill('SIGKILL'); }, 3000).unref();
  });
}
const killAll = () => { for (const k of kids) { try { k.kill('SIGKILL'); } catch { /* gone */ } } };
process.on('exit', killAll);
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => { killAll(); process.exit(130); });

// A raw request: the path is sent as written (no normalisation).
function request({ method = 'GET', path: p = '/', body, port = HTTP_PORT, secure = false, headers = {} }) {
  return new Promise((res, rej) => {
    const lib = secure ? https : http;
    const req = lib.request({ host: '127.0.0.1', port, method, path: p, headers, rejectUnauthorized: false }, (r) => {
      const chunks = [];
      const cert = secure ? r.socket.getPeerCertificate() : null;
      r.on('data', (c) => chunks.push(c));
      r.on('end', () => res({ status: r.statusCode, headers: r.headers, body: Buffer.concat(chunks).toString('utf8'), cert }));
    });
    req.on('error', rej);
    if (body !== undefined) req.write(body);
    req.end();
  });
}
const files = () => (existsSync(OUT) ? readdirSync(OUT).filter((n) => n.endsWith('.json')) : []);

const before = new Set(files());
let kit = null, browser = null;
try {
  if (want('server') || want('upload') || want('run') || want('input')) {
    kit = await startKit(['--http', '--port', String(HTTP_PORT), '--host', '127.0.0.1']);
  }

  if (want('server')) {
    const root = await request({ path: '/' });
    const probeAt = root.body.indexOf(PROBE);
    const firstModule = root.body.indexOf('type="module"');
    check('server: GET / is 200 with no-store', root.status === 200 && root.headers['cache-control'] === 'no-store', `${root.status} ${root.headers['cache-control']}`);
    check('server: the probe comes before the first module script', probeAt > 0 && firstModule > probeAt, `probe at ${probeAt}, first module at ${firstModule}`);
    const firstScript = root.body.indexOf('<script');
    check('server: the probe is the first script', root.body.slice(firstScript, probeAt).indexOf('</script>') < 0);
    check('server: the overlay module follows the probe', root.body.indexOf('src="/__m1/overlay.mjs"') === firstModule - 8 || root.body.indexOf('<script type="module" src="/__m1/overlay.mjs">') === firstModule - 8);
    const ov = await request({ path: '/__m1/overlay.mjs' });
    check('server: GET /__m1/overlay.mjs is 200', ov.status === 200 && /javascript/.test(ov.headers['content-type']), `${ov.status} ${ov.headers['content-type']}`);
    const ph = await request({ path: '/__m1/perf-phases.mjs' });
    check('server: GET /__m1/perf-phases.mjs is 200', ph.status === 200 && ph.body.includes('export function cutPhases'), String(ph.status));
    const up = await request({ path: '/../package.json' });
    check('server: GET /../package.json is 404', up.status === 404, String(up.status));
    const enc = await request({ path: '/%2e%2e/package.json' });
    check('server: GET /%2e%2e/package.json is 404', enc.status === 404, String(enc.status));
    const asset = readdirSync(resolve(ROOT, 'dist/assets')).find((n) => n.endsWith('.js'));
    const a = await request({ path: `/assets/${asset}` });
    check('server: a built asset is served with its type', a.status === 200 && /javascript/.test(a.headers['content-type']), `${asset} ${a.status} ${a.headers['content-type']}`);
    const put = await request({ method: 'PUT', path: '/', body: 'x' });
    check('server: PUT is 405', put.status === 405, String(put.status));
  }

  if (want('upload')) {
    const n0 = files().length;
    const bad = await request({ method: 'POST', path: '/__m1/result', body: 'not json', headers: { 'Content-Type': 'application/json' } });
    check('upload: "not json" is 400', bad.status === 400 && JSON.parse(bad.body).ok === false, `${bad.status} ${bad.body}`);
    const big = Buffer.alloc(26 * 1024 * 1024, 0x20);
    const huge = await request({ method: 'POST', path: '/__m1/result', body: big, headers: { 'Content-Type': 'application/json', 'Content-Length': big.length } });
    check('upload: a 26 MB body is 413', huge.status === 413 && JSON.parse(huge.body).ok === false, `${huge.status} ${huge.body}`);
    const shape = await request({ method: 'POST', path: '/__m1/result', body: JSON.stringify({ frames: { t: [1], dt: [] }, log: [], tClick: 0 }) });
    check('upload: a body of the wrong shape is 400', shape.status === 400, `${shape.status} ${shape.body}`);
    check('upload: nothing was written', files().length === n0, `${files().length - n0} new files`);
    const still = await request({ path: '/' });
    check('upload: the server still answers', still.status === 200, String(still.status));
  }

  if (want('https')) {
    const sk = await startKit(['--port', String(HTTPS_PORT), '--host', '127.0.0.1']);
    try {
      const r = await request({ path: '/', port: HTTPS_PORT, secure: true });
      check('https: GET / over https is 200', r.status === 200 && r.body.includes('data-m1-probe'), String(r.status));
      const san = (r.cert && r.cert.subjectaltname) || '';
      const names = san.split(',').map((s) => s.trim());
      const lan = lanAddresses(os.networkInterfaces());
      const missing = ['DNS:localhost', 'IP Address:127.0.0.1', ...lan.map((x) => `IP Address:${x}`)].filter((x) => !names.includes(x));
      check('https: the certificate names every local address', missing.length === 0 && names.some((x) => /^DNS:.+\.local$/.test(x)), `${san}${missing.length ? `; missing ${missing.join(', ')}` : ''}`);
      check('https: the certificate names the kit', r.cert && r.cert.subject && r.cert.subject.CN === 'MedGalaxy M1 kit (local test)', r.cert && r.cert.subject && r.cert.subject.CN);
    } finally { await stopKit(sk); }
  }

  if (want('run') || want('input')) {
    mkdirSync(STILLS, { recursive: true });
    browser = await puppeteer.launch({
      executablePath: CHROME,
      headless: false,
      defaultViewport: null,
      args: [
        '--window-size=1440,990',
        '--disable-backgrounding-occluded-windows',
        '--disable-renderer-backgrounding',
        '--disable-background-timer-throttling',
        '--disable-features=CalculateNativeWinOcclusion',
        '--use-gl=angle',
      ],
    });
    const VIEW = { width: 1440, height: 900, deviceScaleFactor: 2 };
    const stateOf = (page) => page.evaluate(() => { const p = document.querySelector('[data-m1-panel]'); return p ? p.getAttribute('data-m1-state') : null; });

    if (want('run')) {
      const n0 = new Set(files());
      const [page] = await browser.pages();
      const errors = [];
      page.on('pageerror', (e) => errors.push(e.message));
      await page.setViewport(VIEW);
      await page.goto(`http://127.0.0.1:${HTTP_PORT}/?fps=1&film=1&m1auto=1`, { waitUntil: 'load', timeout: 60000 });
      await page.waitForFunction('document.querySelector("[data-m1-panel]") && document.querySelector("[data-m1-panel]").getAttribute("data-m1-state") === "running"', { timeout: 120000, polling: 500 });
      // A still in home's 15 s (after the film), when the panel and the home band are both up.
      await page.waitForFunction('document.querySelector("[data-m1-panel]").textContent.indexOf("Measuring: home") >= 0', { timeout: 120000, polling: 500 });
      await wait(6000);
      await page.screenshot({ path: resolve(STILLS, 'm1-kit-running.png') });
      await page.waitForFunction('["done","invalid","error"].indexOf(document.querySelector("[data-m1-panel]").getAttribute("data-m1-state")) >= 0', { timeout: 7 * 60000, polling: 1000 });
      const st = await stateOf(page);
      check('run: the panel says done', st === 'done', `${st}${st === 'error' ? `: ${await page.evaluate(() => document.querySelector('[data-m1-panel]').textContent)}` : ''}`);
      await page.screenshot({ path: resolve(STILLS, 'm1-kit-done.png') });
      const pageRes = await page.evaluate(() => window.__m1.result());
      const panelText = await page.evaluate(() => document.querySelector('[data-m1-panel]').textContent);
      const fresh = files().filter((n) => !n0.has(n));
      check('run: exactly one new result file', fresh.length === 1, fresh.join(', ') || 'none');
      const saved = fresh.length ? JSON.parse(readFileSync(resolve(OUT, fresh[0]), 'utf8')) : { rows: [] };
      const empty = MUST.filter((p) => !(pageRes.rows.find((r) => r.phase === p) || {}).frames || !(saved.rows.find((r) => r.phase === p) || {}).frames);
      check('run: every phase of MUST has frames, in the page and in the file', empty.length === 0, empty.length ? `no frames: ${empty.join(', ')}` : MUST.join(' '));
      const differ = MUST.filter((p) => {
        const a = pageRes.rows.find((r) => r.phase === p), b = saved.rows.find((r) => r.phase === p);
        return !a || !b || !(Math.abs(a.fps - b.fps) <= 0.1);
      });
      check('run: page and file agree on every fps to 0.1', differ.length === 0, differ.join(', '));
      check('run: no hidden time and no input', saved.flags && saved.flags.hiddenMs === 0 && saved.flags.inputs === 0, JSON.stringify(saved.flags));
      const lines = panelText.split('\n');
      const perPhase = MUST.filter((p) => lines.filter((l) => l.startsWith(`${p} `)).length === 1);
      check('run: the panel shows one line per phase', perPhase.length === MUST.length, `${perPhase.length} of ${MUST.length}`);
      check('run: the saved file holds the machine, steps and load', !!(saved.machine && saved.steps && 'load' in saved && saved.kit === 1 && saved.browser === 'chrome'), `browser ${saved.browser}, tier ${saved.machine && saved.machine.tier}, gpu ${saved.machine && saved.machine.gpu}`);
      check('run: no page errors', errors.length === 0, errors.slice(0, 3).join(' | '));
      console.log(`\n-- panel at the end --\n${panelText}\n`);
      console.log(`-- the kit printed --\n${kit.log().split('== result from').slice(-1)[0]}`);
    }

    if (want('input')) {
      const n0 = new Set(files());
      const page = await browser.newPage();
      for (const p of await browser.pages()) if (p !== page) await p.close();
      await page.setViewport(VIEW);
      await page.goto(`http://127.0.0.1:${HTTP_PORT}/?fps=1&film=1&m1auto=1&m1steps=film`, { waitUntil: 'load', timeout: 60000 });
      await page.waitForFunction('window.__m1 && window.__m1.state() === "running"', { timeout: 120000, polling: 100 });
      await wait(8000);
      await page.keyboard.press('Shift');
      await page.waitForFunction('["done","invalid","error"].indexOf(document.querySelector("[data-m1-panel]").getAttribute("data-m1-state")) >= 0', { timeout: 120000, polling: 500 });
      const st = await stateOf(page);
      const res = await page.evaluate(() => window.__m1.result());
      check('input: the state ends invalid', st === 'invalid', st);
      check('input: the reason names the keyboard', !!(res && res.invalid && res.invalid.includes('keyboard')), res && res.invalid);
      const fresh = files().filter((n) => !n0.has(n));
      const saved = fresh.length === 1 ? JSON.parse(readFileSync(resolve(OUT, fresh[0]), 'utf8')) : null;
      check('input: the saved file has invalid set', !!(saved && saved.invalid && saved.invalid.includes('keyboard')), fresh.join(', ') || 'no file');
    }
  }
} catch (e) {
  check('the check ran to the end', false, e.stack || e.message);
} finally {
  if (browser) await browser.close().catch(() => {});
  await stopKit(kit);
  for (const n of files()) if (!before.has(n)) rmSync(resolve(OUT, n));
}

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length} of ${results.length} checks passed`);
process.exit(failed.length ? 1 : 0);
