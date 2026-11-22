import React, { useRef, useState, useCallback, useEffect } from 'react';
import useStore from '../../store';
import { CC, CL } from '../../utils/constants';
import { fmt, isMob, seriesExceedsTotal } from '../../utils/helpers';
import Sparkline from './Sparkline';
import { pubmedTermFor } from '../../utils/pubmedTerms';
import { deathsStatLabel } from '../../utils/mortalityLabel';
import { ratioStr } from '../../utils/captions';
import { DUR, EASE } from '../../utils/motion';

// Select (DIRECTION section 4): "sidebar slides in 280ms expo.out with a
// 40ms per-section content stagger." 280/40 are the paragraph's own explicit
// values, not the general sanctioned-constant list, so they stay local here
// rather than joining DUR — EASE.ui is still the shared curve.
const ENTRANCE_MS = 280;
const SECTION_STAGGER_MS = 40;
const sectionAnim = (i) => ({
  animation: `sidebarSectionIn ${DUR.ui}ms ${EASE.ui} both`,
  animationDelay: `${i * SECTION_STAGGER_MS}ms`,
});

function SB({ l, v, s, vc, span }) {
  return (
    <div style={{ background: 'rgba(255,255,255,0.03)', borderRadius: 6, padding: '8px 10px', border: '1px solid rgba(255,255,255,0.04)', ...(span ? { gridColumn: '1 / -1' } : null) }}>
      <div style={{ color: '#94a3b8', fontSize: 11, marginBottom: 2 }}>{l}</div>
      <div style={{ fontSize: 16, fontWeight: 600, color: vc || '#e2e8f0' }}>{v} {s && <span style={{ fontSize: 12, fontWeight: 400 }}>{s}</span>}</div>
    </div>
  );
}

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

const SH = { fontSize: 11, color: '#3399ff', fontWeight: 600, textTransform: 'uppercase', letterSpacing: 0.8, marginBottom: 4 };
const SP = { color: '#94a3b8', fontSize: 13, lineHeight: 1.55 };
const SD = { padding: '0 16px 10px' };

export default function Sidebar() {
  const selectedNode = useStore(s => s.selectedNode);
  const diseases = useStore(s => s.diseases);
  const displayEdges = useStore(s => s.displayEdges);
  const connCounts = useStore(s => s.connCounts);
  const deselect = useStore(s => s.deselect);
  const selectDisease = useStore(s => s.selectDisease);
  const storyActive = useStore(s => s.storyActive);

  const mob = isMob();
  const panelRef = useRef(null);
  const [panelH, setPanelH] = useState(60);
  const swipeRef = useRef({ startY: 0, curY: 0, swiping: false, startH: 60 });

  const onClose = useCallback(() => { deselect(); }, [deselect]);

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
  const cc = connCounts.get(idx);
  const t = disease.trend;
  const trendSurged = Math.abs(t) >= 999;
  const ar = t > 0 ? '\u2191' : t < 0 ? '\u2193' : '\u2192';
  const tc = t > 0 ? '#22c55e' : t < 0 ? '#ef4444' : '#94a3b8';
  const ppdVal = disease.mortality > 0 ? disease.papers / disease.mortality : null;
  const ppdStr = ratioStr(ppdVal);

  const conns = displayEdges
    .filter(e => e.si === idx || e.ti === idx)
    .map(e => {
      const oi = e.si === idx ? e.ti : e.si;
      return { d: diseases[oi], sp: e.sharedPapers, oi, termOverlap: e.termOverlap };
    })
    .sort((a, b) => b.sp - a.sp);

  const deathsLabel = deathsStatLabel(disease.mortality, disease.mortalitySource, disease.mortalityYear);

  // The 1990-2024 series and the all-time total are separate PubMed queries,
  // so for a handful of diseases the windowed series sums slightly above the
  // headline total. Say so where it happens rather than let a reader find it.
  // The predicate lives in helpers because the methodology panel counts these
  // rows in prose, and the two must not be able to disagree.
  const windowSum = disease.yearlyPapers.reduce((a, b) => a + b, 0);
  const windowExceedsTotal = seriesExceedsTotal(disease);



  const panelStyle = mob
    ? { position: 'absolute', bottom: 0, left: 0, right: 0, height: panelH + 'vh', maxHeight: panelH + 'vh', background: 'rgba(10,16,30,0.96)', backdropFilter: 'blur(16px)', borderTop: '1px solid rgba(255,255,255,0.08)', borderRadius: '16px 16px 0 0', fontFamily: 'IBM Plex Mono,monospace', color: '#e2e8f0', overflowY: 'auto', overflowX: 'hidden', zIndex: 50, fontSize: 11 }
    : { position: 'absolute', top: 75, right: 0, width: 333, height: 'calc(100% - 75px)', background: 'rgba(10,16,30,0.94)', backdropFilter: 'blur(16px)', borderLeft: '1px solid rgba(255,255,255,0.06)', fontFamily: 'IBM Plex Mono,monospace', color: '#e2e8f0', overflowY: 'auto', overflowX: 'hidden', zIndex: 50, fontSize: 13 };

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
        {/* Header */}
        <div style={{ padding: '16px 16px 8px', borderBottom: '1px solid rgba(255,255,255,0.06)', ...sectionAnim(0) }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
            <div>
              <div style={{ fontSize: 17, fontWeight: 600, marginBottom: 4 }}>{disease.label}</div>
              <span style={{ fontSize: 11, padding: '2px 8px', borderRadius: 4, background: c + '22', color: c }}>{CL[disease.category]}</span>
            </div>
            <button onClick={onClose} style={{ background: 'none', border: 'none', color: '#64748b', cursor: 'pointer', fontSize: 18, lineHeight: 1, padding: '0 4px' }}>&times;</button>
          </div>
        </div>
        {/* Description */}
        <div style={{ padding: '10px 16px', color: '#94a3b8', lineHeight: 1.5, fontSize: 13, ...sectionAnim(1) }}>{disease.description}</div>
        {/* Stats */}
        <div style={{ padding: '0 16px 12px', display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, ...sectionAnim(2) }}>
          <SB l="Publications" v={fmt(disease.papers)} s={trendSurged ? <span style={{ color: '#22c55e' }}>new</span> : <span style={{ color: tc }}>{ar}{Math.abs(t)}%</span>} />
          <SB l="Connections" v={cc} />
          <SB span l={deathsLabel} v={disease.mortality > 0 ? fmt(disease.mortality) : 'N/A'} />
          {/* The authored funding-gap label is kept in the data file but no
              longer shown: unlike every other tile here it names no source. */}
          <SB l="Papers/Death" v={ppdStr} />
        </div>
        {/* Sparkline */}
        <div style={{ padding: '0 16px 12px', ...sectionAnim(3) }}>
          <div style={{ color: '#94a3b8', fontSize: 11, marginBottom: 4 }}>{`Publication Trend (${disease.yearStart ?? 2015}-2024)`}</div>
          <Sparkline data={disease.yearlyPapers} color={c} yearStart={disease.yearStart ?? 2015} yearEnd={2024} />
          {windowExceedsTotal && (
            <div style={{ color: '#64748b', fontSize: 10, lineHeight: 1.45, marginTop: 5 }}>
              This series sums to {fmt(windowSum)}, above the {fmt(disease.papers)} total above. The two are separate PubMed queries, and a record carrying more than one publication date is counted in each year it names.
            </div>
          )}
        </div>
        {/* PubMed link */}
        <div style={{ padding: '0 16px 12px', ...sectionAnim(4) }}>
          <a
            href={`https://pubmed.ncbi.nlm.nih.gov/?term=${encodeURIComponent(pubmedTermFor(disease.id, disease.label))}&sort=date`}
            target="_blank" rel="noopener noreferrer"
            style={{ display: 'block', textAlign: 'center', padding: '8px 0', borderRadius: 6, background: c + '22', color: c, textDecoration: 'none', fontSize: 13, fontWeight: 500 }}
          >View on PubMed &rarr;</a>
        </div>
        {/* Connections */}
        <div style={{ padding: '0 16px 16px', ...sectionAnim(5) }}>
          <div style={{ color: '#94a3b8', fontSize: 11, marginBottom: 2 }}>Connections ({conns.length})</div>
          <div style={{ color: '#64748b', fontSize: 11, marginBottom: 6 }}>Diseases that appear together in published medical research, suggesting shared biology, risk factors, or clinical overlap. The count beside each is PubMed's own all-time result count for the two disease terms searched together.</div>
          <div style={{ maxHeight: 240, overflowY: 'auto' }}>
            {conns.map((cn, i) => {
              const cc2 = CC[cn.d.category];
              return (
                <div
                  key={i}
                  onClick={() => selectDisease(cn.oi)}
                  style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '5px 6px', cursor: 'pointer', borderRadius: 4, borderBottom: '1px solid rgba(255,255,255,0.03)' }}
                  onMouseEnter={e => { e.currentTarget.style.background = 'rgba(255,255,255,0.04)'; }}
                  onMouseLeave={e => { e.currentTarget.style.background = 'none'; }}
                >
                  <span style={{ width: 6, height: 6, borderRadius: '50%', background: cc2, flexShrink: 0 }} />
                  <span style={{ flex: 1, color: '#cbd5e1' }}>{cn.d.label}</span>
                  <span style={{ color: '#94a3b8', fontSize: 12 }}>{fmt(cn.sp)}</span>
                  {/* One term contains the other, so this count is the smaller
                      term's whole count rather than a measured overlap. It
                      stays in the list because it is the honest result of the
                      stated query, but the reader is told what it is. */}
                  {cn.termOverlap && <span style={{ color: '#64748b', fontSize: 9 }}>term overlap</span>}
                </div>
              );
            })}
          </div>
        </div>
        {/* Insights */}
        {(() => {
          const ins = insights && insights[disease.id];
          if (!ins) return null;
          return (
            <div style={sectionAnim(6)}>
              <div style={{ borderTop: '1px solid rgba(255,255,255,0.06)', margin: '4px 0 0' }} />
              <div style={{ ...SD, paddingTop: 12 }}>
                <div style={SH}>What It Is</div>
                <div style={SP}>{ins.whatItIs}</div>
              </div>
              <div style={SD}>
                <div style={SH}>Why It Matters</div>
                <div style={SP}>{ins.whyItMatters}</div>
              </div>
              <div style={SD}>
                <div style={SH}>Why It May Be Neglected</div>
                <div style={SP}>{ins.whyNeglected}</div>
              </div>
              <div style={SD}>
                <div style={{ ...SH, color: '#ffd500' }}>Mismatch Insight</div>
                <div style={{ ...SP, color: '#cbd5e1', fontStyle: 'italic' }}>{ins.mismatchInsight}</div>
              </div>
              <div style={SD}>
                <div style={SH}>Top 3 Connected Diseases</div>
                {Object.entries(ins.top3Reasons).map(([did, reason]) => (
                  <div key={did} style={{ marginBottom: 6 }}>
                    <div style={{ fontSize: 12, color: '#e2e8f0', fontWeight: 500 }}>{diseases.find(d => d.id === did)?.label || did}</div>
                    <div style={{ fontSize: 11, color: '#64748b', lineHeight: 1.4 }}>{reason}</div>
                  </div>
                ))}
              </div>
              <div style={SD}>
                <div style={{ ...SH, color: '#22c55e' }}>Memorable Fact</div>
                <div style={SP}>{ins.memorableFact}</div>
              </div>
              <div style={SD}>
                <div style={SH}>Question This Node Raises</div>
                <div style={{ ...SP, fontStyle: 'italic' }}>{ins.questionRaised}</div>
              </div>
              <div style={{ ...SD, background: 'rgba(255,255,255,0.02)', borderRadius: 6, margin: '0 12px 10px', padding: '8px 10px' }}>
                <div style={{ fontSize: 11, color: '#ffd500', fontWeight: 600, marginBottom: 4 }}>Why is this burden not matched by attention?</div>
                <div style={{ fontSize: 12, color: '#94a3b8', lineHeight: 1.5 }}>{ins.burdenAnswer}</div>
              </div>
              <div style={{ ...SD, background: 'rgba(255,255,255,0.02)', borderRadius: 6, margin: '0 12px 16px', padding: '8px 10px' }}>
                <div style={{ fontSize: 11, color: '#3399ff', fontWeight: 600, marginBottom: 4 }}>Could related disease research accelerate progress here?</div>
                <div style={{ fontSize: 12, color: '#94a3b8', lineHeight: 1.5 }}>{ins.accelerateAnswer}</div>
              </div>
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
