uniform float time;
uniform float usePlasma;
uniform vec3 fogColor;
uniform float fogNear;
uniform float fogFar;
uniform float igniteAmount;   // overture beat 2 stage two: 0 = cold, 1 = full burn
uniform float desatAmount;    // overture beat 2 stage one: 0 = category color, 1 = graphite
uniform float emberAmount;    // beat 3 onward: standing scar on the overlooked decile
uniform float heroPulse;      // the hold's soft pulse, 0..1 (sceneRefs.fx.pulse): brightens the ignited hero only
uniform float litGain;        // the story's ignition gain (sceneRefs.story.litGain while it is on, else 1)
uniform samplerCube uCraterMap; // baked crater pattern: rgb = bump gradient, a = crater floor value (src/utils/craterMap.js)
uniform float uCrater;          // 1 when the map exists (HIGH tier), else 0: lit without craters
uniform float uAnimate;         // 1 at load level 0, else 0: the animated surface holds still
uniform float uRevealKind;      // a story reveal's light (revealStyles.js SHADE): 0 none, 1 from the centre, 2 sunrise, 3 even
uniform float uRevealP;         // 0..1, how much of the revealed sphere is lit
uniform float uRevealDark;      // 0..1, how far its darkness is applied

varying vec3 vNormal, vWorldPos, vColor, vViewPos, vWorldNormal, vObjPos;
varying float vPhase, vFogDepth, vCatId, vIgnite, vEmber, vFlight, vDim, vFlash, vLit, vSizeNdc;
varying float vReveal;   // 1 on the sphere a story reveal is lighting, else 0
varying vec4 vCraterRot; // cos/sin of this sphere's two crater-pattern angles, from aPhase
varying vec3 vKeyDir;    // key light direction: the fixed key turned toward the galaxy's centre (plasma.vert)
varying float vKeyK;     // how far it has turned: 0 = the fixed key exactly, 1 = from the centre

// ── Tuning constants ──
const vec3  KEY_DIR    = normalize(vec3(0.6, 0.8, 0.5));
const float KEY_INT    = 1.0;
const float FILL_INT   = 0.18;
const float AMB_INT    = 0.12;
// With the light from the centre a near-side sphere shows the camera its
// unlit face, so fill and ambient rise with the turn (mix by vKeyK).
const float FILL_LIT   = 0.34;
const float AMB_LIT    = 0.16;
// The dimmed 21 (aDim): toward the stage colour, and a little transparent.
const float DIM_TOWARD = 0.65;
const float DIM_ALPHA  = 0.35;
// Highest value any channel may write: no single sample can carry thousands
// of units into the half-float buffer and the bloom. The ignite peak is the
// white-hot core times (1 + CORE_GAIN * igEff^2): about 3.7 at rest (igEff
// 0.74) and 4.1 at the top of a pulse (igEff 0.79; the pulse's brightness gain
// never raises a channel above PULSE_CAP or above where it already was); with
// the ember rim (at most 0.35, and 0 at the core) and the 1.30x fly-in pip on
// top, no sum reaches 6, inside this cap.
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
const float SPEC_POW   = 32.0;
const float SPEC_INT   = 0.25;
const float FRESNEL_POW = 3.5;
const float FRESNEL_INT = 0.3;
const float PLASMA_MIX  = 0.55;
const float SSS_INT     = 0.12;
const float CRATER_DEPTH = 0.35;                             // crater shadow depth
const float CRATER_SCALE = 5.5;                              // crater density
const float CRATER_BOWL = 0.45;                              // crater floor width: smoothstep(0, CRATER_BOWL, distance), baked into the map
const float CRATER_LOD_BIAS = 0.0;                           // crater map mip bias: 0.0 keeps the hardware's own mip choice
// A story reveal (src/utils/revealStyles.js): the unlit part of the revealed
// sphere at this fraction of its colour, the width of the soft edge between
// lit and unlit, and the brighter band that leads the light from the centre.
const float REVEAL_UNLIT = 0.10;
const float REVEAL_EDGE = 0.28;
const float REVEAL_FRONT = 0.45;

// normalize() that never divides by zero.
vec3 safeNormalize(vec3 v, vec3 fallback){ float l = length(v); return l > 1e-6 ? v / l : fallback; }

// ── Noise ──
float hash(vec3 p){ p = fract(p * vec3(443.897, 441.423, 437.195)); p += dot(p, p.yzx + 19.19); return fract((p.x + p.y) * p.z); }
float nse(vec3 p){ vec3 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(mix(hash(i),hash(i+vec3(1,0,0)),f.x),mix(hash(i+vec3(0,1,0)),hash(i+vec3(1,1,0)),f.x),f.y),mix(mix(hash(i+vec3(0,0,1)),hash(i+vec3(1,0,1)),f.x),mix(hash(i+vec3(0,1,1)),hash(i+vec3(1,1,1)),f.x),f.y),f.z); }
float fbm(vec3 p){ float v = 0.0, a = 0.5; for(int i = 0; i < 2; i++){ v += a * nse(p); p *= 2.1; a *= 0.48; } return v; }

// ── Voronoi for craters ──
// Not called at run time: src/utils/craterMap.js bakes this exact function into
// uCraterMap once at start-up, reading it from this file's text.
vec2 voronoi(vec3 p) {
  vec3 b = floor(p);
  vec3 f = fract(p);
  float d1 = 1.0, d2 = 1.0;
  for(int x = -1; x <= 1; x++)
  for(int y = -1; y <= 1; y++)
  for(int z = -1; z <= 1; z++) {
    vec3 g = vec3(float(x), float(y), float(z));
    vec3 o = vec3(hash(b + g), hash(b + g + 31.7), hash(b + g + 67.3));
    vec3 diff = g + o - f;
    float dist = dot(diff, diff);
    if(dist < d1) { d2 = d1; d1 = dist; }
    else if(dist < d2) { d2 = dist; }
  }
  return vec2(sqrt(d1), sqrt(d2));
}

void main(){
  // Guarded inputs. With multisampling the fragment stage runs at the pixel
  // centre, which on a silhouette edge can lie outside the triangle, so the
  // varyings arrive extrapolated: an edge-on triangle hands vNormal a length
  // far above 1. Unclamped, dot(vNormal, V) went past 1, the ember rim's
  // pow(1 - NdotV, 3) took a negative base and one sample wrote up to the
  // half-float maximum (the film's ignition blob and the rest-state spikes).
  // Every vector is renormalized here and NdotV is held to 0..1.
  vec3 V = safeNormalize(-vViewPos, vec3(0.0, 0.0, 1.0));
  vec3 N = safeNormalize(vWorldNormal, V);
  float NdotV = clamp(dot(safeNormalize(vNormal, V), V), 0.0, 1.0);
  vec3 L = safeNormalize(vKeyDir, KEY_DIR);
  float keyK = clamp(vKeyK, 0.0, 1.0);

  // ── 1. Crater texture + bump normal (HIGH tier only) ──
  // Sampled from the baked map: the crater floor value and the bump gradient
  // the four Voronoi lookups used to produce, per fragment, every frame.
  // Each sphere turns the pattern by its own aPhase rotation R: the map is
  // read at R * objN and the gradient is turned back by R's transpose, so the
  // bump normal stays in the same object axes the lighting always used.
  vec3 bumpN = N;
  float craterBowl = 1.0;
  if (usePlasma > 0.5 && uCrater > 0.5) {
    vec3 objN = normalize(vObjPos);
    float ca = vCraterRot.x, sa = vCraterRot.y, cb = vCraterRot.z, sb = vCraterRot.w;
    mat3 R = mat3(ca, 0.0, -sa,  sa * sb, cb, ca * sb,  sa * cb, -sb, ca * cb);
    // The map holds the floor value already through its smoothstep, so the
    // mips average what the lighting uses and far spheres keep their tone.
    vec4 crater = textureCube(uCraterMap, R * objN, CRATER_LOD_BIAS);
    craterBowl = crater.a;
    vec3 grad = crater.rgb * R;
    bumpN = safeNormalize(N - grad * 0.35, N);
  }

  // ── 2. Directional lighting ──
  // L is the fixed KEY_DIR wherever vKeyK is 0, so those spheres are lit
  // exactly as before the centre light.
  float NdotL = max(dot(bumpN, L), 0.0);
  float wrap = clamp(dot(bumpN, L) * 0.5 + 0.5, 0.0, 1.0);
  float key = pow(wrap, 1.3) * KEY_INT;
  float fill = clamp(dot(bumpN, -L) * 0.5 + 0.5, 0.0, 1.0) * mix(FILL_INT, FILL_LIT, keyK);
  float diffuse = (key + fill + mix(AMB_INT, AMB_LIT, keyK)) * mix(1.0 - CRATER_DEPTH, 1.0, clamp(craterBowl, 0.0, 1.0));

  // ── 3. Specular ──
  vec3 H = safeNormalize(L + V, bumpN);
  float NdotH = max(dot(bumpN, H), 0.0);
  float spec = pow(NdotH, SPEC_POW) * SPEC_INT * NdotL;
  vec3 specCol = mix(vColor, vec3(1.0), 0.3) * spec;

  // ── 4. Fresnel rim ──
  float fresnel = pow(max(1.0 - NdotV, 0.0), FRESNEL_POW) * FRESNEL_INT;

  // ── 5. Subsurface scattering ──
  float sss = pow(max(dot(V, -L), 0.0), 2.0) * SSS_INT * (1.0 - NdotV);

  // ── 6. Surface texture ──
  vec3 baseCol = vColor * diffuse;
  vec3 col = baseCol;

  // The rocky bump's own factor, kept for the story's flash (end of main).
  float surfTex = 1.0;
  // Static FBM rocky bump (no time cost). TO DISABLE: change `true` to `false`
  if (true) {
    vec3 bp = normalize(vObjPos) * 4.0 + vec3(vPhase * 10.0);
    float bump = fbm(bp) * 0.5 + fbm(bp * 2.5) * 0.25;
    col = col * (0.85 + bump * 0.35);
    surfTex = clamp(0.85 + bump * 0.35, 0.0, 1.0);
  }

  // Animated plasma (HIGH tier, load level 0). TO DISABLE: change the condition to `false`
  if (usePlasma > 0.5 && uAnimate > 0.5) {
    vec3 np = vWorldPos * 1.8 + vec3(time * 0.35 + vPhase);
    float plasma = fbm(np) + fbm(np * 1.5 + vec3(0.0, time * 0.25, 0.0));
    plasma = pow(max(plasma * 0.5, 0.0), 0.7);
    col = mix(col, col * (0.7 + plasma * 0.6), PLASMA_MIX);
  }

  col += specCol;
  col += vColor * fresnel;
  col += vColor * sss;

  // ── 7. Atmospheric fog ──
  float fogFactor = smoothstep(fogNear, fogFar, vFogDepth);
  col = mix(col, fogColor, fogFactor);

  float alpha = mix(0.82, 0.97, NdotV);
  alpha = mix(alpha, 0.1, fogFactor * 0.5);

  col = min(col, vColor * 1.15);

  // The dimmed 21: a death figure that is not a global estimate steps back,
  // toward the stage colour and a little transparent, as the deaths view
  // comes in (vDim is that view's eased progress for these spheres, else 0).
  float dim = clamp(vDim, 0.0, 1.0);
  col = mix(col, fogColor, DIM_TOWARD * dim);
  alpha *= 1.0 - DIM_ALPHA * dim;

  // ── 8. Overture grade: suppression → ignite → ember ──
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
    // Temperature is radial position times the hero's ignition amount: the
    // rim stays at smolder and the core climbs to white-hot as the burn lands.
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
    float heat = clamp((0.18 + 0.82 * pow(NdotV, 1.5)) * mix(0.55, 1.0, clamp(diffuse, 0.0, 1.0)) * surfTex * surfTex, 0.0, 1.0);
    vec3 ember = mix(FLASH_RED, FLASH_CORE, heat * heat) * heat;
    col = mix(col, ember, flash);
    alpha = mix(alpha, 0.97, flash);
  }

  // ── A story reveal: the sphere dark until its light arrives ──
  // One sphere at a time (vReveal). Kind 1 lights it from the centre of its
  // disc outward, kind 2 like a sunrise crossing its face, kind 3 evenly.
  // uRevealDark fades the darkness in. Fully lit (uRevealP 1) every kind
  // leaves the colour as it was, so the reveal lets go without a step; kind 0
  // (no reveal, and the site's own reveal) skips the block.
  if (vReveal > 0.5 && uRevealKind > 0.5) {
    float rp = clamp(uRevealP, 0.0, 1.0);
    float lit = rp;
    float front = 0.0;
    if (uRevealKind < 1.5) {
      float rho = sqrt(max(0.0, 1.0 - NdotV * NdotV));     // 0 at the centre of the disc, 1 at its edge
      float edge = rp * (1.0 + REVEAL_EDGE);
      float unlit = smoothstep(edge - REVEAL_EDGE, edge, rho);
      lit = 1.0 - unlit;
      front = (1.0 - abs(2.0 * unlit - 1.0)) * (1.0 - rp);
    } else if (uRevealKind < 2.5) {
      // The light swings from behind the sphere, round its left side, to the
      // camera: a thin crescent, a half, then the whole face.
      vec3 Nv = safeNormalize(vNormal, V);
      float th = rp * 3.14159265;
      vec3 Ls = normalize(vec3(-sin(th), 0.18, -cos(th)));
      lit = smoothstep(-0.04, 0.24, dot(Nv, Ls));
      lit = mix(lit, 1.0, smoothstep(0.80, 1.0, rp));
    }
    float dk = clamp(uRevealDark, 0.0, 1.0);
    col *= mix(1.0, mix(REVEAL_UNLIT, 1.0, lit), dk);
    col += vColor * REVEAL_FRONT * front * dk;
  }

  // Last line of defence: no NaN or Inf, nothing negative, nothing above
  // OUT_CAP in any channel, alpha in 0..1, whatever came before.
  if (any(isnan(col)) || any(isinf(col))) col = vec3(0.0);
  col = clamp(col, 0.0, OUT_CAP);
  alpha = clamp(alpha, 0.0, 1.0);
  gl_FragColor = vec4(col, alpha);
}
