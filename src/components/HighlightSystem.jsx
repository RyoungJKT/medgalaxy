import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import useStore from '../store';
import { CC } from '../utils/constants';
import { neglectColor, nR, matchesSearch } from '../utils/helpers';
import { sceneRefs } from '../sceneRefs';
import { TIER } from '../utils/tiers';
import { igniteWeights } from '../utils/igniteWeights';
import { igniteColor, flashColor, storyRestore } from '../utils/igniteColor';
import { GROUP, ringGroup } from '../utils/lookState';

const _color = new THREE.Color();
const _graphite = new THREE.Color();
const _m4 = new THREE.Matrix4();
const _p = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _s = new THREE.Vector3();

// LOW tier (phones) renders nodes with MeshPhongMaterial, not the plasma/pulse
// shaders, so the overture's desat/ignite grade (plasma.frag.glsl section 8)
// is flattened onto instanceColor below: every node drains toward graphite by
// fx.desat, then igniteColor (src/utils/igniteColor.js) ignites the hero alone
// (weight >= HERO_W, the shaders' own rule) and carries the hold's pulse as
// brightness, since phones have no bloom.
// LOW tier, Mortality view: a sphere whose death figure is not a global
// estimate is drawn at this fraction of its colour. The shader tiers dim it
// in the shader instead (aDim, DiseaseNodes).
const NOT_GLOBAL_LOW_DIM = 0.4;
const maxChannel = (c) => (c.r > c.g ? (c.r > c.b ? c.r : c.b) : (c.g > c.b ? c.g : c.b));

/**
 * Logic-only component that updates instanced mesh colors and edge
 * visibility whenever highlight-relevant store state changes.
 * Returns null — renders nothing to the scene.
 */
export default function HighlightSystem() {
  const hoveredNode = useStore(s => s.hoveredNode);
  const selectedNode = useStore(s => s.selectedNode);
  const activeCats = useStore(s => s.activeCats);
  const searchQuery = useStore(s => s.searchQuery);
  const neglectMode = useStore(s => s.neglectMode);
  const connFocusIdx = useStore(s => s.connFocusIdx);
  const activeMode = useStore(s => s.activeMode);
  const sizeMode = useStore(s => s.sizeMode);
  const storyView = useStore(s => s.storyView);
  const tmPhase = useStore(s => s.tmPhase);
  const shaderMode = useStore(s => s.shaderMode);
  const roulettePhase = useStore(s => s.roulettePhase);
  const rouletteWinner = useStore(s => s.rouletteWinner);
  const rouletteEligible = useStore(s => s.rouletteEligible);
  const rouletteRingNodes = useStore(s => s.rouletteRingNodes);
  const supernovaPhase = useStore(s => s.supernovaPhase);
  const supernovaTargetIdx = useStore(s => s.supernovaTargetIdx);
  const supernovaRevealedLinks = useStore(s => s.supernovaRevealedLinks);
  const supernovaNeighborBatches = useStore(s => s.supernovaNeighborBatches);
  const tmFocusIdx = useStore(s => s.tmFocusIdx);
  const tmIsoIdx = useStore(s => s.tmIsoIdx);
  const tmIsoDim = useStore(s => s.tmIsoDim);
  const overtureActive = useStore(s => s.overtureActive);
  const diseases = useStore(s => s.diseases);

  // Ignite weights only matter on LOW tier (the only place this component
  // drives them), and only need recomputing when the disease list itself
  // changes — same caching shape RouletteDust/SupernovaDust use for the same
  // function.
  const igniteArr = useMemo(
    () => (TIER === 'LOW' ? igniteWeights(diseases).ignite : null),
    [diseases]
  );

  // The ring group of each disease, for the LOW-tier Mortality dim below.
  const groups = useMemo(() => diseases.map(ringGroup), [diseases]);

  // LOW tier: the colours the highlight pass last painted (linear), the base
  // the story's per-frame flash and lit are applied over and what is put back
  // when the story stops. null until the first paint; the category colours
  // (catLinear) stand in for it until then.
  const paintedRef = useRef(null);
  const catLinear = useMemo(() => {
    if (TIER !== 'LOW') return null;
    const a = new Float32Array(diseases.length * 3);
    const c = new THREE.Color();
    for (let i = 0; i < diseases.length; i++) {
      c.set(CC[diseases[i].category]);
      a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b;
    }
    return a;
  }, [diseases]);

  useEffect(() => {
    const raf = requestAnimationFrame(() => {
      const iMesh = sceneRefs.instancedMesh;
      const edgeMesh = sceneRefs.edgeMesh;
      const edgeMeta = sceneRefs.edgeMeta;
      if (!iMesh) return;

      const { diseases, displayEdges, neighbors, connCounts, idMap } =
        useStore.getState();
      const hIdx = hoveredNode ? hoveredNode.index : -1;
      const sIdx = selectedNode ? selectedNode.index : -1;
      const aIdx =
        hIdx >= 0 ? hIdx : sIdx >= 0 ? sIdx : connFocusIdx >= 0 ? connFocusIdx : -1;
      const nbrs = aIdx >= 0 ? neighbors.get(aIdx) : null;
      const sq = searchQuery.toLowerCase();
      const connMode = activeMode === 'connections';

      // Build hub set for connections mode (top 10 most connected)
      const hubSet = new Set();
      if (connMode && connCounts) {
        const sorted = [...connCounts.entries()]
          .sort((a, b) => b[1] - a[1])
          .slice(0, 10);
        sorted.forEach(([idx]) => hubSet.add(idx));
      }

      const neg = neglectMode;

      // Build supernova neighbor set for highlighting
      const supernovaActive = supernovaPhase !== 'idle' && supernovaPhase !== 'complete';
      const supernovaAllNeighbors = supernovaActive
        ? new Set(supernovaNeighborBatches.flat())
        : null;
      const supernovaRevealed = supernovaActive
        ? new Set(supernovaRevealedLinks)
        : null;

      const rouletteActive = roulettePhase !== 'idle';
      const ringSet = rouletteActive ? new Set(rouletteRingNodes) : null;

      // Each sphere's highlight factor, published for the rings and
      // particles (sceneRefs.nodeDim, read through the node frame).
      if (!sceneRefs.nodeDim || sceneRefs.nodeDim.length !== diseases.length) {
        sceneRefs.nodeDim = new Float32Array(diseases.length).fill(1);
      }
      const nodeDim = sceneRefs.nodeDim;
      // Sized by deaths: a story step's own sizing outranks the toggle, and
      // with the Time Machine open the spheres are sized by that year's papers.
      const lowDeaths = TIER === 'LOW' && tmPhase === 'idle' &&
        (storyView ? storyView === 'deaths' : sizeMode === 'mortality');

      for (let i = 0; i < diseases.length; i++) {
        const d = diseases[i];
        const ppd = d.mortality > 0 ? d.papers / d.mortality : 0;
        _color.set(neg ? neglectColor(ppd) : CC[d.category]);
        const before = maxChannel(_color);

        const catVis = activeCats.has(d.category);
        const searchMatch = matchesSearch(d, sq);

        if (supernovaActive) {
          if (i === supernovaTargetIdx) {
            // Target node: bright during charge/burst
            const boost = (supernovaPhase === 'charge' || supernovaPhase === 'burst') ? 1.6 : 1.0;
            _color.multiplyScalar(boost);
          } else if (supernovaPhase === 'linkwave' || supernovaPhase === 'settle') {
            // During linkwave: revealed neighbors at full color, others dimmed
            if (supernovaRevealed.has(i)) {
              _color.multiplyScalar(1.0); // full color
            } else if (supernovaAllNeighbors.has(i)) {
              _color.multiplyScalar(0.15); // not yet revealed
            } else {
              _color.multiplyScalar(0.08);
            }
          } else {
            // Prefocus/charge: target neighbors faintly visible, others heavily dimmed
            if (supernovaAllNeighbors.has(i)) {
              _color.multiplyScalar(0.2);
            } else {
              _color.multiplyScalar(0.08);
            }
          }
        } else if (rouletteActive) {
          // Roulette overrides all other highlight logic
          if (!ringSet.has(i)) {
            _color.multiplyScalar(0.02); // aggressively dim non-ring nodes
            // Shrink non-ring nodes to near-invisible
            iMesh.getMatrixAt(i, _m4);
            _m4.decompose(_p, _q, _s);
            _s.set(0.001, 0.001, 0.001);
            _m4.compose(_p, _q, _s);
            iMesh.setMatrixAt(i, _m4);
          } else if (i === rouletteWinner && roulettePhase === 'reveal') {
            _color.multiplyScalar(1.6); // strong hero brightness, category color preserved
          } else {
            // Ring non-winner: slightly dim to make winner stand out more
            _color.multiplyScalar(0.55);
          }
        } else if (tmFocusIdx >= 0) {
          // Time Machine finale: one disease keeps its full color and the other
          // 152 fall to 40 percent. Showing nothing happening is the closing
          // shot (DIRECTION section 3), so the isolation outranks hover, search
          // and category dimming while it is up.
          if (i !== tmFocusIdx) _color.multiplyScalar(0.4);
        } else if (tmIsoIdx >= 0) {
          // The same isolation, on its way out. The exit clears tmFocusIdx on
          // its first frame but hands the dim to this pair for 480 ms
          // (ADDENDUM 1 section 1, exit table t = 0.00), so the 152 dimmed
          // diseases ramp back to full colour instead of popping — the exact
          // kind of cut the ending restage exists to remove.
          if (i !== tmIsoIdx) _color.multiplyScalar(tmIsoDim);
        } else if (!neg && !catVis) {
          _color.multiplyScalar(0.05);
        } else if (connMode && connFocusIdx >= 0) {
          // Hub focused — highlight focused node and its neighbors
          if (i === connFocusIdx) { /* full color */ }
          else if (nbrs && nbrs.has(i)) { /* keep original */ }
          else _color.multiplyScalar(0.15);
        } else if (connMode) {
          if (hubSet.has(i)) _color.multiplyScalar(1.3);
          else _color.multiplyScalar(0.4);
        } else if (aIdx >= 0) {
          if (i === aIdx) { /* was: _color.multiplyScalar(1.15) */ }
          else if (nbrs && nbrs.has(i)) {
            /* keep original color */
          } else _color.multiplyScalar(0.25);
        } else if (sq && !searchMatch) {
          _color.multiplyScalar(0.15);
        }

        const after = maxChannel(_color);
        const k = before > 0 ? after / before : 1;
        nodeDim[i] = k < 0 ? 0 : k > 1 ? 1 : k;
        if (lowDeaths && groups[i] === GROUP.NOT_GLOBAL) _color.multiplyScalar(NOT_GLOBAL_LOW_DIM);

        iMesh.setColorAt(i, _color);

        // Shrink filtered-out nodes to near-invisible size
        // (roulette non-ring shrinking handled above in the roulette block)
        if (rouletteActive && ringSet.has(i)) {
          // Ensure ring nodes have proper scale (restore if previously shrunk)
          iMesh.getMatrixAt(i, _m4);
          _m4.decompose(_p, _q, _s);
          const r = nR(d.papers);
          if (_s.x < 0.01) {
            _s.set(r, r, r);
            _m4.compose(_p, _q, _s);
            iMesh.setMatrixAt(i, _m4);
          }
        } else if (rouletteActive) {
          // Non-ring nodes already shrunk above — skip normal size logic
        } else if (!neg && !catVis) {
          iMesh.getMatrixAt(i, _m4);
          _m4.decompose(_p, _q, _s);
          _s.set(0.001, 0.001, 0.001);
          _m4.compose(_p, _q, _s);
          iMesh.setMatrixAt(i, _m4);
        } else {
          // Restore proper scale for visible nodes
          iMesh.getMatrixAt(i, _m4);
          _m4.decompose(_p, _q, _s);
          const r = sizeMode === 'papers' ? nR(d.papers) : nR(d.papers);
          if (_s.x < 0.01) {
            _s.set(r, r, r);
            _m4.compose(_p, _q, _s);
            iMesh.setMatrixAt(i, _m4);
          }
        }
      }

      iMesh.instanceColor.needsUpdate = true;
      iMesh.instanceMatrix.needsUpdate = true;
      if (TIER === 'LOW') {
        const a = iMesh.instanceColor.array;
        if (!paintedRef.current || paintedRef.current.length !== a.length) paintedRef.current = new Float32Array(a.length);
        paintedRef.current.set(a);
      }

      // ── Edge highlighting (ribbon geometry) ──
      if (edgeMeta && displayEdges) {
        const { geo, visArr, vertsPerEdge } = edgeMeta;
        const visAttr = geo.getAttribute('aVis');
        if (!visAttr) return;

        const hasActive = aIdx >= 0;

        for (let i = 0; i < displayEdges.length; i++) {
          const e = displayEdges[i];
          const sv = activeCats.has(diseases[e.si].category);
          const tv = activeCats.has(diseases[e.ti].category);
          let v = 0;

          if (supernovaActive) {
            if (supernovaPhase === 'linkwave' || supernovaPhase === 'settle') {
              const isTarget = e.si === supernovaTargetIdx || e.ti === supernovaTargetIdx;
              const otherIdx = e.si === supernovaTargetIdx ? e.ti : e.si;
              v = isTarget && supernovaRevealed.has(otherIdx) ? 1.0 : 0;
            } else {
              v = 0; // hide edges during prefocus/charge/burst
            }
          } else if (rouletteActive) {
            v = 0; // Hide all edges during roulette
          } else if (connMode && connFocusIdx >= 0 && sv && tv) {
            // Hub focused — only show edges connected to the focused node
            const isFocused = e.si === connFocusIdx || e.ti === connFocusIdx;
            v = isFocused ? 1.0 : 0.0;
          } else if (connMode && sv && tv) {
            // Overlay showing (no hub focused) — show hub edges brighter
            const isHub = hubSet.has(e.si) || hubSet.has(e.ti);
            v = isHub ? 1.0 : 0.3;
          } else if (hasActive) {
            const isNb = e.si === aIdx || e.ti === aIdx;
            v = isNb && sv && tv ? 1.0 : 0.0;
          }

          // Set visibility for all vertices of this edge
          const vBase = i * vertsPerEdge;
          for (let vi = 0; vi < vertsPerEdge; vi++) {
            visArr[vBase + vi] = v;
          }
        }

        visAttr.needsUpdate = true;
      }
    });

    return () => cancelAnimationFrame(raf);
  }, [
    hoveredNode,
    selectedNode,
    activeCats,
    searchQuery,
    neglectMode,
    connFocusIdx,
    activeMode,
    sizeMode,
    storyView,
    tmPhase,
    // A switch between Plasma and Pulse remounts the sphere mesh in its full
    // category colours; repaint so the spheres and sceneRefs.nodeDim agree.
    shaderMode,
    roulettePhase,
    rouletteWinner,
    rouletteEligible,
    rouletteRingNodes,
    supernovaPhase,
    supernovaTargetIdx,
    supernovaRevealedLinks,
    supernovaNeighborBatches,
    tmFocusIdx,
    tmIsoIdx,
    tmIsoDim,
    // Fires once at overture start (a harmless normal-color repaint, hover is
    // guarded off during the film anyway) and once at release — the release
    // firing is what restores every node's real color after the LOW-tier
    // ignite pass below has been overwriting instanceColor every frame.
    overtureActive,
    groups,
  ]);

  // ── LOW tier only: beat 2's desat/ignite grade, driven onto instanceColor
  // every frame while the film owns it. HIGH/MEDIUM get this from the plasma/
  // pulse shader uniforms in DiseaseNodes instead (uniforms per fragment);
  // this is the same two-stage blend (desat toward graphite, then the hero
  // alone ignites) flattened to one color per instance. Follows the write
  // pattern of the main effect above (:142 in the pre-Task-17 file):
  // iMesh.setColorAt(i, _color) then a single instanceColor.needsUpdate flip.
  const storyWasOn = useRef(false);
  useFrame(() => {
    if (TIER !== 'LOW') return;
    const iMesh = sceneRefs.instancedMesh;
    if (!iMesh || !iMesh.instanceColor || !igniteArr) return;
    const fx = sceneRefs.fx;
    const desat = fx.desat || 0;
    const ignite = fx.ignite || 0;
    const pulse = fx.pulse ?? 0;
    if (overtureActive) {
      for (let i = 0; i < diseases.length; i++) {
        const d = diseases[i];
        _color.set(CC[d.category]);
        if (desat > 0.001) {
          const lum = _color.r * 0.299 + _color.g * 0.587 + _color.b * 0.114;
          _graphite.setRGB(lum * 0.72, lum * 0.78, lum * 0.92);
          _color.lerp(_graphite, Math.min(1, desat * 0.85));
        }
        // Only the hero changes with ignite; every other node keeps its colour.
        igniteColor(_color, igniteArr[i], ignite, pulse, _color);
        iMesh.setColorAt(i, _color);
      }
      iMesh.instanceColor.needsUpdate = true;
      return;
    }
    // The self-playing story (sceneRefs.story): the shaders' two rules on the
    // flat instance colour, over what the highlight pass painted. The same
    // drain toward graphite, then ig = max(hero * ignite, lit) at the resting
    // level (the pulse is the film hero's alone), then the flash toward ember
    // red at 0.84. When the story stops the painted colours go back, once.
    const story = sceneRefs.story;
    const arr = iMesh.instanceColor.array;
    const painted = paintedRef.current;
    const base = painted && painted.length === arr.length ? painted
      : catLinear && catLinear.length === arr.length ? catLinear : null;
    if (story.on) {
      const lit = story.lit, flash = story.flash;
      for (let i = 0; i < diseases.length; i++) {
        if (base) _color.setRGB(base[i * 3], base[i * 3 + 1], base[i * 3 + 2]);
        else _color.set(CC[diseases[i].category]);
        if (desat > 0.001) {
          const lum = _color.r * 0.299 + _color.g * 0.587 + _color.b * 0.114;
          _graphite.setRGB(lum * 0.72, lum * 0.78, lum * 0.92);
          _color.lerp(_graphite, Math.min(1, desat * 0.85));
        }
        igniteColor(_color, igniteArr[i], ignite, pulse, _color, lit[i] || 0);
        flashColor(_color, flash[i] || 0, _color);
        iMesh.setColorAt(i, _color);
      }
      iMesh.instanceColor.needsUpdate = true;
      storyWasOn.current = true;
    } else if (storyWasOn.current) {
      storyWasOn.current = false;
      // The painted snapshot, or the category colours when the highlight pass
      // has not painted yet (it bailed before the mesh existed): never left
      // flashed, lit or drained until the next highlight change.
      storyRestore(arr, painted, catLinear);
      iMesh.instanceColor.needsUpdate = true;
    }
  });

  return null;
}
