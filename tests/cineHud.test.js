import { describe, it, expect } from 'vitest';
import { hudRank, hudPapers, barHeight, hudTop, hudLayout, HUD } from '../src/utils/cineHud';
import { clockBlockPx } from '../src/components/MinuteStory';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const src = (name) => readFileSync(path.join(process.cwd(), 'src/components/ui', name), 'utf8');
// The body of a function or arrow assigned to `name`, by brace matching.
function bodyOf(text, name) {
  const at = text.search(new RegExp(`(const|function)\\s+${name}\\b`));
  if (at < 0) return null;
  const open = text.indexOf('{', at);
  let depth = 0;
  for (let i = open; i < text.length; i++) {
    if (text[i] === '{') depth++;
    else if (text[i] === '}' && --depth === 0) return text.slice(open, i + 1);
  }
  return null;
}

describe('hudRank', () => {
  it('names the rank and the count it is out of', () => {
    expect(hudRank(7, 153)).toEqual({ big: '7th', small: 'most studied of 153' });
  });
  it('rounds a spinning rank to the nearest place', () => {
    expect(hudRank(1.2, 153).big).toBe('1st');
    expect(hudRank(1.6, 153).big).toBe('2nd');
    expect(hudRank(12.4, 153).big).toBe('12th');
    expect(hudRank(152.7, 153).big).toBe('153rd');
  });
  it('uses th for 11, 12 and 13 in every hundred, and st, nd, rd otherwise', () => {
    const big = (r) => hudRank(r, 153).big;
    expect(big(11)).toBe('11th');
    expect(big(12)).toBe('12th');
    expect(big(13)).toBe('13th');
    expect(big(21)).toBe('21st');
    expect(big(101)).toBe('101st');
    expect(big(111)).toBe('111th');
    expect(big(113)).toBe('113th');
  });
  it('never shows a place outside 1 to n', () => {
    expect(hudRank(0.2, 153).big).toBe('1st');
    expect(hudRank(160, 153).big).toBe('153rd');
  });
  it('writes the count through fmtFull', () => {
    expect(hudRank(3, 1530).small).toBe('most studied of 1,530');
  });
});

describe('hudPapers', () => {
  it('counts research papers in the plural', () => {
    expect(hudPapers(803)).toBe('803 research papers');
    expect(hudPapers(0)).toBe('0 research papers');
  });
  it('uses the singular for one', () => {
    expect(hudPapers(1)).toBe('1 research paper');
  });
  it('groups thousands', () => {
    expect(hudPapers(1234567)).toBe('1,234,567 research papers');
  });
});

describe('barHeight', () => {
  it('is about 7 percent of the height on a computer, whole pixels', () => {
    expect(barHeight(900, false)).toBe(63);
    expect(barHeight(720, false)).toBe(50);
    expect(Number.isInteger(barHeight(777, false))).toBe(true);
    expect(barHeight(777, false) / 777).toBeCloseTo(0.07, 2);
  });
  it('is about 4.5 percent of the height on a phone, whole pixels', () => {
    expect(barHeight(844, true)).toBe(38);
    expect(barHeight(640, true)).toBe(29);
    expect(Number.isInteger(barHeight(701, true))).toBe(true);
    expect(barHeight(701, true) / 701).toBeCloseTo(0.045, 2);
  });
});

describe('the counter block on a phone fits the band the camera keeps clear', () => {
  // The camera frames its map below clockBlockPx(true) plus a margin, so the
  // block (a single row on a phone: the rank, the two lines beside it) must
  // end above that line at every phone height.
  for (const vh of [640, 700, 844, 932]) {
    it(`at ${vh} px tall`, () => {
      const bottom = hudTop(vh, true) + HUD.mobile.rowPx;
      expect(bottom).toBeLessThanOrEqual(clockBlockPx(true) + 8);
    });
  }
  it('sits below the top bar', () => {
    expect(hudTop(844, true)).toBeGreaterThan(barHeight(844, true));
    expect(hudTop(900, false)).toBeGreaterThan(barHeight(900, false));
  });
});

describe('the two components', () => {
  const bars = src('CineBars.jsx');
  const hud = src('CineHud.jsx');

  it('drive their elements in one requestAnimationFrame loop', () => {
    expect(bars).toMatch(/requestAnimationFrame\(tick\)/);
    expect(bars).toMatch(/cancelAnimationFrame/);
    expect(hud).toMatch(/useCineLoop\(mounted, draw, settle\)/);
    expect(bars).toMatch(/useCineLoop\(mounted, draw, settle\)/);
  });

  it('write styles and text through refs, never a state setter per frame', () => {
    // Each file's own frame loop body: the shared loop (tick) lives in the
    // bars file, and each component's draw is what it runs every frame.
    const loops = [['CineBars.jsx', bars, 'tick'], ['CineBars.jsx', bars, 'draw'], ['CineHud.jsx', hud, 'draw']];
    for (const [file, text, name] of loops) {
      const body = bodyOf(text, name);
      expect(body, `${file}: no ${name} body found`).toBeTruthy();
      const setters = [...text.matchAll(/const \[\w+, (set\w+)\] = useState/g)].map((m) => m[1]);
      for (const s of setters) expect(body, `${file} ${name} calls ${s}`).not.toMatch(new RegExp(`\\b${s}\\(`));
      expect(body, `${file} ${name}`).not.toMatch(/\bset[A-Z]\w*\(/);
    }
    expect(bodyOf(bars, 'draw')).toMatch(/style\.transform/);
    expect(bodyOf(hud, 'draw')).toMatch(/style\.opacity/);
    expect(bodyOf(hud, 'draw')).toMatch(/textContent/);
    // The HUD keeps no state of its own.
    expect(hud).not.toMatch(/useState/);
  });

  it('take no pointer events, and the block is aria-hidden', () => {
    expect(bars).toMatch(/pointerEvents: 'none'/);
    expect(hud).toMatch(/pointerEvents: 'none'/);
    expect(hud).toMatch(/aria-hidden="true"/);
  });

  it('use no gradient and no stripe on one edge', () => {
    for (const text of [bars, hud]) {
      expect(text).not.toMatch(/gradient/i);
      expect(text).not.toMatch(/border-?left/i);
      expect(text).not.toMatch(/backgroundClip|background-clip|WebkitTextFill/i);
    }
  });

  it('use tabular figures in IBM Plex Mono', () => {
    expect(hud).toMatch(/tabular-nums/);
    expect(hud).toMatch(/IBM Plex Mono/);
  });
});

describe('the block follows a flip between computer and phone', () => {
  const desk = hudLayout(false);
  const mob = hudLayout(true);

  it('the two layouts differ in every property that must change', () => {
    for (const k of ['left', 'display', 'alignItems', 'gap', 'height', 'transformOrigin']) {
      expect(desk.block[k], `block.${k}`).toBeDefined();
      expect(mob.block[k], `block.${k}`).toBeDefined();
      expect(desk.block[k], `block.${k}`).not.toBe(mob.block[k]);
    }
    expect(desk.rank.fontSize).not.toBe(mob.rank.fontSize);
    expect(desk.rank.textAlign).not.toBe(mob.rank.textAlign);
    expect(desk.col.marginTop).not.toBe(mob.col.marginTop);
    expect(desk.transform(1)).not.toBe(mob.transform(1));
    expect(mob.transform(1.06)).toBe('translateX(-50%) scale(1.06)');
    expect(desk.transform(1.06)).toBe('scale(1.06)');
  });

  it('both layouts name the same properties, so applying one overwrites the other', () => {
    for (const part of ['block', 'rank', 'col', 'line1', 'line2']) {
      expect(Object.keys(desk[part]).sort(), part).toEqual(Object.keys(mob[part]).sort());
    }
  });

  it('the component applies the whole layout on a flip and rewrites the transform', () => {
    const hud = src('CineHud.jsx');
    const fit = bodyOf(hud, 'fit');
    expect(fit).toBeTruthy();
    expect(fit).toMatch(/isMob\(\)/);
    expect(fit).toMatch(/hudLayout\(mob\)/);
    expect(fit).toMatch(/applyLayout\(/);
    expect(fit).toMatch(/shown\.current\.sc = -1/);
    expect(hud).toMatch(/addEventListener\('resize', fit\)/);
    // The frame loop takes its transform from the applied layout, never from
    // a separate test of the frame.
    expect(bodyOf(hud, 'draw')).toMatch(/layoutRef\.current\.transform\(/);
    expect(bodyOf(hud, 'draw')).not.toMatch(/isMob|mobRef/);
    // The render starts from the same layout.
    expect(hud).toMatch(/const L = hudLayout\(mob\)/);
    for (const part of ['block', 'rank', 'col', 'line1', 'line2']) expect(hud).toMatch(new RegExp(`L\\.${part}\\b`));
  });
});

describe('the two bars are the same dark on screen', () => {
  it('are drawn in the caption shade colour', () => {
    const bars = src('CineBars.jsx');
    const cap = src('OvertureCaption.jsx');
    expect(cap).toMatch(/rgba\(3, 4, 9, 0\.86\)/);
    expect(bars).toMatch(/const BAR = 'rgb\(3, 4, 9\)'/);
    expect(bars).toMatch(/background: BAR/);
  });
});
