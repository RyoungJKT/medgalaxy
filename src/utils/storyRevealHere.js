import { TIER } from './tiers';
import { storyReveal } from './revealStyles';

// The reveal stories play on this device, decided once at load: Dust gathers,
// or the old reveal on phones and with "reduce motion" switched on
// (src/utils/revealStyles.js). The reveal engine and the story's clock both
// read it, so the name and the caption's timing agree.
const reducedMotion = typeof window !== 'undefined' && !!window.matchMedia
  && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export const STORY_REVEAL_HERE = storyReveal({ reducedMotion, phone: TIER === 'LOW' });
