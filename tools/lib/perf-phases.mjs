// tools/lib/perf-phases.mjs
// The phase cutter shared by every frame-rate tool: replays the probe's state
// log (tools/lib/perf-probe.mjs) into phases and reports each phase's frames.
// No imports and no side effects, so a browser can load it as a module and
// Node tools and tests can import it alike.

export const BASE_PHASES = ['assembly', 'title', 'beat1', 'beat2', 'hold', 'beat3', 'tour', 'rest'];

// The state snapshot to a phase name, or null (a tour exit, settling).
export function classify(s) {
  if (s.tmPhase === 'tour') return 'tour';
  if (s.introStarted && s.introPhase < 5) return 'assembly';
  if (s.introPhase >= 5 && !s.filmStarted && !s.overtureDone) return 'title';
  if (s.overtureActive && s.overtureBeat === 2 && s.heroUp) return 'hold';
  if (s.overtureActive && s.overtureBeat >= 1 && s.overtureBeat <= 3) return `beat${s.overtureBeat}`;
  if (s.overtureDone && s.tmPhase === 'idle') {
    if (s.selectedNode != null) return 'selected';
    return s.sizeMode === 'mortality' ? 'deaths' : 'rest';
  }
  return null;
}

const pct = (a, p) => { if (!a.length) return NaN; const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.ceil(p * s.length) - 1)]; };
const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : NaN);

// The cinematic stories the probe marks per frame: frames.mn is true while
// one plays (window.__scene.story.on) and frames.sk says which, 'minute' or
// 'edge'. A frame with mn true and no kind (an older probe, before the edge
// existed) is the minute's. A kind written into mn itself is read too.
export const STORY_PHASES = ['minute', 'edge'];
const storyOf = (on, kind) => {
  if (STORY_PHASES.includes(on)) return on;
  if (on !== true) return null;
  return STORY_PHASES.includes(kind) ? kind : 'minute';
};

// Replays the state log into segments [t0, t1, phase]. Rest (and selected,
// deaths) begin 2 s after the last logged change. Returns the segments and a
// per-frame phase function: the cinematic story the probe saw playing (its
// kind), else the phase in force at the frame's start time.
// The log is in time order (the probe writes it so and the M1 kit refuses one
// that is not), so the segments are in time order and do not overlap: the
// phase at a time is a binary search over them, and a whole cut is
// O(frames x log(segments)).
function cut(raw) {
  const segs = [];
  const s = {};
  const log = raw.log || [];
  let i = 0;
  while (i < log.length) {
    const t = log[i][0];
    while (i < log.length && log[i][0] === t) { s[log[i][1]] = log[i][2]; i++; }
    const t1 = i < log.length ? log[i][0] : raw.end;
    const ph = classify(s);
    const t0 = ph === 'rest' || ph === 'selected' || ph === 'deaths' ? t + 2000 : t;
    if (ph && t1 > t0) segs.push([t0, t1, ph]);
  }
  const phaseAt = (t) => {
    let lo = 0, hi = segs.length - 1;
    while (lo <= hi) {
      const m = (lo + hi) >> 1;
      const g = segs[m];
      if (t < g[0]) hi = m - 1;
      else if (t >= g[1]) lo = m + 1;
      else return g[2];
    }
    return null;
  };
  const storyAt = (k) => (raw.frames.mn ? storyOf(raw.frames.mn[k], raw.frames.sk ? raw.frames.sk[k] : null) : null);
  const framePhase = (k) => storyAt(k) || phaseAt(raw.frames.t[k]);
  return { segs, phaseAt, storyAt, framePhase };
}

export function cutPhases(raw, { phases = BASE_PHASES } = {}) {
  const { segs, phaseAt, storyAt } = cut(raw);
  const F = raw.frames;
  const n = F.t.length;
  // Each frame's phase, worked out once: the story it belongs to, else the
  // phase in force at its start. under[] is the phase in force for a story
  // frame (the time the story took out of that phase), null otherwise.
  const ph = new Array(n), under = new Array(n);
  for (let i = 0; i < n; i++) {
    const st = storyAt(i), at = phaseAt(F.t[i]);
    ph[i] = st || at;
    under[i] = st ? at : null;
  }
  const rows = phases.map((name) => {
    const idx = [];
    for (let i = 0; i < n; i++) if (ph[i] === name) idx.push(i);
    const dt = idx.map((i) => F.dt[i]);
    let span;
    if (STORY_PHASES.includes(name)) span = idx.reduce((sum, i) => sum + F.dt[i], 0);
    else {
      span = segs.filter((g) => g[2] === name).reduce((sum, [a, b]) => sum + (b - a), 0);
      // time the cinematic stories took out of this phase's segments
      for (let i = 0; i < n; i++) if (under[i] === name) span -= F.dt[i];
    }
    let vp = [0, 0];
    for (const i of idx) if (F.vp[i][0] * F.vp[i][1] > vp[0] * vp[1]) vp = F.vp[i];
    // The composer's input buffer, read directly: the largest in the phase, and
    // whether it ever differed (null where no frame had a composer).
    let cbuf = null;
    const cbSizes = new Set();
    for (const i of idx) {
      const c = F.cb[i];
      if (!c) continue;
      cbSizes.add(`${c[0]}x${c[1]}`);
      if (!cbuf || c[0] * c[1] > cbuf[0] * cbuf[1]) cbuf = c;
    }
    return {
      phase: name,
      frames: idx.length,
      seconds: span / 1000,
      fps: dt.length ? 1000 / mean(dt) : NaN,
      medMs: pct(dt, 0.5),
      p95Ms: pct(dt, 0.95),
      worstMs: dt.length ? dt.reduce((m, d) => (d > m ? d : m), -Infinity) : NaN,
      over25: dt.filter((d) => d > 25).length,
      jsMs: mean(idx.map((i) => F.js[i])),
      draws: pct(idx.map((i) => F.draws[i]), 0.5),
      programs: (raw.programs || []).filter((t) => phaseAt(t) === name).length,
      viewport: vp,
      composer: cbuf,
      composerSizes: [...cbSizes],
    };
  });
  let unclassified = 0;
  for (let i = 0; i < n; i++) if (F.t[i] >= raw.tClick && !ph[i]) unclassified++;
  // Every logged level, the first being the starting level; a step is any later entry.
  const levelSteps = (raw.levels || []).map(([t, level]) => ({ sinceClickSec: Math.round((t - raw.tClick) / 10) / 100, level }));
  return { rows, segs, unclassified, levelSteps };
}

// Every phase in `must` needs frames; every phase checked needs fps >= floor.
// The phases checked are `must` when given, else every row with frames.
export function verdict(rows, { floor = 55, must } = {}) {
  const has = (name) => rows.some((r) => r.phase === name && r.frames > 0);
  const missing = (must || []).filter((name) => !has(name));
  const checked = rows.filter((r) => r.frames > 0 && (!must || must.includes(r.phase)));
  const failed = checked.filter((r) => !(r.fps >= floor)).map((r) => ({ phase: r.phase, fps: r.fps }));
  return { pass: !failed.length && !missing.length, failed, missing };
}

// What could make a run's numbers wrong: time hidden from the first frame
// (the fly-in and the title are measured before the click), inputs after the
// click, resizes (those after the panel said Ready, or after the click where
// there is no ready time, apart), a lost graphics context, page errors and a
// display refresh below the floor.
export function runFlags(raw, rows) {
  const vis = raw.vis || [];
  const input = raw.input || [];
  const F0 = raw.frames;
  const a = F0.t.length ? F0.t[0] : raw.tClick, z = raw.end;
  let hiddenMs = 0;
  for (let i = 0; i < vis.length; i++) {
    if (vis[i][1] !== 'hidden') continue;
    const t0 = Math.max(vis[i][0], a);
    const t1 = Math.min(i + 1 < vis.length ? vis[i + 1][0] : z, z);
    if (t1 > t0) hiddenMs += t1 - t0;
  }
  const inputs = input.filter(([t]) => t > raw.tClick + 500).length;
  const ready = raw.steps && typeof raw.steps.ready === 'number' && Number.isFinite(raw.steps.ready) ? raw.steps.ready : raw.tClick;
  const resize = raw.resize || [];
  const resizesAfterReady = resize.filter(([t]) => t > ready).length;
  const lost = (raw.lost || []).length;
  const er = raw.errors && typeof raw.errors === 'object' ? raw.errors : null;
  const pageErrors = er && Number.isFinite(er.count) ? er.count : 0;
  const firstError = pageErrors && er.first != null ? String(er.first) : null;
  const F = raw.frames;
  // The title's frame times, cut by the same rule as its row (all frames when
  // the title phase is empty).
  let dts = F.dt;
  const titleRow = (rows || []).find((r) => r.phase === 'title');
  if (!titleRow || titleRow.frames > 0) {
    const { framePhase } = cut(raw);
    const titleDts = [];
    for (let i = 0; i < F.t.length; i++) if (framePhase(i) === 'title') titleDts.push(F.dt[i]);
    if (titleDts.length) dts = titleDts;
  }
  // refreshHz: 1000 over the median of the frame times within 1.2 times their 5th percentile.
  // The fastest frames cluster around one refresh interval, jittering both ways; missed frames fall outside.
  // Frames that alternate between two values more than 20 percent apart read as the faster value.
  const p5 = pct(dts, 0.05);
  const cluster = Number.isFinite(p5) ? dts.filter((d) => d <= 1.2 * p5) : [];
  const interval = pct(cluster, 0.5);
  const refreshHz = Number.isFinite(interval) && interval > 0 ? Math.round(1000 / interval) : NaN;
  return { hiddenMs, inputs, refreshHz, capped: refreshHz < 55, resizes: resize.length, resizesAfterReady, lost, pageErrors, firstError };
}

const f = (n, d = 1) => (Number.isFinite(n) ? n.toFixed(d) : 'n/a');

// The console table: a header line and one line per row.
export function tableText(rows) {
  const lines = ['phase      frames    secs   fps  med ms  p95 ms  js ms  draws  progs  largest viewport  composer buffer   worst ms  over 25'];
  for (const r of rows) {
    lines.push([
      r.phase.padEnd(9),
      String(r.frames).padStart(7),
      f(r.seconds).padStart(7),
      f(r.fps).padStart(5),
      f(r.medMs, 2).padStart(7),
      f(r.p95Ms, 2).padStart(7),
      f(r.jsMs, 2).padStart(6),
      String(Number.isFinite(r.draws) ? r.draws : 'n/a').padStart(6),
      String(r.programs).padStart(6),
      ` ${r.viewport.join('x')}`.padEnd(17),
      ` ${r.composer ? r.composer.join('x') : 'none'}${r.composerSizes.length > 1 ? ` (varied: ${r.composerSizes.join(', ')})` : ''}`.padEnd(17),
      f(r.worstMs, 2).padStart(9),
      String(r.over25).padStart(8),
    ].join(' '));
  }
  return lines.join('\n');
}

// The markdown table: draws is the median count of draw calls per frame, so a
// phase that drew nothing shows it.
export function tableMarkdown(rows) {
  const lines = [
    '| phase | fps | median ms | 95th percentile ms | worst ms | draws | frames |',
    '| --- | ---: | ---: | ---: | ---: | ---: | ---: |',
  ];
  for (const r of rows) lines.push(`| ${r.phase} | ${f(r.fps)} | ${f(r.medMs, 2)} | ${f(r.p95Ms, 2)} | ${f(r.worstMs, 2)} | ${Number.isFinite(r.draws) ? r.draws : 'n/a'} | ${r.frames} |`);
  return lines.join('\n');
}

// The one line every tool prints for page errors, or null when there was none.
export function errorsLine(count, first) {
  if (!count) return null;
  return `${count} page error${count === 1 ? '' : 's'} during the run. The first: ${first == null || first === '' ? 'no message' : first}`;
}
