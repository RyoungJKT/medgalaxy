import React, { useSyncExternalStore } from 'react';
import useStore from '../../store';
import { isMob } from '../../utils/helpers';
import { DUR } from '../../utils/motion';
import { storyNext, subscribeStory, storySnapshot } from '../StoryEngine';

// The border breathes in a CSS animation, not in a frame loop. It animates
// border-color, which is not a compositor property: the browser repaints the
// caption box (a small layer) on each step of the cycle, with no layout and
// no script. Its cycle is four world beats; reduced motion holds it still.
const PULSE_MS = DUR.world * 4;
const CSS = `
@keyframes mgStoryPulse {
  0%, 100% { border-color: rgba(255,255,255,0.15); }
  50% { border-color: rgba(255,255,255,0.5); }
}
[data-story-caption] { animation: fadeIn ${DUR.mid}ms ease forwards, mgStoryPulse ${PULSE_MS}ms ease-in-out infinite; }
@media (prefers-reduced-motion: reduce) {
  [data-story-caption] { animation: fadeIn ${DUR.mid}ms ease forwards; }
}
`;

export default function StoryCaption() {
  const storyCaption = useStore(s => s.storyCaption);
  const storyProvenance = useStore(s => s.storyProvenance);
  const { step, steps } = useSyncExternalStore(subscribeStory, storySnapshot);

  if (!storyCaption) return null;
  const mob = isMob();

  return (
    <div
      key={storyCaption}
      data-story-caption=""
      onClick={() => storyNext()}
      style={{
        position: 'absolute', bottom: mob ? 90 : 110, left: '50%', transform: 'translateX(-50%)',
        zIndex: 46, background: 'rgba(10,16,30,0.95)', backdropFilter: 'blur(16px)',
        border: '1px solid rgba(255,255,255,0.15)', borderRadius: 12,
        padding: mob ? '14px 20px' : '18px 32px',
        // Same shrink-to-fit width bug as HintChips/OvertureCaption/TimeRail
        // (Task 17 report section 2): an absolutely positioned box centered
        // via left:50%/translateX(-50%) with width left auto resolves its
        // Chromium shrink-to-fit width to ~half the containing block, not the
        // content's natural width. Invisible at 1440px, wraps short captions
        // word-per-line at 375px. max-content sizes the card to its content;
        // the maxWidth below still caps genuinely long captions.
        width: 'max-content',
        fontFamily: 'IBM Plex Mono,monospace', fontSize: mob ? 18 : 22,
        color: '#f1f5f9', whiteSpace: mob ? 'normal' : 'nowrap',
        maxWidth: mob ? '92vw' : 'none', textAlign: 'center',
        cursor: 'pointer', opacity: 0,
        letterSpacing: '0.01em', lineHeight: 1.5,
        pointerEvents: 'auto',
      }}
    >
      <style>{CSS}</style>
      {storyCaption.split('\n').map((line, i) => (
        <div key={i} style={i === 0 ? { fontWeight: 600 } : { fontSize: mob ? 14 : 17, color: '#cbd5e1', marginTop: 4 }}>
          {line}
        </div>
      ))}
      {storyProvenance && (
        <div style={{ color: '#64748b', fontSize: 9, marginTop: 8, letterSpacing: '0.02em' }}>{storyProvenance}</div>
      )}
      {steps > 1 && (
        <div aria-hidden="true" data-story-dots="" style={{ display: 'flex', justifyContent: 'center', gap: 6, marginTop: 12 }}>
          {Array.from({ length: steps }, (_, i) => (
            <span key={i} data-on={i === step ? '1' : '0'} style={{
              width: 6, height: 6, borderRadius: '50%', boxSizing: 'border-box',
              border: '1px solid rgba(203,213,225,0.7)',
              background: i === step ? '#cbd5e1' : 'transparent',
            }} />
          ))}
        </div>
      )}
      <div style={{ color: '#cbd5e1', fontSize: mob ? 13 : 15, marginTop: 10, letterSpacing: '0.03em' }}>
        {mob ? 'tap for next' : 'space for next, esc to exit'}
      </div>
    </div>
  );
}
