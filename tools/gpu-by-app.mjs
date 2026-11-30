// tools/gpu-by-app.mjs
// Which apps are using the graphics chip right now, on an Apple Silicon Mac.
// Run it before a frame-rate measurement: a browser tab or another app that
// is drawing lowers every reading, and the measuring tool's own flags cannot
// see it (they only see the measured page).
//
//   node tools/gpu-by-app.mjs [seconds]
//
// It reads each graphics client's accumulated graphics time from the I/O
// registry (`ioreg -c AGXDeviceUserClient`), waits [seconds] (default 6),
// reads again, and prints the difference per app as a percent of the wall
// time, largest first. It reads only; it needs no special permission.
//
// How to read it: on a quiet machine with the display on, the window server
// is a few percent and nothing else is above 1. An app that holds 5 percent
// or more while you measure will show in the numbers. With the display
// asleep the total is 0, and a reading taken then is not comparable with one
// taken with the display on (nothing is being composited).
//
// Exit codes: 0 always when the registry could be read; 1 when it could not
// (not a Mac, or not Apple Silicon).
import { execFileSync } from 'node:child_process';

const seconds = Number(process.argv[2] || 6);
if (!Number.isFinite(seconds) || seconds <= 0) {
  console.error('gpu-by-app: usage: node tools/gpu-by-app.mjs [seconds]');
  process.exit(2);
}

// One snapshot: app name and pid -> accumulated graphics time in nanoseconds.
export function snapshot() {
  const out = execFileSync('ioreg', ['-r', '-w', '0', '-c', 'AGXDeviceUserClient'], { maxBuffer: 1 << 28 }).toString();
  const byApp = new Map();
  for (const block of out.split(/\n(?=\s*\+-o )/)) {
    const who = /"IOUserClientCreator" = "pid (\d+), ([^"]*)"/.exec(block);
    if (!who) continue;
    let ns = 0;
    for (const m of block.matchAll(/"accumulatedGPUTime"=(\d+)/g)) ns += Number(m[1]);
    const key = `${who[2].trim()} (${who[1]})`;
    byApp.set(key, (byApp.get(key) || 0) + ns);
  }
  return byApp;
}

// Percent of the wall time each app spent on the graphics chip between two
// snapshots taken `ns` nanoseconds apart.
export function shares(before, after, ns) {
  const rows = [];
  for (const [app, t] of after) {
    const d = t - (before.get(app) || 0);
    if (d > 0) rows.push({ app, percent: (d / ns) * 100 });
  }
  return rows.sort((a, b) => b.percent - a.percent);
}

let before;
try {
  before = snapshot();
} catch (e) {
  console.error('gpu-by-app: could not read the I/O registry: ' + e.message);
  process.exit(1);
}
if (before.size === 0) {
  console.error('gpu-by-app: no graphics client found (this needs an Apple Silicon Mac).');
  process.exit(1);
}
const t0 = process.hrtime.bigint();
await new Promise((r) => setTimeout(r, seconds * 1000));
const after = snapshot();
const rows = shares(before, after, Number(process.hrtime.bigint() - t0));
const total = rows.reduce((s, r) => s + r.percent, 0);
console.log(`graphics time over ${seconds} s, percent of wall time (total ${total.toFixed(1)}):`);
if (rows.length === 0) console.log('  nothing drew (is the display asleep?)');
for (const r of rows.slice(0, 12)) console.log(r.percent.toFixed(1).padStart(7) + '  ' + r.app);
