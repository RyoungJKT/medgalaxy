import React, { useEffect } from 'react';
import useStore from '../../store';
import { isMob } from '../../utils/helpers';
import { markStarter } from '../../utils/returnFocus';

const chips = [
  { id: 'researched', label: 'Most Researched' },
  { id: 'killers', label: 'Biggest Killers' },
  { id: 'forgotten', label: 'Forgotten Diseases' },
  { id: 'silent', label: 'Silent Killers' },
  { id: 'richpoor', label: 'Rich vs Poor' },
  { id: 'mismatch', label: 'See the Mismatch' },
];

// The seven chapters on the number row: the six story chips above, in order,
// then Galaxy Roulette. Keyed off ids, not JSX, so the Task 4 (2026-09-10
// plan) keyboard handler below can fire the same chapters the mouse does.
const CHIPS = [...chips.map(c => c.id), 'roulette'];

const chipBtnStyle = {
  // Outlined: the two buttons above the row are the page's only filled
  // controls (HomeBand.jsx); the chips keep a faint dark ground so their
  // labels read over the spheres.
  borderRadius: 8, border: '1px solid rgba(255,255,255,0.22)',
  background: 'rgba(10,16,30,0.55)', color: '#e2e8f0',
  cursor: 'pointer', fontFamily: 'inherit',
  transition: 'background 0.2s, box-shadow 0.3s, border-color 0.3s',
};

const hIn = e => {
  const s = e.currentTarget.style;
  s.boxShadow = '0 0 8px 1px rgba(57,255,20,0.4), 0 0 20px 3px rgba(57,255,20,0.15)';
  s.borderColor = 'rgba(57,255,20,0.6)';
};
const hOut = e => {
  const s = e.currentTarget.style;
  s.boxShadow = 'none';
  s.borderColor = 'rgba(255,255,255,0.22)';
};
const rHIn = e => {
  const s = e.currentTarget.style;
  s.boxShadow = '0 0 8px 1px rgba(245,158,11,0.5), 0 0 20px 3px rgba(245,158,11,0.2)';
  s.borderColor = 'rgba(245,158,11,0.7)';
};
const rHOut = e => {
  const s = e.currentTarget.style;
  s.boxShadow = 'none';
  s.borderColor = 'rgba(255,255,255,0.22)';
};

// The story row, laid out by HomeBand (src/components/ui/HomeBand.jsx), which
// owns where the row sits and when it is on screen.
export default function StoryChips({ mob = isMob() }) {
  const roulettePhase = useStore(s => s.roulettePhase);
  const setStoryActive = useStore(s => s.setStoryActive);
  const startRoulette = useStore(s => s.startRoulette);
  const isRouletteActive = roulettePhase !== 'idle';

  // What each chip does, keyed by id: the six chips above set the story,
  // roulette starts the takeover (reading live state, not a render-scoped
  // flag, so it stays correct however long after mount it fires).
  const fireChip = (id) => {
    if (id === 'roulette') {
      if (useStore.getState().roulettePhase === 'idle') startRoulette();
      return;
    }
    setStoryActive(id);
  };

  // Task 4 (2026-09-10 plan): the seven chapters on the number row, while the
  // row is mounted (HomeBand mounts it only on home) and nothing else owns
  // the keyboard.
  useEffect(() => {
    const onKey = (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const t = e.target;
      const tag = t && t.tagName;
      if (t && (tag === 'INPUT' || tag === 'TEXTAREA' || t.isContentEditable)) return;
      const n = Number(e.key);
      if (!(n >= 1 && n <= CHIPS.length)) return;
      const s = useStore.getState();
      if (!s.storyVisible || !s.uiRevealed || s.overtureActive || s.tmPhase !== 'idle' ||
          s.activeMode || s.methodologyOpen || s.roulettePhase !== 'idle' || s.storyActive ||
          s.selectedNode) return;
      e.preventDefault();
      fireChip(CHIPS[n - 1]);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Under 1100 px the row's side padding narrows so the seven chips still fit
  // on one line at 1040 px.
  const pad = mob ? '6px 4px' : (typeof window !== 'undefined' && window.innerWidth < 1100 ? '8px 11px' : '8px 16px');
  const btn = { ...chipBtnStyle, padding: pad, fontSize: mob ? 10 : 12, lineHeight: mob ? 1.2 : undefined };

  return (
    <div className="home-band-chips" style={{
      display: mob ? 'grid' : 'flex',
      gridTemplateColumns: mob ? 'repeat(4,1fr)' : undefined,
      gap: mob ? 6 : 10, fontFamily: 'IBM Plex Mono,monospace',
      width: mob ? '100%' : 'max-content',
      // A desktop frame too narrow for the row wraps it, centred, rather than
      // running it off both edges.
      maxWidth: '100%', flexWrap: mob ? undefined : 'wrap', justifyContent: 'center',
    }}>
      {chips.map((c, i) => (
        <button
          key={c.id}
          data-mg-start={`story:${c.id}`}
          onClick={() => { markStarter(`story:${c.id}`); fireChip(c.id); }}
          title={`Press ${i + 1}`}
          style={btn}
          onMouseEnter={hIn}
          onMouseLeave={hOut}
        >{c.label}</button>
      ))}
      <button
        onClick={() => fireChip('roulette')}
        disabled={isRouletteActive}
        title={`Press ${chips.length + 1}`}
        style={{
          ...btn,
          color: isRouletteActive ? '#f59e0b' : '#e2e8f0',
          borderColor: isRouletteActive ? 'rgba(245,158,11,0.5)' : 'rgba(255,255,255,0.22)',
          opacity: isRouletteActive ? 0.7 : 1,
        }}
        onMouseEnter={rHIn}
        onMouseLeave={rHOut}
      >{isRouletteActive ? 'Spinning...' : 'Galaxy Roulette'}</button>
    </div>
  );
}
