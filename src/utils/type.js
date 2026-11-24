// The two typefaces of the card beside a selected disease, the side panel and
// the box that follows the pointer. Their words are in IBM Plex Sans and their
// figures in IBM Plex Mono, the font of the rest of the site (the two were
// drawn as one family).
//
// index.html asks for IBM Plex Sans at weights 400 and 600 only. A third
// weight set on these words would be drawn with the nearer of those two, so
// tests/typeFaces.test.js holds the three components to them.
export const SANS = "'IBM Plex Sans', system-ui, -apple-system, 'Segoe UI', sans-serif";
export const MONO = "'IBM Plex Mono', monospace";
