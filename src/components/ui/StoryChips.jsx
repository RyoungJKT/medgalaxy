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

// The six chapters on the number row: the story chips above, in order. Keyed
// off ids, not JSX, so the keyboard handler below can fire the same chapters
// the mouse does.
const CHIPS = chips.map(c => c.id);

const chipBtnStyle = {
  // Outlined: the "One minute" button at the head of the row is the page's
  // only filled control (HomeBand.jsx); the chips keep a faint dark ground so
  // their labels read over the spheres.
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

// The story row. HomeBand (src/components/ui/HomeBand.jsx) owns where the row
// sits and when it is on screen, and hands in `lead`, the filled "One minute"
// button that heads the row.
export default function StoryChips({ mob = isMob(), lead = null }) {
  const setStoryActive = useStore(s => s.setStoryActive);

  // What each chip does, keyed by id: it sets the story.
  const fireChip = (id) => { setStoryActive(id); };

  // Task 4 (2026-09-10 plan): the six chapters on the number row, while the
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
          s.activeMode || s.methodologyOpen || s.storyActive ||
          s.selectedNode) return;
      e.preventDefault();
      fireChip(CHIPS[n - 1]);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // The chips' side padding narrows with the window, so the lead button and
  // the six chips fit on one line from 1040 px up (the row is 986 px wide at
  // 8 px, 1022 px at 11 px and 1082 px at 16 px).
  const w = typeof window !== 'undefined' ? window.innerWidth : 1440;
  const pad = mob ? '6px 4px' : (w < 1100 ? '8px 8px' : (w < 1180 ? '8px 11px' : '8px 16px'));
  // A phone's chips keep one height (38 px) whether their label takes one line
  // or two.
  const btn = { ...chipBtnStyle, padding: pad, fontSize: mob ? 10 : 12, lineHeight: mob ? 1.2 : undefined, minHeight: mob ? 38 : undefined };

  return (
    // A touch screen's row is a grid whose columns follow the width
    // (.home-band-touch, index.css): three chips to a line under the lead
    // button on a phone held upright, one line from 800 px.
    <div className={mob ? 'home-band-chips home-band-touch' : 'home-band-chips'} style={{
      display: mob ? 'grid' : 'flex',
      gap: mob ? 6 : 10, fontFamily: 'IBM Plex Mono,monospace',
      width: mob ? '100%' : 'max-content',
      // A desktop frame too narrow for the row wraps it, centred, rather than
      // running it off both edges. Every item takes the row's height.
      maxWidth: '100%', flexWrap: mob ? undefined : 'wrap', justifyContent: 'center',
      alignItems: 'stretch',
    }}>
      {lead}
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
    </div>
  );
}
