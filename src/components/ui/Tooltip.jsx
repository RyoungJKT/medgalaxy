import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import useStore from '../../store';
import { CC, CL } from '../../utils/constants';
import { fmt, nR, isMob } from '../../utils/helpers';
import { fmtFull } from '../../utils/captions';
import { trendOf } from '../../utils/cardPicture';
import { studiedWith } from '../../utils/panelWords';
import { SANS, MONO } from '../../utils/type';
import { sceneRefs } from '../../sceneRefs';

const pv = new THREE.Vector3();

// On a computer the box says what the card and the side panel say, in their
// words and their type: words in IBM Plex Sans, one size up, and the count of
// research papers in IBM Plex Mono. On a phone, where neither of those shows
// and the box has the narrow strip beside the sphere to fit in, it keeps the
// site's font, its sizes and its short form.
const TYPE = {
  desk: { plain: true, fontFamily: SANS, fontSize: 13, lineHeight: 1.45, name: 15, chip: 12 },
  phone: { plain: false, fontFamily: MONO, fontSize: 12, name: 14, chip: 11 },
};
const TREND = { 1: '#22c55e', '-1': '#ef4444', 0: '#94a3b8' };

function TooltipBox({ disease, connCount, style, type }) {
  const c = CC[disease.category];
  const trend = trendOf(disease);

  return (
    <div style={style}>
      <div style={{ fontWeight: 600, fontSize: type.name, marginBottom: 3 }}>{disease.label}</div>
      <span style={{ fontSize: type.chip, padding: '1px 6px', borderRadius: 4, background: c + '22', color: c }}>
        {CL[disease.category]}
      </span>
      {type.plain ? (
        <>
          <div style={{ color: '#94a3b8', marginTop: 4 }}>
            <span style={{ fontFamily: MONO }}>{fmtFull(disease.papers)}</span> research papers
          </div>
          {trend && <div style={{ color: TREND[trend.dir] }}>{trend.arrow} {trend.text}</div>}
          <div style={{ color: '#64748b' }}>{studiedWith(connCount)}</div>
        </>
      ) : (
        <>
          <div style={{ color: '#94a3b8', marginTop: 4 }}>
            {fmt(disease.papers)} papers{' '}
            {trend && <span style={{ color: TREND[trend.dir] }}>{trend.arrow}{trend.short}</span>}
          </div>
          <div style={{ color: '#64748b' }}>{connCount} connections</div>
        </>
      )}
    </div>
  );
}

export default function Tooltip() {
  const hoveredNode = useStore(s => s.hoveredNode);
  const connCounts = useStore(s => s.connCounts);
  const selectedNode = useStore(s => s.selectedNode);
  // A story owns the frame: its caption and the name beside the sphere
  // already say who this is (plan 6), so the card stays away.
  const storyActive = useStore(s => s.storyActive);

  const [mousePos, setMousePos] = useState({ x: 0, y: 0 });
  const [anchorPos, setAnchorPos] = useState({ x: 0, y: 0 });
  const rafRef = useRef(null);

  // Track mouse for hover tooltip
  useEffect(() => {
    const onMove = (e) => setMousePos({ x: e.clientX, y: e.clientY });
    window.addEventListener('mousemove', onMove);
    return () => window.removeEventListener('mousemove', onMove);
  }, []);

  // Track selected node screen position for persistent tooltip. Desktop skips
  // the per-frame setAnchorPos: the persistent box only ever renders on mobile.
  useEffect(() => {
    if (!selectedNode || !isMob() || storyActive) {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      return;
    }

    function track() {
      const camera = sceneRefs.camera;
      const canvas = sceneRefs.canvasElement;
      if (!camera || !canvas) { rafRef.current = requestAnimationFrame(track); return; }

      const curPos = useStore.getState().curPos;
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
        setAnchorPos({ x: sx + screenR + 16, y: sy - 20 });
      }

      rafRef.current = requestAnimationFrame(track);
    }

    rafRef.current = requestAnimationFrame(track);
    return () => { if (rafRef.current) cancelAnimationFrame(rafRef.current); };
  }, [selectedNode, storyActive]);

  const type = isMob() ? TYPE.phone : TYPE.desk;
  const baseStyle = {
    pointerEvents: 'none', zIndex: 100,
    background: 'rgba(10,16,30,0.94)', backdropFilter: 'blur(16px)',
    maxWidth: 276, border: '1px solid rgba(255,255,255,0.08)',
    borderRadius: 8, padding: '8px 12px',
    fontFamily: type.fontFamily, fontSize: type.fontSize, lineHeight: type.lineHeight, color: '#e2e8f0',
  };

  // Task 3 (2026-09-10 plan): on desktop the sidebar and the compare card
  // already say everything this box repeated an inch away (and it covered the
  // sidebar's Deaths value on a 1280 px laptop). The phone keeps it: there the
  // sidebar does not render, so this is the tap's only readout.
  if (storyActive) return null;

  // Persistent tooltip anchored to selected node
  if (selectedNode && isMob()) {
    const selDisease = selectedNode.disease;
    const selConnCount = connCounts.get(selectedNode.index) || 0;

    return (
      <TooltipBox
        disease={selDisease}
        connCount={selConnCount}
        type={type}
        style={{
          ...baseStyle,
          position: 'fixed', left: anchorPos.x, top: anchorPos.y,
          opacity: 0, animation: 'fadeIn 0.4s ease forwards',
        }}
      />
    );
  }

  // Standard hover tooltip
  const show = hoveredNode && !(selectedNode && hoveredNode.index === selectedNode.index);
  if (!show || !hoveredNode) return null;

  const disease = hoveredNode.disease;
  const connCount = connCounts.get(hoveredNode.index) || 0;

  return (
    <TooltipBox
      disease={disease}
      connCount={connCount}
      type={type}
      style={{
        ...baseStyle,
        position: 'fixed', left: mousePos.x + 15, top: mousePos.y + 15,
      }}
    />
  );
}
