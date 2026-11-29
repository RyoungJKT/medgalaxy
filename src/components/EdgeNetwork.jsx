import React, { useRef, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import useStore from '../store';
import { CC } from '../utils/constants';
import { sceneRefs } from '../sceneRefs';
import { TIER } from '../utils/tiers';
import { AMBIENT, edgeBreathe } from '../utils/motion';
import { edgesLive } from '../utils/edgesLive';
import { sharpShare, sharpWanted, worldPerPx, sharpHalfWidth, VIGNETTE } from '../utils/sharpLinks';
import { FLAGS } from '../utils/urlFlags';
import edgeVert from '../shaders/edge.vert.glsl?raw';
import edgeFrag from '../shaders/edge.frag.glsl?raw';

// ── Config ──
const SEGS = 10;             // segments per curve
const MIN_W = 0.1;           // ribbon width at endpoints
const MAX_W = 0.5;           // ribbon width at midpoint
const CURVE_AMOUNT = 0.12;   // arc offset as fraction of edge length
// Standing alpha of every link at rest, only with ?links=1 (an option the
// owner chooses between by still). A floor under the hover alpha, never added.
const REST_ALPHA = 0.035;

// ── Helpers ──
const _v = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _right = new THREE.Vector3(1, 0, 0);

// Scratch arrays for the ribbon rebuild, shared so a frame allocates nothing.
const _pt = [0, 0, 0];
const _tan = [0, 0, 0];
const _perp = [0, 0, 0];
const _ctrl = [0, 0, 0];
const _pv = [0, 0, 0];
const _s0 = [0, 0, 0]; // an edge's endpoints with the 2020 push added
const _t0 = [0, 0, 0];
const _cam = new THREE.Vector3(); // the camera's place, for the facing ribbons
const _view = [0, 0, 0];

// True when any vertex of the visibility attribute is above zero. Visibility
// is written by HighlightSystem through sceneRefs.edgeMeta, not here, so the
// mesh reads it back only when that attribute's version moves.
function anyAbove0(arr) {
  for (let i = 0; i < arr.length; i++) if (arr[i] > 0) return true;
  return false;
}

// Deterministic hash for per-edge offset direction
function edgeHash(i) {
  let h = i * 2654435761;
  h = ((h >>> 16) ^ h) * 0x45d9f3b;
  return ((h >>> 16) ^ h) / 0x7fffffff;
}

// Quadratic bezier sample
function bezier(out, s, c, t, u) {
  const inv = 1 - u;
  out[0] = inv * inv * s[0] + 2 * inv * u * c[0] + u * u * t[0];
  out[1] = inv * inv * s[1] + 2 * inv * u * c[1] + u * u * t[1];
  out[2] = inv * inv * s[2] + 2 * inv * u * c[2] + u * u * t[2];
}

// Bezier tangent
function bezierTangent(out, s, c, t, u) {
  const inv = 1 - u;
  out[0] = 2 * inv * (c[0] - s[0]) + 2 * u * (t[0] - c[0]);
  out[1] = 2 * inv * (c[1] - s[1]) + 2 * u * (t[1] - c[1]);
  out[2] = 2 * inv * (c[2] - s[2]) + 2 * u * (t[2] - c[2]);
  // normalize
  const len = Math.sqrt(out[0] * out[0] + out[1] * out[1] + out[2] * out[2]) || 1;
  out[0] /= len; out[1] /= len; out[2] /= len;
}

// Cross product
function cross(out, a, b) {
  out[0] = a[1] * b[2] - a[2] * b[1];
  out[1] = a[2] * b[0] - a[0] * b[2];
  out[2] = a[0] * b[1] - a[1] * b[0];
}

// Mute a hex color toward gray
function muteColor(hex, amount) {
  const c = new THREE.Color(hex);
  const gray = (c.r + c.g + c.b) / 3;
  c.r = c.r + (gray - c.r) * amount;
  c.g = c.g + (gray - c.g) * amount;
  c.b = c.b + (gray - c.b) * amount;
  return c;
}

export default function EdgeNetwork() {
  const meshRef = useRef();
  const displayEdges = useStore(s => s.displayEdges);
  const diseases = useStore(s => s.diseases);
  const eC = displayEdges.length;

  const vertsPerEdge = (SEGS + 1) * 2;
  const idxPerEdge = SEGS * 6;
  const totalVerts = eC * vertsPerEdge;
  const totalIdx = eC * idxPerEdge;

  // Pre-compute per-edge muted colors and curve offsets
  const edgeMeta = useMemo(() => {
    const meta = [];
    for (let i = 0; i < eC; i++) {
      const e = displayEdges[i];
      const sc = CC[diseases[e.si].category];
      const tc = CC[diseases[e.ti].category];
      // Blend source+target colors, then mute
      const blended = new THREE.Color(sc).lerp(new THREE.Color(tc), 0.5);
      const muted = muteColor('#' + blended.getHexString(), 0.4);
      meta.push({
        color: muted,
        phase: edgeHash(i),          // 0-1 random phase for pulse
        curveSign: edgeHash(i + 999) > 0.5 ? 1 : -1, // curve direction
      });
    }
    return meta;
  }, [eC, displayEdges, diseases]);

  // Build geometry buffers
  const { geo, posArr, colorArr, visArr } = useMemo(() => {
    const pos = new Float32Array(totalVerts * 3);
    const col = new Float32Array(totalVerts * 3);
    const tAttr = new Float32Array(totalVerts);      // curve parameter
    const vis = new Float32Array(totalVerts);         // visibility
    const phase = new Float32Array(totalVerts);       // pulse phase
    const idx = new Uint32Array(totalIdx);

    // Fill static attributes (color, t, phase, indices)
    for (let ei = 0; ei < eC; ei++) {
      const m = edgeMeta[ei];
      const vBase = ei * vertsPerEdge;

      for (let si = 0; si <= SEGS; si++) {
        const t = si / SEGS;
        const v0 = vBase + si * 2;
        const v1 = v0 + 1;

        tAttr[v0] = t;
        tAttr[v1] = t;
        vis[v0] = 0;
        vis[v1] = 0;
        phase[v0] = m.phase;
        phase[v1] = m.phase;

        const co = v0 * 3;
        col[co] = m.color.r; col[co + 1] = m.color.g; col[co + 2] = m.color.b;
        col[co + 3] = m.color.r; col[co + 4] = m.color.g; col[co + 5] = m.color.b;
      }

      // Triangle indices
      const iBase = ei * idxPerEdge;
      for (let si = 0; si < SEGS; si++) {
        const v0 = vBase + si * 2;
        const io = iBase + si * 6;
        idx[io] = v0;     idx[io + 1] = v0 + 1; idx[io + 2] = v0 + 2;
        idx[io + 3] = v0 + 1; idx[io + 4] = v0 + 3; idx[io + 5] = v0 + 2;
      }
    }

    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setAttribute('aT', new THREE.BufferAttribute(tAttr, 1));
    g.setAttribute('aVis', new THREE.BufferAttribute(vis, 1));
    g.setAttribute('aPhase', new THREE.BufferAttribute(phase, 1));
    g.setIndex(new THREE.BufferAttribute(idx, 1));

    return { geo: g, posArr: pos, colorArr: col, visArr: vis };
  }, [eC, edgeMeta, totalVerts, totalIdx, vertsPerEdge, idxPerEdge]);

  const mat = useMemo(() => {
    return new THREE.ShaderMaterial({
      uniforms: {
        time: { value: 0 },
        // ADDENDUM 1 section 4 item 5. uR0 is set from the layout's own extent
        // on the first frame that has positions; until then the wave is simply
        // one wavelength long, which is what it looks like at rest anyway.
        uR0: { value: 600 },
        uFilmAlpha: { value: 0 },
        uRestAlpha: { value: 0 },
        uWave: { value: TIER === 'LOW' ? 0 : 1 },
        uWaveSpeed: { value: AMBIENT.edge.waveSpeed },
        uWaveLength: { value: AMBIENT.edge.waveLength },
        uMix: { value: 1 },
      },
      vertexShader: edgeVert,
      fragmentShader: edgeFrag,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      vertexColors: true,
    });
  }, []);

  // The sharp copy (SharpLinks below): the same ribbons and the same shader,
  // drawn over the finished frame while a disease is selected, so the depth
  // of field that blurs everything out of focus leaves the links crisp. It
  // shares every uniform of the scene's copy except its own share (uMix).
  const sharpMat = useMemo(() => {
    return new THREE.ShaderMaterial({
      defines: { SHARP: '' },
      uniforms: {
        ...mat.uniforms,
        uMix: { value: 0 },
        uDepth: { value: null },
        uRes: { value: new THREE.Vector2(1, 1) },
        uVig: { value: new THREE.Vector2(VIGNETTE.offset, VIGNETTE.darkness) },
      },
      vertexShader: edgeVert,
      fragmentShader: edgeFrag,
      transparent: true,
      premultipliedAlpha: true,
      depthTest: false,
      depthWrite: false,
      side: THREE.DoubleSide,
      vertexColors: true,
    });
  }, [mat]);

  // Expose to HighlightSystem
  const metaRef = useRef();
  metaRef.current = { geo, visArr, vertsPerEdge };

  // Expose mesh + meta for HighlightSystem
  React.useEffect(() => {
    if (meshRef.current) {
      sceneRefs.edgeMesh = meshRef.current;
      sceneRefs.edgeMeta = metaRef.current;
    }
  });

  const edgeOpacityRef = useRef(0);
  // How much of the film's shimmer is live, 0..1, eased rather than switched so
  // beat 2's arrival takes the net down with the palette instead of cutting it.
  const filmRef = useRef(0);
  const r0Ref = useRef(0);
  // Whether any link is lit, re-read from the visibility attribute whenever
  // its version changes (keyed by the attribute, which a geometry rebuild
  // replaces).
  const visSeenRef = useRef({ attr: null, version: -1, any: false });

  // Dev hook: the shimmer's live channel, for the wave-4 harness.
  React.useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    window.__edges = {
      get film() { return filmRef.current; },
      get alpha() { return mat.uniforms.uFilmAlpha.value; },
      get rest() { return mat.uniforms.uRestAlpha.value; },
      get wave() { return mat.uniforms.uWave.value; },
      get r0() { return mat.uniforms.uR0.value; },
      // The sharp copy's share of the links, 0..1 (0 with nothing selected).
      get sharp() { return sharpMat.uniforms.uMix.value; },
    };
    return () => { delete window.__edges; };
  }, [mat, sharpMat]);

  useFrame((state) => {
    if (!meshRef.current) return;
    const store = useStore.getState();
    const { curPos, introPhase } = store;

    // Intro gating: hidden until phase 4, then fade in
    const targetOpacity = introPhase >= 4 ? 1.0 : 0;
    edgeOpacityRef.current += (targetOpacity - edgeOpacityRef.current) * 0.06;
    mat.opacity = edgeOpacityRef.current;

    const now = state.clock.getElapsedTime();
    mat.uniforms.time.value = now;

    // ── The film's edge shimmer (ADDENDUM 1 section 4 item 5) ───────────────
    // "A luminance wave travelling the layout edges outward from the galactic
    // centre during beats 0 and 1, so the filaments the nodes arrive along stay
    // alive after the nodes land." Film only: the moment beat 2 drains the
    // palette this channel goes with it, and at rest it is exactly 0, which is
    // what keeps the instrument's own hover neighborhood the only lit edges a
    // viewer ever sees outside the opening.
    const filmTarget = store.overtureActive && store.overtureBeat <= 1 ? 1 : 0;
    filmRef.current += (filmTarget - filmRef.current) * 0.06;
    if (filmRef.current < 0.002) filmRef.current = 0;
    mat.uniforms.uFilmAlpha.value = edgeBreathe(now, filmRef.current * edgeOpacityRef.current);
    // The standing net: only with ?links=1, only after the film and while the
    // Time Machine is closed; otherwise 0 and the mesh still rests.
    mat.uniforms.uRestAlpha.value = FLAGS.links === 1 && store.overtureDone && store.tmPhase === 'idle'
      ? REST_ALPHA : 0;
    if (!r0Ref.current && curPos && curPos.length) {
      let m = 0;
      for (let i = 0; i < curPos.length; i++) {
        const p = curPos[i];
        const d = Math.hypot(p[0], p[1], p[2]);
        if (d > m) m = d;
      }
      if (m > 1) { r0Ref.current = m; mat.uniforms.uR0.value = m; }
    }

    // ── Rest: nothing lit, nothing drawn, nothing rebuilt ──────────────────
    // With no link visible and the film's net at 0 the shader discards every
    // fragment, so the mesh is hidden and its ribbons are left as they are.
    // The first live frame rebuilds them below before this frame is drawn.
    const visAttr = geo.getAttribute('aVis');
    const seen = visSeenRef.current;
    if (seen.attr !== visAttr || seen.version !== visAttr.version) {
      seen.attr = visAttr;
      seen.version = visAttr.version;
      seen.any = anyAbove0(visArr);
    }
    const live = edgesLive({
      opacity: edgeOpacityRef.current,
      filmAlpha: mat.uniforms.uFilmAlpha.value,
      restAlpha: mat.uniforms.uRestAlpha.value,
      anyVisible: seen.any,
    });
    meshRef.current.visible = live;
    // How the links are shared between the two copies: all in the scene's
    // copy until the depth of field starts to blur, then handed to the sharp
    // one as the blur comes in (sceneRefs.postfx.sharpLinks forces a share,
    // for checks only).
    const forced = sceneRefs.postfx.sharpLinks;
    const share = TIER === 'LOW' ? 0 : (forced != null ? forced : sharpShare(sceneRefs.postfx.bokeh));
    mat.uniforms.uMix.value = 1 - share;
    sharpMat.uniforms.uMix.value = live ? share : 0;
    if (!live || !curPos || !curPos.length) return;

    // One disease selected (sharpWanted): the ribbons face the camera and keep
    // a least width on screen, because nothing blurs them then and a flat
    // ribbon seen from its edge breaks into dots. Otherwise they lie flat as
    // they always have (hover, the film's net, the stories).
    const facing = sharpWanted(store);
    let perPx = 0;
    if (facing) {
      state.camera.getWorldPosition(_cam);
      perPx = worldPerPx(state.camera.fov, state.size.height);
    }

    // The Time Machine's 2020 push (sceneRefs.nodeOffset, null otherwise):
    // the ribbons end where the spheres are drawn, through two reused
    // endpoints. The ribbons are rebuilt on every live frame anyway.
    const nodeOff = sceneRefs.nodeOffset;
    const offOk = !!nodeOff && nodeOff.length >= curPos.length * 3;
    for (let ei = 0; ei < eC; ei++) {
      const e = displayEdges[ei];
      let s = curPos[e.si];
      let t = curPos[e.ti];
      if (offOk) {
        const a = e.si * 3, b = e.ti * 3;
        _s0[0] = s[0] + nodeOff[a]; _s0[1] = s[1] + nodeOff[a + 1]; _s0[2] = s[2] + nodeOff[a + 2];
        _t0[0] = t[0] + nodeOff[b]; _t0[1] = t[1] + nodeOff[b + 1]; _t0[2] = t[2] + nodeOff[b + 2];
        s = _s0; t = _t0;
      }
      const m = edgeMeta[ei];

      // Edge direction and length
      const dx = t[0] - s[0], dy = t[1] - s[1], dz = t[2] - s[2];
      const len = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
      const dirX = dx / len, dirY = dy / len, dirZ = dz / len;

      // Perpendicular for curve offset
      const absDot = Math.abs(dirY);
      let refX, refY, refZ;
      if (absDot > 0.9) {
        refX = 1; refY = 0; refZ = 0;
      } else {
        refX = 0; refY = 1; refZ = 0;
      }
      // cross(dir, ref)
      const px = dirY * refZ - dirZ * refY;
      const py = dirZ * refX - dirX * refZ;
      const pz = dirX * refY - dirY * refX;
      const pLen = Math.sqrt(px * px + py * py + pz * pz) || 1;
      const perpX = px / pLen, perpY = py / pLen, perpZ = pz / pLen;

      // Control point: midpoint + perpendicular offset
      const offset = len * CURVE_AMOUNT * m.curveSign;
      _ctrl[0] = (s[0] + t[0]) * 0.5 + perpX * offset;
      _ctrl[1] = (s[1] + t[1]) * 0.5 + perpY * offset;
      _ctrl[2] = (s[2] + t[2]) * 0.5 + perpZ * offset;

      const vBase = ei * vertsPerEdge;

      for (let si = 0; si <= SEGS; si++) {
        const u = si / SEGS;

        // Sample bezier position
        bezier(_pt, s, _ctrl, t, u);

        // Sample tangent
        bezierTangent(_tan, s, _ctrl, t, u);

        // Perpendicular to tangent for ribbon width
        _pv[0] = perpX; _pv[1] = perpY; _pv[2] = perpZ;
        cross(_perp, _tan, _pv);
        const pL = Math.sqrt(_perp[0] * _perp[0] + _perp[1] * _perp[1] + _perp[2] * _perp[2]) || 1;
        _perp[0] /= pL; _perp[1] /= pL; _perp[2] /= pL;

        // Taper: sin curve for width
        const taper = Math.sin(u * Math.PI);
        const width = MIN_W + (MAX_W - MIN_W) * taper;
        let halfW = width * 0.5;

        if (facing) {
          // Across the ribbon: at right angles to its run and to the line of
          // sight. Looking straight down its run there is no such direction;
          // the flat one above stays.
          _view[0] = _pt[0] - _cam.x; _view[1] = _pt[1] - _cam.y; _view[2] = _pt[2] - _cam.z;
          const dist = Math.sqrt(_view[0] * _view[0] + _view[1] * _view[1] + _view[2] * _view[2]);
          cross(_pv, _tan, _view);
          const fL = Math.sqrt(_pv[0] * _pv[0] + _pv[1] * _pv[1] + _pv[2] * _pv[2]);
          if (fL > 1e-4 * dist) { _perp[0] = _pv[0] / fL; _perp[1] = _pv[1] / fL; _perp[2] = _pv[2] / fL; }
          halfW = sharpHalfWidth(halfW, dist, perPx);
        }

        const v0 = (vBase + si * 2) * 3;
        posArr[v0]     = _pt[0] + _perp[0] * halfW;
        posArr[v0 + 1] = _pt[1] + _perp[1] * halfW;
        posArr[v0 + 2] = _pt[2] + _perp[2] * halfW;
        posArr[v0 + 3] = _pt[0] - _perp[0] * halfW;
        posArr[v0 + 4] = _pt[1] - _perp[1] * halfW;
        posArr[v0 + 5] = _pt[2] - _perp[2] * halfW;
      }
    }

    geo.getAttribute('position').needsUpdate = true;
  });

  return (
    <>
      <mesh ref={meshRef} geometry={geo} material={mat} renderOrder={-1} />
      {TIER !== 'LOW' && <SharpLinks geo={geo} mat={sharpMat} />}
    </>
  );
}

// After the effects have drawn the frame (the composer renders at priority 1,
// PostFX.jsx): the sharp copy of the lit links, straight to the screen. One
// draw call, and only while a disease is selected and the depth of field is
// in. Not mounted on a phone, which has no effects and so no blur.
const SHARP_PRIORITY = 2;
function SharpLinks({ geo, mat }) {
  const scene = useMemo(() => {
    const s = new THREE.Scene();
    const m = new THREE.Mesh(geo, mat);
    m.frustumCulled = false;
    s.add(m);
    return s;
  }, [geo, mat]);
  useFrame((state) => {
    const composer = sceneRefs.composer;
    const depth = composer ? composer.depthTexture : null;
    if (!(mat.uniforms.uMix.value > 0) || !depth) return;
    const gl = state.gl;
    mat.uniforms.uDepth.value = depth;
    gl.getDrawingBufferSize(mat.uniforms.uRes.value);
    const autoClear = gl.autoClear;
    gl.autoClear = false;
    gl.setRenderTarget(null);
    gl.render(scene, state.camera);
    gl.autoClear = autoClear;
  }, SHARP_PRIORITY);
  return null;
}
