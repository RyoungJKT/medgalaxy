// The opening's state: the scene-ready signal and the store flags that the
// recut film builds on (who has clicked, whether the fly-in has begun, the
// skip's grace period and the returning visitor's straight-to-home state).
import { describe, it, expect, vi, afterEach } from 'vitest';
import { READY, readyStep } from '../src/utils/sceneReady';

describe('readyStep', () => {
  const fresh = () => ({ run: 0, elapsed: 0 });

  it('is true on the tenth 16 ms frame after the first', () => {
    const s = fresh();
    expect(readyStep(s, 200)).toBe(false); // the first frame: shader compile
    for (let i = 1; i < READY.frames; i++) expect(readyStep(s, 16)).toBe(false);
    expect(readyStep(s, 16)).toBe(true);
  });

  it('restarts the run on one slow frame in the middle', () => {
    const s = fresh();
    readyStep(s, 16);
    for (let i = 0; i < 5; i++) expect(readyStep(s, 16)).toBe(false);
    expect(readyStep(s, 80)).toBe(false);
    expect(s.run).toBe(0);
    for (let i = 1; i < READY.frames; i++) expect(readyStep(s, 16)).toBe(false);
    expect(readyStep(s, 16)).toBe(true);
  });

  it('gives up waiting and says ready at the timeout on slow frames', () => {
    const s = fresh();
    let ms = 0;
    let ready = false;
    while (!ready && ms < 10000) { ready = readyStep(s, 100); ms += 100; }
    expect(ready).toBe(true);
    expect(ms).toBe(READY.timeoutMs);
  });

  it('never counts the first frame toward the run, however fast', () => {
    const s = fresh();
    readyStep(s, 16);
    expect(s.run).toBe(0);
    for (let i = 1; i < READY.frames; i++) readyStep(s, 16);
    expect(s.run).toBe(READY.frames - 1);
  });

  it('carries the agreed constants', () => {
    expect(READY).toEqual({ frames: 10, frameMs: 50, timeoutMs: 3000 });
  });
});

// A fresh store per case, with the seen record and the page flags mocked.
async function loadStore({ play = true, hold = false } = {}) {
  vi.resetModules();
  vi.doMock('../src/utils/filmSeen', () => ({
    FILM_SEEN_KEY: 'medgalaxy.harness.home',
    readFilmSeen: () => !play,
    shouldPlayFilm: (f, seen) => f || !seen,
    PLAY_FILM: play,
  }));
  vi.doMock('../src/utils/urlFlags', async (importOriginal) => {
    const orig = await importOriginal();
    return { ...orig, FLAGS: { ...orig.readFlags(''), hold } };
  });
  const mod = await import('../src/store');
  const { sceneRefs } = await import('../src/sceneRefs');
  return { useStore: mod.default, SKIP_GRACE_MS: mod.SKIP_GRACE_MS, sceneRefs };
}

describe('the opening store', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.doUnmock('../src/utils/filmSeen');
    vi.doUnmock('../src/utils/urlFlags');
  });

  it('first visit: the fly-in waits for the scene, then begins once', async () => {
    const { useStore } = await loadStore();
    const g = () => useStore.getState();
    expect(g().sceneReady).toBe(false);
    expect(g().introStarted).toBe(false);
    expect(g().filmStarted).toBe(false);
    g().markSceneReady();
    expect(g().sceneReady).toBe(true);
    expect(g().introStarted).toBe(true);
    const before = { ...g() };
    g().markSceneReady();
    expect(g().sceneReady).toBe(before.sceneReady);
    expect(g().introStarted).toBe(before.introStarted);
    expect(g().introPhase).toBe(before.introPhase);
  });

  it('hold: markSceneReady sets sceneReady only', async () => {
    const { useStore } = await loadStore({ hold: true });
    const g = () => useStore.getState();
    g().markSceneReady();
    expect(g().sceneReady).toBe(true);
    expect(g().introStarted).toBe(false);
  });

  it('startFilm before the scene is ready lands the fly-in and starts the film', async () => {
    const { useStore } = await loadStore();
    const g = () => useStore.getState();
    g().startFilm();
    expect(g().filmStarted).toBe(true);
    expect(g().introPhase).toBe(5);
    expect(g().introStarted).toBe(true);
    expect(g().filmStartedAt).toBeGreaterThan(0);
  });

  it('startFilm writes the landing and the start in one notification (I3a)', async () => {
    const { useStore } = await loadStore();
    const g = () => useStore.getState();
    g().markSceneReady();
    const seen = [];
    const unsub = useStore.subscribe((s) => s.introPhase, (phase) => seen.push([phase, useStore.getState().filmStarted]));
    g().startFilm();
    unsub();
    expect(seen).toEqual([[5, true]]);
  });

  it('settleFilm zeroes the pulse (M6)', async () => {
    const { useStore, sceneRefs } = await loadStore();
    sceneRefs.fx.pulse = 0.7;
    useStore.getState().finishOverture();
    expect(sceneRefs.fx.pulse).toBe(0);
  });

  it('the skip grace runs from when startFilm ran, not from its press (P2)', async () => {
    const { useStore, SKIP_GRACE_MS, sceneRefs } = await loadStore();
    const g = () => useStore.getState();
    const now = vi.spyOn(performance, 'now').mockReturnValue(1000);
    g().markSceneReady();
    g().startOverture();
    // The title press was held 700 ms before the click landed.
    sceneRefs.pressAt = 1000;
    now.mockReturnValue(1700);
    g().startFilm();
    expect(g().filmStartedAt).toBe(1000);
    expect(g().filmStartedRanAt).toBe(1700);
    now.mockReturnValue(1700 + SKIP_GRACE_MS - 1);
    g().skipOverture();
    expect(g()._overtureSkip).toBe(false);
    now.mockReturnValue(1700 + SKIP_GRACE_MS);
    g().skipOverture();
    expect(g()._overtureSkip).toBe(true);
    sceneRefs.pressAt = 0;
  });

  it('startFilm twice keeps the first start time', async () => {
    const { useStore } = await loadStore();
    const g = () => useStore.getState();
    const now = vi.spyOn(performance, 'now').mockReturnValue(1000);
    g().startFilm();
    now.mockReturnValue(5000);
    g().startFilm();
    expect(g().filmStartedAt).toBe(1000);
  });

  it('skipOverture is ignored until the film has run SKIP_GRACE_MS', async () => {
    const { useStore, SKIP_GRACE_MS } = await loadStore();
    const g = () => useStore.getState();
    expect(SKIP_GRACE_MS).toBe(600);
    const now = vi.spyOn(performance, 'now').mockReturnValue(1000);
    g().markSceneReady();
    g().startOverture();
    expect(g().overtureActive).toBe(true);
    g().skipOverture();
    expect(g()._overtureSkip).toBe(false);
    g().startFilm();
    now.mockReturnValue(1100);
    g().skipOverture();
    expect(g()._overtureSkip).toBe(false);
    now.mockReturnValue(1700);
    g().skipOverture();
    expect(g()._overtureSkip).toBe(true);
  });

  it('finishOverture brings home and records nothing: the next load opens on the intro again', async () => {
    const hadWindow = Object.prototype.hasOwnProperty.call(globalThis, 'window');
    const prev = globalThis.window;
    const setItem = vi.fn();
    globalThis.window = { localStorage: { getItem: () => null, setItem }, sessionStorage: { getItem: () => null, setItem }, location: { search: '' } };
    try {
      const { useStore } = await loadStore();
      useStore.getState().finishOverture();
      expect(useStore.getState().overtureDone).toBe(true);
      expect(setItem).not.toHaveBeenCalled();
    } finally {
      if (hadWindow) globalThis.window = prev; else delete globalThis.window;
    }
  });

  it('finishOverture still works when called directly at any time', async () => {
    const { useStore } = await loadStore();
    const g = () => useStore.getState();
    g().skipOverture();
    g().finishOverture();
    expect(g().overtureDone).toBe(true);
    expect(g().overtureActive).toBe(false);
    expect(g().uiRevealed).toBe(true);
  });

  it('returning visitor: the store starts at home', async () => {
    const { useStore, sceneRefs } = await loadStore({ play: false });
    const g = () => useStore.getState();
    expect({
      introStarted: g().introStarted,
      introPhase: g().introPhase,
      introProgress: g().introProgress,
      overtureActive: g().overtureActive,
      overtureBeat: g().overtureBeat,
      overtureCaption: g().overtureCaption,
      overtureDone: g().overtureDone,
      uiRevealed: g().uiRevealed,
      hintsShown: g().hintsShown,
    }).toEqual({
      introStarted: true,
      introPhase: 5,
      introProgress: 1,
      overtureActive: false,
      overtureBeat: 3,
      overtureCaption: null,
      overtureDone: true,
      uiRevealed: true,
      hintsShown: true,
    });
    expect(sceneRefs.fx.desat).toBe(0);
    expect(sceneRefs.fx.ignite).toBe(0);
    expect(sceneRefs.fx.morphOverride).toBe(null);
    expect(sceneRefs.fx.ember).toBe(1);

    g().markSceneReady();
    expect(g().sceneReady).toBe(true);
    expect(g().introStarted).toBe(true);
    expect(g().introPhase).toBe(5);

    g().startFilm();
    expect(g().filmStarted).toBe(false);
    expect(g().filmStartedAt).toBe(0);
  });

  it('the returning state and finishOverture write the same fx values', async () => {
    const a = await loadStore({ play: false });
    const fxReturning = { ...a.sceneRefs.fx };
    const b = await loadStore({ play: true });
    b.sceneRefs.fx.desat = 1;
    b.sceneRefs.fx.morphOverride = 0;
    b.useStore.getState().finishOverture();
    expect({ ...b.sceneRefs.fx }).toEqual(fxReturning);
  });
});
