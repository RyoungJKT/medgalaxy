// The counted particles: motes (papers) and embers (deaths), one draw call.
// Every position comes from the node texture the sphere pass writes each
// frame (src/utils/nodeFrame.js); the `position` attribute is unused.
uniform sampler2D uNodes;   // count x 4: row 0 x, y, z, r; row 1 deaths, ring, show, dim; row 2 colour; row 3 flash, spark, lit
uniform float uTime;        // seconds, held at 0 under reduced motion
uniform float uScale;       // 0.5 * viewport height * applied pixel ratio
uniform float uPxRatio;     // the applied pixel ratio
uniform float uFilm;        // 1 while the opening film runs: no embers
uniform float uDesat;       // the film's colour drain, 0..1
uniform float uStory;       // 1 while the self-playing story is on (sceneRefs.story.on), else 0
uniform float uMotes;       // 1, or 0 to leave the motes out (harness)
uniform float uEmbers;      // 1, or 0 to leave the embers out (harness)
uniform float uOnly;        // -1, or one disease's index to draw its particles alone (harness)
uniform float uHazeNear;
uniform float uHazeFar;
uniform float uHazeOn;
uniform float uGatherNode;  // the disease whose motes a story reveal gathers (sceneRefs.reveal), or -1
uniform float uGather;      // -1 while they rest, else 0..1 through their flight in
uniform float uGatherDim;   // 0..1: the resting motes faded out ahead of the flight
uniform float uBeatNode;    // the disease a story reveal is beating (Heartbeat), or -1
uniform float uBeat;        // its motes' shell, times this

attribute float aNode;
attribute float aKind;      // 0 mote, 1 ember
attribute float aRadius;    // the disease's papers (ring) radius
attribute vec4 aSeed;       // four repeatable values in [0, 1)

varying vec3 vColor;
varying float vAlpha;
varying float vFog;

// ── Tuning ──
const float HOME_DEPTH = 1678.0;    // the settled desktop home view's distance
const float HOME_HEIGHT = 900.0;    // the viewport height the CSS sizes are set at
const float MOTE_PX = 1.2;          // CSS px at the home distance
const float EMBER_PX = 2.0;
const float MIN_PX = 1.0;
const float MAX_PX = 3.5;
const float MOTE_ALPHA = 0.3;
const float BAND_IN = 1.05;         // times the ring radius: 1.05 + 0.95 * s * s
const float BAND_SPAN = 0.95;       // so most motes sit close and a thinning tail reaches 2 radii
const float TAIL_FADE = 0.4;        // the outermost motes at 60 percent of the inner alpha
const float MORTALITY_DUST = 0.35;  // motes in the Mortality view, times their Papers-view alpha: the embers lead there
const float TURN_MIN = 60.0;        // seconds for a full turn
const float TURN_MAX = 140.0;
const float LIFE_MIN = 2.5;         // ember life, seconds
const float LIFE_MAX = 4.5;
const float RISE_UP = 0.5;          // mix of outward and world up
const float CAP = 0.84;             // strictly under the 0.85 limit: never bright enough to bloom
const vec3 EMBER_COL = vec3(1.0, 0.23, 0.08) * 0.8; // plasma.frag.glsl's ember rim
const float TAU = 6.28318530718;
// The story (node frame row 3). A flash (one death) brightens a disease's
// embers to ember red at the cap and grows them toward the size ceiling; a
// spark (one new paper) turns its motes white at the cap and lifts them.
const vec3 EMBER_FLASH = vec3(1.0, 0.23, 0.08) * CAP;
const float FLASH_ALPHA = 2.5;      // ember alpha times up to this, then held to 1
const float SPARK_ALPHA = 0.9;      // a sparking mote's alpha, before its tail fade
const float SPARK_PX = 2.0;         // a sparking mote's CSS px
// While the story is on the motes drain all the way with the spheres (fx.desat)
// and dim to this fraction of their strength at a full drain, so the drained
// field is graphite and the only colour is a flash, a spark or the ignition.
const float MOTE_STORY_DIM = 0.35;
// A story reveal's gathering (src/utils/revealStyles.js): each mote of the
// revealed disease starts GATHER_FAR_MIN to GATHER_FAR_MIN + GATHER_FAR_SPAN
// ring radii out and falls to its resting place on a spiral, the motes leaving
// one after another over the first GATHER_STAGGER of the flight. In flight a
// mote is brighter and larger than at rest, so the stream can be seen.
const float GATHER_FAR_MIN = 4.5;
const float GATHER_FAR_SPAN = 5.5;
const float GATHER_STAGGER = 0.5;
const float GATHER_SWIRL = 1.6;     // radians of extra turn at the start of the fall
const float GATHER_ALPHA = 0.85;
const float GATHER_PX = 2.0;

vec3 sphereDir(float u, float y) {
  float a = u * TAU;
  float s = sqrt(max(0.0, 1.0 - y * y));
  return vec3(s * cos(a), y, s * sin(a));
}

void main() {
  int n = int(aNode + 0.5);
  vec4 n0 = texelFetch(uNodes, ivec2(n, 0), 0);
  vec4 n1 = texelFetch(uNodes, ivec2(n, 1), 0);
  vec4 n2 = texelFetch(uNodes, ivec2(n, 2), 0);
  vec4 n3 = texelFetch(uNodes, ivec2(n, 3), 0);
  float flash = clamp(n3.x, 0.0, 1.0), spark = clamp(n3.y, 0.0, 1.0);
  vec3 centre = n0.xyz;
  float r = n0.w;
  float deaths = n1.x, show = n1.z, dim = n1.w;

  vec3 wp;
  vec3 col;
  float alpha;
  float px;
  if (aKind < 0.5) {
    // A mote: in a band from 1.05 to 2.0 ring radii, denser near the sphere
    // (1.05 + 0.95 * s * s), turning about the disease's vertical axis once
    // every 60 to 140 s.
    vec3 d = sphereDir(aSeed.x, aSeed.y * 2.0 - 1.0);
    float shell = aRadius * (BAND_IN + BAND_SPAN * aSeed.z * aSeed.z);
    float ang = uTime * TAU / mix(TURN_MIN, TURN_MAX, aSeed.w);
    // A story reveal gathering this disease's motes: `landed` is this mote's
    // own eased progress from far out (0) to its resting place (1), `flying`
    // is 1 while it is on its way. Both leave every other mote untouched.
    float gNode = step(abs(aNode - uGatherNode), 0.5);
    float gOn = gNode * step(0.0, uGather);
    float gLin = clamp((uGather - GATHER_STAGGER * fract(aSeed.x * 7.31 + aSeed.w)) / (1.0 - GATHER_STAGGER), 0.0, 1.0);
    float landed = mix(1.0, 1.0 - (1.0 - gLin) * (1.0 - gLin) * (1.0 - gLin), gOn);
    float flying = gOn * (1.0 - smoothstep(0.8, 1.0, gLin));
    shell = mix(aRadius * (GATHER_FAR_MIN + GATHER_FAR_SPAN * aSeed.w), shell, landed);
    shell *= mix(1.0, uBeat, step(abs(aNode - uBeatNode), 0.5));
    ang += (1.0 - landed) * GATHER_SWIRL;
    float c = cos(ang), s = sin(ang);
    d = vec3(c * d.x - s * d.z, d.y, s * d.x + c * d.z);
    wp = centre + d * shell;
    col = min(n2.rgb, vec3(CAP));
    float lum = dot(col, vec3(0.299, 0.587, 0.114));
    col = mix(col, vec3(lum) * vec3(0.72, 0.78, 0.92), uDesat * mix(0.85, 1.0, uStory));
    // The instance colour already carries the highlight dimming; the alpha
    // takes it too, so a dimmed sphere's dust recedes with it rather than
    // standing as a dark speckle.
    // `deaths` is each disease's own eased papers-to-deaths progress, written
    // for every disease whatever its group (DiseaseNodes evaluates the morph
    // for all of them), so the dust steps back smoothly with the view's size
    // change, for every disease alike.
    alpha = show * MOTE_ALPHA * (1.0 - TAIL_FADE * aSeed.z) * dim * uMotes
          * mix(1.0, MORTALITY_DUST, deaths)
          * mix(1.0, MOTE_STORY_DIM, uDesat * uStory);
    px = MOTE_PX;
    col = mix(col, vec3(CAP), spark);
    alpha = mix(alpha, show * SPARK_ALPHA * (1.0 - TAIL_FADE * aSeed.z) * dim * uMotes, spark);
    px = mix(px, SPARK_PX, spark);
    // The gathering: faded out where it rested, unseen until it leaves, bright
    // on its way in, and its resting look again as it lands.
    alpha *= 1.0 - gNode * clamp(uGatherDim, 0.0, 1.0);
    alpha = mix(alpha, show * GATHER_ALPHA * uMotes * smoothstep(0.0, 0.12, gLin), flying);
    px = mix(px, GATHER_PX, flying);
    col = mix(col, min(col * 1.6 + vec3(0.12), vec3(CAP)), flying);
  } else {
    // An ember: born on the drawn surface (upper part of the sphere), rising
    // along a mix of outward and world up by half the radius plus 2 units
    // over its life, then born again.
    vec3 o = sphereDir(aSeed.x, mix(-0.2, 1.0, aSeed.y));
    vec3 dir = normalize(mix(o, vec3(0.0, 1.0, 0.0), RISE_UP));
    float life = mix(LIFE_MIN, LIFE_MAX, aSeed.z);
    float p = fract(uTime / life + aSeed.w);
    wp = centre + o * r + dir * (0.5 * r + 2.0) * p;
    float env = p < 0.1 ? p / 0.1 : 1.0 - (p - 0.1) / 0.9;
    col = EMBER_COL;
    float lum = dot(col, vec3(0.299, 0.587, 0.114));
    col = mix(col, vec3(lum) * vec3(0.72, 0.78, 0.92), uDesat * 0.85);
    alpha = deaths * show * dim * env * (1.0 - uFilm) * uEmbers;
    px = EMBER_PX;
    col = mix(col, EMBER_FLASH, flash);
    alpha = min(1.0, alpha * (1.0 + (FLASH_ALPHA - 1.0) * flash));
    px = mix(px, MAX_PX, flash);
  }

  if (uOnly > -0.5 && abs(aNode - uOnly) > 0.5) alpha = 0.0;

  vec4 mv = modelViewMatrix * vec4(wp, 1.0);
  float depth = -mv.z;
  vColor = col;
  // The spheres' haze (plasma.frag.glsl section 7): toward the stage colour
  // in the fragment shader, and halfway toward transparency.
  float fog = uHazeOn * smoothstep(uHazeNear, uHazeFar, depth);
  vAlpha = alpha * (1.0 - 0.5 * fog);
  vFog = fog;

  // CSS size at the home distance on a 900 px tall view, scaled by distance,
  // held between MIN_PX and MAX_PX CSS px, in device px.
  float size = px * (HOME_DEPTH / HOME_HEIGHT * 2.0) * uScale / max(depth, 1.0);
  gl_PointSize = clamp(size, MIN_PX * uPxRatio, MAX_PX * uPxRatio);
  gl_Position = projectionMatrix * mv;
  // An invisible point (hidden field, the film gate, an ember with no deaths
  // progress) is placed outside the clip volume: no fragment, no depth write.
  if (vAlpha <= 0.002) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}
