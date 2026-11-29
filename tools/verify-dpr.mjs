// tools/verify-dpr.mjs
// Task 1 of the 2026-09-10 plan. Proves the two fidelity features the
// addendum's camera breathing had silently disabled are back:
//   1. at home rest on a 2x display the drawing buffer is 2160x1350 (DPR 1.5)
//   2. a plain click (no prior drag) racks the depth of field to bokeh > 2.5
//      within 1 s
//   3. the buffer switches DPR at most twice across the whole opening + tour
//   4. a real drag reads cameraOwner 'user' throughout, including the
//      drag.quiet<30 tail right after onEnd, AND releases back to 'ambient'
//      once the tail clears (fix round, 2026-09-10 review: the prior version
//      of this check read cameraOwner immediately after mouse.up() with no
//      wait, so it passed identically whether onEnd fired or not; a broken
//      onEnd leaves drag.active stuck true forever, which only the release
//      check below can catch). This block is timing-sensitive: it samples a
//      real gesture, it retries once before failing, and every failure prints
//      the owner sub-terms rather than naming one suspect.
//   5. after a selection is cleared, the DPR buffer is back at rest within a
//      short, bounded time (fix round: pins that the settle window stays
//      short on this path, not the 2 s flat value the first pass shipped)
//   6. a manual Time Machine session opened AFTER the tour has exited reads
//      cameraOwner 'ambient' at the governed rest DPR, and hands the camera
//      back on close (final fix wave: the ownership line used to key on the
//      store's one-shot exit timestamp, which nothing resets)
//
// Task 3 of the 2026-11-22 plan (one pixel ratio, a load level). The motion
// and rest split is gone: the film, the tour and rest all draw at one ratio.
// So the checks above that pinned the split now pin its absence:
//   1. (was "at rest") on a 2x display the drawing buffer is 2160x1350 on
//      every frame from the first frame of the film to the end of the tour,
//      and in every one of those frames the largest gl.viewport equals the
//      canvas, so the effect chain's render target is the canvas's size (the
//      old split left the target at 2160x1350 under a 1440x900 canvas);
//   3. (was "at most two switches") dprState.switches is 0 across that run;
//   5. (was "back to rest after deselect") the buffer holds 2160x1350 through
//      a deselect's fly home, with no switch;
//   7. Review Focus 2: after page.setViewport with deviceScaleFactor 1 the
//      canvas and the largest viewport are both 1440x900 within 1 s;
//   8. a ?level=2 load on a 2x display: canvas 1440x900 and load.level 2.
//
// Stage fix round (2026-11-22): the viewport reading is a model (it carries
// the last gl.viewport across frames three.js makes no call on). The probe
// now also reads the effect chain's render target directly every frame,
// window.__scene.composer.inputBuffer.width/height, and checks 1 and 8 assert
// that it equals the canvas drawing buffer. The viewport stays as a second
// signal. Where there is no composer (the LOW tier) the reading is -1 x -1
// and is not asserted.
// Stage 3 (the film, 2026-11-23): nothing starts a tour by itself any more. The
// run clicks the title, lets the film play untouched, then starts the tour
// itself (startTimeMachine(true), what the old automatic start called) and
// lets it play and exit, so checks 1 and 3 still span the film and a tour.
// With --fps the "Beat 2" line is measured during the film (a seek to 6.0
// right after the click); after the film a seek returns false, so the old
// placement measured home.
// Stage 5 (2026-11-23, a capped display must not cost quality):
//   9. a page whose requestAnimationFrame runs no more often than every 33 ms
//      (about 29 frames a second, a browser capped at 30), no ?level: after
//      the click the level reaches 2, returns to 0 within 20 s of the click,
//      load.capped is true, the level is still 0 ten seconds later, and the
//      particles, the animated sphere surface, the pixel ratio and the effect
//      chain's buffer are all back at their level 0 values. That return is a
//      third ratio switch on that page; the "at most two" and "0 switches"
//      bounds above are about un-capped runs and keep their values. Three
//      windows plus 2 s after the return the one re-check of the return has
//      run (meanBack printed) and the level is still 0, capped true.
//   The un-capped blocks above also assert load.capped is never true.
// Run through the server wrapper:
//   node tools/with-server.mjs --port 5283 -- tools/verify-dpr.mjs [--headed] [--fps]
import puppeteer from 'puppeteer-core';
import { withFilm } from './lib/opening-film.mjs';

const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
// The film: behind ?opening=film since the opening story became the default.
const URL = withFilm(process.env.MG_URL || 'http://localhost:5280');
const args = process.argv.slice(2);
const headed = args.includes('--headed');
const doFps = args.includes('--fps');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await puppeteer.launch({
  executablePath: CHROME, headless: headed ? false : 'new',
  args: ['--window-size=1440,900', '--use-gl=angle'],
});
// Per-frame probe, the same idea as tools/perf-standin.mjs: wraps the page's
// requestAnimationFrame and its first WebGL2 context, and records for every
// frame the canvas's drawing buffer, the largest gl.viewport any pass set in
// that frame, and the two store fields that bound the film and the tour.
const PROBE = `(() => {
  if (window.__probe) return;
  const P = window.__probe = { f: [], canvas: null, gl: null };
  // GL keeps the viewport between frames, and three.js skips the call when a
  // pass asks for the size already set. So a frame's value is the largest of
  // the viewport in effect at its start (vpCur, the last one set) and every
  // viewport set during it.
  let vpMax = [0, 0], vpCur = [0, 0];
  P.vpCalls = 0;
  const arm = (gl) => {
    const ov = gl.viewport;
    gl.viewport = function (x, y, w, h) {
      P.vpCalls++; vpCur = [w, h];
      if (w * h > vpMax[0] * vpMax[1]) vpMax = [w, h];
      return ov.call(this, x, y, w, h);
    };
  };
  const origGet = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (type, ...a) {
    const ctx = origGet.call(this, type, ...a);
    if (ctx && type === 'webgl2' && !P.gl) { P.gl = ctx; P.canvas = this; arm(ctx); }
    return ctx;
  };
  const raf = window.requestAnimationFrame.bind(window);
  let lastT = 0;
  window.requestAnimationFrame = (cb) => raf((t) => {
    if (t !== lastT) {
      if (lastT && P.canvas) {
        const s = window._store ? window._store.getState() : null;
        // The effect chain's own render target, read directly (-1 when there
        // is no composer, as on the LOW tier).
        const c = window.__scene && window.__scene.composer;
        const ib = c && c.inputBuffer;
        // [time, canvas w, canvas h, viewport w, viewport h, introStarted, tmPhase,
        //  composer input w, composer input h]
        P.f.push([lastT, P.canvas.width, P.canvas.height, vpMax[0], vpMax[1],
          s ? !!s.introStarted : false, s ? s.tmPhase : null,
          ib ? ib.width : -1, ib ? ib.height : -1]);
        if (P.f.length > 20000) P.f.splice(0, 5000);
      }
      lastT = t; vpMax = vpCur;
    }
    cb(t);
  });
})();`;

const page = await browser.newPage();
await page.setViewport({ width: 1440, height: 900, deviceScaleFactor: 2 });
await page.evaluateOnNewDocument(PROBE);
await page.goto(URL, { waitUntil: 'networkidle2' });
await page.waitForFunction('window._store !== undefined', { timeout: 15000 });
// The title covers the frame; the fly-in plays behind it from scene ready.
await page.waitForFunction(() => !!document.querySelector('[data-title-root]'), { timeout: 15000 });
await wait(800);
await page.mouse.click(720, 450); // the title click: starts the film
await wait(1200);
// 5 s frame count, used by --fps.
const measureFps = () => page.evaluate(async () => {
  let frames = 0; const t0 = performance.now();
  await new Promise((res) => { const tick = () => { frames++;
    performance.now() - t0 < 5000 ? requestAnimationFrame(tick) : res(); };
    requestAnimationFrame(tick); });
  return Math.round(frames / 5);
});
let beat2Fps = null;
if (doFps) {
  // Beat 2 (the morph) while the film is still running: a seek after the film
  // is done returns false and would measure home.
  const sought = await page.evaluate(() => window.__overture.seek(6.0));
  await wait(300);
  await page.evaluate(() => window.__overture.resume());
  beat2Fps = sought ? await measureFps() : null;
}
// Let the film play untouched, then start the tour (nothing starts one by
// itself) and let it play and exit: every DPR switch counts.
await page.waitForFunction(() => window._store.getState().overtureDone, { timeout: 60000 });
await wait(1500);
await page.evaluate(() => { const s = window._store.getState(); if (s.tmPhase === 'idle') s.startTimeMachine(true); });
await page.waitForFunction(() => window._store.getState().tmPhase === 'tour', { timeout: 10000 });
await page.waitForFunction(
  () => window._store.getState().tmPhase === 'idle' && window.__scene.cameraOwner === 'ambient',
  { timeout: 90000 }
);
await wait(2500);

const fail = [];

// 1 and 3: one buffer from the first frame of the film to the end of the tour.
{
  const run = await page.evaluate(() => {
    const f = window.__probe.f;
    const first = f.findIndex((r) => r[5]);
    let last = -1;
    for (let i = f.length - 1; i >= 0; i--) if (f[i][6] === 'tour') { last = i; break; }
    const span = first >= 0 && last >= first ? f.slice(first, last + 1) : [];
    const key = (r) => `${r[1]}x${r[2]}`;
    const canvases = {};
    const mismatched = [];
    const composerOff = [];
    const composerSizes = {};
    let noViewport = 0;
    let noComposer = 0;
    for (const r of span) {
      canvases[key(r)] = (canvases[key(r)] || 0) + 1;
      if (r[7] < 0) noComposer++;
      else {
        composerSizes[`${r[7]}x${r[8]}`] = (composerSizes[`${r[7]}x${r[8]}`] || 0) + 1;
        if (r[7] !== r[1] || r[8] !== r[2]) composerOff.push(r);
      }
      if (r[3] === 0 && r[4] === 0) { noViewport++; continue; }
      if (r[3] !== r[1] || r[4] !== r[2]) mismatched.push(r);
    }
    return {
      frames: span.length, seconds: span.length ? (span[span.length - 1][0] - span[0][0]) / 1000 : 0,
      canvases, noViewport, mismatchedCount: mismatched.length,
      mismatchedSample: mismatched.slice(0, 5).map((r) => `canvas ${r[1]}x${r[2]} viewport ${r[3]}x${r[4]}`),
      composerSizes, noComposer, composerOffCount: composerOff.length,
      composerOffSample: composerOff.slice(0, 5).map((r) => `canvas ${r[1]}x${r[2]} composer ${r[7]}x${r[8]}`),
      switches: window.__scene.dprState.switches, load: window.__scene.load,
      vpCalls: window.__probe.vpCalls,
    };
  });
  console.log('film to end of tour:', JSON.stringify(run));
  if (run.frames < 600) fail.push(`only ${run.frames} probe frames between the first film frame and the end of the tour`);
  const sizes = Object.keys(run.canvases);
  if (sizes.length !== 1 || sizes[0] !== '2160x1350') {
    fail.push(`the drawing buffer was not 2160x1350 throughout the film and tour: ${JSON.stringify(run.canvases)}`);
  }
  if (run.mismatchedCount) {
    fail.push(`${run.mismatchedCount} frames drew a largest viewport unlike the canvas (${run.mismatchedSample.join('; ')})`);
  }
  // The probe carries the last viewport forward, so a frame reads 0x0 only
  // before any viewport call. Guard against an unarmed probe passing.
  if (!run.vpCalls) fail.push('no gl.viewport call was seen in the whole run (the probe is not armed)');
  if (run.noViewport > run.frames * 0.05) fail.push(`${run.noViewport} of ${run.frames} frames had no viewport in effect`);
  // The direct reading: the composer's input buffer is the canvas's size on
  // every frame of the run (this desktop run always has a composer).
  if (run.noComposer) fail.push(`${run.noComposer} of ${run.frames} frames had no composer to read`);
  if (run.composerOffCount) {
    fail.push(`${run.composerOffCount} frames had a composer input buffer unlike the canvas (${run.composerOffSample.join('; ')})`);
  }
  if (run.switches !== 0) fail.push(`${run.switches} pixel ratio switches across the film and tour (expected 0; load ${JSON.stringify(run.load)})`);
  if (run.load.capped) fail.push(`load.capped was true on the un-capped film and tour run (load ${JSON.stringify(run.load)})`);
}

const rest = await page.evaluate(() => ({
  buffer: [window.__scene.canvasElement.width, window.__scene.canvasElement.height],
  dpr: window.__scene.dprState.current,
  restDpr: window.__scene.dprState.rest,
  switches: window.__scene.dprState.switches,
  owner: window.__scene.cameraOwner,
  // The load governor's state as mirrored on dprState (src/utils/loadLevel.js).
  // On a machine holding the budget this reads 1.5 with zero strikes; a raised
  // level here is the guard doing its job, and it reads as a failure of the
  // checks above only because they pin this machine holding the budget.
  governor: window.__scene.dprState.governor,
  load: window.__scene.load,
  frame: window.__scene.frame,
}));
console.log('home rest:', JSON.stringify(rest));
if (rest.dpr !== 1.5 || rest.buffer[0] !== 2160) fail.push(`rest DPR ${rest.dpr}, buffer ${rest.buffer}`);
if (rest.load.capped) fail.push(`load.capped was true at home rest on the un-capped run (governor ${JSON.stringify(rest.governor)})`);

// A real drag: the user-ownership path (onStart/onEnd, drag.quiet<30) that
// no plain click reaches, fix round review finding.
//
// Diagnosability round (whole-branch review, 2026-09-11): this block went red
// once in four runs, reading 'tween' 1.15 s after mouse-up, and printed
// "onEnd may not be clearing drag.active", which is precisely the branch that
// reading rules out. The owner is computed in one line of CameraRig.jsx
// (the block at ~:255): 'user' means drag.active or the quiet<30 tail, so a
// stuck 'user' is an onEnd fault, while 'tween' means the drag DID release and
// either gsap.isTweening(camera.position) or one of the cinematic flags owned
// that frame. Those are different findings and now read differently. The block
// also runs twice before it fails, because a one-in-four flake on a
// timing-sensitive gesture is not a camera regression.
const ownerState = () => page.evaluate(() => {
  const s = window._store.getState();
  const r = window.__scene;
  return {
    owner: r.cameraOwner,
    tmPhase: s.tmPhase,
    tmExitLive: !!r.tmExitLive,
    tmActive: !!(r.tm && r.tm.active),
    overtureActive: s.overtureActive,
    introPhase: s.introPhase,
    handoverSpeed: r.handover ? r.handover.speed : null,
    handoverCancelled: r.handover ? r.handover.cancelled : null,
    selected: s.selectedNode ? s.selectedNode.disease.id : null,
    flyTarget: s.flyTarget ? s.flyTarget.position : null,
  };
});

// Every cinematic sub-term the owner line ORs together, named. gsap's own
// tween state is not reachable from the page, so it is reported by
// elimination: 'tween' with no cinematic flag set is a camera tween, which on
// this path means a fly-to, which means the drag landed as a click on a node.
const why = (d) => {
  const cine = [];
  if (d.overtureActive) cine.push('overtureActive');
  if (d.introPhase < 5) cine.push(`introPhase ${d.introPhase}`);
  if (d.tmPhase === 'tour') cine.push('tmPhase tour');
  if (d.tmExitLive) cine.push('Time Machine exit choreography live (sceneRefs.tmExitLive)');
  if (d.handoverSpeed != null && !d.handoverCancelled) cine.push(`handover speed ${d.handoverSpeed}`);
  const head = cine.length
    ? `cinematic: ${cine.join(', ')}`
    : 'no cinematic flag set, so it was a gsap tween on camera.position (a fly-to)';
  return `${head}; selected=${d.selected} flyTarget=${JSON.stringify(d.flyTarget)}`;
};

const RELEASE_MS = 1500; // budget: passing runs release at about 500 ms

async function dragBlock() {
  const problems = [];
  // A previous attempt's click-through would otherwise seed the next one with
  // a live fly-to. No-op on the normal path (nothing is selected here).
  const pre = await ownerState();
  if (pre.selected) {
    await page.evaluate(() => window._store.getState().deselect());
    await wait(1500);
  }
  await page.mouse.move(720, 450);
  await page.mouse.down();
  await page.mouse.move(780, 480, { steps: 8 });
  await wait(50); // let at least one frame pick up drag.active before reading it
  const during = await ownerState();
  await page.mouse.up();
  await wait(100); // comfortably under 30 frames: samples the quiet<30 tail, not the pre-mouseup frame
  const afterEnd = await ownerState();
  console.log(`drag ownership: during=${during.owner} right-after-onEnd=${afterEnd.owner}`);
  if (during.owner !== 'user') {
    problems.push(`cameraOwner during a drag was '${during.owner}', not 'user' (${why(during)})`);
  }
  // What this one pins is the damping tail, not the release: onEnd must reset
  // drag.quiet to 0 rather than skip straight past it.
  if (afterEnd.owner !== 'user') {
    problems.push(
      `cameraOwner right after onEnd was '${afterEnd.owner}', not 'user' `
      + `(onEnd must reset drag.quiet to 0, not skip the damping tail) (${why(afterEnd)})`
    );
  }
  // The assertion that actually exercises onEnd: with onEnd wired, drag.active
  // drops on mouse.up() and quiet counts past 30, so ownership releases to
  // 'ambient'. If onEnd were missing or broken, drag.active would stay true
  // forever and this would read 'user' until the timeout (2026-09-10 review,
  // Important finding). Sampled rather than read once, so a late release reads
  // as late and a stuck one reads as stuck.
  const t = Date.now();
  const timeline = [];
  let settle = afterEnd;
  let firstTween = null;
  while (Date.now() - t < 2500) {
    settle = await ownerState();
    timeline.push(`${Date.now() - t}ms:${settle.owner}`);
    if (!firstTween && settle.owner === 'tween') firstTween = settle;
    if (settle.owner === 'ambient') break;
    await wait(100);
  }
  const releaseMs = Date.now() - t;
  console.log(`drag ownership after settle: ${settle.owner} at ${releaseMs} ms (${timeline.join(' ')})`);
  // A run can pass and still have gone through 'tween' on the way to rest,
  // which is the shape of the intermittent red this block was rewritten for.
  // Print the sub-terms then too, not only on a failure, so the next reader of
  // a slow-but-green run knows what held the camera.
  if (firstTween) console.log(`  tween held the camera before rest: ${why(firstTween)}`);
  if (settle.owner === 'user') {
    problems.push(
      `cameraOwner was still 'user' 2.5 s after mouse-up: drag.active never cleared, `
      + `so onEnd is not firing (timeline ${timeline.join(' ')})`
    );
  } else if (settle.owner !== 'ambient') {
    problems.push(
      `cameraOwner was '${settle.owner}' 2.5 s after mouse-up, not 'ambient': the drag DID `
      + `release and something else owns the camera. ${why(settle)} (timeline ${timeline.join(' ')})`
    );
  } else if (releaseMs > RELEASE_MS) {
    problems.push(
      `cameraOwner took ${releaseMs} ms to release to 'ambient' after the drag (budget ${RELEASE_MS} ms); `
      + `${why(settle)} (timeline ${timeline.join(' ')})`
    );
  }
  return problems;
}

let dragFails = await dragBlock();
if (dragFails.length) {
  console.log('drag block red, retrying once (a drag is timing-sensitive):\n  ' + dragFails.join('\n  '));
  await wait(2000);
  dragFails = await dragBlock();
  if (dragFails.length) fail.push(...dragFails.map((m) => `${m} [red twice]`));
  else console.log('drag block passed on the retry: intermittent, not a regression (say so in the report)');
}

// A plain click on a node, no drag first.
await page.evaluate(() => {
  const s = window._store.getState();
  s.selectDisease(s.diseases.findIndex((d) => d.id === 'sepsis'));
});
let bokeh = 0;
const t0 = Date.now();
while (Date.now() - t0 < 2500) {
  bokeh = await page.evaluate(() => window.__scene.postfx.bokeh);
  if (bokeh > 2.5) break;
  await wait(50);
}
console.log(`bokeh ${bokeh.toFixed(2)} after ${Date.now() - t0} ms`);
if (bokeh <= 2.5) fail.push(`DOF never racked in (bokeh ${bokeh.toFixed(2)})`);

// 5. A deselect flies the camera home. That fly used to drop the buffer to
// the motion ratio and rack it back up afterwards; with one ratio the buffer
// holds 2160x1350 through the whole fly, with no switch.
{
  const before = await page.evaluate(() => ({ n: window.__probe.f.length, switches: window.__scene.dprState.switches }));
  await page.evaluate(() => window._store.getState().deselect());
  await wait(2500);
  const fly = await page.evaluate((n0) => {
    const span = window.__probe.f.slice(n0);
    const sizes = {};
    for (const r of span) sizes[`${r[1]}x${r[2]}`] = (sizes[`${r[1]}x${r[2]}`] || 0) + 1;
    return { frames: span.length, sizes, switches: window.__scene.dprState.switches };
  }, before.n);
  console.log('deselect fly home:', JSON.stringify(fly));
  const k = Object.keys(fly.sizes);
  if (k.length !== 1 || k[0] !== '2160x1350') fail.push(`the buffer left 2160x1350 during the fly home: ${JSON.stringify(fly.sizes)}`);
  if (fly.switches !== before.switches) fail.push(`${fly.switches - before.switches} pixel ratio switches during the fly home`);
}

// 6. A manual Time Machine session, opened after the tour has already exited
// (final fix wave, 2026-09-11). Camera ownership used to key on the store's
// one-shot exit timestamp, which nothing resets, so every manual session that
// followed a tour exit read 'tween' for its whole duration: DPR pinned to 1
// and no depth of field while the viewer scrubbed at rest. The camera is at
// rest in a manual session, so it must read 'ambient' at the governed rest
// DPR, and closing must hand it straight back.
{
  // 1.2 s of continuous 'ambient' before the reading counts as rest. A single
  // not-'tween' sample is not enough on either side of the open: the deselect
  // above hands the camera a 2 s fly home that has not begun on the frame
  // after the call, and reading straight through that gap made this block
  // report a tween the Time Machine never started.
  const restQuiet = async (budgetMs) => {
    const t = Date.now();
    let run = 0;
    while (Date.now() - t < budgetMs) {
      const o = await page.evaluate(() => window.__scene.cameraOwner);
      run = o === 'ambient' ? run + 1 : 0;
      if (run >= 5) return true; // 5 samples, 300 ms apart
      await wait(300);
    }
    return false;
  };
  if (!(await restQuiet(8000))) {
    const d = await ownerState();
    fail.push(`the camera never reached 1.2 s of rest before the manual Time Machine step (${why(d)})`);
  }
  await page.evaluate(() => window._store.getState().startTimeMachine(false)); // what the header button calls once the tour has been seen
  if (!(await restQuiet(8000))) {
    const d = await ownerState();
    fail.push(`a manual Time Machine session never settled to 1.2 s of rest (${why(d)})`);
  }
  const tmRest = await page.evaluate(() => ({
    owner: window.__scene.cameraOwner,
    tmPhase: window._store.getState().tmPhase,
    tmExitLive: window.__scene.tmExitLive,
    dpr: window.__scene.dprState.current,
    restDpr: window.__scene.dprState.rest,
    switches: window.__scene.dprState.switches,
    governor: window.__scene.dprState.governor,
    capped: window.__scene.load.capped,
  }));
  console.log('manual Time Machine at rest:', JSON.stringify(tmRest));
  if (tmRest.capped) fail.push('load.capped was true in the manual Time Machine session on the un-capped run');
  if (tmRest.owner !== 'ambient') {
    fail.push(
      `a manual Time Machine session read cameraOwner '${tmRest.owner}', not 'ambient' `
      + `(tmPhase ${tmRest.tmPhase}, tmExitLive ${tmRest.tmExitLive})`
    );
  }
  if (tmRest.dpr !== 1.5) {
    fail.push(`a manual Time Machine session rendered at DPR ${tmRest.dpr}, not 1.5`);
  }
  // Closing hands the camera straight back: 'ambient' held, not merely touched
  // once, inside the 2 s budget.
  await page.evaluate(() => window._store.getState().stopTimeMachine());
  const tClose = Date.now();
  const closeTimeline = [];
  let held = 0;
  let closeOwner = null;
  while (Date.now() - tClose < 2000) {
    closeOwner = await page.evaluate(() => window.__scene.cameraOwner);
    closeTimeline.push(`${Date.now() - tClose}ms:${closeOwner}`);
    held = closeOwner === 'ambient' ? held + 1 : 0;
    if (held >= 4) break; // 4 samples, 300 ms apart
    await wait(300);
  }
  console.log(`ownership after closing the Time Machine: ${closeTimeline.join(' ')}`);
  if (held < 4) {
    const d = await ownerState();
    fail.push(
      `cameraOwner did not hold 'ambient' within 2 s of closing the Time Machine `
      + `(${why(d)}) (timeline ${closeTimeline.join(' ')})`
    );
  }
}

if (doFps) {
  const measure = async (label) => {
    const fps = await measureFps();
    console.log(`| HIGH | 1440x900 @2x | ${label} | ${fps} |`);
  };
  await page.evaluate(() => window._store.getState().deselect());
  await wait(3000);
  await measure('At rest, DPR 1.5, breathing + autoRotate');
  // Measured during the film, right after the click (see above).
  console.log(`| HIGH | 1440x900 @2x | Beat 2 (the morph, film time 6.0 on), DPR 1.5 | ${beat2Fps == null ? 'n/a (seek refused)' : beat2Fps} |`);
  if (beat2Fps == null) fail.push('--fps: __overture.seek(6.0) right after the title click returned false');
  await page.evaluate(() => window.__tour.seek(0.97));
  await wait(300);
  await page.evaluate(() => window.__tour.resume());
  await measure('Time Machine leg, DPR 1.5');
}

// The newest probe frame: [time, canvas w, canvas h, viewport w, viewport h].
const lastFrame = () => page.evaluate(() => {
  const f = window.__probe.f;
  for (let i = f.length - 1; i >= 0; i--) if (f[i][3] || f[i][4]) return f[i];
  return null;
});

// 7. Review Focus 2: a move to a 1x display. The start ratio is read again on
// the change, so the canvas and the largest viewport both drop to 1440x900.
{
  await page.setViewport({ width: 1440, height: 900, deviceScaleFactor: 1 });
  const t = Date.now();
  let r = null;
  let ok = false;
  while (Date.now() - t < 1000) {
    r = await lastFrame();
    if (r && r[1] === 1440 && r[2] === 900 && r[3] === 1440 && r[4] === 900) { ok = true; break; }
    await wait(50);
  }
  const ms = Date.now() - t;
  const st = await page.evaluate(() => ({ dpr: window.__scene.dprState.current, load: window.__scene.load, pageDpr: devicePixelRatio }));
  console.log(`after deviceScaleFactor 1: ${r ? `canvas ${r[1]}x${r[2]} viewport ${r[3]}x${r[4]}` : 'no frame'} at ${ms} ms ${JSON.stringify(st)}`);
  if (!ok) fail.push(`after deviceScaleFactor 1 the canvas and largest viewport were not both 1440x900 within 1 s (${r ? r.slice(1, 5).join(' ') : 'no frame'})`);
}

// 8. A ?level=2 load on a 2x display: the level is pinned, and 1.5 less two
// quarter steps is 1, so the canvas is 1440x900.
{
  await page.setViewport({ width: 1440, height: 900, deviceScaleFactor: 2 });
  const u = new globalThis.URL(URL);
  u.searchParams.set('level', '2');
  await page.goto(u.href, { waitUntil: 'networkidle2' });
  await page.waitForFunction('window.__scene && window.__scene.load && window.__scene.load.locked', { timeout: 15000 });
  await wait(1500);
  const lv = await page.evaluate(() => {
    const cv = window.__scene.canvasElement || window.__probe.canvas;
    // Every probe frame since the load: the composer reading against the canvas.
    const f = window.__probe.f;
    let withComposer = 0;
    const off = [];
    for (const r of f) {
      if (r[7] < 0) continue;
      withComposer++;
      if (r[7] !== r[1] || r[8] !== r[2]) off.push(`canvas ${r[1]}x${r[2]} composer ${r[7]}x${r[8]}`);
    }
    const ib = window.__scene.composer && window.__scene.composer.inputBuffer;
    return {
      canvas: [cv.width, cv.height], load: window.__scene.load, switches: window.__scene.dprState.switches,
      composer: ib ? [ib.width, ib.height] : null,
      frames: f.length, withComposer, offCount: off.length, offSample: off.slice(0, 5),
    };
  });
  const r = await lastFrame();
  console.log(`?level=2 load: ${JSON.stringify(lv)} viewport ${r ? `${r[3]}x${r[4]}` : 'none'}`);
  if (lv.canvas[0] !== 1440 || lv.canvas[1] !== 900) fail.push(`?level=2 canvas ${lv.canvas.join('x')}, not 1440x900`);
  if (lv.load.level !== 2) fail.push(`?level=2 gave load.level ${lv.load.level}`);
  // The pinned path never samples the governor, so it never reports a cap.
  if (lv.load.capped) fail.push('?level=2 load reported load.capped true');
  if (r && (r[3] !== 1440 || r[4] !== 900)) fail.push(`?level=2 largest viewport ${r[3]}x${r[4]}, not 1440x900`);
  if (!lv.composer) fail.push('?level=2 load has no composer to read');
  else if (lv.composer[0] !== 1440 || lv.composer[1] !== 900) fail.push(`?level=2 composer input buffer ${lv.composer.join('x')}, not 1440x900`);
  if (!lv.withComposer) fail.push('?level=2 load: no probe frame carried a composer reading');
  if (lv.offCount) fail.push(`?level=2 load: ${lv.offCount} of ${lv.withComposer} frames had a composer input buffer unlike the canvas (${lv.offSample.join('; ')})`);
}

// 9. A capped display (stage 5, 2026-11-23). requestAnimationFrame is wrapped
// before any page script so callbacks run no more often than every 33 ms:
// every frame is over the 1000/55 ms budget whatever the site draws. The
// governor steps to 1 and 2, sees the frame did not shorten, and returns to
// level 0 once, with load.capped true. A fresh browser context, so the page
// is a first-time visitor (title, click, film) with no ?level in the address.
{
  const CAP = `(() => {
    const raf = window.requestAnimationFrame.bind(window);
    const caf = window.cancelAnimationFrame.bind(window);
    let queue = new Map();
    let nextId = 1;
    let last = -1e9;
    let pending = 0;
    const pump = (t) => {
      if (t - last < 33) { pending = raf(pump); return; }
      last = t;
      pending = 0;
      const q = queue;
      queue = new Map();
      for (const cb of q.values()) cb(t);
    };
    window.requestAnimationFrame = (cb) => {
      const id = nextId++;
      queue.set(id, cb);
      if (!pending) pending = raf(pump);
      return id;
    };
    window.cancelAnimationFrame = (id) => {
      queue.delete(id);
      if (!queue.size && pending) { caf(pending); pending = 0; }
    };
  })();`;
  const ctx = await browser.createBrowserContext();
  const cp = await ctx.newPage();
  await cp.setViewport({ width: 1440, height: 900, deviceScaleFactor: 2 });
  await cp.evaluateOnNewDocument(CAP);
  await cp.goto(URL, { waitUntil: 'networkidle2' });
  await cp.waitForFunction('window._store !== undefined', { timeout: 15000 });
  await cp.waitForFunction(() => !!document.querySelector('[data-title-root]'), { timeout: 15000 });
  await wait(800);
  const read = () => cp.evaluate(() => {
    const sc = window.__scene;
    const cv = sc.canvasElement;
    const ib = sc.composer && sc.composer.inputBuffer;
    const mat = sc.instancedMesh && sc.instancedMesh.material;
    const ua = mat && mat.uniforms && mat.uniforms.uAnimate ? mat.uniforms.uAnimate.value : null;
    return {
      level: sc.load.level, capped: !!sc.load.capped, locked: sc.load.locked, dpr: sc.load.dpr,
      drawn: sc.particles ? sc.particles.drawn : null, uAnimate: ua,
      canvas: cv ? [cv.width, cv.height] : null, composer: ib ? [ib.width, ib.height] : null,
      fps: sc.frame.fps, switches: sc.dprState.switches, store: window._store.getState().loadLevel,
      meanAt: sc.dprState.governor.meanAt, meanBack: sc.dprState.governor.meanBack,
    };
  });
  const at0 = await read(); // level 0, before the click
  await cp.mouse.click(720, 450); // the title click: starts the film
  const tClick = Date.now();
  const steps = [];
  let prev = at0.level;
  let r = at0;
  let back = null;
  let reached2 = false;
  const seen = {};
  let tStep = tClick; // when the latest step was seen
  while (Date.now() - tClick < 30000) {
    r = await read();
    const sec = (Date.now() - tClick) / 1000;
    if (r.level !== prev) {
      steps.push({ sec: +sec.toFixed(1), from: prev, to: r.level, fps: Math.round(r.fps), capped: r.capped });
      prev = r.level;
      tStep = Date.now();
    }
    // What each level gives up, read once it has settled 600 ms after its
    // step (the buffer switch and the particle count follow the level on the
    // next frames).
    if (r.level !== 0 && !seen[r.level] && steps.length && Date.now() - tStep > 600) seen[r.level] = r;
    if (r.level === 2) reached2 = true;
    if (reached2 && r.level === 0) { back = { sec, r }; break; }
    await wait(100);
  }
  console.log(`capped display, level 0 before the click: ${JSON.stringify(at0)}`);
  console.log(`capped display, level steps (seconds after the click): ${steps.map((x) => `${x.from}->${x.to} at ${x.sec} s (${x.fps} fps${x.capped ? ', capped' : ''})`).join(', ') || 'none'}`);
  for (const lv of [1, 2]) if (seen[lv]) console.log(`capped display, at level ${lv}: ${JSON.stringify(seen[lv])}`);
  // Level 2 gives up the particles, the animated surface and half the ratio:
  // the return has something to bring back.
  if (seen[2] && (seen[2].drawn !== 0 || seen[2].uAnimate !== 0 || seen[2].dpr !== 1)) {
    fail.push(`capped display: level 2 did not give up its quality (${JSON.stringify(seen[2])})`);
  }
  if (!reached2) fail.push(`capped display: the level never reached 2 (steps ${JSON.stringify(steps)}, last ${JSON.stringify(r)})`);
  if (!back) fail.push(`capped display: the level did not return to 0 within 30 s of the click (steps ${JSON.stringify(steps)}, last ${JSON.stringify(r)})`);
  else {
    if (back.sec > 20) fail.push(`capped display: the level returned to 0 only ${back.sec.toFixed(1)} s after the click (bound 20 s)`);
    // The buffer switch and the particle count follow on the next frames.
    await wait(1000);
    const after = await read();
    console.log(`capped display, back at level 0: ${JSON.stringify(after)}`);
    if (!after.capped) fail.push('capped display: load.capped is not true after the return to 0');
    // The re-check: `strikes` (3) more windows of 1 s at level 0, after the
    // 0.5 s settle of the switch. Read 3 windows plus 2 s after the return,
    // when it has run: a capped display stays at 0 with capped true.
    await wait(4000);
    const rechecked = await read();
    console.log(`capped display, after the re-check (${((Date.now() - tClick) / 1000 - back.sec).toFixed(1)} s after the return): level ${rechecked.level}, capped ${rechecked.capped}, meanBack ${rechecked.meanBack == null ? 'null' : rechecked.meanBack.toFixed(2)} ms, meanAt ${JSON.stringify(rechecked.meanAt)}`);
    if (rechecked.level !== 0) fail.push(`capped display: the re-check left level ${rechecked.level}, not 0 (meanBack ${rechecked.meanBack}, meanAt ${JSON.stringify(rechecked.meanAt)})`);
    if (!rechecked.capped) fail.push('capped display: load.capped was not true after the re-check');
    if (rechecked.meanBack == null) fail.push('capped display: the re-check had not run (meanBack null) 3 windows plus 2 s after the return');
    await wait(6000);
    const later = await read();
    console.log(`capped display, ten seconds later: ${JSON.stringify(later)}`);
    if (later.level !== 0) fail.push(`capped display: the level was ${later.level} ten seconds after the return, not 0`);
    if (!later.capped) fail.push('capped display: load.capped was not true ten seconds after the return');
    if (later.store !== 0) fail.push(`capped display: the store's loadLevel is ${later.store}, not 0`);
    if (later.drawn !== at0.drawn) fail.push(`capped display: particles drawn ${later.drawn}, not the ${at0.drawn} drawn at level 0`);
    if (later.uAnimate !== at0.uAnimate) fail.push(`capped display: uAnimate ${later.uAnimate}, not the ${at0.uAnimate} it had at level 0`);
    if (later.dpr !== at0.dpr) fail.push(`capped display: pixel ratio ${later.dpr}, not the ${at0.dpr} of level 0`);
    if (!later.canvas || later.canvas.join('x') !== at0.canvas.join('x')) fail.push(`capped display: canvas ${later.canvas}, not ${at0.canvas}`);
    if (!later.composer || !at0.composer || later.composer.join('x') !== at0.composer.join('x')) fail.push(`capped display: composer input buffer ${later.composer}, not ${at0.composer}`);
    if (later.switches > 3) fail.push(`capped display: ${later.switches} pixel ratio switches (expected at most 3: down, down, back)`);
    if (later.meanBack !== rechecked.meanBack) fail.push(`capped display: meanBack changed after the re-check (${rechecked.meanBack} then ${later.meanBack})`);
  }
  await ctx.close();
}

await browser.close();
if (fail.length) { console.error('FAIL\n  ' + fail.join('\n  ')); process.exit(1); }
console.log('PASS');
