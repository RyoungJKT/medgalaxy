// tools/record-opening.mjs
// Records the opening at normal speed, from the page load to 3 s after
// overtureDone, and writes an H.264 mp4 (yuv420p, 30 fps).
//
//   node tools/with-server.mjs --port 5308 --preview -- tools/record-opening.mjs --out <mp4>
//     [--mobile] [--reduced-motion] [--skip-at SEC] [--title-seconds N] [--returning]
//
// Meant for the built site (--preview); the address comes from MG_URL only.
// A fresh browser profile gets the first-visit opening: the fly-in plays
// behind the title, which waits --title-seconds (default 8, counted from the
// moment the fly-in begins) so the fly-in and the sway are in the recording,
// then the title is clicked. --skip-at SEC asks for a skip once the film
// clock reaches SEC. --reduced-motion emulates prefers-reduced-motion (the
// film starts by itself, no title). --returning puts the film's seen mark in
// local storage before the load (home at once; 3 s are recorded).
//
// Prints the wall time from the click to overtureDone (page clock) and the
// recording's length and frame count (ffprobe).
//
// Capture: Chrome's screencast (the CDP stream page.screencast is built on),
// each frame saved with its capture time, then ffmpeg holds every frame until
// the next one's time and resamples to 30 fps. page.screencast itself is not
// used for the file: it turns each gap between two frames into
// round(fps x gap) copies, which loses or adds a frame at almost every gap
// when Chrome's frames come at 60 Hz with jitter (a 38 s run came out 34.7 s
// long at 30 fps and 88.9 s at 60 fps). The frames sit in <out>.frames/ until
// the conversion succeeds.
import puppeteer from 'puppeteer-core';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, existsSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const FFMPEG = existsSync('/opt/homebrew/bin/ffmpeg') ? '/opt/homebrew/bin/ffmpeg' : 'ffmpeg';
const FFPROBE = existsSync('/opt/homebrew/bin/ffprobe') ? '/opt/homebrew/bin/ffprobe' : 'ffprobe';
const usage = 'usage: node tools/record-opening.mjs --out <mp4> [--mobile] [--reduced-motion] [--skip-at SEC] [--title-seconds N] [--returning]';
const args = process.argv.slice(2);
const VALUE = new Set(['--out', '--skip-at', '--title-seconds']);
const FLAG = new Set(['--mobile', '--reduced-motion', '--returning']);
for (let i = 0; i < args.length; i++) {
  if (VALUE.has(args[i])) { if (args[i + 1] == null) { console.error(`${args[i]} expects a value\n${usage}`); process.exit(2); } i++; }
  else if (!FLAG.has(args[i])) { console.error(`unknown option: ${args[i]}\n${usage}`); process.exit(2); }
}
const get = (f) => { const i = args.indexOf(f); return i >= 0 ? args[i + 1] : null; };
const outArg = get('--out');
if (!outArg || !/\.mp4$/i.test(outArg)) { console.error(usage); process.exit(2); }
const num = (f, d) => { const v = get(f); if (v == null) return d; const n = Number(v); if (!Number.isFinite(n) || n < 0) { console.error(`bad ${f}: ${v}\n${usage}`); process.exit(2); } return n; };
const skipAt = num('--skip-at', null);
const titleSeconds = num('--title-seconds', 8);
const mobile = args.includes('--mobile');
const reduced = args.includes('--reduced-motion');
const returning = args.includes('--returning');
const BASE = process.env.MG_URL;
if (!BASE) { console.error('record-opening: run it through tools/with-server.mjs (MG_URL is not set)'); process.exit(2); }

const out = resolve(process.cwd(), outArg);
const frameDir = out.replace(/\.mp4$/i, '.frames');
mkdirSync(dirname(out), { recursive: true });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
// Pixel ratio 1 on a desktop and 2 on a phone keep the capture light enough
// for real time.
const VIEW = mobile
  ? { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true }
  : { width: 1440, height: 900, deviceScaleFactor: 1 };

// Every frame is scaled to the viewport in device pixels (even sizes): the
// first frames of a load can come at another size.
const OUT_W = Math.round((VIEW.width * VIEW.deviceScaleFactor) / 2) * 2;
const OUT_H = Math.round((VIEW.height * VIEW.deviceScaleFactor) / 2) * 2;

const browser = await puppeteer.launch({
  executablePath: CHROME, headless: 'new',
  args: [`--window-size=${VIEW.width},${VIEW.height}`, '--use-gl=angle'],
});
let code = 0;
try {
  const [page] = await browser.pages();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.setViewport(VIEW);
  if (reduced) await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
  if (returning) {
    const m = /FILM_SEEN_KEY\s*=\s*'([^']+)'/.exec(readFileSync(new URL('../src/utils/filmSeen.js', import.meta.url), 'utf8'));
    if (!m) throw new Error('FILM_SEEN_KEY not found in src/utils/filmSeen.js');
    await page.evaluateOnNewDocument((k) => { try { localStorage.setItem(k, '1'); } catch (e) { /* blocked */ } }, m[1]);
  }
  // Stamps on the page clock: the fly-in's start, the film's end, and the
  // skip (asked for once the film clock reaches --skip-at).
  await page.evaluateOnNewDocument((skipAt) => {
    // The real click: a capture-phase pointerdown stamp, before any app handler.
    window.__recDowns = [];
    window.addEventListener('pointerdown', () => window.__recDowns.push(performance.now()), true);
    let sub = false;
    const tick = () => {
      const st = window._store;
      if (st) {
        const s = st.getState();
        if (!sub) {
          sub = true;
          const stamp = (n) => {
            if (n.introStarted && window.__recIntroAt == null) window.__recIntroAt = performance.now();
            if (n.overtureDone && window.__recDoneAt == null) window.__recDoneAt = performance.now();
          };
          stamp(s); st.subscribe(stamp);
        }
        const o = window.__overture && window.__overture.state();
        if (skipAt != null && window.__recSkipAt == null && s.filmStarted && o && o.kind === 'normal' && o.clock != null && o.clock >= skipAt) {
          window.__recSkipAt = performance.now();
          s.skipOverture();
        }
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }, skipAt);

  rmSync(frameDir, { recursive: true, force: true });
  mkdirSync(frameDir, { recursive: true });
  const cdp = await page.createCDPSession();
  const frames = [];
  let stopped = false;
  cdp.on('Page.screencastFrame', (e) => {
    if (stopped) return;
    const file = `${frameDir}/f${String(frames.length).padStart(6, '0')}.jpg`;
    writeFileSync(file, Buffer.from(e.data, 'base64'));
    frames.push({ file, ts: e.metadata.timestamp });
    cdp.send('Page.screencastFrameAck', { sessionId: e.sessionId }).catch(() => {});
  });
  await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 92, everyNthFrame: 1,
    maxWidth: VIEW.width * VIEW.deviceScaleFactor, maxHeight: VIEW.height * VIEW.deviceScaleFactor });
  const wall0 = Date.now();
  await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForFunction('window._store !== undefined', { timeout: 60000 });
  let clicked = false;
  if (!returning && !reduced) {
    await page.waitForFunction('window.__recIntroAt != null', { timeout: 60000, polling: 16 });
    await page.waitForFunction((ms) => performance.now() - window.__recIntroAt >= ms, { timeout: titleSeconds * 1000 + 30000, polling: 16 }, titleSeconds * 1000);
    await page.waitForSelector('[data-title-root]', { timeout: 10000 });
    await page.click('[data-title-root]');
    clicked = true;
  }
  await page.waitForFunction('window._store.getState().overtureDone', { timeout: 90000, polling: 16 });
  await wait(3000);
  const tStop = Date.now() / 1000;
  stopped = true;
  await cdp.send('Page.stopScreencast');
  const wallRec = (Date.now() - wall0) / 1000;
  if (frames.length < 2) throw new Error(`only ${frames.length} screencast frame(s)`);
  const st = await page.evaluate(() => ({ fsa: window._store.getState().filmStartedAt, done: window.__recDoneAt, skip: window.__recSkipAt ?? null, down: window.__recDowns[0] ?? null }));
  // The largest gap between two screencast frames (and from the last frame to
  // the stop): Chrome only sends a frame when the page changes, and the film
  // never stands still for long, so a long gap means lost frames.
  let gap = { s: 0, at: 0 };
  for (let i = 0; i < frames.length; i++) {
    const next = i + 1 < frames.length ? frames[i + 1].ts : tStop;
    if (next - frames[i].ts > gap.s) gap = { s: next - frames[i].ts, at: frames[i].ts - wall0 / 1000 };
  }

  // Each frame lasts until the next one's capture time; the last one until
  // the capture stopped.
  const lines = ['ffconcat version 1.0'];
  frames.forEach((fr, i) => {
    const next = i + 1 < frames.length ? frames[i + 1].ts : tStop;
    lines.push(`file '${fr.file.replace(/'/g, "'\\''")}'`, `duration ${Math.max(0.001, next - fr.ts).toFixed(6)}`);
  });
  lines.push(`file '${frames[frames.length - 1].file.replace(/'/g, "'\\''")}'`);
  const list = `${frameDir}/list.ffconcat`;
  writeFileSync(list, lines.join('\n') + '\n');
  execFileSync(FFMPEG, ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', list,
    '-vf', `fps=30,scale=${OUT_W}:${OUT_H}:in_range=pc:out_range=tv,format=yuv420p`, '-r', '30',
    '-c:v', 'libx264', '-preset', 'slow', '-crf', '18', '-pix_fmt', 'yuv420p', '-color_range', 'tv', '-movflags', '+faststart', out]);
  rmSync(frameDir, { recursive: true, force: true });
  const probe = JSON.parse(execFileSync(FFPROBE, ['-v', 'error', '-count_frames', '-select_streams', 'v:0',
    '-show_entries', 'stream=codec_name,pix_fmt,width,height,r_frame_rate,nb_read_frames:format=duration', '-of', 'json', out]).toString());
  const s0 = probe.streams[0];
  if (clicked) {
    console.log(`film: real click (pointerdown) to overtureDone ${((st.done - st.down) / 1000).toFixed(3)} s (page clock); real click to filmStartedAt ${(st.fsa - st.down).toFixed(1)} ms`);
  } else if (reduced) {
    console.log(`film: filmStartedAt to overtureDone ${((st.done - st.fsa) / 1000).toFixed(3)} s (page clock; reduced motion starts the film by itself, no click)`);
  } else {
    console.log('film: not played (returning visitor)');
  }
  if (st.skip != null) console.log(`skip asked ${((st.skip - st.fsa) / 1000).toFixed(3)} s after the click; overtureDone ${((st.done - st.skip) / 1000).toFixed(3)} s after the skip`);
  console.log(`recording: ${Number(probe.format.duration).toFixed(3)} s, ${s0.nb_read_frames} frames, ${s0.width}x${s0.height} ${s0.codec_name} ${s0.pix_fmt} ${s0.r_frame_rate} fps (wall time recorded ${wallRec.toFixed(2)} s; ${frames.length} screencast frames, first ${(frames[0].ts - wall0 / 1000).toFixed(2)} s after the load began)`);
  console.log(`largest gap between screencast frames: ${gap.s.toFixed(3)} s, ${gap.at.toFixed(2)} s after the load began (max 0.5)`);
  console.log(`saved ${out}${errors.length ? `; page errors: ${errors.join(' | ')}` : ''}`);
  if (gap.s > 0.5) { console.error('record-opening: a gap of more than 0.5 s between screencast frames (frames lost)'); code = 1; }
} catch (e) {
  console.error(`record-opening: ${e.message}`);
  code = 1;
} finally {
  await browser.close();
}
process.exit(code);
