import React, { useRef, useState, useCallback, useEffect } from 'react';
import useStore from '../../store';
import { CC, CL } from '../../utils/constants';
import { fmt, isMob, seriesExceedsTotal } from '../../utils/helpers';
import Sparkline from './Sparkline';
import { pubmedTermFor } from '../../utils/pubmedTerms';
import { ratioStr, fmtFull } from '../../utils/captions';
import { perDeath, decadeTrend } from '../../utils/storyTiming';
import { glossOf } from '../../content/plainWords';
import { isShortName } from '../../content/shortNames';
import { deathsRow, sentence, studiedWith } from '../../utils/panelWords';
import { DUR, EASE } from '../../utils/motion';
import { SANS, MONO } from '../../utils/type';

// Select (DIRECTION section 4): "sidebar slides in 280ms expo.out with a
// 40ms per-section content stagger." 280/40 are the paragraph's own explicit
// values, not the general sanctioned-constant list, so they stay local here
// rather than joining DUR; EASE.ui is still the shared curve.
const ENTRANCE_MS = 280;
const SECTION_STAGGER_MS = 40;
const sectionAnim = (i) => ({
  animation: `sidebarSectionIn ${DUR.ui}ms ${EASE.ui} both`,
  animationDelay: `${i * SECTION_STAGGER_MS}ms`,
});

// Type scale for the panel. Its words are in IBM Plex Sans and its figures in
// IBM Plex Mono, as on the card beside the sphere (utils/type.js). No words
// in it are smaller than 13px.
const BODY = { fontSize: 15, lineHeight: 1.6, color: '#cbd5e1' };
const NOTE = { fontSize: 13, lineHeight: 1.5, color: '#94a3b8' };
const FAINT = { fontSize: 13, lineHeight: 1.5, color: '#64748b' };
const HEAD = { fontSize: 15, fontWeight: 600, color: '#e2e8f0', margin: '0 0 10px' };
// A figure standing on its own keeps the site's font.
const FIGURE = { fontFamily: MONO };
const LINE = '1px solid rgba(255,255,255,0.06)';
const dot = (color) => ({ width: 8, height: 8, borderRadius: '50%', background: color, flexShrink: 0 });

// One row of "In numbers": a figure, a label beside it, notes under it.
// `mono` is for a figure that is a number; one written in words ("No count")
// stays in the panel's own font.
function NumberRow({ figure, mono, figureStyle, label, children, first }) {
  return (
    <div style={{ padding: '14px 0', borderTop: first ? 'none' : LINE }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', columnGap: 8, rowGap: 2 }}>
        <span style={{ fontSize: 22, fontWeight: 600, color: '#e2e8f0', lineHeight: 1.25, ...(mono ? FIGURE : null), ...figureStyle }}>{figure}</span>
        {label && <span style={{ ...BODY }}>{label}</span>}
      </div>
      {children}
    </div>
  );
}

// The collapsible insight sections. Which ones are open is kept for as long
// as the page is open, so it holds across a new selection (the panel remounts
// on each one).
const INSIGHTS = [
  { key: 'whatItIs', title: 'What it is' },
  { key: 'whyItMatters', title: 'Why it matters' },
  { key: 'whyNeglected', title: 'Why it may be neglected' },
  { key: 'mismatchInsight', title: 'Does the research match the deaths?' },
  { key: 'top3Reasons', title: 'The three diseases it is most linked to' },
  { key: 'memorableFact', title: 'A fact to remember' },
  { key: 'questionRaised', title: 'A question it raises' },
  { key: 'burdenAnswer', title: 'Why does the research not match the harm it does?' },
  { key: 'accelerateAnswer', title: 'Could research on related diseases help here?' },
];
const openSections = new Set(['whatItIs', 'whyItMatters']);

function Chevron({ open }) {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"
      style={{ flexShrink: 0, transform: open ? 'rotate(0deg)' : 'rotate(-90deg)', transition: `transform ${DUR.ui}ms ${EASE.ui}` }}>
      <path d="M3 5l4 4 4-4" fill="none" stroke="#94a3b8" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function InsightSection({ title, open, onToggle, children }) {
  return (
    <div style={{ borderTop: LINE }}>
      <button
        type="button"
        aria-expanded={open}
        onClick={onToggle}
        style={{
          display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12,
          width: '100%', padding: '14px 20px', background: 'none', border: 'none', cursor: 'pointer',
          fontFamily: 'inherit', fontSize: 15, fontWeight: 600, color: '#e2e8f0', textAlign: 'left', lineHeight: 1.4,
        }}
      >
        <span>{title}</span>
        <Chevron open={open} />
      </button>
      {open && <div style={{ padding: '0 20px 16px' }}>{children}</div>}
    </div>
  );
}

const CONN_SHOWN = 6;

// The per-disease insight text is a separate chunk, fetched the first time a
// disease is selected on desktop and kept here for every later selection.
// A failed load leaves the insight sections out and is not retried.
let insightsCache = null;
let insightsPromise = null;
function loadInsights() {
  if (!insightsPromise) {
    insightsPromise = import('../../../data/disease-insights.json')
      .then((m) => { insightsCache = m.default; return insightsCache; })
      .catch(() => null);
  }
  return insightsPromise;
}


export default function Sidebar() {
  const selectedNode = useStore(s => s.selectedNode);
  const diseases = useStore(s => s.diseases);
  const displayEdges = useStore(s => s.displayEdges);
  const deselect = useStore(s => s.deselect);
  const selectDisease = useStore(s => s.selectDisease);
  const storyActive = useStore(s => s.storyActive);

  const mob = isMob();
  const panelRef = useRef(null);
  const [panelH, setPanelH] = useState(60);
  const swipeRef = useRef({ startY: 0, curY: 0, swiping: false, startH: 60 });

  const onClose = useCallback(() => { deselect(); }, [deselect]);

  // "Show all" on the studied-together list, for the disease it was pressed on.
  const [allConnsFor, setAllConnsFor] = useState(null);
  const [, bumpOpen] = useState(0);
  const toggleSection = useCallback((key) => {
    if (openSections.has(key)) openSections.delete(key); else openSections.add(key);
    bumpOpen((v) => v + 1);
  }, []);

  const [insights, setInsights] = useState(insightsCache);
  const wantsInsights = !!selectedNode && !mob;
  useEffect(() => {
    if (!wantsInsights || insights) return undefined;
    let live = true;
    loadInsights().then((d) => { if (live && d) setInsights(d); });
    return () => { live = false; };
  }, [wantsInsights, insights]);

  const onSwipeStart = useCallback((e) => {
    if (!mob) return;
    const touch = e.touches[0];
    swipeRef.current = { startY: touch.clientY, curY: touch.clientY, swiping: true, startH: panelH };
    if (panelRef.current) panelRef.current.style.transition = 'none';
  }, [mob, panelH]);

  const onSwipeMove = useCallback((e) => {
    if (!mob || !swipeRef.current.swiping) return;
    const touch = e.touches[0];
    swipeRef.current.curY = touch.clientY;
    const dy = touch.clientY - swipeRef.current.startY;
    const vhPx = window.innerHeight / 100;
    const dh = dy / vhPx;
    const newH = Math.max(10, Math.min(85, swipeRef.current.startH - dh));
    if (panelRef.current) {
      panelRef.current.style.height = newH + 'vh';
      panelRef.current.style.maxHeight = newH + 'vh';
    }
  }, [mob]);

  const onSwipeEnd = useCallback(() => {
    if (!mob || !swipeRef.current.swiping) return;
    swipeRef.current.swiping = false;
    const dy = swipeRef.current.curY - swipeRef.current.startY;
    const vhPx = window.innerHeight / 100;
    const newH = Math.max(10, Math.min(85, swipeRef.current.startH - (dy / vhPx)));
    if (panelRef.current) {
      panelRef.current.style.transition = 'height 0.25s ease, max-height 0.25s ease, opacity 0.25s ease';
    }
    if (newH <= 12) {
      if (panelRef.current) {
        panelRef.current.style.height = '0vh';
        panelRef.current.style.maxHeight = '0vh';
        panelRef.current.style.opacity = '0';
      }
      setTimeout(onClose, 250);
    } else {
      setPanelH(Math.round(newH));
    }
  }, [mob, onClose]);

  if (!selectedNode) return null;
  if (mob) return null;
  if (storyActive) return null;

  const disease = selectedNode.disease;
  const idx = selectedNode.index;
  const c = CC[disease.category];
  const t = disease.trend;
  const ar = t > 0 ? '\u2191' : t < 0 ? '\u2193' : '\u2192';
  const tc = t > 0 ? '#22c55e' : t < 0 ? '#ef4444' : '#94a3b8';
  const trendLine = sentence(decadeTrend(t, 'research papers'));
  const ppdVal = disease.mortality > 0 ? disease.papers / disease.mortality : null;
  const ppdStr = ratioStr(ppdVal);
  const deaths = deathsRow(disease);
  const yearStart = disease.yearStart ?? 2015;
  const series = disease.yearlyPapers;

  const conns = displayEdges
    .filter(e => e.si === idx || e.ti === idx)
    .map(e => {
      const oi = e.si === idx ? e.ti : e.si;
      return { d: diseases[oi], sp: e.sharedPapers, oi, termOverlap: e.termOverlap };
    })
    .sort((a, b) => b.sp - a.sp);

  const showAllConns = allConnsFor === disease.id;
  const shownConns = showAllConns ? conns : conns.slice(0, CONN_SHOWN);

  // The 1990-2024 series and the all-time total are separate PubMed queries,
  // so for a handful of diseases the windowed series sums slightly above the
  // headline total. Say so where it happens rather than let a reader find it.
  // The predicate lives in helpers because the methodology panel counts these
  // rows in prose, and the two must not be able to disagree.
  const windowSum = disease.yearlyPapers.reduce((a, b) => a + b, 0);
  const windowExceedsTotal = seriesExceedsTotal(disease);



  const panelStyle = mob
    ? { position: 'absolute', bottom: 0, left: 0, right: 0, height: panelH + 'vh', maxHeight: panelH + 'vh', background: 'rgba(10,16,30,0.96)', backdropFilter: 'blur(16px)', borderTop: '1px solid rgba(255,255,255,0.08)', borderRadius: '16px 16px 0 0', fontFamily: MONO, color: '#e2e8f0', overflowY: 'auto', overflowX: 'hidden', zIndex: 50, fontSize: 11 }
    : { position: 'absolute', top: 75, right: 0, width: 'clamp(333px, 28vw, 400px)', height: 'calc(100% - 75px)', background: 'rgba(10,16,30,0.94)', backdropFilter: 'blur(16px)', borderLeft: '1px solid rgba(255,255,255,0.06)', fontFamily: SANS, color: '#e2e8f0', overflowY: 'auto', overflowX: 'hidden', zIndex: 50, fontSize: 15 };

  return (
    <>
      {mob && <div onClick={onClose} style={{ position: 'absolute', inset: 0, zIndex: 49, background: 'rgba(0,0,0,0.4)', pointerEvents: 'auto' }} />}
      <div
        key={disease.id}
        ref={panelRef}
        style={{ ...panelStyle, pointerEvents: 'auto', animation: `sidebarSlideIn ${ENTRANCE_MS}ms ${EASE.ui} both` }}
      >
        {mob && (
          <div onTouchStart={onSwipeStart} onTouchMove={onSwipeMove} onTouchEnd={onSwipeEnd}
            style={{ display: 'flex', justifyContent: 'center', padding: '18px 0 14px', cursor: 'grab', touchAction: 'none', minHeight: 48 }}>
            <div style={{ width: 40, height: 4, borderRadius: 2, background: 'rgba(255,255,255,0.3)' }} />
          </div>
        )}
        {/* Header: the name, what it is in plain words, its category */}
        <div style={{ padding: '18px 20px 16px', borderBottom: LINE, ...sectionAnim(0) }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
            <h2 style={{ margin: 0, fontSize: 20, fontWeight: 600, lineHeight: 1.3, color: '#e2e8f0', overflowWrap: 'break-word', minWidth: 0 }}>{disease.label}</h2>
            <button
              type="button"
              aria-label="Close"
              onClick={onClose}
              style={{ width: 32, height: 32, margin: '-4px -8px 0 0', flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'none', border: 'none', color: '#94a3b8', cursor: 'pointer', fontSize: 22, lineHeight: 1, padding: 0, fontFamily: 'inherit' }}
            >&times;</button>
          </div>
          <p style={{ ...BODY, margin: '6px 0 10px' }}>{sentence(glossOf(disease))}</p>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: '#cbd5e1' }}>
            <span style={dot(c)} />
            <span>{CL[disease.category]}</span>
          </div>
        </div>
        {/* The data file's own description, kept word for word */}
        <div style={{ padding: '14px 20px 4px', fontSize: 14, lineHeight: 1.55, color: '#94a3b8', ...sectionAnim(1) }}>
          In medical terms: {disease.description}
        </div>
        {/* In numbers */}
        <section style={{ padding: '14px 20px 6px', ...sectionAnim(2) }}>
          <h3 style={{ ...HEAD, margin: 0 }}>In numbers</h3>
          <NumberRow first mono figure={fmtFull(disease.papers)} label="research papers">
            <div style={{ ...NOTE, marginTop: 4 }}>All years, counted on PubMed, the public index of medical research.</div>
            {trendLine && <div style={{ ...NOTE, color: tc, marginTop: 4 }}>{ar} {trendLine}</div>}
          </NumberRow>
          <NumberRow mono={/^\d/.test(deaths.figure)} figure={deaths.figure} label={deaths.label}>
            {deaths.note && <div style={{ ...NOTE, marginTop: 4 }}>{deaths.note}</div>}
          </NumberRow>
          {disease.mortality > 0 && (
            <NumberRow figure={sentence(perDeath(disease, true)).replace(/\.$/, '')} figureStyle={{ fontSize: 17, lineHeight: 1.4 }}>
              <div style={{ ...NOTE, marginTop: 4 }}>
                Research papers from all years, against deaths in one year. As a ratio: {ppdStr} papers per death.
              </div>
            </NumberRow>
          )}
        </section>
        {/* Research papers each year */}
        <section style={{ padding: '14px 20px 16px', borderTop: LINE, ...sectionAnim(3) }}>
          <h3 style={HEAD}>Research papers published each year</h3>
          <Sparkline data={series} color={c} w={292} yearStart={yearStart} yearEnd={2024} />
          {series.length > 0 && (
            <div style={{ ...NOTE, marginTop: 8 }}>
              From {fmtFull(series[0])} in {yearStart} to {fmtFull(series[series.length - 1])} in 2024.
            </div>
          )}
          {windowExceedsTotal && (
            <div style={{ ...FAINT, marginTop: 6 }}>
              This series sums to {fmt(windowSum)}, above the {fmt(disease.papers)} total above. The two are separate PubMed queries, and a record carrying more than one publication date is counted in each year it names.
            </div>
          )}
        </section>
        {/* PubMed link */}
        <div style={{ padding: '0 20px 14px', ...sectionAnim(4) }}>
          <a
            href={`https://pubmed.ncbi.nlm.nih.gov/?term=${encodeURIComponent(pubmedTermFor(disease.id, disease.label))}&sort=date`}
            target="_blank" rel="noopener noreferrer"
            style={{ display: 'block', textAlign: 'center', padding: '10px 0', borderRadius: 6, background: c + '22', color: c, textDecoration: 'none', fontSize: 15, fontWeight: 600 }}
          >See these research papers on PubMed &rarr;</a>
        </div>
        {/* Studied together */}
        <section style={{ padding: '14px 20px 16px', borderTop: LINE, ...sectionAnim(5) }}>
          <h3 style={{ ...HEAD, marginBottom: 6 }}>
            {studiedWith(conns.length)}
          </h3>
          <p style={{ fontSize: 14, lineHeight: 1.55, color: '#94a3b8', margin: '0 0 10px' }}>
            Diseases that appear in the same research papers, which can mean shared causes, risks or care. The number beside each is how many results PubMed gives, across all years, when the two disease names are searched together.
          </p>
          <div>
            {shownConns.map((cn, i) => {
              const cc2 = CC[cn.d.category];
              return (
                <div
                  key={i}
                  onClick={() => selectDisease(cn.oi)}
                  style={{ display: 'flex', alignItems: 'center', gap: 10, minHeight: 32, padding: '4px 6px', margin: '0 -6px', cursor: 'pointer', borderRadius: 4, borderBottom: '1px solid rgba(255,255,255,0.03)' }}
                  onMouseEnter={e => { e.currentTarget.style.background = 'rgba(255,255,255,0.04)'; }}
                  onMouseLeave={e => { e.currentTarget.style.background = 'none'; }}
                >
                  <span style={dot(cc2)} />
                  <span style={{ flex: 1, minWidth: 0 }}>
                    <span style={{ display: 'block', fontSize: 15, lineHeight: 1.4, color: '#cbd5e1' }}>{cn.d.label}</span>
                    {/* A bare abbreviation (ALS, COPD) gets its plain description
                        under it, as the stories do. */}
                    {isShortName(cn.d) && <span style={{ display: 'block', ...NOTE }}>{glossOf(cn.d)}</span>}
                    {/* One term contains the other, so this count is the smaller
                        term's whole count rather than a measured overlap. It
                        stays in the list because it is the honest result of the
                        stated query, but the reader is told what it is. */}
                    {cn.termOverlap && <span style={{ display: 'block', ...FAINT }}>one name contains the other</span>}
                  </span>
                  <span style={{ ...FIGURE, color: '#94a3b8', fontSize: 13, whiteSpace: 'nowrap' }}>{fmtFull(cn.sp)}</span>
                </div>
              );
            })}
          </div>
          {conns.length > CONN_SHOWN && (
            <button
              type="button"
              aria-expanded={showAllConns}
              onClick={() => setAllConnsFor(showAllConns ? null : disease.id)}
              style={{ marginTop: 10, padding: '8px 12px', background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.10)', borderRadius: 6, color: '#cbd5e1', cursor: 'pointer', fontFamily: 'inherit', fontSize: 14 }}
            >{showAllConns ? 'Show fewer' : `Show all ${conns.length}`}</button>
          )}
        </section>
        {/* Insights */}
        {(() => {
          const ins = insights && insights[disease.id];
          if (!ins) return null;
          return (
            <div style={{ paddingBottom: 16, ...sectionAnim(6) }}>
              {INSIGHTS.map(({ key, title }) => {
                const val = ins[key];
                if (!val) return null;
                const open = openSections.has(key);
                return (
                  <InsightSection key={key} title={title} open={open} onToggle={() => toggleSection(key)}>
                    {key === 'top3Reasons' ? (
                      Object.entries(val).map(([did, reason]) => (
                        <div key={did} style={{ marginBottom: 12 }}>
                          <div style={{ fontSize: 15, fontWeight: 600, color: '#e2e8f0', lineHeight: 1.5 }}>{diseases.find(d => d.id === did)?.label || did}</div>
                          <div style={{ fontSize: 14, color: '#94a3b8', lineHeight: 1.6 }}>{reason}</div>
                        </div>
                      ))
                    ) : (
                      <p style={{ ...BODY, margin: 0 }}>{val}</p>
                    )}
                  </InsightSection>
                );
              })}
            </div>
          );
        })()}
        <style>{`
          @keyframes sidebarSlideIn { from { opacity: 0; transform: translateX(16px); } to { opacity: 1; transform: translateX(0); } }
          @keyframes sidebarSectionIn { from { opacity: 0; transform: translateY(4px); } to { opacity: 1; transform: translateY(0); } }
        `}</style>
      </div>
    </>
  );
}
