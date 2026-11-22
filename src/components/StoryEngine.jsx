import { useEffect, useRef } from 'react';
import useStore from '../store';
import { fmtFull, fmtWord, ppd, trendLabel, ratioStr as ppdStr } from '../utils/captions';
import { storyProvenance } from '../utils/storyProvenance';
import { storyViewFor } from '../utils/storyView';

// ─── Story sequences keyed by chipId ─────────────────────────────────────────
// Every numeral below is derived at render time from live disease data
// (papers/mortality/trend), so a weekly PubMed refresh can never leave a
// stale figure baked into a caption string.
function buildSequences(idMap, diseases) {
  const find = (id) => idMap[id];
  const d = (id) => diseases[idMap[id]];
  return {
    researched: [
      { id: find('breast-cancer'), supernova: true, kind: 'papers', caption: `Breast Cancer\n${fmtFull(d('breast-cancer').papers)} published papers` },
      { id: find('lung-cancer'), supernova: true, kind: 'papers', caption: `Lung Cancer\n${fmtFull(d('lung-cancer').papers)} published papers` },
      { id: find('type-2-diabetes'), supernova: true, kind: 'papers', caption: `Type 2 Diabetes\n${fmtFull(d('type-2-diabetes').papers)} published papers` },
      { kind: 'none', caption: 'Science is paying attention here.' },
    ],
    killers: [
      { id: find('heart-disease'), supernova: true, kind: 'deaths', caption: `Heart Disease\n${fmtWord(d('heart-disease').mortality)} deaths every year` },
      { id: find('stroke'), supernova: true, kind: 'deaths', caption: `Stroke\n${fmtWord(d('stroke').mortality)} deaths every year` },
      { id: find('copd'), supernova: true, kind: 'deaths', caption: `COPD\n${fmtWord(d('copd').mortality)} deaths every year` },
      { kind: 'none', caption: 'Each of these alone outranks entire categories of disease.' },
    ],
    forgotten: [
      { id: find('rotavirus'), supernova: true, kind: 'deaths', caption: `Rotavirus\n${fmtFull(d('rotavirus').mortality)} children die yearly, ${trendLabel(d('rotavirus').trend)}` },
      { id: find('tetanus'), supernova: true, kind: 'deaths', caption: `Tetanus\n${fmtFull(d('tetanus').mortality)} deaths yearly, ${trendLabel(d('tetanus').trend)}` },
      { id: find('hepatitis-c'), supernova: true, kind: 'deaths', caption: `Hepatitis C\n${fmtFull(d('hepatitis-c').mortality)} deaths yearly, ${trendLabel(d('hepatitis-c').trend)}` },
      { kind: 'none', caption: 'And the world is looking away.' },
    ],
    silent: [
      { id: find('rheumatic-heart-disease'), supernova: true, kind: 'deaths', caption: `Rheumatic Heart Disease\n${fmtFull(d('rheumatic-heart-disease').mortality)} deaths, only ${fmtFull(d('rheumatic-heart-disease').papers)} papers` },
      { id: find('norovirus'), supernova: true, kind: 'deaths', caption: `Norovirus\n${fmtFull(d('norovirus').mortality)} deaths, only ${fmtFull(d('norovirus').papers)} papers` },
      { id: find('pertussis'), supernova: true, kind: 'deaths', caption: `Pertussis\n${fmtFull(d('pertussis').mortality)} deaths, only ${fmtFull(d('pertussis').papers)} papers` },
      { id: find('rotavirus'), supernova: true, kind: 'deaths', caption: `Rotavirus\n${fmtFull(d('rotavirus').mortality)} child deaths, ${trendLabel(d('rotavirus').trend)}` },
      { kind: 'none', caption: 'Almost no one is studying why.' },
    ],
    richpoor: [
      { id: find('cystic-fibrosis'), supernova: true, kind: 'ratio', caption: `Cystic Fibrosis\n${ppdStr(ppd(d('cystic-fibrosis')))} papers per death, wealthy nations` },
      { id: find('multiple-sclerosis'), supernova: true, kind: 'ratio', caption: `Multiple Sclerosis\n${ppdStr(ppd(d('multiple-sclerosis')))} papers per death, wealthy nations` },
      { id: find('tuberculosis'), supernova: true, kind: 'ratio', caption: `Tuberculosis\n${ppdStr(ppd(d('tuberculosis')))} papers per death, ${fmtWord(d('tuberculosis').mortality)} die yearly` },
      { id: find('malaria'), supernova: true, kind: 'ratio', caption: `Malaria\n${ppdStr(ppd(d('malaria')))} papers per death, ${fmtWord(d('malaria').mortality)} die yearly` },
      { kind: 'none', caption: 'Where you are born decides\nhow much science fights for your life.' },
    ],
    mismatch: [
      { id: find('cystic-fibrosis'), supernova: true, kind: 'ratio', caption: `Cystic Fibrosis\n${fmtFull(d('cystic-fibrosis').papers)} papers for ${fmtFull(d('cystic-fibrosis').mortality)} deaths` },
      { id: find('rheumatic-heart-disease'), supernova: true, kind: 'ratio', caption: `Rheumatic Heart Disease\n${fmtFull(d('rheumatic-heart-disease').papers)} papers for ${fmtFull(d('rheumatic-heart-disease').mortality)} deaths` },
      { kind: 'none', caption: `A ${fmtFull(Math.round(ppd(d('cystic-fibrosis')) / ppd(d('rheumatic-heart-disease'))))}x research gap.\nNow toggle Mortality at the top of the page.` },
    ],
  };
}

function showStep(sr) {
  const seq = sr.seq;
  if (!seq || sr.step >= seq.length) {
    // Done: cinematic exit — clear caption and pull back immediately
    useStore.getState().setStoryCaption('');
    useStore.getState().setStoryProvenance('');
    useStore.getState().setStoryView(null);
    sr.seq = null;
    sr.step = 0;

    // Slow pull-back to default view — also clean up supernova dust
    useStore.setState({ selectedNode: null, supernovaTargetIdx: -1 });
    useStore.getState().setFlyTarget({
      position: [0, 0, 0],
      radius: null,
      duration: 3.0,
    });

    // Restore story chips after camera has settled
    setTimeout(() => {
      useStore.setState({ storyActive: null, storyStep: 0, storyVisible: true });
    }, 2800);
    return;
  }

  const s = seq[sr.step];
  useStore.getState().setStoryView(storyViewFor(s.kind || 'none', useStore.getState().storyView));
  useStore.getState().setStoryCaption(s.caption || '');

  const dz = s.id !== undefined ? useStore.getState().diseases[s.id] : null;
  useStore.getState().setStoryProvenance(storyProvenance(s.kind || 'none', dz));

  if (s.id !== undefined) {
    if (s.supernova) {
      // Dramatic supernova reveal — triggerSupernova with keepStory flag
      useStore.getState().triggerSupernova(s.id, { keepStory: true });
    } else {
      // Select node, then override flyTarget with a slower cinematic duration
      useStore.getState().selectDisease(s.id);
      const ft = useStore.getState().flyTarget;
      if (ft) {
        useStore.getState().setFlyTarget({ ...ft, duration: 2.0 });
      }
    }
  }
}

export default function StoryEngine() {
  const stateRef = useRef({ seq: null, step: 0 });

  useEffect(() => {
    // When a story chip is clicked, build sequence and show first step
    const unsubActive = useStore.subscribe(
      (s) => s.storyActive,
      (chipId) => {
        const sr = stateRef.current;

        // Reset caption
        useStore.getState().setStoryCaption('');
        useStore.getState().setStoryProvenance('');

        if (!chipId) {
          useStore.getState().setStoryView(null);
          sr.seq = null;
          sr.step = 0;
          return;
        }

        // Build sequence and show first step
        const { idMap, diseases } = useStore.getState();
        const sequences = buildSequences(idMap, diseases);
        sr.seq = sequences[chipId];
        sr.step = 0;

        if (!sr.seq) return;

        useStore.setState({ storyStep: 0, storyVisible: false });
        showStep(sr);
      }
    );

    // When user clicks caption ("click to continue"), advance to next step
    const unsubStep = useStore.subscribe(
      (s) => s.storyStep,
      (step) => {
        const sr = stateRef.current;
        if (!sr.seq) return;
        // Only advance if the store step is ahead of our internal step
        if (step > sr.step) {
          sr.step = step;
          showStep(sr);
        }
      }
    );

    return () => {
      unsubActive();
      unsubStep();
    };
  }, []);

  return null;
}
