// The glint of a white spark: a round core, four thin rays, upright, that
// taper to nothing at the quad's edge, and a soft glow under them. Its
// strength is the spark (node frame row 3, y) times the spheres' haze: a far
// spark is fainter, never tinted. The colour is one linear grey under 0.85 in
// every channel, so the blend never writes a bloom-reaching value into the
// scene buffer.
uniform float uLit;     // linear grey (sparkMark.js SPARK_LIT)
uniform float uAlpha;   // strongest alpha (sparkMark.js SPARK_ALPHA)

varying vec2 vLocal;
varying float vSpark;
varying float vHaze;

// How tight the core, the rays and the glow are, in the quad's own -1..1 units.
const float CORE = 11.0;
const float RAY_THIN = 13.0;
const float RAY_GAIN = 0.9;
const float GLOW = 2.6;
const float GLOW_GAIN = 0.3;

void main() {
  vec2 p = abs(vLocal);
  float r2 = dot(vLocal, vLocal);
  float core = exp(-r2 * CORE);
  // Each ray is thin across and tapers along its length to the quad's edge.
  vec2 taper = max(vec2(0.0), 1.0 - p);
  float rays = exp(-p.y * RAY_THIN) * taper.x * taper.x + exp(-p.x * RAY_THIN) * taper.y * taper.y;
  float glow = GLOW_GAIN * exp(-r2 * GLOW) * (1.0 - smoothstep(0.55, 1.0, sqrt(r2)));
  float shape = clamp(core + RAY_GAIN * rays + glow, 0.0, 1.0);
  float alpha = shape * vSpark * uAlpha * mix(1.0, 0.6, vHaze);
  if (alpha < 0.01) discard;
  vec4 diffuseColor = vec4(vec3(uLit), alpha);
  vec3 outgoingLight = diffuseColor.rgb;
  #include <opaque_fragment>
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
