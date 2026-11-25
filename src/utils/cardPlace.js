// Where the card that opens beside a selected disease stands
// (ui/CompareCards.jsx). The card follows its sphere every frame, and a sphere
// at rest never stops moving: it idles a few pixels a second. So the place is
// never rounded. A place snapped to whole pixels stands still for several
// frames and then jumps one, and the card stutters beside a sphere that
// glides. Only the width is in whole pixels: the words are laid out in it.
// Pure: CSS px in, CSS px out.

// The card's full width, and the least it gives way to in a narrow window,
// where the sphere and its label come first.
export const CARD_W = 380;
export const CARD_MIN = 300;
// The least distance between the card and the window's left or right edge.
export const CARD_EDGE = 12;
// Edge clearances for the card's top and bottom: the header's two rows end
// about 76 px down, the story row starts 84 px above the window's foot. Both
// plus a margin.
export const TOP_CLEAR = 84;
export const BOTTOM_CLEAR = 92;

// The card's width when its right edge aims at `ax` in a window `vw` wide.
export function cardWidth(ax, vw) {
  return Math.max(CARD_MIN, Math.min(CARD_W, Math.round(ax) - CARD_EDGE, vw - 2 * CARD_EDGE));
}

// The card's left and top for a card `w` by `h` whose right edge aims at `ax`
// and whose middle aims at `ay`, in a window `vw` by `vh`. Kept fully on
// screen: never past the left or right edge, never over the header rows or
// the story row. In a window too short for the card it stands in the middle
// of the room there is.
export function cardPlace(ax, ay, w, h, vw, vh) {
  const right = Math.max(Math.min(vw - CARD_EDGE, ax), w + CARD_EDGE);
  const lo = TOP_CLEAR + h / 2;
  const hi = vh - BOTTOM_CLEAR - h / 2;
  const middle = hi >= lo ? Math.min(Math.max(ay, lo), hi) : (TOP_CLEAR + vh - BOTTOM_CLEAR) / 2;
  return { left: right - w, top: middle - h / 2 };
}
