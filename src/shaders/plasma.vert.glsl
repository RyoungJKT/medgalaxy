attribute float aPhase;
attribute float aCatId;
attribute float aIgnite;   // 0..1 attention/death divergence weight
attribute float aEmber;    // 1.0 for the overlooked decile, else 0
attribute float aFlight;   // beat 0 fly-in brightness: 0.35 launch -> 1.00 landing (1.0 outside beat 0)
attribute float aDim;      // 0..1: the deaths morph progress of a disease whose figure is not a global estimate
attribute vec2 aStory;     // the self-playing story, 0..1 each: x flash (one death), y lit (ignition); 0 outside it
uniform vec3 uCentre;      // the galaxy's centre, where the key light sits
uniform float uCentreLight; // 0: the fixed key direction (the default), 1: key light from the centre (?light=1)
uniform float uRevealNode;  // the disease a story reveal is lighting (sceneRefs.reveal.idx), or -1
varying vec3 vNormal, vWorldPos, vColor, vViewPos, vWorldNormal, vObjPos;
varying float vPhase, vFogDepth, vCatId, vIgnite, vEmber, vFlight, vDim, vFlash, vLit;
varying float vSizeNdc;   // this sphere's drawn radius on screen, as a fraction of the half height
varying float vReveal;    // 1 on the sphere a story reveal is lighting, else 0
varying vec4 vCraterRot;
varying vec3 vKeyDir;      // this sphere's key light direction (world)
varying float vKeyK;       // 0: the fixed key, 1: fully lit from the centre

const vec3 KEY_DIR = normalize(vec3(0.6, 0.8, 0.5));

void main(){
  vPhase = aPhase;
  // This sphere's own orientation of the baked crater pattern: a turn of
  // aPhase about Y after a turn of 2.399 * aPhase about X. Constant per
  // instance, so interpolation hands the fragment the exact values.
  float angA = aPhase, angB = aPhase * 2.399;
  vCraterRot = vec4(cos(angA), sin(angA), cos(angB), sin(angB));
  vCatId = aCatId;
  vIgnite = aIgnite;
  vEmber = aEmber;
  vFlight = aFlight;
  vDim = aDim;
  vFlash = aStory.x;
  vLit = aStory.y;
  // Instance i is disease i (DiseaseNodes.jsx).
  vReveal = 0.0;
  #ifdef USE_INSTANCING
    vReveal = abs(float(gl_InstanceID) - uRevealNode) < 0.5 ? 1.0 : 0.0;
  #endif

  // The light from the galaxy's centre, per sphere. Centre and radius come
  // from the instance matrix (translation, length of the first column). The
  // light turns from the fixed key toward the centre as the sphere moves out
  // of it: k is 0 for a sphere sitting on the centre (Heart Disease) and
  // whenever the centre light is off (the default), so those keep exactly
  // the fixed key.
  #ifdef USE_INSTANCING
    vec3 sphCentre = (modelMatrix * vec4(instanceMatrix[3].xyz, 1.0)).xyz;
    float sphRadius = length(instanceMatrix[0].xyz);
  #else
    vec3 sphCentre = modelMatrix[3].xyz;
    float sphRadius = 1.0;
  #endif
  vec3 toCentre = uCentre - sphCentre;
  float centreDist = length(toCentre);
  float k = uCentreLight * smoothstep(sphRadius, 2.0 * sphRadius, centreDist);
  vec3 centreDir = centreDist > 1e-4 ? toCentre / centreDist : KEY_DIR;
  vec3 keyMix = mix(KEY_DIR, centreDir, k);
  float keyLen = length(keyMix);
  vKeyDir = keyLen > 1e-4 ? keyMix / keyLen : centreDir;
  vKeyK = k;

  #ifdef USE_INSTANCING_COLOR
    vColor = instanceColor;
  #else
    vColor = vec3(1.0);
  #endif
  vObjPos = position;  // raw unit-sphere vertex
  vec4 wp = vec4(position, 1.0);
  #ifdef USE_INSTANCING
    wp = instanceMatrix * wp;
  #endif
  vWorldPos = (modelMatrix * wp).xyz;
  vec4 mv = modelViewMatrix * wp;
  vViewPos = mv.xyz;
  vec3 tn = normal;
  #ifdef USE_INSTANCING
    tn = mat3(instanceMatrix) * tn;
  #endif
  vWorldNormal = normalize(mat3(modelMatrix) * tn);
  vNormal = normalize(normalMatrix * tn);
  vFogDepth = -mv.z;
  gl_Position = projectionMatrix * mv;
  // The sphere's radius on screen (fraction of the half height), from the
  // instance matrix: the story's ignition gain is scaled by it.
  #ifdef USE_INSTANCING
    float sizeR = length(instanceMatrix[0].xyz);
    float sizeD = -(modelViewMatrix * vec4(instanceMatrix[3].xyz, 1.0)).z;
  #else
    float sizeR = 1.0;
    float sizeD = -(modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0)).z;
  #endif
  vSizeNdc = sizeR * projectionMatrix[1][1] / max(sizeD, 1e-3);
}
