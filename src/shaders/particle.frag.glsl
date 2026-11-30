// The counted particles' fragment: a small soft disc, normal blending. It
// writes depth for the pixels inside its disc (the rest are discarded), so the
// depth of field behind a selected disease blurs a mote by its own depth, not
// as background.
uniform vec3 uFogColor;   // the stage colour this frame (fx.ground)
uniform float uProbe;     // 1: a hard opaque white disc (harness size probe)

varying vec3 vColor;
varying float vAlpha;
varying float vFog;

void main() {
  vec2 d = gl_PointCoord - vec2(0.5);
  float d2 = dot(d, d);
  if (d2 > 0.25 || vAlpha <= 0.002) discard;
  // A bright core falling off to the rim, so a point reads as a grain of
  // light rather than a coin.
  float a = vAlpha * mix(1.0, 0.35, d2 * 4.0);
  vec3 col = mix(vColor, uFogColor, vFog);
  vec4 diffuseColor = uProbe > 0.5 ? vec4(1.0) : vec4(min(col, vec3(0.84)), a);
  vec3 outgoingLight = diffuseColor.rgb;
  #include <opaque_fragment>
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
