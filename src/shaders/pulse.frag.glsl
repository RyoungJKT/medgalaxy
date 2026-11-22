uniform float time;
uniform vec3 fogColor;
uniform float fogNear;
uniform float fogFar;
uniform float igniteAmount;   // overture beat 2 stage two: 0 = cold, 1 = full burn
uniform float desatAmount;    // overture beat 2 stage one: 0 = category color, 1 = graphite
uniform float emberAmount;    // beat 3 onward: standing scar on the overlooked decile
uniform float igniteContrast; // exponent on each node's own ignite weight (1 = raw weights)

varying vec3 vNormal, vWorldPos, vColor, vViewPos, vWorldNormal;
varying float vPhase, vFogDepth, vCatId, vIgnite, vEmber, vFlight, vDim;

// ── Tuning constants (matched to plasma shader) ──
const vec3  KEY_DIR    = normalize(vec3(0.6, 0.8, 0.5));
const float KEY_INT    = 1.0;
const float FILL_INT   = 0.18;
const float AMB_INT    = 0.12;
const float SPEC_POW   = 32.0;
const float SPEC_INT   = 0.25;
const float FRESNEL_POW = 3.5;
const float FRESNEL_INT = 0.3;
const float PULSE_MIX   = 0.2;
const float SSS_INT     = 0.12;
// The dimmed 21 and the output cap (matched to plasma shader).
const float DIM_TOWARD = 0.65;
const float DIM_ALPHA  = 0.35;
const float OUT_CAP    = 16.0;

// normalize() that never divides by zero.
vec3 safeNormalize(vec3 v, vec3 fallback){ float l = length(v); return l > 1e-6 ? v / l : fallback; }

void main(){
  // Guarded inputs (see plasma.frag): multisampled edge samples arrive with
  // extrapolated varyings, so every vector is renormalized and NdotV held to
  // 0..1 before any pow() sees it.
  vec3 V = safeNormalize(-vViewPos, vec3(0.0, 0.0, 1.0));
  vec3 N = safeNormalize(vWorldNormal, V);
  vec3 Nv = safeNormalize(vNormal, V);
  float NdotV = clamp(dot(Nv, V), 0.0, 1.0);

  // ── 1. Directional lighting ──
  float wrap = clamp(dot(N, KEY_DIR) * 0.5 + 0.5, 0.0, 1.0);
  float NdotL = max(dot(N, KEY_DIR), 0.0);
  float key = pow(wrap, 1.3) * KEY_INT;
  float fill = clamp(dot(N, -KEY_DIR) * 0.5 + 0.5, 0.0, 1.0) * FILL_INT;
  float diffuse = key + fill + AMB_INT;

  // ── 2. Specular ──
  vec3 H = safeNormalize(KEY_DIR + V, Nv);
  float NdotH = max(dot(Nv, H), 0.0);
  float spec = pow(NdotH, SPEC_POW) * SPEC_INT * NdotL;
  vec3 specCol = mix(vColor, vec3(1.0), 0.3) * spec;

  // ── 3. Fresnel rim ──
  float fresnel = pow(max(1.0 - NdotV, 0.0), FRESNEL_POW) * FRESNEL_INT;

  // ── 4. Subsurface scattering ──
  float sss = pow(max(dot(V, -KEY_DIR), 0.0), 2.0) * SSS_INT * (1.0 - NdotV);

  // ── 5. Pulse rings (secondary surface effect) ──
  float lat = asin(clamp(N.y, -1.0, 1.0));
  float ring = lat * 3.0 - time * 2.5 - vPhase;
  float pulse = 0.5 + 0.5 * sin(ring);
  pulse = pow(clamp(pulse, 0.0, 1.0), 3.0);
  float breath = 0.5 + 0.5 * sin(time * 1.2 + vPhase);

  // Pulse modulates diffuse subtly
  vec3 baseCol = vColor * diffuse;
  vec3 col = mix(baseCol, baseCol * (0.8 + pulse * 0.5 * breath), PULSE_MIX);

  // Add specular, rim, SSS
  col += specCol;
  col += vColor * fresnel;
  col += vColor * sss;

  // ── 6. Atmospheric fog ──
  float fogFactor = smoothstep(fogNear, fogFar, vFogDepth);
  col = mix(col, fogColor, fogFactor);

  float alpha = mix(0.82, 0.97, NdotV);
  alpha = mix(alpha, 0.1, fogFactor * 0.5);

  col = min(col, vColor * 1.15);

  // The dimmed 21 (matched to plasma.frag).
  float dim = clamp(vDim, 0.0, 1.0);
  col = mix(col, fogColor, DIM_TOWARD * dim);
  alpha *= 1.0 - DIM_ALPHA * dim;

  // ── 7. Overture grade: suppression → ignite → ember (identical to plasma.frag) ──
  // Everything below the clamp on purpose: only the ignite ramp is allowed to
  // exceed the bloom threshold (1.0), so glow always means divergence.

  // Palette suppression (overture beat 2 stage one): drain to graphite
  float lum = dot(col, vec3(0.299, 0.587, 0.114));
  col = mix(col, vec3(lum) * vec3(0.72, 0.78, 0.92), desatAmount * 0.85);

  // Black-body ignite: dark rim to white-hot core, HDR (exceeds bloom threshold)
  // igniteContrast pulls the field away from the hero without touching it: the
  // hero's weight is exactly 1.0 (pow(1, k) == 1), every other node's is below
  // it, so raising the exponent damps the competitors only (review gate F4,
  // beat-2 ignition ambiguity). Outside the film igniteAmount is 0 and this
  // whole block is skipped, so the curve is a film-only statement.
  float ig = pow(clamp(vIgnite, 0.0, 1.0), max(igniteContrast, 1e-3)) * igniteAmount;
  if (ig > 0.001) {
    float core = pow(NdotV, 2.2);                       // radial: rim 0, core 1
    // Temperature is radial position TIMES divergence weight (see plasma.frag).
    float temp = core * ig;
    vec3 ramp = mix(vec3(0.17, 0.03, 0.02),             // smolder #2b0806
                mix(vec3(0.79, 0.08, 0.03),             // ignition #c92a0d
                    vec3(1.0, 0.95, 0.88), temp * temp * temp), // white-hot core #fff3e0
                temp);
    col = mix(col, ramp * (1.0 + 5.0 * temp * ig), ig);

    // Hero exclusivity through the hero hold, identical to plasma.frag: only
    // the exact 1.0-weight hero may cross the composer's bloom threshold while
    // igniteContrast is up (review gate round 2, P3 #11). A scale, not a clip,
    // so the damped node keeps its hue on its way under the line.
    float notHero = 1.0 - step(0.999, vIgnite);
    float heroOnly = clamp((igniteContrast - 1.0) * 0.5, 0.0, 1.0);
    float outLum = dot(col, vec3(0.2126, 0.7152, 0.0722));
    float underBloom = outLum > 0.95 ? 0.95 / outLum : 1.0;
    col *= mix(1.0, underBloom, notHero * heroOnly);
  }

  // Persistent ember rim on the overlooked decile (post-release standing scar)
  float rim = pow(max(1.0 - NdotV, 0.0), 3.0);
  col += vec3(1.0, 0.23, 0.08) * rim * vEmber * emberAmount
         * (0.30 + 0.05 * sin(time * 3.14159 + vPhase));

  // ── Beat 0 fly-in brightness (ADDENDUM 1 section 3) ──
  // 0.35 at launch to 1.00 at landing, plus the 180 ms 1.30x landing pip. It
  // is the last thing applied and it is exactly 1.0 for every node outside
  // beat 0, so nothing else in the piece can see this channel. The pip is
  // allowed above 1.0 on purpose: it is the one frame a node's arrival is
  // announced, and at 1.30x on a monochrome field it stays well under the
  // composer's bloom threshold, which remains reserved for the ignite ramp.
  col *= vFlight;

  // Last line of defence (matched to plasma.frag).
  if (any(isnan(col)) || any(isinf(col))) col = vec3(0.0);
  col = clamp(col, 0.0, OUT_CAP);
  alpha = clamp(alpha, 0.0, 1.0);
  gl_FragColor = vec4(col, alpha);
}
