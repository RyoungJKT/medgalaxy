uniform float time;
uniform vec3 fogColor;
uniform float fogNear;
uniform float fogFar;
uniform float igniteAmount;   // overture beat 2 stage two: 0 = cold, 1 = full burn
uniform float desatAmount;    // overture beat 2 stage one: 0 = category color, 1 = graphite
uniform float emberAmount;    // beat 3 onward: standing scar on the overlooked decile
uniform float heroPulse;      // the hold's soft pulse, 0..1 (sceneRefs.fx.pulse): brightens the ignited hero only
uniform float litGain;        // the story's ignition gain (sceneRefs.story.litGain while it is on, else 1)

varying vec3 vNormal, vWorldPos, vColor, vViewPos, vWorldNormal;
varying float vPhase, vFogDepth, vCatId, vIgnite, vEmber, vFlight, vDim, vFlash, vLit, vSizeNdc;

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
// The story's flash (one death): ember red at 0.84 of full, under 0.85 in every channel.
const vec3 FLASH_RED = vec3(1.0, 0.23, 0.08) * 0.84;
// The hottest part of a flashing sphere (toward the centre and the lit side):
// a little more orange than FLASH_RED, still 0.84 at most in every channel.
const vec3 FLASH_CORE = vec3(1.0, 0.45, 0.14) * 0.84;
// The story's ignition gain (uniform litGain, 1 = the film's resting look) is
// given in full to a lit sphere drawn up to LIT_FULL of the half screen height
// in radius, and falls to LIT_KEEP of it by LIT_FADE, so a large lit sphere
// glows without turning into a white disc. In NDC (the half height is 1): on a
// 900 px tall view 0.03 is 13.5 px and 0.12 is 54 px.
const float LIT_FULL = 0.03;
const float LIT_FADE = 0.12;
const float LIT_KEEP = 0.25;
// The ignited hero rests at an effective ignition of IG_REST (coral body, the
// surface still showing, a bright core) and each pulse lifts it part of the way
// toward the full burn: igEff = ig * (IG_REST + (IG_PEAK - IG_REST) * pulse). 0.74 is
// the burn of the film's 12.0 s frame before the hold existed; measured on the
// close-up (2026-11-23): at rest 3 percent of the disc clipped, surface
// contrast 1.05 (the old 12.0 frame: 1.07), glow 4 of 255 at 1.5 radii.
const float IG_REST = 0.74;
// How far a pulse lifts it: part of the way toward the full burn, so the
// peak is a clear lift of the resting look, not a flash to a white disc.
// Measured at a pulse peak on the close-up (2026-11-23), with PULSE_GAIN 0.6
// and PULSE_CAP 0.85: 14 percent of the disc clipped, the disc's mean 1.21
// times its resting mean, glow at 1.5 radii 15 of 255 over the unlit ground
// (0.78 gave 12 percent and 13; 0.80 gave 15 percent and 16).
const float IG_PEAK = 0.79;
// Emissive gain of the white-hot core over the black-body ramp.
const float CORE_GAIN = 5.0;
// Brightness gain of a pulse on top of the lift, on the body only (see
// PULSE_CAP): the factor is 1 + PULSE_GAIN * pulse * ig, 1.0 to 1.6.
const float PULSE_GAIN = 0.6;
// The pulse brightening stops at PULSE_CAP per channel, under the bloom's
// soft knee (threshold 1.0, smoothing 0.05), so the lifted body does not glow.
const float PULSE_CAP = 0.85;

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
  // Only the hero ignites (stage 3, the film): the node whose weight is at
  // least 0.999, the same rule HighlightSystem uses on phones. Every other
  // node's ignition term is exactly 0, so its colour at any igniteAmount is
  // its colour at 0, and the bloom can only ever find the hero. The ember rim
  // below is a separate channel and is untouched. Outside the film
  // igniteAmount is 0 and this whole block is skipped.
  float heroMask = step(0.999, vIgnite);
  // The self-playing story ignites any sphere through vLit (sceneRefs.story
  // .lit, 0 outside it): the same burn at the resting level, never the pulse,
  // which belongs to the film's hero alone (pulseK carries heroMask).
  float ig = max(heroMask * clamp(igniteAmount, 0.0, 1.0), clamp(vLit, 0.0, 1.0));
  if (ig > 0.001) {
    // Resting ignition below full, lifted part way (IG_PEAK) by each pulse. The first
    // rise (igniteAmount 0 to 1, pulse 0) climbs straight to IG_REST and stops
    // there: it never passes the resting look.
    float pulseK = heroMask * clamp(heroPulse, 0.0, 1.0);
    float igEff = ig * (IG_REST + (IG_PEAK - IG_REST) * pulseK);
    float core = pow(NdotV, 2.2);                       // radial: rim 0, core 1
    // Temperature is radial position times the hero's ignition (see plasma.frag).
    float temp = core * igEff;
    vec3 ramp = mix(vec3(0.17, 0.03, 0.02),             // smolder #2b0806
                mix(vec3(0.79, 0.08, 0.03),             // ignition #c92a0d
                    vec3(1.0, 0.95, 0.88), temp * temp * temp), // white-hot core #fff3e0
                temp);
    col = mix(col, ramp * (1.0 + CORE_GAIN * temp * igEff), igEff);
    // The story's gain on its own ignition (litGain, 1 outside the story): only
    // where vLit leads, never on the film's hero path, scaled down on spheres
    // drawn large (LIT_FULL to LIT_FADE) and weighted toward the core.
    float litLead = step(heroMask * clamp(igniteAmount, 0.0, 1.0) + 1e-4, clamp(vLit, 0.0, 1.0));
    float litK = 1.0 + max(litGain - 1.0, 0.0) * litLead * mix(1.0, LIT_KEEP, smoothstep(LIT_FULL, LIT_FADE, vSizeNdc));
    col *= 1.0 + (litK - 1.0) * core * core;

    // The hold's soft pulse: on top of the lift in igEff, the ignited body
    // brightens by up to PULSE_GAIN, but only up to PULSE_CAP: a channel
    // already over it is left as it is, so the pulse lifts the
    // surface the viewer sees and does not feed the glow. pulseK and ig are
    // held to 0..1, so the factor lies in 1.0..1+PULSE_GAIN; max/min keep the
    // result between col and max(col, PULSE_CAP): nothing can turn negative or
    // infinite, and OUT_CAP still bounds it. No change when ig is 0.
    col = max(col, min(col * (1.0 + PULSE_GAIN * pulseK * ig), vec3(PULSE_CAP)));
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

  // ── The story's flash: one death ──
  // Toward ember red at FLASH_RED (0.84 of full, under the bloom knee), over
  // the fog and the drain, and toward opaque, so a far, drained sphere still
  // reads it. vFlash is 0 outside the story: no change.
  float flash = clamp(vFlash, 0.0, 1.0);
  if (flash > 0.001) {
    // The sphere glowing like a hot ember, not a flat disc: hottest toward the
    // centre and the lit side, falling off toward the limb, the surface
    // texture still faintly there. heat is at most 1, so no channel passes
    // 0.84.
    float heat = clamp((0.18 + 0.82 * pow(NdotV, 1.5)) * mix(0.55, 1.0, clamp(diffuse, 0.0, 1.0)) * mix(0.80, 1.0, pulse), 0.0, 1.0);
    vec3 ember = mix(FLASH_RED, FLASH_CORE, heat * heat) * heat;
    col = mix(col, ember, flash);
    alpha = mix(alpha, 0.97, flash);
  }

  // Last line of defence (matched to plasma.frag).
  if (any(isnan(col)) || any(isinf(col))) col = vec3(0.0);
  col = clamp(col, 0.0, OUT_CAP);
  alpha = clamp(alpha, 0.0, 1.0);
  gl_FragColor = vec4(col, alpha);
}
