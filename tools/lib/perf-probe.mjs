// tools/lib/perf-probe.mjs
// The frame probe shared by every frame-rate tool: a plain script, installed
// before any page script (puppeteer's evaluateOnNewDocument, or a script tag
// ahead of the app), that records every frame and every change of the store's
// state into window.__probe. The phases are cut from what it records by
// tools/lib/perf-phases.mjs.

// The store keys the probe logs: the only keys a state log may hold (the M1
// kit refuses an upload with any other).
export const PROBE_KEYS = ['introStarted', 'introPhase', 'filmStarted', 'overtureActive', 'overtureBeat', 'heroUp', 'overtureDone', 'tmPhase', 'selectedNode', 'sizeMode'];

// Installed with evaluateOnNewDocument, so it wraps the page's first
// requestAnimationFrame and its first WebGL2 context.
export const PROBE = `(() => {
  if (window.__probe) return;
  const KEYS = ${JSON.stringify(PROBE_KEYS)};
  const P = window.__probe = {
    t: [], dt: [], js: [], draws: [], vp: [],   // one entry per frame
    cb: [],                                     // per frame: composer input buffer [w, h], or null
    mn: [],                                     // per frame: window.__scene.story.on (a cinematic story plays)
    sk: [],                                     // per frame: which one, 'minute' or 'edge' (null when none)
    kind: null,                                 // the story started from its home button (data-mg-start) or through window.__minute.seek, cleared when it ends
    levels: [],                                 // [time, level] per change of __scene.load.level
    programs: [],                               // createProgram call times
    rb: [],                                     // [time, samples, w, h] per renderbufferStorageMultisample
    log: [],                                    // [time, key, value] per state change
    vis: [],                                    // [time, 'visible' | 'hidden'], at install and per visibilitychange
    input: [],                                  // [time, type] per pointerdown, keydown, wheel the page receives
    resize: [],                                 // [time, innerWidth, innerHeight] per resize of the window
    lost: [],                                   // time of each webglcontextlost on the probe's canvas
    errors: { count: 0, first: null },          // uncaught errors and unhandled rejections: the count and the first message
    secure: window.isSecureContext,
    maxSamples: null, hooked: false,
  };
  const visNow = () => P.vis.push([performance.now(), document.visibilityState === 'visible' ? 'visible' : 'hidden']);
  visNow();
  document.addEventListener('visibilitychange', visNow);
  // Which cinematic story plays. window.__scene.story.on says that one plays;
  // this says which, without reading the story state each frame. Two ways in:
  //   the home button that started it (data-mg-start="minute"; a click, DOM
  //   or real, reaches this capture listener before the button's own
  //   handler);
  //   window.__minute.seek(t, frames, kind), the hook a tool starts "Fly to
  //   the edge" with (home has no button for it): MinuteStory.jsx installs
  //   window.__minute (again after a remount), and wrapSeek below wraps each
  //   new one's seek so that a seek with kind 'minute' or 'edge' made while
  //   no story plays (a start) names that kind. A seek while a story plays
  //   leaves the kind alone (the same story moved, or another kind refused).
  //   The frame loop looks for a new hook object: one property read a frame.
  document.addEventListener('click', (e) => {
    const b = e.target && e.target.closest ? e.target.closest('[data-mg-start]') : null;
    const k = b ? b.getAttribute('data-mg-start') : null;
    if (k === 'minute' || k === 'edge') P.kind = k;
  }, true);
  let wrappedHook = null;
  const wrapSeek = (h) => {
    wrappedHook = h;
    if (!h || typeof h.seek !== 'function') return;
    const seek = h.seek;
    h.seek = function (t, frames, kind) {
      const k = kind === undefined ? 'minute' : kind;
      const sc = window.__scene;
      if ((k === 'minute' || k === 'edge') && !(sc && sc.story && sc.story.on)) P.kind = k;
      return seek.apply(this, arguments);
    };
  };
  for (const type of ['pointerdown', 'keydown', 'wheel']) {
    window.addEventListener(type, (e) => P.input.push([performance.now(), e.type]), { capture: true, passive: true });
  }
  // Event listeners only: nothing here runs per frame.
  window.addEventListener('resize', () => P.resize.push([performance.now(), window.innerWidth, window.innerHeight]));
  const pageError = (msg) => {
    P.errors.count++;
    if (P.errors.first === null) P.errors.first = String(msg == null ? '' : msg).replace(/[\\x00-\\x1f\\x7f-\\x9f]/g, ' ').slice(0, 300);
  };
  window.addEventListener('error', (e) => pageError(e.message || (e.error && e.error.message) || 'an error with no message'));
  window.addEventListener('unhandledrejection', (e) => pageError('unhandled rejection: ' + (e.reason && e.reason.message ? e.reason.message : String(e.reason))));
  // A frame's viewport is the largest of the one in effect at its start (the
  // last one set; GL state persists and three.js skips repeat calls) and any set in it.
  let draws = 0, vpMax = [0, 0], vpCur = [0, 0];
  const arm = (gl) => {
    P.maxSamples = gl.getParameter(gl.MAX_SAMPLES);
    for (const name of ['clear', 'drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced', 'drawRangeElements']) {
      const orig = gl[name];
      if (typeof orig !== 'function') continue;
      gl[name] = function () { draws++; return orig.apply(this, arguments); };
    }
    const ov = gl.viewport;
    gl.viewport = function (x, y, w, h) { vpCur = [w, h]; if (w * h > vpMax[0] * vpMax[1]) vpMax = [w, h]; return ov.call(this, x, y, w, h); };
    const orb = gl.renderbufferStorageMultisample;
    gl.renderbufferStorageMultisample = function (t, s, f, w, h) { P.rb.push([performance.now(), s, w, h]); return orb.call(this, t, s, f, w, h); };
    const ocp = gl.createProgram;
    gl.createProgram = function () { P.programs.push(performance.now()); return ocp.call(this); };
  };
  const origGet = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (type, ...a) {
    const ctx = origGet.call(this, type, ...a);
    if (ctx && type === 'webgl2' && !P.gl) {
      P.gl = ctx; P.canvas = this; arm(ctx);
      // A lost context leaves the canvas blank while every later frame is fast.
      this.addEventListener('webglcontextlost', () => P.lost.push(performance.now()));
    }
    return ctx;
  };
  // heroUp is derived: a caption carrying heroLine is on screen (the hold).
  const val = (k, v, s) => k === 'selectedNode' ? (v ? v.index : null)
    : k === 'heroUp' ? !!(s.overtureCaption && s.overtureCaption.heroLine != null) : v;
  const hook = () => {
    const st = window._store;
    if (P.hooked || !st || typeof st.subscribe !== 'function') return;
    P.hooked = true;
    const prev = {};
    const read = (s) => {
      const now = performance.now();
      for (const k of KEYS) {
        const v = val(k, s[k], s);
        if (!(k in prev) || prev[k] !== v) { prev[k] = v; P.log.push([now, k, v]); }
      }
    };
    read(st.getState());
    st.subscribe((s) => read(s));
  };
  const raf = window.requestAnimationFrame.bind(window);
  let lastT = 0, frameJs = 0, lastLevel, lastOn = false;
  // Read after the frame has rendered: the composer's buffer that frame drew
  // into, and the load level it ran at.
  const readScene = () => {
    const sc = window.__scene;
    const c = sc && sc.composer;
    const ib = c && c.inputBuffer;
    const lv = sc && sc.load ? sc.load.level : undefined;
    if (lv !== undefined && lv !== lastLevel) { lastLevel = lv; P.levels.push([performance.now(), lv]); }
    return ib ? [ib.width, ib.height] : null;
  };
  window.requestAnimationFrame = (cb) => raf((t) => {
    if (t !== lastT) {
      if (lastT) { P.t.push(lastT); P.dt.push(t - lastT); P.js.push(frameJs); P.draws.push(draws); P.vp.push(vpMax); P.cb.push(readScene());
        const sc = window.__scene; const on = !!(sc && sc.story && sc.story.on); P.mn.push(on); P.sk.push(on ? (P.kind || 'minute') : null);
        // The story ended: its kind goes with it, so a story started any
        // other way (a seek, a store call) reads as the minute, not as the
        // last button pressed. Cleared on the end only: between a press and
        // the story's first frame the kind must stay.
        if (lastOn && !on) P.kind = null;
        lastOn = on; }
      lastT = t; frameJs = 0; draws = 0; vpMax = vpCur;
      if (!P.hooked) hook();
      if (window.__minute !== wrappedHook) wrapSeek(window.__minute);
    }
    const a = performance.now();
    try { cb(t); } finally { frameJs += performance.now() - a; }
  });
})();`;
