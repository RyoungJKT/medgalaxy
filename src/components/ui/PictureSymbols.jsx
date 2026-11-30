import React from 'react';
import { symbolSize } from '../../utils/cardPicture';
import { DUR } from '../../utils/motion';

// The two symbols of "the picture": a page for one research paper, a person
// for one death. The card beside a selected disease draws them
// (CompareCards.jsx), and so does a short story's caption (StoryCaption.jsx),
// so a research paper and a death look the same wherever they are counted.
export const PAPER = '#dbe4f0';
export const EMBER = '#ffb057';

// Both symbols are drawn in a 12 by 15 box.
export const PAGE = (
  <>
    <path d="M1.2 0h6.3L12 4.4v9.4c0 .7-.5 1.2-1.2 1.2H1.2C.5 15 0 14.5 0 13.8V1.2C0 .5.5 0 1.2 0z" fill="currentColor" />
    <path d="M7.5 0v3.2c0 .7.5 1.2 1.2 1.2H12z" fill="#04060c" opacity="0.35" />
  </>
);
export const PERSON = (
  <>
    <circle cx="6" cy="3.3" r="3.1" fill="currentColor" />
    <path d="M0 15c0-4.3 2.5-7.3 6-7.3s6 3 6 7.3z" fill="currentColor" />
  </>
);

// One row of symbols. Symbol k shows once the row's --n has passed it, so the
// count-in moves one number on the row and re-renders no symbol. Where a
// browser cannot work that out, every symbol simply shows. `size` replaces
// the card's own sizes; `style` is added to the row.
export const Symbols = React.memo(function Symbols({ shape, color, count, still, rowRef, size, style }) {
  const { w, h, gap } = size || symbolSize(count);
  const items = [];
  for (let k = 0; k < count; k++) {
    items.push(
      <svg key={k} aria-hidden="true" viewBox="0 0 12 15" width={w} height={h} style={{
        flex: 'none', color,
        opacity: `clamp(0, calc(var(--n, ${still ? count : 0}) - ${k}), 1)`,
        transition: still ? 'none' : `opacity ${DUR.tick}ms linear`,
      }}>{shape}</svg>,
    );
  }
  return <div ref={rowRef} style={{ display: 'flex', flexWrap: 'wrap', gap, ...style }}>{items}</div>;
});
