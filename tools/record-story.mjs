// tools/record-story.mjs
// Records one self-playing experience at normal speed, as a returning visitor
// (home at once): 2 s of home, the start, the whole run, and 3 s after it
// ends. Writes an H.264 mp4 (yuv420p, 30 fps). `opening` instead records a
// first visit as the visitor sees it: 2 s of the title page (the fly-in
// landed), the click, the dark, the whole opening story, and 3 s of home.
//
//   node tools/with-server.mjs --port 5328 -- tools/record-story.mjs --story <minute|edge|edge2|intro|opening|tour|ID> --out <mp4>
//     [--mobile] [--reduced-motion]
//
//   minute   "Play one minute" on the home band; ends when useMinute.active
//            goes back to false
//   edge     "Fly to the edge" on the home band (the button
//            [data-mg-start="edge"]); ends the same way
//   edge2    "Fly to the edge v2", started through window.__minute (home has
//            no button for it: a seek to 0 with its kind, then resume); ends
//            the same way
//   intro    the opening story (kind 'intro') from home, through
//            useMinute.start('intro'); ends the same way
//   opening  a first visit (no seen key): the title page, a click on it
//            ([data-title-root]), the opening story; ends the same way, the
//            3 s after it being home. Under --reduced-motion there is no
//            title: the story starts by itself (the recording starts at load)
//   tour     the Time Machine's tour, started through the store (the page
//            has no button for it); ends when tmPhase is back to 'idle' and
//            the tour's exit has finished
//   ID       one of the six stories (researched, killers, forgotten, silent,
//            richpoor, mismatch) through window.__story.start(ID); ends when
//            storyActive is null and the story row is back
//
// Runs on the dev server: the end of each cinematic story is read from the page's own
// store module (/src/minuteStore.js), imported through Vite.
//
// The recorder is record-opening.mjs's: Chrome's screencast, each frame saved
// with its capture time, then ffmpeg holds every frame until the next one's
// time and resamples to 30 fps. The frames sit in <out>.frames/ until the
// conversion succeeds. Prints the run's wall time (start to end, page clock),
// the recording's length and frame count (ffprobe) and the largest gap between
// two screencast frames. A gap over 0.5 s fails the run, except under reduced
// motion, where held frames are the design (the gap is printed).
import puppeteer from 'puppeteer-core';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, existsSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const FFMPEG = existsSync('/opt/homebrew/bin/ffmpeg') ? '/opt/homebrew/bin/ffmpeg' : 'ffmpeg';
const FFPROBE = existsSync('/opt/homebrew/bin/ffprobe') ? '/opt/homebrew/bin/ffprobe' : 'ffprobe';
const STORIES = ['researched', 'killers', 'forgotten', 'silent', 'richpoor', 'mismatch'];
const usage = `usage: node tools/record-story.mjs --story <minute|edge|edge2|intro|opening|tour|${STORIES.join('|')}> --out <mp4> [--mobile] [--reduced-motion]`;
const MINUTE_KINDS = ['minute', 'edge', 'edge2', 'intro', 'opening'];
const args = process.argv.slice(2);
const VALUE = new Set(['--out', '--story']);
const FLAG = new Set(['--mobile', '--reduced-motion']);
for (let i = 0; i < args.length; i++) {
  if (VALUE.has(args[i])) { if (args[i + 1] == null) { console.error(`${args[i]} expects a value\n${usage}`); process.exit(2); } i++; }
  else if (!FLAG.has(args[i])) { console.error(`unknown option: ${args[i]}\n${usage}`); process.exit(2); }
}
const get = (f) => { const i = args.indexOf(f); return i >= 0 ? args[i + 1] : null; };
const outArg = get('--out');
const story = get('--story');
if (!outArg || !/\.mp4$/i.test(outArg) || !story) { console.error(usage); process.exit(2); }
if (!MINUTE_KINDS.includes(story) && story !== 'tour' && !STORIES.includes(story)) { console.error(`unknown story: ${story}\n${usage}`); process.exit(2); }
const mobile = args.includes('--mobile');
const reduced = args.includes('--reduced-motion');
const BASE = process.env.MG_URL;
if (!BASE) { console.error('record-story: run it through tools/with-server.mjs (MG_URL is not set)'); process.exit(2); }

const out = resolve(process.cwd(), outArg);
const frameDir = out.replace(/\.mp4$/i, '.frames');
mkdirSync(dirname(out), { recursive: true });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const VIEW = mobile
  ? { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true }
  : { width: 1440, height: 900, deviceScaleFactor: 1 };
const OUT_W = Math.round((VIEW.width * VIEW.deviceScaleFactor) / 2) * 2;
const OUT_H = Math.round((VIEW.height * VIEW.deviceScaleFactor) / 2) * 2;
const SEEN_KEY = (/FILM_SEEN_KEY\s*=\s*'([^']+)'/.exec(readFileSync(new URL('../src/utils/filmSeen.js', import.meta.url), 'utf8')) || [])[1];
if (!SEEN_KEY) { console.error('record-story: FILM_SEEN_KEY not found in src/utils/filmSeen.js'); process.exit(2); }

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
  const opening = story === 'opening';
  if (!opening) await page.evaluateOnNewDocument((k) => { try { localStorage.setItem(k, '1'); } catch (e) { /* blocked */ } }, SEEN_KEY);
  await page.goto(BASE, { waitUntil: 'networkidle2', timeout: 60000 });
  if (opening) {
    // The title up and the fly-in landed (reduced motion: no title, the story
    // may already be playing; the recording starts at once).
    await page.waitForFunction('window._store !== undefined && window._store.getState().sceneReady', { timeout: 60000, polling: 50 });
    if (!reduced) {
      await page.waitForSelector('[data-title-root]', { timeout: 30000 });
      await page.waitForFunction('window._store.getState().introPhase >= 5', { timeout: 60000, polling: 50 });
    }
  } else await page.waitForFunction('window._store !== undefined && window._store.getState().overtureDone', { timeout: 60000, polling: 50 });
  await page.evaluate(async () => {
    await Promise.all([400, 500, 600, 700].map((w) => document.fonts.load(`${w} 16px "IBM Plex Mono"`)));
    await document.fonts.ready;
  });
  // Home settled: nothing but the ambient motion owns the camera and the band is up.
  if (!opening) await page.waitForFunction(`(() => {
    const sc = window.__scene;
    const p = sc.camera.position, t = sc.controls ? sc.controls.target : { x: 0, y: 0, z: 0 };
    const r = Math.hypot(p.x - t.x, p.y - t.y, p.z - t.z);
    const prev = window.__recCamPrev;
    window.__recCamPrev = r;
    return prev != null && sc.cameraOwner === 'ambient' && Math.abs(r - prev) < 0.5;
  })()`, { timeout: 30000, polling: 250 });
  await wait(opening ? 0 : 600);

  // Start and end stamps on the page clock.
  await page.evaluate(async (story) => {
    const ms = await import('/src/minuteStore.js');
    window.__recMinute = ms.useMinute;
    window.__rec = { story, startAt: null, endAt: null, seen: false };
    const tick = () => {
      const r = window.__rec;
      const s = window._store.getState();
      let on;
      if (story === 'opening') on = !!window.__recMinute.getState().active && window.__recMinute.getState().kind === 'intro';
      else if (story === 'minute' || story === 'edge' || story === 'edge2' || story === 'intro') on = !!window.__recMinute.getState().active && window.__recMinute.getState().kind === story;
      else if (story === 'tour') on = s.tmPhase !== 'idle' || !!(window.__scene.tm && (window.__scene.tm.active || window.__scene.tm.exit));
      else on = s.storyActive === story || !s.storyVisible;
      if (on && !r.seen) { r.seen = true; if (r.startAt == null) r.startAt = performance.now(); }
      if (r.seen && !on && r.endAt == null) { r.endAt = performance.now(); return; }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }, story);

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
  if (!(opening && reduced)) await wait(2000);

  // The start, the way a visitor starts it.
  if (opening) {
    if (!reduced) await page.click('[data-title-root]');
  } else if (story === 'edge2') {
    const ok = await page.evaluate(() => window.__minute.seek(0, 1, 'edge2').then((x) => { if (x) window.__minute.resume(); return x; }));
    if (!ok) throw new Error('window.__minute.seek(0, 1, "edge2") returned false');
  } else if (story === 'intro') {
    const ok = await page.evaluate(() => window.__recMinute.getState().start('intro'));
    if (!ok) throw new Error("useMinute.start('intro') returned false");
  } else if (story === 'edge') {
    const ok = await page.evaluate((k) => {
      const b = document.querySelector(`[data-mg-start="${k}"]`);
      if (!b) return false;
      b.click();
      return true;
    }, story);
    if (!ok) throw new Error(`no button [data-mg-start="${story}"] on home`);
  } else if (story === 'tour') {
    await page.evaluate(() => window._store.getState().startTimeMachine(true));
  } else if (story === 'minute') {
    const label = 'Play one minute';
    const ok = await page.evaluate((label) => {
      const b = [...document.querySelectorAll('button')].find((x) => x.textContent.includes(label));
      if (!b) return false;
      b.click();
      return true;
    }, label);
    if (!ok) throw new Error(`no "${label}" button on home`);
  } else {
    await page.waitForFunction('window.__story !== undefined', { timeout: 20000 });
    await page.evaluate((id) => window.__story.start(id), story);
  }
  await page.waitForFunction('window.__rec.startAt != null', { timeout: 10000, polling: 16 });
  await page.waitForFunction('window.__rec.endAt != null', { timeout: 180000, polling: 50 });
  await wait(3000);
  const tStop = Date.now() / 1000;
  stopped = true;
  await cdp.send('Page.stopScreencast');
  const wallRec = (Date.now() - wall0) / 1000;
  if (frames.length < 2) throw new Error(`only ${frames.length} screencast frame(s)`);
  const st = await page.evaluate(() => window.__rec);
  let gap = { s: 0, at: 0 };
  for (let i = 0; i < frames.length; i++) {
    const next = i + 1 < frames.length ? frames[i + 1].ts : tStop;
    if (next - frames[i].ts > gap.s) gap = { s: next - frames[i].ts, at: frames[i].ts - wall0 / 1000 };
  }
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
  console.log(`${story}: start to end ${((st.endAt - st.startAt) / 1000).toFixed(3)} s (page clock)`);
  console.log(`recording: ${Number(probe.format.duration).toFixed(3)} s, ${s0.nb_read_frames} frames, ${s0.width}x${s0.height} ${s0.codec_name} ${s0.pix_fmt} ${s0.r_frame_rate} fps (wall time recorded ${wallRec.toFixed(2)} s; ${frames.length} screencast frames)`);
  console.log(`largest gap between screencast frames: ${gap.s.toFixed(3)} s, ${gap.at.toFixed(2)} s into the recording (max 0.5${reduced ? ', not enforced under reduced motion' : ''})`);
  console.log(`saved ${out}${errors.length ? `; page errors: ${errors.join(' | ')}` : ''}`);
  if (gap.s > 0.5 && !reduced) { console.error('record-story: a gap of more than 0.5 s between screencast frames (frames lost)'); code = 1; }
  if (errors.length) code = 1;
} catch (e) {
  console.error(`record-story: ${e.message}`);
  // No half-written frame folder left behind.
  rmSync(frameDir, { recursive: true, force: true });
  code = 1;
} finally {
  await browser.close();
}
process.exit(code);
