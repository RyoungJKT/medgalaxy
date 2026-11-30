// Trailing frame statistics over the last `windowSec` seconds: frames per
// second, mean frame time and the worst frame. push() runs every frame and
// allocates nothing; read() scans the window and is meant for about once a
// second.
const CAP = 1024; // frames held at most; 1024 covers 1 s at any real refresh rate

export function createFrameStats(windowSec = 1) {
  const buf = new Float64Array(CAP);
  let head = 0; // index of the oldest frame
  let count = 0;
  let sum = 0;

  return {
    push(deltaSec) {
      if (!(deltaSec > 0)) return;
      if (count === CAP) { sum -= buf[head]; head = (head + 1) % CAP; count -= 1; }
      buf[(head + count) % CAP] = deltaSec;
      count += 1;
      sum += deltaSec;
      // Drop the oldest frames while the rest still cover the whole window.
      while (count > 1 && sum - buf[head] >= windowSec) {
        sum -= buf[head];
        head = (head + 1) % CAP;
        count -= 1;
      }
    },

    read() {
      if (!count || !(sum > 0)) return { fps: 0, ms: 0, worstMs: 0 };
      let worst = 0;
      for (let i = 0; i < count; i++) {
        const d = buf[(head + i) % CAP];
        if (d > worst) worst = d;
      }
      return { fps: count / sum, ms: (sum * 1000) / count, worstMs: worst * 1000 };
    },
  };
}
