import { describe, it, expect } from 'vitest';
import {
  REVEALS, REVEAL_KEYS, DEFAULT_REVEAL, PREFOCUS_MS, SHADE, GATHER, HEARTBEAT, COMET, DARK_IN_MS, PRESENCE_MIN, RING_FROM, flightAt,
  flightSpeed, PIN_MS, pinAt, FOLLOW, followLead, followLeave, followTail,
  revealOf, revealMs, revealAt, heartbeatRingMs,
} from '../src/utils/revealStyles';
import { REVEAL_MS } from '../src/utils/storyTiming';
import engineSrc from '../src/components/SupernovaReveal.jsx?raw';

const CANDIDATES = REVEAL_KEYS.filter((k) => k !== DEFAULT_REVEAL);

describe('the reveals', () => {
  it('are the site\'s own and five candidates, numbered in order', () => {
    expect(REVEAL_KEYS).toEqual(['burst', 'star', 'dust', 'heartbeat', 'sunrise', 'handover']);
    expect(REVEAL_KEYS.map((k) => REVEALS[k].n)).toEqual([0, 1, 2, 3, 4, 5]);
    expect(DEFAULT_REVEAL).toBe('burst');
  });
  it('the site\'s own keeps its timing: 1200, 1000 and 250 ms, shake, burst ring, no shading', () => {
    expect(PREFOCUS_MS).toBe(1200);
    expect(REVEALS.burst).toMatchObject({ flyMs: 1800, chargeMs: 1000, burstMs: 250, tremble: true, ripple: true, shade: SHADE.none, orbitDust: 'burst' });
    expect(revealMs('burst')).toBe(REVEAL_MS);
  });
  it('the camera flies on power3.inOut, and no flight is quicker than a plain click\'s 1200 ms', () => {
    for (const k of REVEAL_KEYS) {
      const { flyMs } = REVEALS[k];
      expect(flyMs, k).toBeGreaterThanOrEqual(1200);
      expect(flyMs, k).toBeLessThanOrEqual(1800);
      expect(flightAt(k, 0), k).toBe(0);
      expect(flightAt(k, flyMs / 2), k).toBeCloseTo(0.5, 10);
      expect(flightAt(k, flyMs / 4), k).toBeCloseTo(8 * 0.25 ** 4, 10);
      expect(flightAt(k, flyMs), k).toBe(1);
      expect(flightAt(k, flyMs + 500), k).toBe(1);
    }
  });
  it('an unknown key is the site\'s own', () => {
    expect(revealOf('fireworks')).toBe(REVEALS.burst);
    expect(revealOf(undefined)).toBe(REVEALS.burst);
    expect(revealOf('toString')).toBe(REVEALS.burst);
  });
  it('no candidate shakes the sphere, and none takes longer than the site\'s own', () => {
    for (const k of CANDIDATES) {
      expect(REVEALS[k].tremble, k).toBeFalsy();
      expect(revealMs(k), k).toBeLessThan(revealMs('burst'));
      expect(revealMs(k), k).toBeGreaterThan(PREFOCUS_MS + 400);
    }
  });
  it('the engine takes its three durations from here', () => {
    expect(engineSrc).toContain("from '../utils/revealStyles'");
    expect(engineSrc).not.toMatch(/const (PREFOCUS_MS|CHARGE_MS|BURST_MS)\s*=/);
  });
});

describe('revealAt', () => {
  const end = (k) => revealMs(k);
  it('the site\'s own writes nothing but rest', () => {
    for (const ms of [0, 600, 1300, 2300, 2450, 4000]) {
      expect(revealAt('burst', ms)).toEqual({ dark: 0, p: 0, scale: 1, gather: -1, gatherDim: 0, comet: -1, cometAlpha: 0, ring: 1, sweep: 1, presence: 1 });
    }
  });
  it('every channel is finite and in range at every moment', () => {
    for (const k of REVEAL_KEYS) {
      for (let ms = -50; ms <= end(k) + 500; ms += 10) {
        const a = revealAt(k, ms);
        for (const v of Object.values(a)) expect(Number.isFinite(v), `${k} ${ms}`).toBe(true);
        expect(a.dark).toBeGreaterThanOrEqual(0); expect(a.dark).toBeLessThanOrEqual(1);
        expect(a.p).toBeGreaterThanOrEqual(0); expect(a.p).toBeLessThanOrEqual(1);
        expect(a.scale).toBeGreaterThanOrEqual(1); expect(a.scale).toBeLessThanOrEqual(1 + HEARTBEAT.amp + 1e-9);
        expect(a.gather === -1 || (a.gather >= 0 && a.gather <= 1), `${k} ${ms} gather`).toBe(true);
        expect(a.gatherDim).toBeGreaterThanOrEqual(0); expect(a.gatherDim).toBeLessThanOrEqual(1);
        expect(a.comet === -1 || (a.comet >= 0 && a.comet <= 1), `${k} ${ms} comet`).toBe(true);
      }
    }
  });
  // Letting go of the channels must change nothing on screen: a shaded sphere
  // is fully lit, the size is 1, the dots are home.
  it('ends at rest, so the reveal lets go without a step', () => {
    for (const k of CANDIDATES) {
      const a = revealAt(k, end(k));
      if (REVEALS[k].shade) expect(a.p, k).toBe(1);
      expect(a.scale, k).toBe(1);
      if (REVEALS[k].gather) expect(a.gather, k).toBe(1);
      expect(a.gatherDim, k).toBe(0);
      expect(a.presence, k).toBe(1);
      expect(a.ring, k).toBe(1);
      expect(a.sweep, k).toBe(1);
    }
  });
  it('the ring, halo and dots wait with a dark sphere and come up with its light', () => {
    for (const k of CANDIDATES.filter((x) => REVEALS[x].shade)) {
      expect(revealAt(k, 0).presence, k).toBe(1);
      expect(revealAt(k, DARK_IN_MS).presence, k).toBeCloseTo(PRESENCE_MIN, 9);
      for (let ms = 0; ms <= end(k); ms += 20) {
        const a = revealAt(k, ms);
        expect(a.presence).toBeGreaterThanOrEqual(PRESENCE_MIN - 1e-9); expect(a.presence).toBeLessThanOrEqual(1);
        expect(a.ring).toBeGreaterThanOrEqual(RING_FROM - 1e-9); expect(a.ring).toBeLessThanOrEqual(1);
        expect(a.sweep).toBeGreaterThanOrEqual(0); expect(a.sweep).toBeLessThanOrEqual(1);
      }
    }
    // Heartbeat hides nothing.
    for (let ms = 0; ms <= end('heartbeat'); ms += 20) expect(revealAt('heartbeat', ms)).toMatchObject({ presence: 1, ring: 1, sweep: 1 });
  });
  it('a shaded sphere goes dark gently, stays unlit through the flight, and its light only grows', () => {
    for (const k of CANDIDATES.filter((x) => REVEALS[x].shade)) {
      expect(revealAt(k, 0).dark, k).toBe(0);
      expect(revealAt(k, DARK_IN_MS).dark, k).toBe(1);
      if (!REVEALS[k].gather) expect(revealAt(k, PREFOCUS_MS).p, k).toBe(0);
      let last = 0;
      for (let ms = DARK_IN_MS; ms <= end(k); ms += 5) {
        const p = revealAt(k, ms).p;
        expect(p, `${k} ${ms}`).toBeGreaterThanOrEqual(last - 1e-9);
        last = p;
      }
      expect(last, k).toBe(1);
    }
  });
  it('Dust gathers: the resting dots fade out, then fly in, and the last lands as the charge ends', () => {
    expect(revealAt('dust', 0)).toMatchObject({ gather: -1, gatherDim: 0 });
    expect(revealAt('dust', GATHER.fadeMs)).toMatchObject({ gather: -1, gatherDim: 1 });
    expect(revealAt('dust', GATHER.startMs)).toMatchObject({ gather: 0, gatherDim: 0 });
    expect(revealAt('dust', PREFOCUS_MS + REVEALS.dust.chargeMs).gather).toBe(1);
    let last = 0;
    for (let ms = GATHER.startMs; ms <= end('dust'); ms += 5) {
      const g = revealAt('dust', ms).gather;
      expect(g).toBeGreaterThanOrEqual(last);
      last = g;
    }
  });
  it('Heartbeat: two beats, the second filling the closing moment, each back to size 1', () => {
    const first = PREFOCUS_MS + HEARTBEAT.firstAt;
    expect(revealAt('heartbeat', first).scale).toBe(1);
    expect(revealAt('heartbeat', first + HEARTBEAT.firstMs / 2).scale).toBeCloseTo(1 + HEARTBEAT.amp, 6);
    expect(revealAt('heartbeat', first + HEARTBEAT.firstMs).scale).toBe(1);
    const second = PREFOCUS_MS + REVEALS.heartbeat.chargeMs;
    expect(first + HEARTBEAT.firstMs).toBeLessThanOrEqual(second);
    expect(revealAt('heartbeat', second + REVEALS.heartbeat.burstMs / 2).scale).toBeCloseTo(1 + HEARTBEAT.amp, 6);
    expect(heartbeatRingMs()).toBe(first + HEARTBEAT.firstMs / 2);
    // No other style changes the sphere's size.
    for (const k of REVEAL_KEYS.filter((x) => x !== 'heartbeat')) {
      for (let ms = 0; ms <= end(k); ms += 25) expect(revealAt(k, ms).scale, k).toBe(1);
    }
  });
  it('Hand-over: the light leaves, lands as the camera arrives, then fades', () => {
    expect(revealAt('handover', 0)).toMatchObject({ comet: 0, cometAlpha: 0 });
    expect(revealAt('handover', COMET.launchMs + 1).cometAlpha).toBe(1);
    expect(revealAt('handover', PREFOCUS_MS).comet).toBe(1);
    expect(revealAt('handover', PREFOCUS_MS + COMET.fadeMs)).toMatchObject({ comet: -1, cometAlpha: 0 });
    for (const k of REVEAL_KEYS.filter((x) => x !== 'handover')) expect(revealAt(k, 600).comet, k).toBe(-1);
  });
  it('a candidate\'s sphere is at its resting place before the camera arrives', () => {
    expect(pinAt(0)).toBe(0);
    expect(pinAt(PIN_MS)).toBe(1);
    expect(pinAt(PIN_MS * 3)).toBe(1);
    expect(PIN_MS).toBeLessThan(PREFOCUS_MS);
    let last = 0;
    for (let ms = 0; ms <= PIN_MS; ms += 20) { const k = pinAt(ms); expect(k).toBeGreaterThanOrEqual(last); last = k; }
  });
  it('Hand-over between two diseases: the light keeps to the view', () => {
    // The camera's speed: at rest at both ends, fastest half way.
    for (const k of REVEAL_KEYS) {
      const { flyMs } = REVEALS[k];
      expect(flightSpeed(k, 0), k).toBe(0);
      expect(flightSpeed(k, flyMs / 2), k).toBeCloseTo(1, 10);
      expect(flightSpeed(k, flyMs), k).toBe(0);
      expect(flightSpeed(k, flyMs * 2), k).toBe(0);
    }
    // The lead: none when level with the camera or behind it, never past its cap.
    expect(followLead(-0.2)).toBe(0);
    expect(followLead(0)).toBe(0);
    expect(followLead(FOLLOW.leadFull)).toBe(FOLLOW.leadView);
    expect(followLead(1)).toBe(FOLLOW.leadView);
    expect(FOLLOW.leadView).toBeLessThan(0.35);
    // It starts on the last sphere and has let go of it well before it lands.
    expect(followLeave(0)).toBe(1);
    expect(followLeave(FOLLOW.leaveMs)).toBe(0);
    expect(FOLLOW.leaveMs).toBeLessThan(PREFOCUS_MS / 2);
    // The tail: short at rest, and with the lead still inside half the view.
    expect(followTail(0)).toBe(FOLLOW.tailMin);
    expect(followTail(1)).toBeCloseTo(FOLLOW.tailMin + FOLLOW.tailView, 10);
    expect(followTail(5)).toBeCloseTo(FOLLOW.tailMin + FOLLOW.tailView, 10);
    expect(followTail(1) + FOLLOW.leadView).toBeLessThan(1);
  });
  it('Hand-over: the light stays with the camera, never behind it and never far ahead', () => {
    // Both run from the last disease to the next. If the light ran far ahead
    // it would leave the view on a long flight; behind, it would trail off the
    // other side.
    let lead = 0;
    for (let ms = 100; ms <= PREFOCUS_MS; ms += 10) {
      const d = revealAt('handover', ms).comet - flightAt('handover', ms);
      expect(d, `at ${ms}`).toBeGreaterThan(-0.01);
      lead = Math.max(lead, d);
    }
    expect(lead).toBeGreaterThan(0.02);
    expect(lead).toBeLessThan(0.1);
    // The camera has all but arrived when the light lands and when the first beat begins.
    expect(flightAt('handover', PREFOCUS_MS)).toBeGreaterThan(0.995);
    expect(flightAt('heartbeat', PREFOCUS_MS + HEARTBEAT.firstAt)).toBeGreaterThan(0.995);
  });
});
