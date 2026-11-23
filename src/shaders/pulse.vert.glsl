attribute float aPhase;
attribute float aCatId;
attribute float aIgnite;   // 0..1 attention/death divergence weight
attribute float aEmber;    // 1.0 for the overlooked decile, else 0
attribute float aFlight;   // beat 0 fly-in brightness: 0.35 launch -> 1.00 landing (1.0 outside beat 0)
attribute float aDim;      // 0..1: the deaths morph progress of a disease whose figure is not a global estimate
attribute vec2 aStory;     // the self-playing story, 0..1 each: x flash (one death), y lit (ignition); 0 outside it
varying vec3 vNormal, vWorldPos, vColor, vViewPos, vWorldNormal;
varying float vPhase, vFogDepth, vCatId, vIgnite, vEmber, vFlight, vDim, vFlash, vLit;
varying float vSizeNdc;   // this sphere's drawn radius on screen, as a fraction of the half height

void main(){
  vPhase = aPhase;
  vCatId = aCatId;
  vIgnite = aIgnite;
  vEmber = aEmber;
  vFlight = aFlight;
  vDim = aDim;
  vFlash = aStory.x;
  vLit = aStory.y;
  #ifdef USE_INSTANCING_COLOR
    vColor = instanceColor;
  #else
    vColor = vec3(1.0);
  #endif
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
