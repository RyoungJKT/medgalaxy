// The home band comes back after every experience, whatever ran before or
// under it: a story, the Time Machine (tour and scrub), the roulette and
// "One minute" and "To the edge", each opened while each other one runs, then closed. The page
// decides the band shows with homeBandVisible; so do these tests. The real
// store, the story player wired to it (connectStory) and the minute engine.
import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach, vi } from 'vitest';
import useStore from '../src/store';
import { useMinute } from '../src/minuteStore';
import { sceneRefs } from '../src/sceneRefs';
import { connectStory, leaveStory, storyState } from '../src/components/StoryEngine';
import { createMinuteEngine, settleMinute } from '../src/components/MinuteStory';
import { homeBandVisible } from '../src/components/ui/HomeBand.jsx';
import { markStarter, restoreStarter } from '../src/utils/returnFocus';

const S = () => useStore.getState();
const M = () => useMinute.getState();
const bandShown = () => homeBandVisible(S(), M().active);

const HOME = {
  overtureActive: false, uiRevealed: true, hintsShown: true, storyVisible: true,
  storyActive: null, storyStep: 0, storyCaption: '', storyProvenance: '', storyView: null,
  selectedNode: null, tmPhase: 'idle', _tmSnapshot: null, tmExitAt: 0, tmExitMode: null,
  roulettePhase: 'idle', _rouletteSnapshot: null, supernovaPhase: 'idle', supernovaTargetIdx: -1,
  activeMode: null, spotlightActive: false, spotlightCaption: '', flyTarget: null,
};

let unwire;
let engine;
beforeAll(() => { unwire = connectStory(); });
afterAll(() => { unwire(); });
beforeEach(() => {
  vi.useFakeTimers();
  useStore.setState(HOME);
  engine = createMinuteEngine({ camDist: 1120, reduced: false, low: false, shape: () => ({ portrait: false, aspect: 1.6 }) });
  sceneRefs.minuteEnd = () => engine.claim();
});
afterEach(() => {
  if (M().active) M().stop();
  engine.claim();
  settleMinute();
  sceneRefs.minuteEnd = null;
  if (S().storyActive) leaveStory();
  vi.runAllTimers();
  vi.useRealTimers();
  useStore.setState(HOME);
});

// A story in its read phase: its subject's reveal is over (no supernova runs
// in Node, so the test completes it the way SupernovaReveal would).
function playStory() {
  S().setStoryActive('killers');
  useStore.setState({ supernovaPhase: 'complete' });
}

const KINDS = {
  story: {
    play: playStory,
    running: () => !!S().storyActive,
    close: () => { leaveStory(); vi.advanceTimersByTime(3000); },
  },
  tour: {
    play: () => S().startTimeMachine(true),
    running: () => S().tmPhase === 'tour',
    // The tour's own end: the exit's opening beat, then the chrome at 1.30 s.
    close: () => { S().beginTmExit('normal'); vi.advanceTimersByTime(1300); S().tmExitChrome(); },
  },
  scrub: {
    play: () => S().startTimeMachine(false),
    running: () => S().tmPhase === 'scrub',
    close: () => S().stopTimeMachine(),
  },
  roulette: {
    play: () => S().startRoulette(),
    running: () => S().roulettePhase !== 'idle',
    close: () => S().stopRoulette(),
  },
  minute: {
    play: () => M().start(),
    running: () => M().active && M().kind === 'minute',
    close: () => M().stop(),
  },
  edge: {
    play: () => M().start('edge'),
    running: () => M().active && M().kind === 'edge',
    close: () => M().stop(),
  },
};

describe('a Time Machine press during a story (review I1)', () => {
  for (const tm of ['scrub', 'tour']) {
    it(`scenario A, ${tm}: opened mid-story, closed, the band is back`, () => {
      playStory();
      expect(bandShown()).toBe(false);
      KINDS[tm].play();
      expect(KINDS[tm].running()).toBe(true);
      expect(S().storyActive).toBe(null);
      KINDS[tm].close();
      vi.advanceTimersByTime(5000);
      expect(bandShown()).toBe(true);
    });

    it(`scenario B, ${tm}: opened in the story's leave window, the timer neither shows the row under it nor wins after`, () => {
      playStory();
      leaveStory();                      // the story ends (by itself or Escape)
      vi.advanceTimersByTime(1000);      // inside the 2.8 s leave window
      KINDS[tm].play();
      expect(KINDS[tm].running()).toBe(true);
      vi.advanceTimersByTime(3000);      // the leave timer's moment passes under it
      expect(S().storyVisible).toBe(false);
      KINDS[tm].close();
      vi.advanceTimersByTime(5000);
      expect(bandShown()).toBe(true);
    });
  }

  it('the roulette twin, scenario A', () => {
    playStory();
    KINDS.roulette.play();
    expect(KINDS.roulette.running()).toBe(true);
    KINDS.roulette.close();
    vi.advanceTimersByTime(5000);
    expect(bandShown()).toBe(true);
  });

  it('the roulette twin, scenario B', () => {
    playStory();
    leaveStory();
    vi.advanceTimersByTime(1000);
    KINDS.roulette.play();
    expect(KINDS.roulette.running()).toBe(true);
    vi.advanceTimersByTime(3000);
    expect(S().storyVisible).toBe(false);
    KINDS.roulette.close();
    vi.advanceTimersByTime(5000);
    expect(bandShown()).toBe(true);
  });
});

describe('every start action opened while each other one runs, then closed', () => {
  const names = Object.keys(KINDS);
  for (const y of names) {
    for (const x of names) {
      if (x === y) continue;
      it(`${y} pressed while ${x} runs: the band is back at home after`, () => {
        KINDS[x].play();
        expect(KINDS[x].running()).toBe(true);
        KINDS[y].play();
        if (KINDS[y].running()) KINDS[y].close();
        vi.advanceTimersByTime(5000);
        if (KINDS[x].running()) KINDS[x].close();
        vi.advanceTimersByTime(5000);
        // Whatever selected a winner or a subject leaves it to the visitor;
        // home is where nothing is selected.
        if (S().selectedNode) S().deselect();
        expect(bandShown()).toBe(true);
        expect(storyState().id).toBe(null);
      });
    }
  }
});

// Review M2: nothing else may drive the camera or the caption while a story
// keeps advancing underneath. A pick that arrives another way, or a mode
// press, ends the story cleanly first, then goes ahead.
describe('a pick or a mode press during a self-playing story (review M2)', () => {
  function endedCleanly() {
    const s = S();
    expect(s.storyActive).toBe(null);
    expect(s.storyCaption).toBe('');
    expect(s.storyProvenance).toBe('');
    expect(s.storyView).toBe(null);
    expect(storyState().id).toBe(null);
    expect(storyState().steps).toBe(0);
  }
  // The story's clock stays stopped: nothing it would have done arrives later.
  function staysEnded(check) {
    vi.advanceTimersByTime(60000);
    endedCleanly();
    check();
  }

  it('a selection from the header search', () => {
    playStory();
    const pick = 5;
    S().selectDisease(pick);
    endedCleanly();
    expect(S().selectedNode.index).toBe(pick);
    staysEnded(() => expect(S().selectedNode.index).toBe(pick));
    S().deselect();
    expect(bandShown()).toBe(true);
  });

  it('a selection in the story\'s leave window', () => {
    playStory();
    leaveStory();
    vi.advanceTimersByTime(1000);
    S().selectDisease(7);
    endedCleanly();
    staysEnded(() => expect(S().selectedNode.index).toBe(7));
    S().deselect();
    expect(bandShown()).toBe(true);
  });

  it('the story\'s own selection (its subject, at the end of the burst) keeps it playing', () => {
    playStory();
    const id = S().supernovaTargetIdx;
    S().selectDisease(id, { keepStory: true });
    expect(S().storyActive).toBe('killers');
    expect(storyState().id).toBe('killers');
  });

  for (const mode of ['explode', 'connections', 'velocity']) {
    it(`a press of the ${mode} view`, () => {
      playStory();
      useStore.setState({ selectedNode: { index: S().supernovaTargetIdx, disease: S().diseases[S().supernovaTargetIdx] } });
      S().setActiveMode(mode);
      endedCleanly();
      expect(S().activeMode).toBe(mode);
      expect(S().selectedNode).toBe(null);
      staysEnded(() => expect(S().activeMode).toBe(mode));
      S().setActiveMode(null);
      expect(bandShown()).toBe(true);
    });
  }

  it('a press of Spotlight', () => {
    playStory();
    useStore.setState({ selectedNode: { index: S().supernovaTargetIdx, disease: S().diseases[S().supernovaTargetIdx] } });
    S().setSpotlightActive(true);
    endedCleanly();
    expect(S().spotlightActive).toBe(true);
    expect(S().selectedNode).toBe(null);
    staysEnded(() => expect(S().spotlightActive).toBe(true));
    S().setSpotlightActive(false);
    expect(bandShown()).toBe(true);
  });
});

describe('focus after "To the edge"', () => {
  it('returns to the third button when the band is back and focus fell to the body', () => {
    const focused = [];
    const btn = { disabled: false, focus: () => focused.push('edge') };
    const saved = globalThis.document;
    const body = {};
    globalThis.document = { body, documentElement: {}, activeElement: body };
    try {
      markStarter('edge');
      expect(M().start('edge')).toBe(true);
      M().stop();
      const root = { querySelector: (sel) => (sel === '[data-mg-start="edge"]' ? btn : null) };
      expect(restoreStarter(root)).toBe(true);
      expect(focused).toEqual(['edge']);
    } finally {
      globalThis.document = saved;
    }
  });
});
