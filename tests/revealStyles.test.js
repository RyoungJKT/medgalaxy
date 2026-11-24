import { describe, it, expect } from 'vitest';
import {
  REVEALS, REVEAL_KEYS, STORY_REVEAL, FALLBACK_REVEAL, PREFOCUS_MS, GATHER, DARK_IN_MS, PRESENCE_MIN,
  PIN_MS, pinAt, storyReveal, revealOf, revealMs, revealAt,
} from '../src/utils/revealStyles';
import { REVEAL_MS, stepMs } from '../src/utils/storyTiming';

// Dust gathers is the stories' reveal (the owner's pick, 2026-11-24). The
// reveal the site had before stays for phones and for "reduce motion".
const sources = import.meta.glob('../src/**/*.{js,jsx,glsl}', { query: '?raw', import: 'default', eager: true });
const src = (name) => {
  const hit = Object.entries(sources).find(([k]) => k.endsWith('/' + name));
  if (!hit) throw new Error('no source ' + name);
  return hit[1];
};
const end = (k) => revealMs(k);

describe('the two story reveals', () => {
  it('are Dust gathers and the old reveal, and no others', () => {
    expect(REVEAL_KEYS).toEqual(['burst', 'dust']);
    expect(STORY_REVEAL).toBe('dust');
    expect(FALLBACK_REVEAL).toBe('burst');
  });
  it('stories play Dust gathers, except on phones and under reduced motion', () => {
    expect(storyReveal()).toBe('dust');
    expect(storyReveal({ reducedMotion: false, phone: false })).toBe('dust');
    expect(storyReveal({ reducedMotion: true, phone: false })).toBe('burst');
    expect(storyReveal({ reducedMotion: false, phone: true })).toBe('burst');
    expect(storyReveal({ reducedMotion: true, phone: true })).toBe('burst');
  });
  it('the old reveal keeps its timing: 1200, 1000 and 250 ms, shake, ring, orbiting dust, no shading', () => {
    expect(PREFOCUS_MS).toBe(1200);
    expect(REVEALS.burst).toEqual({ chargeMs: 1000, burstMs: 250, tremble: true, ripple: true, shade: false, gather: false, orbitDust: true });
    expect(revealMs('burst')).toBe(REVEAL_MS);
  });
  it('Dust gathers shows the name 2.22 s after the click: no shake, no ring, no orbiting dust', () => {
    expect(REVEALS.dust).toEqual({ chargeMs: 900, burstMs: 120, tremble: false, ripple: false, shade: true, gather: true, orbitDust: false });
    expect(revealMs('dust')).toBe(2220);
    expect(revealMs('dust')).toBeLessThan(revealMs('burst'));
  });
  it('an unknown key is the old reveal', () => {
    expect(revealOf('fireworks')).toBe(REVEALS.burst);
    expect(revealOf(undefined)).toBe(REVEALS.burst);
    expect(revealOf('toString')).toBe(REVEALS.burst);
    expect(revealMs('fireworks')).toBe(REVEAL_MS);
  });
  it('a story step holds for the reveal in use plus its reading time', () => {
    const step = { type: 'supernova', id: 'x', caption: { lines: ['One line.'] } };
    expect(stepMs(step, revealMs('burst'))).toBe(stepMs(step));
    expect(stepMs(step) - stepMs(step, revealMs('dust'))).toBe(REVEAL_MS - revealMs('dust'));
  });
});

describe('revealAt', () => {
  it('the old reveal uses no channel at any time', () => {
    for (let ms = 0; ms <= 3000; ms += 50) {
      expect(revealAt('burst', ms)).toEqual({ dark: 0, p: 0, gather: -1, gatherDim: 0, presence: 1 });
    }
  });
  it('every channel stays in range and finite', () => {
    for (let ms = -100; ms <= end('dust') + 500; ms += 5) {
      const a = revealAt('dust', ms);
      for (const [name, v] of Object.entries(a)) expect(Number.isFinite(v), `${name} at ${ms}`).toBe(true);
      expect(a.dark).toBeGreaterThanOrEqual(0); expect(a.dark).toBeLessThanOrEqual(1);
      expect(a.p).toBeGreaterThanOrEqual(0); expect(a.p).toBeLessThanOrEqual(1);
      expect(a.presence).toBeGreaterThanOrEqual(PRESENCE_MIN - 1e-9); expect(a.presence).toBeLessThanOrEqual(1);
      expect(a.gather === -1 || (a.gather >= 0 && a.gather <= 1), `gather at ${ms}`).toBe(true);
      expect(a.gatherDim).toBeGreaterThanOrEqual(0); expect(a.gatherDim).toBeLessThanOrEqual(1);
    }
  });
  it('writes into the object it is given', () => {
    const out = { stale: 1 };
    expect(revealAt('dust', 800, out)).toBe(out);
    expect(out.gather).toBeGreaterThan(0);
  });
  it('the darkness fades in over the first 250 ms, never as a step', () => {
    expect(revealAt('dust', 0).dark).toBe(0);
    expect(revealAt('dust', DARK_IN_MS / 2).dark).toBeCloseTo(0.5, 10);
    expect(revealAt('dust', DARK_IN_MS).dark).toBe(1);
    // With no darkness yet, the ring, halo and dots are whole: nothing jumps on the click.
    expect(revealAt('dust', 0).presence).toBe(1);
  });
  it('the dots fade where they rest, then fly in, and the last lands as the charge ends', () => {
    expect(revealAt('dust', 0)).toMatchObject({ gather: -1, gatherDim: 0 });
    expect(revealAt('dust', GATHER.fadeMs)).toMatchObject({ gather: -1, gatherDim: 1 });
    expect(revealAt('dust', GATHER.startMs - 1).gather).toBe(-1);
    expect(revealAt('dust', GATHER.startMs)).toMatchObject({ gather: 0, gatherDim: 0 });
    expect(revealAt('dust', PREFOCUS_MS + REVEALS.dust.chargeMs).gather).toBe(1);
    let last = 0;
    for (let ms = GATHER.startMs; ms <= end('dust'); ms += 10) {
      const g = revealAt('dust', ms).gather;
      expect(g).toBeGreaterThanOrEqual(last); last = g;
    }
  });
  it('the sphere waits dark, then only brightens, and is whole when the name shows', () => {
    // Dark until the first dots are well on their way.
    const firstLight = GATHER.startMs + GATHER.litFrom * (PREFOCUS_MS + REVEALS.dust.chargeMs - GATHER.startMs);
    for (let ms = DARK_IN_MS; ms < firstLight; ms += 20) {
      expect(revealAt('dust', ms).p, `at ${ms}`).toBe(0);
      expect(revealAt('dust', ms).presence, `at ${ms}`).toBeCloseTo(PRESENCE_MIN, 10);
    }
    let last = 0;
    for (let ms = DARK_IN_MS; ms <= end('dust') + 200; ms += 10) {
      const p = revealAt('dust', ms).p;
      expect(p, `at ${ms}`).toBeGreaterThanOrEqual(last); last = p;
    }
    expect(revealAt('dust', PREFOCUS_MS + REVEALS.dust.chargeMs).p).toBe(1);
  });
  it('ends at rest, so letting go changes nothing on screen', () => {
    for (const ms of [end('dust'), end('dust') + 1, end('dust') + 5000]) {
      expect(revealAt('dust', ms)).toEqual({ dark: 1, p: 1, gather: 1, gatherDim: 0, presence: 1 });
    }
  });
});

describe('the sphere is where the camera is going', () => {
  it('Dust gathers has it at its resting place before the camera arrives', () => {
    expect(pinAt(0)).toBe(0);
    expect(pinAt(PIN_MS)).toBe(1);
    expect(pinAt(PIN_MS * 3)).toBe(1);
    expect(PIN_MS).toBeLessThan(PREFOCUS_MS);
    let last = 0;
    for (let ms = 0; ms <= PIN_MS; ms += 20) { const k = pinAt(ms); expect(k).toBeGreaterThanOrEqual(last); last = k; }
  });
});

describe('the reveal in the app', () => {
  it('the engine takes its timings from this module and plays the one decided at load', () => {
    const eng = src('SupernovaReveal.jsx');
    expect(eng).not.toMatch(/const (PREFOCUS|CHARGE|BURST)_MS\s*=/);
    expect(eng).toMatch(/style\.chargeMs/);
    expect(eng).toMatch(/style\.burstMs/);
    expect(eng).toMatch(/styleRef\.current = STORY_REVEAL_HERE/);
    // The story's clock reads the same decision.
    expect(src('StoryEngine.jsx').match(/revealMs\(STORY_REVEAL_HERE\)/g)).toHaveLength(2);
    expect(src('storyRevealHere.js')).toMatch(/storyReveal\(\{ reducedMotion, phone: TIER === 'LOW' \}\)/);
  });
  it('the old reveal\'s shake and ring belong to it alone', () => {
    const eng = src('SupernovaReveal.jsx');
    expect(eng.match(/style\.tremble && basePosRef\.current/g)).toHaveLength(2);
    expect(eng).toMatch(/if \(style\.ripple\) fireRipple\(idx, undefined, true\)/);
    expect(src('SupernovaDust.jsx')).toMatch(/revealOf\(sceneRefs\.reveal\.key\)\.orbitDust/);
  });
  it('the comparison is gone: no picker, no address flag, none of the four other styles', () => {
    const names = Object.keys(sources).join('\n');
    expect(names).not.toMatch(/RevealPicker|RevealComet/);
    expect(src('urlFlags.js')).not.toMatch(/reveal/i);
    expect(src('store.js')).not.toMatch(/revealStyle/);
    for (const f of ['plasma.frag.glsl', 'ring.vert.glsl', 'ring.frag.glsl', 'particle.vert.glsl']) {
      expect(src(f), f).not.toMatch(/uRevealKind|uRevealRing|uRevealSweep|uBeat/);
    }
  });
  it('the sphere shader darkens only the revealed sphere, and only while a reveal says so', () => {
    const frag = src('plasma.frag.glsl');
    expect(frag).toMatch(/if \(vReveal > 0\.5 && uRevealDark > 0\.0\)/);
    expect(src('plasma.vert.glsl')).toMatch(/abs\(float\(gl_InstanceID\) - uRevealNode\) < 0\.5/);
  });
});
