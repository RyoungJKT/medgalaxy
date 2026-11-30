uniform float time;
// ADDENDUM 1 section 4 item 5, the film's edge shimmer. `uFilmAlpha` is the
// global opacity breathe (0.06 to 0.13 at 0.2 Hz) every tier gets, already
// scaled by how much of the film is live and exactly 0 outside beats 0 and 1.
// `uWave` is 1 on HIGH and MEDIUM, where the per-vertex phase runs on top of
// it, and 0 on LOW, which gets the breathe alone.
uniform float uFilmAlpha;
// The optional standing net at rest (?links=1): a floor under the hover alpha,
// 0 unless the flag is on, the film is over and the Time Machine is closed.
uniform float uRestAlpha;
uniform float uWave;
uniform float uWaveSpeed;
uniform float uWaveLength;

// This copy's share of the links, 0..1. Two copies of the mesh are drawn
// (EdgeNetwork.jsx): the one in the scene, which the depth of field blurs
// with everything out of focus, and, while a disease is selected, a sharp one
// drawn over the finished frame. Their shares always add to 1.
uniform float uMix;
#ifdef SHARP
// The sharp copy is drawn straight to the screen, after the effects: the
// scene's depth (to stay behind the spheres in front of a link), the frame's
// size in pixels, and the vignette's offset and darkness (the effects darken
// the frame's edges; this copy takes the same share).
uniform sampler2D uDepth;
uniform vec2 uRes;
uniform vec2 uVig;

// Linear light to the screen's encoding (sRGB), as the effects' last pass does.
vec3 toScreen(vec3 c){
  c = max(c, vec3(0.0));
  return mix(c * 12.92, 1.055 * pow(c, vec3(0.41666)) - 0.055, step(vec3(0.0031308), c));
}
#endif

varying float vT;
varying float vVis;
varying float vPhase;
varying float vRad;
varying vec3  vColor;

void main(){
  // Taper alpha: fade at endpoints for soft falloff
  float taper = sin(vT * 3.14159);
  float soft = mix(0.3, 1.0, taper);

  // The film's faint standing net, with the luminance wave travelling outward
  // from the galactic centre. Additive to nothing: it is a floor under the
  // hover neighborhood's own alpha, never a lift on it, so the existing
  // 0.1-to-0.35 rise is untouched wherever it is live.
  float wave = 0.5 + 0.5 * sin(time * uWaveSpeed - vRad / uWaveLength + vPhase * 6.2831);
  float film = uFilmAlpha * soft * mix(1.0, mix(0.45, 1.0, wave), uWave);
  float rest = uRestAlpha * soft;

  // Hidden when inactive, visible when active
  float baseAlpha = vVis < 0.01 ? 0.0 : mix(0.1, 0.35, vVis) * soft;
  if (baseAlpha + film + rest < 0.002) discard;

  // Traveling pulse — only on active edges
  float pulseT = fract(time * 0.25 + vPhase);
  // Wrap-aware distance for smooth looping
  float dist = min(abs(vT - pulseT), min(abs(vT - pulseT + 1.0), abs(vT - pulseT - 1.0)));
  float pulse = exp(-dist * dist * 80.0);

  // Second counter-pulse for visual richness
  float pulseT2 = fract(time * 0.18 + vPhase + 0.5);
  float dist2 = min(abs(vT - pulseT2), min(abs(vT - pulseT2 + 1.0), abs(vT - pulseT2 - 1.0)));
  float pulse2 = exp(-dist2 * dist2 * 120.0) * 0.5;

  float totalPulse = (pulse + pulse2) * vVis;

  // Final color: muted base + bright pulse
  vec3 col = vColor * (0.6 + 0.4 * taper);
  col += vColor * totalPulse * 2.0;

  float alpha = max(baseAlpha, max(film, rest)) + totalPulse * 0.6;
  alpha = clamp(alpha, 0.0, 0.9) * uMix;

#ifdef SHARP
  vec2 suv = gl_FragCoord.xy / uRes;
  // Behind a sphere: not drawn (the scene's own depth test, done by hand,
  // because the screen holds no depth after the effects).
  if (gl_FragCoord.z > texture2D(uDepth, suv).r) discard;
  float vd = distance(suv, vec2(0.5));
  float vig = smoothstep(0.8, uVig.x * 0.799, vd * (uVig.y + uVig.x));
  // Premultiplied, already in the screen's encoding: over a dark background
  // this is what the scene's copy comes to after the effects' last pass.
  gl_FragColor = vec4(toScreen(col * alpha * vig), alpha);
#else
  gl_FragColor = vec4(col, alpha);
#endif
}
