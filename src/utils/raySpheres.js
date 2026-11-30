// Ray against a packed list of spheres, analytically: the hover pick for the
// disease field. The instanced mesh used to test the pointer ray against every
// triangle of every instance (153 spheres of up to 32x32 segments) on each
// pointer move; a sphere is the shape that is drawn, so it is tested as one.
//
//   origin, dir  [x, y, z]; dir must be unit length
//   centers      Float32Array, 3 floats per sphere
//   radii        Float32Array, 1 float per sphere
//   count        how many spheres to read
//
// Returns [{ index, distance }] sorted nearest first. A ray that starts inside
// a sphere reports that sphere at distance 0. A sphere of radius 0 (or less)
// is never hit.
export function raySpheres(origin, dir, centers, radii, count) {
  const ox = origin[0], oy = origin[1], oz = origin[2];
  const dx = dir[0], dy = dir[1], dz = dir[2];
  const out = [];
  for (let i = 0; i < count; i++) {
    const r = radii[i];
    if (!(r > 0)) continue;
    const cx = ox - centers[i * 3];
    const cy = oy - centers[i * 3 + 1];
    const cz = oz - centers[i * 3 + 2];
    const c = cx * cx + cy * cy + cz * cz - r * r;
    if (c < 0) { out.push({ index: i, distance: 0 }); continue; }
    const b = cx * dx + cy * dy + cz * dz;
    if (b > 0) continue; // outside and pointing away
    const disc = b * b - c;
    if (disc < 0) continue;
    const t = -b - Math.sqrt(disc);
    out.push({ index: i, distance: t > 0 ? t : 0 });
  }
  out.sort((a, b) => a.distance - b.distance);
  return out;
}
