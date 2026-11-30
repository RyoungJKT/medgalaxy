import { describe, it, expect } from 'vitest';
import { sceneRefs } from '../src/sceneRefs';
import { fpsLine } from '../src/components/ui/FpsMeter';

// The frame readout (?fps=1). When the load governor found a display capped
// below the budget and returned to level 0, the line says so.
describe('fpsLine', () => {
  it('prints "level 0 (display capped)" in place of "level 0" when the governor found a capped display', () => {
    const saved = { ...sceneRefs.load };
    try {
      sceneRefs.load.level = 0;
      sceneRefs.load.capped = false;
      expect(fpsLine()).toContain('· level 0 ·');
      expect(fpsLine()).not.toContain('capped');
      sceneRefs.load.capped = true;
      expect(fpsLine()).toContain('· level 0 (display capped) ·');
      sceneRefs.load.level = 2;
      sceneRefs.load.capped = false;
      expect(fpsLine()).toContain('· level 2 ·');
    } finally {
      Object.assign(sceneRefs.load, saved);
    }
  });
});
