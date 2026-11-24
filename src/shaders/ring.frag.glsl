// The line of a papers ring: uLineW device px wide, antialiased from the
// screen-space rate of change of the distance to the centre; dashed rings
// carry vDashN dashes at a 50 percent duty, blended between the two whole
// counts either side so a zoom never makes a dash pop. Opacity is the ring's
// visibility times presence times dim times the line's own alpha, then the
// spheres' haze: toward the stage colour and toward transparency. Fragments
// outside the line, and faint ones, are discarded, so depth is written only
// where it draws.
uniform vec3 uColor;
uniform vec3 uGround;
uniform float uLineW;
uniform float uAlphaSolid;
uniform float uAlphaDashed;
uniform float uHaloW;       // dark edge each side of the line, device px
uniform float uHaloA;
uniform float uLineMin;    // faintest line drawn (lookState RING_LINE_MIN)

varying vec2 vLocal;
varying float vRingR;
varying float vDashed;
varying float vDashN;
varying float vAlpha;
varying float vHaze;
varying float vSpark;   // the story's spark on this disease, 0..1 (node frame row 3)
varying float vLineW;   // the line width this ring draws: uLineW, plus 1 CSS px at a full spark
varying float vSweep;   // how far round this ring is drawn: 1, or a story reveal's sweep on its one ring

// A sparking ring brightens toward this linear grey, and its line alpha
// toward SPARK_ALPHA: under 0.85 in every channel.
const float SPARK_LIT = 0.84;
const float SPARK_ALPHA = 0.9;

float dashes(float n, float t, float pw) {
  float e = abs(fract(t * n + 0.5) - 0.5);
  return clamp((0.25 - e) / (pw * n) + 0.5, 0.0, 1.0);
}

void main() {
  float d = length(vLocal);
  float fw = max(fwidth(d), 1e-6);
  float distPx = abs(d - vRingR) / fw;
  float cov = clamp(0.5 * vLineW - distPx + 0.5, 0.0, 1.0);
  // A faint edge in the stage colour either side, so the line still reads on
  // a bright sphere face; on the dark stage it is invisible.
  float halo = clamp(0.5 * vLineW + uHaloW - distPx + 0.5, 0.0, 1.0);
  float lineA = uAlphaSolid;
  if (vDashed > 0.5) {
    // t: turns around the ring; pw: turns per pixel along it.
    float t = atan(vLocal.y, vLocal.x) * 0.15915494;
    float pw = fw / (6.2831853 * max(d, 1e-6));
    float n0 = floor(vDashN);
    float k = smoothstep(0.25, 0.75, vDashN - n0);
    float dash = mix(dashes(n0, t, pw), dashes(n0 + 1.0, t, pw), k);
    cov *= dash;
    halo *= dash;
    lineA = uAlphaDashed;
  }
  lineA = mix(lineA, SPARK_ALPHA, vSpark);
  // A story reveal drawing its ring round from the left, both ways at once,
  // to meet on the right: `turn` is 0 at the left and 1 at the right.
  if (vSweep < 0.999) {
    float turn = abs(atan(vLocal.y, -vLocal.x)) * 0.31830989;
    float drawn = 1.0 - smoothstep(vSweep * 1.08 - 0.08, vSweep * 1.08, turn);
    cov *= drawn;
    halo *= drawn;
  }
  float fade = vAlpha * mix(1.0, 0.55, vHaze);
  float aLine = cov * lineA * fade;
  float aHalo = halo * uHaloA * fade * (1.0 - aLine);
  float alpha = aLine + aHalo;
  // Depth is written wherever a fragment survives, and anything drawn later
  // (the particles) is hidden behind it, so a line too faint to see is not
  // drawn at all: a disease dimmed to 5 percent (its category switched off)
  // keeps no ring rather than an invisible one that cuts its particles.
  if (lineA * fade < uLineMin || alpha < 0.01) discard;
  vec3 lineC = mix(mix(uColor, vec3(SPARK_LIT), vSpark), uGround, vHaze);
  vec4 diffuseColor = vec4((lineC * aLine + uGround * aHalo) / alpha, alpha);
  vec3 outgoingLight = diffuseColor.rgb;
  #include <opaque_fragment>
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
