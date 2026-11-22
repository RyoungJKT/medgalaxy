attribute float aPhase;
attribute float aCatId;
attribute float aIgnite;   // 0..1 attention/death divergence weight
attribute float aEmber;    // 1.0 for the overlooked decile, else 0
attribute float aFlight;   // beat 0 fly-in brightness: 0.35 launch -> 1.00 landing (1.0 outside beat 0)
attribute float aDim;      // 0..1: the deaths morph progress of a disease whose figure is not a global estimate
varying vec3 vNormal, vWorldPos, vColor, vViewPos, vWorldNormal;
varying float vPhase, vFogDepth, vCatId, vIgnite, vEmber, vFlight, vDim;

void main(){
  vPhase = aPhase;
  vCatId = aCatId;
  vIgnite = aIgnite;
  vEmber = aEmber;
  vFlight = aFlight;
  vDim = aDim;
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
}
