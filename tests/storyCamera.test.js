import { describe, it, expect } from 'vitest';
import app from '../src/App.jsx?raw';
import labels from '../src/components/NodeLabels.jsx?raw';
import caption from '../src/components/ui/StoryCaption.jsx?raw';
import lift from '../src/components/StoryLift.jsx?raw';
import glow from '../src/components/GlowSprites.jsx?raw';
import { storyLiftFor, storySphereShare, liftStep, LIFT_MAX, LIFT_MARGIN, LIFT_HALO } from '../src/utils/storyLift.js';
import { nearCamApply, STORY_NEAR } from '../src/components/StoryNearCam.jsx';
import { FRAME_RADII, FRAME_RADII_MOBILE } from '../src/utils/framing.js';
import { MN } from '../src/utils/constants.js';

// A short story shows its disease as a full sphere, whatever its death count,
// and its caption never stands over that sphere.
describe('how close a story\'s camera may come', () => {
  it('is close enough for the smallest sphere, framed from eight of its radii', () => {
    expect(STORY_NEAR).toBeLessThanOrEqual(MN * FRAME_RADII);
    expect(STORY_NEAR).toBeGreaterThan(1);   // the camera's near plane
  });
  it('lowers the controls\' nearest distance for the story and puts it back after', () => {
    const ctl = { minDistance: 50 };
    let saved = nearCamApply(ctl, true, null);
    expect(ctl.minDistance).toBe(STORY_NEAR);
    expect(saved).toBe(50);
    // A second story starting while the first still holds it changes nothing.
    saved = nearCamApply(ctl, true, saved);
    expect(saved).toBe(50);
    saved = nearCamApply(ctl, false, saved);
    expect(ctl.minDistance).toBe(50);
    expect(saved).toBe(null);
    // Ending twice, or with no controls yet, is harmless.
    expect(nearCamApply(ctl, false, null)).toBe(null);
    expect(ctl.minDistance).toBe(50);
    expect(nearCamApply(null, true, null)).toBe(null);
  });
  it('never raises a limit that is already lower', () => {
    const ctl = { minDistance: 1 };
    const saved = nearCamApply(ctl, true, null);
    expect(ctl.minDistance).toBe(1);
    nearCamApply(ctl, false, saved);
    expect(ctl.minDistance).toBe(1);
  });
});

describe('the scene moves up when the caption would stand over the sphere', () => {
  it('a story\'s sphere fills about 22 percent of the frame\'s height on a computer, 14 on a phone', () => {
    expect(2 * storySphereShare(false)).toBeCloseTo(0.218, 2);
    expect(2 * storySphereShare(true)).toBeCloseTo(0.145, 2);
    expect(FRAME_RADII).toBe(8);
    expect(FRAME_RADII_MOBILE).toBe(12);
  });
  it('does not move with room to spare, or with no caption', () => {
    expect(storyLiftFor({ height: 982, captionTop: 690 })).toBe(0);
    expect(storyLiftFor({ height: 720, captionTop: -1 })).toBe(0);
    expect(storyLiftFor({ height: 0, captionTop: 300 })).toBe(0);
  });
  it('moves by just enough to put the sphere, its dots and a margin above the caption', () => {
    const height = 720, captionTop = 427;
    const up = storyLiftFor({ height, captionTop });
    expect(up).toBeGreaterThan(0);
    const edge = height / 2 - up + storySphereShare(false) * height * LIFT_HALO;
    expect(captionTop - edge).toBeCloseTo(LIFT_MARGIN, 5);
  });
  it('moves further on a short phone screen, but never past its limit', () => {
    const a = storyLiftFor({ height: 664, captionTop: 317, mobile: true });
    const b = storyLiftFor({ height: 640, captionTop: 272, mobile: true });
    expect(b).toBeGreaterThan(a);
    expect(storyLiftFor({ height: 640, captionTop: 40, mobile: true })).toBeCloseTo(LIFT_MAX * 640, 5);
  });
  it('eases there and lands exactly', () => {
    let v = 0;
    for (let k = 0; k < 400; k++) v = liftStep(v, 37, 1 / 60);
    expect(v).toBe(37);
    expect(liftStep(0, 37, 1 / 60)).toBeGreaterThan(0);
    expect(liftStep(0, 37, 1 / 60)).toBeLessThan(37);
    expect(liftStep(12, 12, 1 / 60)).toBe(12);
  });
});

describe('the wiring', () => {
  it('both are mounted with the story\'s reveal', () => {
    expect(app).toMatch(/<StoryNearCam \/>/);
    expect(app).toMatch(/<StoryLift \/>/);
  });
  it('the move is a view offset on the camera, cleared when it is back at zero', () => {
    expect(lift).toMatch(/camera\.setViewOffset\(size\.width, size\.height, 0, cur\.current, size\.width, size\.height\)/);
    expect(lift).toMatch(/camera\.clearViewOffset\(\)/);
  });
  it('the caption says where its top edge stands, and clears it when it goes', () => {
    expect(caption).toMatch(/sceneRefs\.storyCaptionTop = el\.getBoundingClientRect\(\)\.top - p\.top;/);
    expect(caption).toMatch(/sceneRefs\.storyCaptionTop = -1; \};/);
  });
  it('in a story the name sits above the sphere as drawn, not above its size by research papers', () => {
    expect(labels).toMatch(/const blockR = storeState\.storyActive \? edgeS : Math\.max\(screenR, edgeS\);/);
  });
  it('in a story a halo is no wider than its sphere as drawn allows', () => {
    expect(glow).toMatch(/haloScale\(baseScale\[k\], inStory && fd && !flying \? fd\[idx \* 4 \+ 3\] : -1\)/);
    expect(glow).toMatch(/const tight = drawnR \* HALO_K;\n\s+return tight < base \? tight : base;/);
  });
});
