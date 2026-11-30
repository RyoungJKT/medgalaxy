// Depth haze that follows the camera. The range is placed around the field
// rather than fixed in world units, so the near side stays clear and the far
// side reads as far at every zoom: with d the camera's distance to the
// galaxy's centre and R the field radius, the haze starts HAZE_NEAR * R in
// front of the centre and is full HAZE_FAR * R behind it. The far side is
// meant to read clearly dimmer, not gone: at the settled desktop home
// (2026-11-23, d about 2.1 R) the haze is about 0.21 at the centre, the
// nearest third of the spheres averages 0.001 and the farthest third about
// 0.53 (measured in tools/verify-look-light.mjs), and the very back edge
// reaches about 0.96. Before the light (0.7 and 1.7) the thirds were 0.02 and
// 0.55 at the measured camera distance.
const HAZE_NEAR = 0.5;
const HAZE_FAR = 1.2;
// From inside the field the near end stops at this fraction of R, so the
// range stays positive and ordered.
const NEAR_FLOOR = 0.1;

export function hazeRange(camToCentre, fieldRadius, out) {
  const R = fieldRadius > 0 ? fieldRadius : 1;
  const near = camToCentre - HAZE_NEAR * R;
  out[0] = near > NEAR_FLOOR * R ? near : NEAR_FLOOR * R;
  out[1] = camToCentre + HAZE_FAR * R;
  return out;
}

// The shaders' smoothstep(near, far, depth).
export function hazeAt(depth, near, far) {
  const t = (depth - near) / (far - near);
  const c = t < 0 ? 0 : t > 1 ? 1 : t;
  return c * c * (3 - 2 * c);
}

// The largest distance of a centre from the origin. Takes [[x, y, z], ...] or
// a flat x, y, z array.
export function fieldRadiusOf(positions) {
  let m2 = 0;
  if (!positions || !positions.length) return 0;
  if (typeof positions[0] === 'number') {
    for (let i = 0; i + 2 < positions.length; i += 3) {
      const x = positions[i], y = positions[i + 1], z = positions[i + 2];
      const q = x * x + y * y + z * z;
      if (q > m2) m2 = q;
    }
  } else {
    for (let i = 0; i < positions.length; i++) {
      const p = positions[i];
      const q = p[0] * p[0] + p[1] * p[1] + p[2] * p[2];
      if (q > m2) m2 = q;
    }
  }
  return Math.sqrt(m2);
}
