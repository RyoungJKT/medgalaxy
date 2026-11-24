// The papers ring of one disease: a camera-facing quad at the sphere's
// centre, with the line drawn in ring.frag.glsl. Everything that changes per
// frame comes from the node frame (src/utils/nodeFrame.js):
//   row 0: x, y, z, r      centre and the radius the sphere is drawn with
//   row 1: deaths, ring, show, dim
//   row 3: flash, spark, lit   (a spark, one new paper, swells the ring by up
//                              to SPARK_SWELL and widens its line by 1 px)
// The quad sits at the centre's depth, so the ring's outline on screen is
// the papers sphere's outline, but every fragment takes the depth of the
// sphere's nearest point: the line lies on its own sphere's face, in front of
// it and behind anything nearer.
uniform sampler2D uNodes;
uniform float uBufferH;     // drawing buffer height, device px
uniform float uPixelRatio;  // device px per CSS px, applied this frame
uniform float uLineW;       // line width, device px
uniform float uDashPx;      // one dash plus one gap along the ring, CSS px
uniform float uHazeNear;
uniform float uHazeFar;
uniform float uHazeOn;
uniform float uRevealNode;  // the disease a story reveal is bringing in (sceneRefs.reveal), or -1
uniform float uRevealRing;  // its ring's size, times this
uniform float uRevealSweep; // 0..1, how far round its ring is drawn

attribute float aNode;
attribute float aRingR;
attribute float aDashed;

varying vec2 vLocal;
varying float vRingR;
varying float vDashed;
varying float vDashN;
varying float vAlpha;
varying float vHaze;
varying float vSpark;
varying float vLineW;
varying float vSweep;       // 1 on every ring but the revealed one

const float SPARK_SWELL = 0.6;

void main() {
  int i = int(aNode + 0.5);
  vec4 c = texelFetch(uNodes, ivec2(i, 0), 0);
  vec4 s = texelFetch(uNodes, ivec2(i, 1), 0);
  float spark = clamp(texelFetch(uNodes, ivec2(i, 3), 0).y, 0.0, 1.0);
  vSpark = spark;
  vLineW = uLineW + spark * uPixelRatio;
  float revealed = step(abs(aNode - uRevealNode), 0.5);
  float ringR = aRingR * (1.0 + SPARK_SWELL * spark) * mix(1.0, uRevealRing, revealed);
  vSweep = mix(1.0, uRevealSweep, revealed);
  float a = s.y * s.z * s.w;
  vAlpha = a;
  if (a < 0.002) {
    // Nothing to draw: a degenerate quad outside the clip volume.
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
  vec4 mv = modelViewMatrix * vec4(c.xyz, 1.0);
  float depth = max(-mv.z, 1e-3);
  // World units per device pixel at the centre's depth.
  float pxW = 2.0 * depth / (projectionMatrix[1][1] * uBufferH);
  vec2 off = position.xy * (ringR + (vLineW + 3.0) * pxW);
  vLocal = off;
  vRingR = ringR;
  vDashed = aDashed;
  // Dashes keep their length on screen: as many as fit one period each.
  float ringCss = ringR / pxW / uPixelRatio;
  vDashN = clamp(6.2831853 * ringCss / uDashPx, 8.0, 48.0);

  vec4 clip = projectionMatrix * vec4(mv.xy + off, mv.z, 1.0);
  // Depth: the sphere's nearest point in depth, the centre moved toward the
  // camera by the drawn radius along the view axis (kept in front of the
  // camera). Along the view axis, not along the ray to the centre: the depth
  // buffer holds planar depth, and for a sphere off the axis of view part of
  // its face is nearer in planar depth than the point on the ray, which then
  // hid the line over that part of a large, near sphere. The line is drawn
  // after the spheres, so it lies on its own sphere's face, in front of it,
  // and behind anything nearer.
  vec3 near = vec3(mv.xy, min(mv.z + c.w, -1e-3));
  vec4 nc = projectionMatrix * vec4(near, 1.0);
  float zn = clamp(nc.z / nc.w, -1.0, 1.0);
  gl_Position = vec4(clip.xy, zn * clip.w, clip.w);

  // The spheres' haze, at the depth the line lies at (the face it is on).
  vHaze = uHazeOn > 0.5 ? smoothstep(uHazeNear, uHazeFar, -near.z) : 0.0;
}
