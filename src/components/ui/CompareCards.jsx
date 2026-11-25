import React, { useEffect, useId, useLayoutEffect, useRef, useState, useMemo } from 'react';
import * as THREE from 'three';
import useStore from '../../store';
import { CC } from '../../utils/constants';
import { nR, isMob } from '../../utils/helpers';
import { glossOf, plainName } from '../../content/plainWords';
import { isShortName } from '../../content/shortNames';
import { DUR, CARD_PICTURE } from '../../utils/motion';
import { cardModel, topLinks, selectedLabelHalfWidth } from '../../utils/cardPicture';
import { CARD_W, TOP_CLEAR, BOTTOM_CLEAR, cardWidth, cardPlace, widthAim, steadyWidth } from '../../utils/cardPlace';
import { IDLE_REACH, withinIdle } from '../../utils/idle';
import { Symbols, PAGE, PERSON, PAPER, EMBER } from './PictureSymbols';
// The card's words are in IBM Plex Sans and its figures in IBM Plex Mono.
import { SANS, MONO } from '../../utils/type';
import { sceneRefs } from '../../sceneRefs';

// The card that opens beside a selected disease ("The picture"). It compares
// one disease with itself: its research papers from all years drawn against
// its deaths in one year, one symbol each, under the sentence that says the
// same thing, then the two figures and the diseases it is most often studied
// together with. What it says comes from utils/cardPicture.js.

const pv = new THREE.Vector3();
const pr = new THREE.Vector3();

// The tallest card at its full width is about 520 px (the 148 symbols of
// Leprosy). In a window with little more room than that, the card drops its
// name, which the sphere's own label and the side panel already show, and
// closes up its spacing.
const COMPACT_BELOW = 540;
const ROOMY = { pad: '18px 20px', picture: '12px 0 9px', rows: 11, rule: '14px 0', facts: 10, links: 14 };
const TIGHT = { pad: '14px 20px', picture: '8px 0 6px', rows: 8, rule: '10px 0', facts: 6, links: 10 };
// The gap between the card and the sphere, or the sphere's own label where
// that reaches further left.
const GAP = 16;

const INK = '#e2e8f0';
const INK2 = '#cbd5e1';
const MUTE = '#94a3b8';
const NOTE = { fontSize: 13, color: MUTE, lineHeight: 1.5, textWrap: 'balance' };
const TREND = { 1: '#4ade80', '-1': '#f87171', 0: MUTE };

// The two rows of symbols. They count in together each time the card opens on
// a disease: one clock, read off the first frame's own timestamp, that writes
// to the rows only on a frame where another symbol appears. Nothing here is
// React state, and the card's own re-renders (it follows the sphere while the
// camera moves) pass this by.
const Picture = React.memo(function Picture({ picture, still, wait, margin, rows }) {
  const papersRef = useRef(null);
  const deathsRef = useRef(null);
  // The wait before the count is the one this picture was opened with.
  const [hold] = useState(wait);
  const most = Math.max(picture.papers, picture.deaths);
  useEffect(() => {
    if (still) return undefined;
    // Whole numbers throughout: a fraction of the count can round one symbol up.
    const show = (step) => {
      if (papersRef.current) papersRef.current.style.setProperty('--n', String(Math.ceil(step * picture.papers / most)));
      if (deathsRef.current) deathsRef.current.style.setProperty('--n', String(Math.ceil(step * picture.deaths / most)));
    };
    const total = Math.min(CARD_PICTURE.max, CARD_PICTURE.min + most * CARD_PICTURE.perSymbol);
    let raf = 0;
    let t0 = null;
    let last = -1;
    const tick = (t) => {
      if (t0 === null) t0 = t;
      const p = Math.min(1, Math.max(0, (t - t0 - hold) / total));
      const step = Math.ceil(p * most);
      if (step !== last) { last = step; show(step); }
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [picture, most, still, hold]);
  const label = { ...NOTE, marginBottom: 6 };
  return (
    <div role="img" aria-label={picture.alt} style={{ display: 'grid', gap: rows, margin }}>
      <div>
        <div style={label}>{picture.papersLabel}</div>
        <Symbols shape={PAGE} color={PAPER} count={picture.papers} still={still} rowRef={papersRef} />
      </div>
      <div>
        <div style={label}>{picture.deathsLabel}</div>
        <Symbols shape={PERSON} color={EMBER} count={picture.deaths} still={still} rowRef={deathsRef} />
      </div>
    </div>
  );
});

function Fact({ figure, label, children }) {
  return (
    <div>
      <b style={{ fontFamily: MONO, fontSize: 20, fontWeight: 600, marginRight: 8, whiteSpace: 'nowrap' }}>{figure}</b>
      <span style={{ color: INK2 }}>{label}</span>
      {children}
    </div>
  );
}

// IBM Plex Sans is used nowhere else, so the browser would fetch it only when
// the first card opens, and that card would show a fallback font first. This
// unseen text asks for it as soon as the site's font stylesheet lands.
const WARM = (
  <span aria-hidden="true" style={{ position: 'fixed', left: -9999, top: 0, opacity: 0, pointerEvents: 'none', fontFamily: SANS }}>
    <span style={{ fontWeight: 400 }}>a</span><span style={{ fontWeight: 600 }}>a</span>
  </span>
);

// The card's place is written straight to the element, once a frame, as a
// transform from a fixed left 0 / top 0, the way the spheres' own names are
// placed (NodeLabels.jsx). Moving it is then a composite-only change that
// keeps its fractions of a pixel, in step with the sphere. Passing the place
// through React state rounded it to whole pixels and moved the card a frame
// late: beside a sphere that idles a few pixels a second, the card stood
// still for several frames, then jumped one. Places: utils/cardPlace.js.
let placedEl = null;
let placedAt = '';
function placeCard(el, anchor) {
  if (!el || !anchor) return;
  const p = cardPlace(anchor.ax, anchor.ay, el.offsetWidth, el.offsetHeight, window.innerWidth, window.innerHeight);
  const at = `translate3d(${Math.round(p.left * 100) / 100}px,${Math.round(p.top * 100) / 100}px,0)`;
  if (el === placedEl && at === placedAt) return;
  el.style.transform = at;
  placedEl = el;
  placedAt = at;
}

export default function CompareCards() {
  const selectedNode = useStore(s => s.selectedNode);
  const diseases = useStore(s => s.diseases);
  const displayEdges = useStore(s => s.displayEdges);
  const selectDisease = useStore(s => s.selectDisease);
  const storyActive = useStore(s => s.storyActive);
  // React holds only what changes the card's layout: whether it is up, and
  // its width. Its place never passes through here (see placeCard).
  const [shown, setShown] = useState(false);
  const [width, setWidth] = useState(CARD_W);
  const [interactive, setInteractive] = useState(false);
  const rafRef = useRef(null);
  const cardRef = useRef(null);
  // Whether the card was already on screen at the last commit, and whether a
  // link on it was just used (see the two effects below).
  const openRef = useRef(false);
  const refocusRef = useRef(false);
  const linksId = useId();
  // Where the tracker last saw the sphere: the x the card's right edge aims
  // for and the y its middle aims for, unrounded. Null until it is found.
  const anchorRef = useRef(null);
  // What the tracker last handed to React: a frame that changes neither sets
  // no state, so the card does not render while it follows.
  const stateRef = useRef({ shown: false, width: CARD_W });
  const [, onResize] = useState(0);

  const reducedMotion = useMemo(
    () => typeof window !== 'undefined' && !!window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    [],
  );

  // Track the selected sphere on screen. The card's right edge sits left of
  // the sphere, or of the sphere's own name and description where that label
  // is the wider of the two.
  useEffect(() => {
    if (!selectedNode) {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      anchorRef.current = null;
      stateRef.current.shown = false;
      setShown(false);
      return;
    }
    const labelHalf = selectedLabelHalfWidth(selectedNode.disease);
    function track() {
      const camera = sceneRefs.camera;
      const canvas = sceneRefs.canvasElement;
      if (!camera || !canvas) { rafRef.current = requestAnimationFrame(track); return; }
      const { curPos, catPos } = useStore.getState();
      const idx = selectedNode.index;
      if (!curPos[idx]) { rafRef.current = requestAnimationFrame(track); return; }
      pv.set(curPos[idx][0], curPos[idx][1], curPos[idx][2]);
      const nodeR = nR(selectedNode.disease.papers);
      const nodeDist = pv.distanceTo(camera.position);
      pv.project(camera);
      if (pv.z < 1 && pv.z > -1) {
        const rc = canvas.getBoundingClientRect();
        const tanHalfFov = Math.tan(Math.PI / 6);
        const screenR = nodeR * rc.height / (2 * nodeDist * tanHalfFov);
        const sx = (pv.x * 0.5 + 0.5) * rc.width;
        const sy = (-pv.y * 0.5 + 0.5) * rc.height;
        const a = anchorRef.current || (anchorRef.current = { ax: 0, ay: 0 });
        a.ax = sx - Math.max(screenR, labelHalf) - GAP;
        a.ay = sy + screenR * 0.5 + 20;
        // The width: from the furthest left the sphere's idle carries it,
        // so it holds while the sphere idles, and in steps, so it holds
        // while the camera breathes (utils/cardPlace.js).
        const rest = catPos ? catPos[idx] : null;
        const idling = withinIdle(curPos[idx], rest);
        let restAx = 0;
        let reachPx = 0;
        if (idling) {
          pr.set(rest[0], rest[1], rest[2]);
          const perUnit = rc.height / (2 * pr.distanceTo(camera.position) * tanHalfFov);
          pr.project(camera);
          restAx = (pr.x * 0.5 + 0.5) * rc.width - Math.max(nodeR * perUnit, labelHalf) - GAP;
          reachPx = IDLE_REACH * perUnit;
        }
        const st = stateRef.current;
        const w = steadyWidth(st.width, cardWidth(widthAim(a.ax, restAx, reachPx, idling), window.innerWidth));
        if (w !== st.width) { st.width = w; setWidth(w); }
        if (!st.shown) { st.shown = true; setShown(true); }
        placeCard(cardRef.current, a);
      }
      rafRef.current = requestAnimationFrame(track);
    }
    rafRef.current = requestAnimationFrame(track);
    return () => { if (rafRef.current) cancelAnimationFrame(rafRef.current); };
  }, [selectedNode]);

  // The card only takes pointer events and the keyboard once its own fade has
  // begun, so the still-invisible card never swallows a click. A card that is
  // already open and moves to another disease (a link on it was used) does
  // not fade again, so it waits for nothing.
  useLayoutEffect(() => {
    const showing = !!selectedNode && shown && !storyActive;
    if (!showing) { openRef.current = false; setInteractive(false); return undefined; }
    if (openRef.current) { setInteractive(true); return undefined; }
    openRef.current = true;
    setInteractive(false);
    const t = setTimeout(() => setInteractive(true), CARD_PICTURE.base);
    return () => clearTimeout(t);
  }, [selectedNode, shown, storyActive]);

  // Using a link replaces the links, so the keyboard's place would fall back
  // to the page. It goes to the card, from where Tab reaches the new links.
  useEffect(() => {
    if (!refocusRef.current) return;
    refocusRef.current = false;
    if (cardRef.current) cardRef.current.focus({ preventScroll: true });
  }, [selectedNode]);

  const model = useMemo(
    () => (selectedNode ? cardModel(selectedNode.disease) : null),
    [selectedNode],
  );
  const links = useMemo(
    () => (selectedNode ? topLinks(selectedNode.index, displayEdges) : []),
    [selectedNode, displayEdges],
  );

  // A card that has just been drawn, or drawn again at another width or
  // height, is placed before it is painted, not a frame later.
  useLayoutEffect(() => { placeCard(cardRef.current, anchorRef.current); });

  // The card's room (its greatest height, and whether it closes up) is read
  // off the window when the card is drawn, and a card that only follows its
  // sphere is not drawn again: a window that changes size asks for it.
  useEffect(() => {
    const on = () => onResize((v) => v + 1);
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);

  if (isMob()) return null;
  if (storyActive || !selectedNode || !shown || !model) return WARM;

  // The card is kept fully on screen by its place (utils/cardPlace.js). Where
  // the window is narrow it narrows before it covers the sphere's label;
  // where it is short it closes up, and scrolls only if that is still not
  // enough.
  const room = Math.max(160, window.innerHeight - TOP_CLEAR - BOTTOM_CLEAR);
  const compact = room < COMPACT_BELOW;
  const sp = compact ? TIGHT : ROOMY;

  const disease = selectedNode.disease;
  const color = CC[disease.category];
  const shortLinks = links.filter((l) => isShortName(diseases[l.i]));

  return (
    <div ref={cardRef} data-mg-card="" role="region" aria-label={`${model.name}: research papers against deaths`} tabIndex={-1} style={{
      position: 'fixed',
      left: 0, top: 0,
      // Placed by placeCard, on its own layer so a move repaints nothing.
      willChange: 'transform',
      zIndex: 45,
      width, maxHeight: room, overflowY: 'auto',
      background: 'rgba(10,16,30,0.96)',
      border: '1px solid rgba(255,255,255,0.10)',
      borderRadius: 12, padding: sp.pad,
      boxShadow: '0 8px 32px rgba(0,0,0,0.5)',
      fontFamily: SANS, fontSize: 15, lineHeight: 1.5, color: INK,
      opacity: 0, animation: 'fadeIn 0.5s ease 0.3s forwards',
      pointerEvents: interactive ? 'auto' : 'none',
    }}>
      {!compact && (
        <div style={{ display: 'flex', gap: 12, alignItems: 'center', marginBottom: 14 }}>
          {/* The plain colour stands where a browser cannot mix colours. */}
          <span style={{
            flex: 'none', width: 22, height: 22, borderRadius: '50%',
            backgroundColor: color,
            backgroundImage: `radial-gradient(circle at 35% 30%, color-mix(in srgb, ${color} 50%, #fff) 0%, ${color} 48%, color-mix(in srgb, ${color} 45%, #000) 100%)`,
            boxShadow: `0 0 14px color-mix(in srgb, ${color} 55%, transparent)`,
          }} />
          <div style={{ fontSize: 18, fontWeight: 600, lineHeight: 1.3 }}>{model.name}</div>
        </div>
      )}

      <div style={{ fontSize: 17, fontWeight: 600, lineHeight: 1.4 }}>{model.headline}</div>
      {model.picture && (
        <Picture
          key={disease.id} picture={model.picture} still={reducedMotion}
          wait={openRef.current ? 0 : CARD_PICTURE.base} margin={sp.picture} rows={sp.rows}
        />
      )}
      <div style={model.picture ? NOTE : { ...NOTE, marginTop: 6 }}>{model.note}</div>

      <div style={{ height: 1, background: 'rgba(255,255,255,0.08)', margin: sp.rule }} />

      <div style={{ display: 'grid', gap: sp.facts }}>
        <Fact figure={model.papers.figure} label={model.papers.label}>
          {model.papers.trend && (
            <div style={{ fontSize: 13, marginTop: 1, color: TREND[model.papers.trend.dir] }}>
              {model.papers.trend.arrow} {model.papers.trend.text}
            </div>
          )}
        </Fact>
        {model.deaths && (
          <Fact figure={model.deaths.figure} label={model.deaths.label}>
            {model.deaths.flag && <div style={{ fontSize: 13, marginTop: 1, color: MUTE }}>{model.deaths.flag}</div>}
          </Fact>
        )}
      </div>

      {links.length > 0 && (
        <div style={{ marginTop: sp.links }}>
          <div id={linksId} style={{ ...NOTE, marginBottom: 7 }}>Most often studied together with</div>
          <div role="group" aria-labelledby={linksId} style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {links.map((l) => {
              const o = diseases[l.i];
              return (
                <button
                  key={o.id}
                  type="button"
                  tabIndex={interactive ? 0 : -1}
                  onClick={() => { refocusRef.current = true; selectDisease(l.i); }}
                  onMouseEnter={(e) => { e.currentTarget.style.background = 'rgba(255,255,255,0.09)'; e.currentTarget.style.color = INK; }}
                  onMouseLeave={(e) => { e.currentTarget.style.background = 'rgba(255,255,255,0.04)'; e.currentTarget.style.color = INK2; }}
                  style={{
                    display: 'inline-flex', alignItems: 'center', gap: 7,
                    font: 'inherit', fontSize: 14, color: INK2, textAlign: 'left',
                    background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.10)',
                    borderRadius: 999, padding: '5px 11px', cursor: 'pointer',
                  }}
                >
                  <i style={{ flex: 'none', width: 8, height: 8, borderRadius: '50%', background: CC[o.category] }} />
                  {plainName(o)}
                </button>
              );
            })}
          </div>
          {/* A name that is a bare abbreviation carries its plain description. */}
          {shortLinks.map((l) => (
            <div key={l.i} style={{ ...NOTE, marginTop: 6 }}>{plainName(diseases[l.i])}: {glossOf(diseases[l.i])}.</div>
          ))}
        </div>
      )}
    </div>
  );
}
