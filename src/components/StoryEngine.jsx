import { useEffect } from 'react';
import useStore from '../store';
import { storyProvenance } from '../utils/storyProvenance';
import { storyViewFor } from '../utils/storyView';
import { buildSequences, stepMs, isSubjectStep } from '../utils/storyTiming';

export { buildSequences };

// ─── The story player ────────────────────────────────────────────────────────
// A story plays by itself: each step holds for stepMs (its reveal plus reading
// time), then moves on. Space, the right arrow or a click on the caption moves
// on at once; a request made during a reveal waits for the reveal to complete.
// Leaving, at the end or on Escape (App.jsx), goes through leaveStory() alone.
// The clock only runs while the tab is visible. Timers, never a frame loop.

const FLY_HOME_S = 3.0;
const CHIPS_BACK_MS = 2800;

const eng = {
  id: null,
  seq: null,
  step: 0,
  phase: 'idle',      // 'idle' | 'reveal' | 'read' | 'leaving'
  accMs: 0,           // time this step has been on screen while the tab was visible
  runningSince: null, // performance.now() while the clock runs, else null
  timer: 0,
  leaveTimer: 0,
  pending: false,     // a "next" asked for during a reveal
  held: false,        // window.__story.hold(): no self-advance
};

// The caption's view of the player (dots), as an external store.
let snap = { step: 0, steps: 0 };
const listeners = new Set();
function publish() {
  const steps = eng.seq ? eng.seq.length : 0;
  if (snap.step === eng.step && snap.steps === steps) return;
  snap = { step: eng.step, steps };
  listeners.forEach((l) => l());
}
export function subscribeStory(l) { listeners.add(l); return () => listeners.delete(l); }
export function storySnapshot() { return snap; }

const now = () => performance.now();
const hidden = () => typeof document !== 'undefined' && document.visibilityState === 'hidden';

function revealBusy() {
  const p = useStore.getState().supernovaPhase;
  return p !== 'idle' && p !== 'complete';
}

// Ends a live supernova without selecting its subject (cancelSupernova would).
function cutReveal() {
  if (!revealBusy()) return;
  useStore.setState({
    supernovaPhase: 'complete',
    supernovaRevealedLinks: [],
    supernovaNeighborBatches: [],
    supernovaCaption: '',
  });
}

function elapsed() {
  return eng.accMs + (eng.runningSince != null ? now() - eng.runningSince : 0);
}

function clearTimer() {
  if (eng.timer) clearTimeout(eng.timer);
  eng.timer = 0;
}

function schedule() {
  clearTimer();
  if (!eng.seq || eng.held || eng.runningSince == null) return;
  const left = stepMs(eng.seq[eng.step]) - elapsed();
  eng.timer = setTimeout(() => { eng.timer = 0; storyNext(); }, Math.max(0, left));
}

function showStep(n) {
  const seq = eng.seq;
  if (!seq) return;
  if (n >= seq.length) { leaveStory(); return; }
  clearTimer();
  eng.pending = false;
  eng.step = n;
  eng.accMs = 0;
  eng.runningSince = hidden() ? null : now();

  const st = useStore.getState();
  const s = seq[n];
  if (st.storyStep !== n) useStore.setState({ storyStep: n });
  st.setStoryView(storyViewFor(s.kind || 'none', useStore.getState().storyView));
  st.setStoryCaption(s.caption || '');
  const dz = isSubjectStep(s) ? st.diseases[s.id] : null;
  st.setStoryProvenance(storyProvenance(s.kind || 'none', dz));

  if (isSubjectStep(s)) {
    // A jump (window.__story.step) can land mid-reveal: the new subject's
    // reveal only starts from idle or complete.
    cutReveal();
    useStore.getState().triggerSupernova(s.id, { keepStory: true });
    eng.phase = revealBusy() ? 'reveal' : 'read';
  } else {
    eng.phase = 'read';
  }
  publish();
  schedule();
}

// Space, the right arrow, a click on the caption, or the step's own timer.
export function storyNext() {
  if (!eng.seq || eng.phase === 'leaving') return;
  if (revealBusy()) { eng.pending = true; clearTimer(); return; }
  showStep(eng.step + 1);
}

// The one way out: at the end of a story and on Escape. Nothing stays
// selected, the camera flies home, the chips come back once it has settled.
export function leaveStory() {
  if (eng.phase === 'leaving') return;
  clearTimer();
  eng.pending = false;
  eng.seq = null;
  eng.step = 0;
  eng.runningSince = null;
  eng.phase = 'leaving';
  publish();

  cutReveal();
  const st = useStore.getState();
  st.setStoryCaption('');
  st.setStoryProvenance('');
  st.setStoryView(null);
  useStore.setState({ selectedNode: null, supernovaTargetIdx: -1 });
  st.setFlyTarget({ position: [0, 0, 0], radius: null, duration: FLY_HOME_S });

  if (eng.leaveTimer) clearTimeout(eng.leaveTimer);
  eng.leaveTimer = setTimeout(() => {
    eng.leaveTimer = 0;
    eng.phase = 'idle';
    eng.id = null;
    if (useStore.getState().storyActive) {
      useStore.setState({ storyActive: null, storyStep: 0, storyVisible: true });
    } else {
      useStore.setState({ storyStep: 0, storyVisible: true });
    }
  }, CHIPS_BACK_MS);
}

export function beginStory(id) {
  if (eng.leaveTimer) { clearTimeout(eng.leaveTimer); eng.leaveTimer = 0; }
  clearTimer();
  const { idMap, diseases } = useStore.getState();
  const seq = buildSequences(idMap, diseases)[id];
  eng.id = id;
  eng.seq = seq || null;
  eng.step = 0;
  eng.pending = false;
  eng.held = false;
  eng.phase = 'idle';
  publish();
  if (!seq) return;
  useStore.setState({ storyStep: 0, storyVisible: false });
  showStep(0);
}

// storyActive went null from somewhere else (the Time Machine, roulette, a
// double click): stop the clock, keep the rest to whoever ended it.
function dropStory() {
  clearTimer();
  eng.seq = null;
  eng.step = 0;
  eng.pending = false;
  eng.runningSince = null;
  if (eng.phase !== 'leaving') { eng.phase = 'idle'; eng.id = null; }
  publish();
}

// The supernova's phase changed: a completed reveal applies a pending next.
export function revealPhase(p) {
  if (!eng.seq || eng.phase === 'leaving') return;
  if (p !== 'complete' && p !== 'idle') return;
  if (eng.phase === 'reveal') eng.phase = 'read';
  if (eng.pending) { eng.pending = false; showStep(eng.step + 1); }
}

function storyState() {
  const step = eng.seq ? eng.seq[eng.step] : null;
  let phase = eng.phase;
  if (phase === 'reveal' || phase === 'read') phase = revealBusy() ? 'reveal' : 'read';
  return {
    id: eng.id,
    step: eng.step,
    steps: eng.seq ? eng.seq.length : 0,
    phase,
    elapsedMs: eng.seq ? Math.round(elapsed()) : 0,
    stepMs: step ? stepMs(step) : 0,
  };
}

// A key whose target is one of these belongs to that control: the film's
// skip (App.jsx) and the story's next both leave it alone.
export const isControl = (t) => !!t && (!!t.isContentEditable ||
  (!!t.closest && !!t.closest('button, a[href], input, select, textarea')));

export default function StoryEngine() {
  useEffect(() => {
    const st0 = useStore.getState();
    if (st0.storyActive) beginStory(st0.storyActive);

    const unsubActive = useStore.subscribe(
      (s) => s.storyActive,
      (chipId) => {
        useStore.getState().setStoryCaption('');
        useStore.getState().setStoryProvenance('');
        if (!chipId) {
          useStore.getState().setStoryView(null);
          dropStory();
          return;
        }
        beginStory(chipId);
      }
    );

    // A step pushed from outside (tools/verify-ring.mjs sets storyStep).
    const unsubStep = useStore.subscribe(
      (s) => s.storyStep,
      (step) => {
        if (!eng.seq || eng.phase === 'leaving') return;
        if (step > eng.step) showStep(step);
      }
    );

    // A reveal completing applies a "next" asked for during it.
    const unsubPhase = useStore.subscribe((s) => s.supernovaPhase, revealPhase);

    const onVis = () => {
      if (!eng.seq) return;
      if (hidden()) {
        if (eng.runningSince != null) eng.accMs += now() - eng.runningSince;
        eng.runningSince = null;
        clearTimer();
      } else if (eng.runningSince == null) {
        eng.runningSince = now();
        if (!eng.pending) schedule();
      }
    };
    document.addEventListener('visibilitychange', onVis);

    const onKey = (e) => {
      if (e.key !== ' ' && e.key !== 'ArrowRight') return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (!eng.seq || eng.phase === 'leaving') return;
      const s = useStore.getState();
      if (!s.storyActive || s.overtureActive) return;
      if (isControl(e.target)) return;
      e.preventDefault();
      if (e.repeat) return;
      storyNext();
    };
    window.addEventListener('keydown', onKey);

    window.__story = {
      start(id) {
        if (eng.leaveTimer || useStore.getState().storyActive === id) {
          // Restart cleanly: the chip path is storyActive changing.
          if (eng.leaveTimer) { clearTimeout(eng.leaveTimer); eng.leaveTimer = 0; }
          eng.phase = 'idle';
          useStore.setState({ storyActive: null });
        }
        useStore.getState().setStoryActive(id);
        return storyState();
      },
      step(n) { showStep(n); return storyState(); },
      hold() { eng.held = true; clearTimer(); return storyState(); },
      state: storyState,
    };

    return () => {
      unsubActive();
      unsubStep();
      unsubPhase();
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('keydown', onKey);
      clearTimer();
      if (window.__story) delete window.__story;
    };
  }, []);

  return null;
}
