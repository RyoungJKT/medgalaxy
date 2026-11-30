// The white spark of one disease: one new research paper (the self-playing
// story, node frame row 3, y). A camera-facing quad on the upper right of the
// sphere's outline (at the disease's own place when it has no sphere), with
// the glint drawn in spark.frag.glsl. Everything that changes per frame comes
// from the node frame (src/utils/nodeFrame.js):
//   row 0: x, y, z, r      centre and the radius the sphere is drawn with
//   row 1: deaths, ring, show, dim
//   row 3: flash, spark, lit
// Its size follows the sphere on screen between uMinPx and uMaxPx (CSS px,
// half the quad's side; src/utils/sparkMark.js). Every fragment takes the
// depth of the sphere's nearest point, as the rings do: the glint lies on its
// own sphere, in front of it and behind anything nearer.
uniform sampler2D uNodes;
uniform float uBufferH;     // drawing buffer height, device px
uniform float uPixelRatio;  // device px per CSS px, applied this frame
uniform float uMinPx;       // smallest half side, CSS px
uniform float uMaxPx;       // largest half side, CSS px
uniform float uShare;       // half side against the sphere's radius on screen
uniform float uGrow;        // the glint opens from this share short of its size
uniform float uRim;         // where on the outline, as a share of the radius on each axis
uniform float uHazeNear;
uniform float uHazeFar;
uniform float uHazeOn;

attribute float aNode;

varying vec2 vLocal;   // -1..1 across the quad
varying float vSpark;
varying float vHaze;

void main() {
  int i = int(aNode + 0.5);
  vec4 c = texelFetch(uNodes, ivec2(i, 0), 0);
  vec4 s = texelFetch(uNodes, ivec2(i, 1), 0);
  // Times presence and dim, as the ring and the dots are: a disease dimmed by
  // a filter or a search keeps a spark as faint as itself.
  float spark = clamp(texelFetch(uNodes, ivec2(i, 3), 0).y, 0.0, 1.0) * clamp(s.z, 0.0, 1.0) * clamp(s.w, 0.0, 1.0);
  vSpark = spark;
  vLocal = position.xy;
  vHaze = 0.0;
  if (spark < 0.004) {
    // Nothing to draw: a degenerate quad outside the clip volume.
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
  vec4 mv = modelViewMatrix * vec4(c.xyz, 1.0);
  float depth = max(-mv.z, 1e-3);
  // World units per device pixel at the centre's depth.
  float pxW = 2.0 * depth / (projectionMatrix[1][1] * uBufferH);
  float ballCss = c.w / pxW / uPixelRatio;
  float halfCss = clamp(ballCss * uShare, uMinPx, uMaxPx) * (1.0 - uGrow + uGrow * spark);
  float halfW = halfCss * uPixelRatio * pxW;
  vec2 centre = mv.xy + vec2(uRim, uRim) * c.w;
  vec4 clip = projectionMatrix * vec4(centre + position.xy * halfW, mv.z, 1.0);
  // Depth: the sphere's nearest point along the view axis (see ring.vert.glsl).
  vec3 near = vec3(mv.xy, min(mv.z + c.w, -1e-3));
  vec4 nc = projectionMatrix * vec4(near, 1.0);
  float zn = clamp(nc.z / nc.w, -1.0, 1.0);
  gl_Position = vec4(clip.xy, zn * clip.w, clip.w);

  vHaze = uHazeOn > 0.5 ? smoothstep(uHazeNear, uHazeFar, -near.z) : 0.0;
}
