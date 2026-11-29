import { useMemo, useEffect, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import useStore from '../../store';
import { sceneRefs } from '../../sceneRefs';
import { TIER } from '../../utils/tiers';
import { ringPlane, ringRadius, ringGlow, ringKeep, ringSlots, rimDistance, CINE_COLOR, CINE_ALPHA } from '../../utils/cineMap';

// "Fly to the edge v2": the orbit rings. One thin circle about the map's
// centre at the distance of each ring rank (cineData.ringRanks: every stop's
// rank and every 10th rank), all in ringPlane, in one draw call. A ring
// rests faint, flashes as the counter passes its rank and settles lit: its
// glow comes from the story clock against the time the counter reached it
// (cineData.ringTimes), so a held or jumped clock shows the same picture as
// a playing one. The layer's opacity is cine.rings.

// Enough segments to look round at the look back.
const SEG = TIER === 'LOW' ? 64 : 128;
// More than the ring ranks of any play (153 diseases: 15 tens and 4 stops).
const MAX_RINGS = 32;
// The ring ranks a play may list (every 10th rank and the stops, up to the
// last stop's rank); ringSlots picks at most MAX_RINGS of them, stops first.
const MAX_RANKS = 256;
// Resting faint grey, flashing toward near white. Additive: a flashing ring
// a ring flashes only on the run outward, before the route and the wave are
// drawn; a resting ring under the route, the front and its band sums under
// the bloom threshold (cineMap's CINE_COLOR and CINE_ALPHA).
const C_REST = new THREE.Color(CINE_COLOR.ringRest);
const C_FLASH = new THREE.Color(CINE_COLOR.ringFlash);
const A_REST = CINE_ALPHA.ringRest;
const A_FLASH = CINE_ALPHA.ringFlash;
// The least gap between two orbits drawn, a share of the rim's distance: the
// layout packs the less studied diseases close together near the rim, and
// every 10th rank there would draw a solid band (ringKeep).
const MIN_GAP = 0.06;
// The plane's fallback edge direction when a play has no stops.
const X_AXIS = Object.freeze([1, 0, 0]);

export default function OrbitRings() {
  const catPos = useStore((s) => s.catPos);
  const rim = useMemo(() => rimDistance(catPos), [catPos]);

  const { lines, cosT, sinT, plane, glowOf, radii, isStop, keep, slotK } = useMemo(() => {
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(MAX_RINGS * SEG * 2 * 3);
    const col = new Float32Array(MAX_RINGS * SEG * 2 * 3);
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.setDrawRange(0, 0);
    const mat = new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: true,
      fog: false,
      toneMapped: false,
    });
    const obj = new THREE.LineSegments(geo, mat);
    obj.frustumCulled = false;
    obj.visible = false;
    obj.renderOrder = 2;
    const cs = new Float64Array(SEG + 1);
    const sn = new Float64Array(SEG + 1);
    for (let s = 0; s <= SEG; s++) { cs[s] = Math.cos((s / SEG) * Math.PI * 2); sn[s] = Math.sin((s / SEG) * Math.PI * 2); }
    return {
      lines: obj, cosT: cs, sinT: sn,
      plane: { u: [0, 0, 0], v: [0, 0, 0], n: [0, 0, 0] },
      // The brightness last written per ring (-1: none yet), so colours are
      // uploaded only when a ring's glow changes.
      glowOf: new Float32Array(MAX_RINGS).fill(-1),
      // Per ring rank: its radius, whether a stop sits on it, whether it is
      // drawn; per drawn slot, the ring rank it shows.
      radii: new Float64Array(MAX_RANKS),
      isStop: new Uint8Array(MAX_RANKS),
      keep: new Uint8Array(MAX_RANKS),
      slotK: new Int16Array(MAX_RINGS),
    };
  }, []);
  useEffect(() => () => { lines.geometry.dispose(); lines.material.dispose(); }, [lines]);

  // The play the geometry was laid out for, and how many rings it holds.
  const built = useRef({ data: null, rings: 0 });

  useFrame(() => {
    const cine = sceneRefs.cine;
    const data = sceneRefs.cineData;
    if (!cine || !cine.on || !data || !(cine.rings > 0.001)) {
      if (lines.visible) lines.visible = false;
      return;
    }
    const geo = lines.geometry;
    const b = built.current;
    if (b.data !== data) {
      // A new play: lay the circles out once, in place.
      const stops = data.stops;
      ringPlane(stops.length ? catPos[stops[stops.length - 1].i] : X_AXIS, plane);
      const { u, v } = plane;
      const pos = geo.attributes.position.array;
      const RK = Math.min(MAX_RANKS, data.ringRanks.length);
      for (let k = 0; k < RK; k++) {
        radii[k] = ringRadius(data.ringRanks[k], data.rankOrder, catPos);
        isStop[k] = 0;
        for (let j = 0; j < stops.length; j++) if (stops[j].rank === data.ringRanks[k]) isStop[k] = 1;
      }
      ringKeep(radii, isStop, rim * MIN_GAP, keep, RK);
      const K = ringSlots(keep, isStop, MAX_RINGS, slotK, RK);
      for (let q = 0; q < K; q++) {
        const R = radii[slotK[q]];
        for (let s = 0; s < SEG; s++) {
          const o = ((q * SEG + s) * 2) * 3;
          const a0 = cosT[s] * R, b0 = sinT[s] * R, a1 = cosT[s + 1] * R, b1 = sinT[s + 1] * R;
          pos[o] = u[0] * a0 + v[0] * b0; pos[o + 1] = u[1] * a0 + v[1] * b0; pos[o + 2] = u[2] * a0 + v[2] * b0;
          pos[o + 3] = u[0] * a1 + v[0] * b1; pos[o + 4] = u[1] * a1 + v[1] * b1; pos[o + 5] = u[2] * a1 + v[2] * b1;
        }
      }
      geo.attributes.position.needsUpdate = true;
      geo.setDrawRange(0, K * SEG * 2);
      glowOf.fill(-1);
      b.data = data;
      b.rings = K;
    }

    // Each ring's glow: lit once the counter has passed its rank, its flash
    // from the clock.
    const col = geo.attributes.color.array;
    let dirty = false;
    for (let q = 0; q < b.rings; q++) {
      const k = slotK[q];
      const g = data.ringRanks[k] <= cine.ringRank + 1e-6 ? ringGlow(cine.t, data.ringTimes[k]) : 0;
      if (glowOf[q] === g) continue;
      glowOf[q] = g;
      const cr = C_REST.r * A_REST + (C_FLASH.r * A_FLASH - C_REST.r * A_REST) * g;
      const cg = C_REST.g * A_REST + (C_FLASH.g * A_FLASH - C_REST.g * A_REST) * g;
      const cb = C_REST.b * A_REST + (C_FLASH.b * A_FLASH - C_REST.b * A_REST) * g;
      const o0 = q * SEG * 2 * 3, o1 = o0 + SEG * 2 * 3;
      for (let o = o0; o < o1; o += 3) { col[o] = cr; col[o + 1] = cg; col[o + 2] = cb; }
      dirty = true;
    }
    if (dirty) geo.attributes.color.needsUpdate = true;
    lines.material.opacity = cine.rings;
    lines.visible = true;
  });

  return <primitive object={lines} />;
}
