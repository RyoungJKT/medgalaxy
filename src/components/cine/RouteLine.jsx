import { useMemo, useEffect, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import useStore from '../../store';
import { sceneRefs } from '../../sceneRefs';
import { ringPlane, rimDistance, routeLengths, routeDrawn, routePointAt, CINE_COLOR, CINE_ALPHA } from '../../utils/cineMap';

// "Fly to the edge v2": the route. One thin line from the first stop (the
// centre) to the last (the rim) through the stops in order, drawn on from
// the centre by cine.route, with a small tick across it at each stop, shown
// as the line reaches that stop. The line runs through the stops' resting
// places, so it is not exactly in ringPlane; its ticks lie along the plane's
// normal, so from the look back they read as marks across the orbits.

// More than the stops of any play (four today).
const MAX_STOPS = 8;
// A little brighter than the resting rings. Additive: where it crosses a
// resting ring, the wave front and its band the sum stays under the bloom
// threshold (cineMap's CINE_COLOR and CINE_ALPHA; a ring flashes only on the
// run outward, before the route is drawn).
const C_ROUTE = new THREE.Color(CINE_COLOR.route);
const A_ROUTE = CINE_ALPHA.route;
// A tick's length as a share of the rim's distance, and how far along the
// route (same share) it takes to come in once the line reaches its stop.
const TICK = 0.022;
const TICK_IN = 0.03;
// The plane's fallback edge direction when a play has no stops.
const X_AXIS = Object.freeze([1, 0, 0]);

export default function RouteLine() {
  const catPos = useStore((s) => s.catPos);
  const rim = useMemo(() => rimDistance(catPos), [catPos]);

  const { lines, plane, pts, lens, head } = useMemo(() => {
    const geo = new THREE.BufferGeometry();
    // Segments 0..MAX_STOPS-2: the legs; then one tick per stop.
    const nSeg = (MAX_STOPS - 1) + MAX_STOPS;
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(nSeg * 2 * 3), 3));
    geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(nSeg * 2 * 3), 3));
    geo.setDrawRange(0, 0);
    const mat = new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 1,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: true,
      fog: false,
      toneMapped: false,
    });
    const obj = new THREE.LineSegments(geo, mat);
    obj.frustumCulled = false;
    obj.visible = false;
    obj.renderOrder = 3;
    return {
      lines: obj,
      plane: { u: [0, 0, 0], v: [0, 0, 0], n: [0, 0, 0] },
      pts: new Float32Array(MAX_STOPS * 3),
      lens: new Float64Array(MAX_STOPS),
      head: [0, 0, 0],
    };
  }, []);
  useEffect(() => () => { lines.geometry.dispose(); lines.material.dispose(); }, [lines]);

  const built = useRef({ data: null, m: 0, total: 0, drawn: -1 });

  useFrame(() => {
    const cine = sceneRefs.cine;
    const data = sceneRefs.cineData;
    if (!cine || !cine.on || !data || !(cine.route > 0.0005)) {
      if (lines.visible) lines.visible = false;
      built.current.drawn = -1;
      return;
    }
    const geo = lines.geometry;
    const pos = geo.attributes.position.array;
    const col = geo.attributes.color.array;
    const b = built.current;
    if (b.data !== data) {
      // A new play: the corners, their lengths and the ticks, once, in place.
      const stops = data.stops;
      const m = Math.min(MAX_STOPS, stops.length);
      for (let k = 0; k < m; k++) {
        const p = catPos[stops[k].i];
        pts[k * 3] = p[0]; pts[k * 3 + 1] = p[1]; pts[k * 3 + 2] = p[2];
      }
      ringPlane(m ? catPos[stops[m - 1].i] : X_AXIS, plane);
      routeLengths(pts, m, lens);
      const half = rim * TICK * 0.5;
      const { n } = plane;
      for (let k = 0; k < m; k++) {
        const o = ((MAX_STOPS - 1 + k) * 2) * 3;
        for (let a = 0; a < 3; a++) {
          pos[o + a] = pts[k * 3 + a] - n[a] * half;
          pos[o + 3 + a] = pts[k * 3 + a] + n[a] * half;
        }
      }
      b.data = data; b.m = m; b.total = m ? lens[m - 1] : 0; b.drawn = -1;
    }
    const m = b.m;
    const drawn = routeDrawn(cine.route, b.total);
    if (drawn !== b.drawn) {
      b.drawn = drawn;
      const k0 = routePointAt(pts, lens, drawn, head, m);
      const cr = C_ROUTE.r * A_ROUTE, cg = C_ROUTE.g * A_ROUTE, cb = C_ROUTE.b * A_ROUTE;
      // The legs: whole up to the head, the head's leg up to the head, the
      // rest folded onto their start (zero length, drawn as nothing).
      for (let k = 0; k < MAX_STOPS - 1; k++) {
        const o = k * 6;
        const on = k < m - 1;
        const a0 = k * 3, a1 = (k + 1) * 3;
        for (let a = 0; a < 3; a++) {
          const start = on ? pts[a0 + a] : 0;
          let end = start;
          if (on && k < k0) end = pts[a1 + a];
          else if (on && k === k0) end = head[a];
          pos[o + a] = start; pos[o + 3 + a] = end;
        }
        const lit = on && k <= k0 ? 1 : 0;
        col[o] = cr * lit; col[o + 1] = cg * lit; col[o + 2] = cb * lit;
        col[o + 3] = cr * lit; col[o + 4] = cg * lit; col[o + 5] = cb * lit;
      }
      // The ticks: each comes in as the line reaches its stop.
      const tickIn = rim * TICK_IN;
      for (let k = 0; k < MAX_STOPS; k++) {
        const o = ((MAX_STOPS - 1 + k) * 2) * 3;
        let g = 0;
        if (k < m) { const x = (drawn - lens[k]) / tickIn + 1e-9; g = x < 0 ? 0 : x > 1 ? 1 : x; }
        col[o] = cr * g; col[o + 1] = cg * g; col[o + 2] = cb * g;
        col[o + 3] = cr * g; col[o + 4] = cg * g; col[o + 5] = cb * g;
      }
      geo.attributes.position.needsUpdate = true;
      geo.attributes.color.needsUpdate = true;
      geo.setDrawRange(0, ((MAX_STOPS - 1) + MAX_STOPS) * 2);
    }
    lines.visible = true;
  });

  return <primitive object={lines} />;
}
