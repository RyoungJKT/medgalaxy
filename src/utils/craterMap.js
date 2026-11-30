// Crater map: the plasma shader's crater pattern, baked once.
//
// The craters on the HIGH tier spheres never change, yet the shader used to
// rebuild them on every fragment of every frame: four voronoi() lookups (the
// crater floor value plus three finite-difference taps for the bump normal),
// 27 cells each, about 320 hash evaluations per pixel. This module evaluates
// that same voronoi() once, at start-up, on the unit sphere, and stores the
// result in a cube map the shader samples instead:
//
//   rgb = the finite-difference gradient of the nearest-cell distance, in the
//         voronoi's own (object) axes, exactly as the shader computed it
//   a   = the crater floor value the lighting uses, smoothstep(0, CRATER_BOWL,
//         nearest-cell distance). Stored after the smoothstep, not before,
//         so the mip chain averages the lit quantity: filtering the raw
//         distance and applying the smoothstep afterwards would wash out the
//         dark floors on mid and far spheres and make them brighter.
//
// Layout: a 512 px per face RGBA16F cube map with a full mip chain and
// trilinear filtering. A cube map has no seam (WebGL2 always filters across
// cube faces), and the mip chain is what stops small far spheres sparkling.
// 512 per face puts about one texel per screen pixel on a selected sphere
// that fills half the screen height at pixel ratio 2. GPU size, with mips:
// 349,525 texels per face x 6 faces x 8 bytes = 16,777,200 bytes.
//
// Any context that cannot bake (no WebGL2, no float colour buffer, a lost
// context, a bake that throws or reads back garbage) gets null, and the
// shader then lights the spheres without craters (uCrater 0), never black.
import * as THREE from 'three';
import plasmaFrag from '../shaders/plasma.frag.glsl?raw';

export const CRATER_MAP_SIZE = 512;

// The bake's fragment shader is built from the plasma shader's own text, so
// the pattern cannot drift from what the shader would have computed: the same
// hash(), the same CRATER_SCALE, the same voronoi(), the same 0.02 step.
export function craterBakeSource() {
  const hash = plasmaFrag.match(/^float hash\(vec3 p\).*$/m);
  const scale = plasmaFrag.match(/^const float CRATER_SCALE\s*=[^;]*;/m);
  const bowl = plasmaFrag.match(/^const float CRATER_BOWL\s*=[^;]*;/m);
  const v0 = plasmaFrag.indexOf('vec2 voronoi(');
  const v1 = plasmaFrag.indexOf('void main');
  if (!hash || !scale || !bowl || v0 < 0 || v1 < v0) throw new Error('craterMap: plasma.frag.glsl no longer has hash/CRATER_SCALE/CRATER_BOWL/voronoi');
  const voronoi = plasmaFrag.slice(v0, v1).trim();
  return [
    'varying vec3 vDir;',
    hash[0],
    scale[0],
    bowl[0],
    voronoi,
    'void main(){',
    '  vec3 cp = normalize(vDir) * CRATER_SCALE;',
    '  float eps = 0.02;',
    '  float hC = voronoi(cp).x;',
    '  float hX = voronoi(cp + vec3(eps, 0.0, 0.0)).x;',
    '  float hY = voronoi(cp + vec3(0.0, eps, 0.0)).x;',
    '  float hZ = voronoi(cp + vec3(0.0, 0.0, eps)).x;',
    '  gl_FragColor = vec4(vec3(hX - hC, hY - hC, hZ - hC) / eps, smoothstep(0.0, CRATER_BOWL, hC));',
    '}',
  ].join('\n');
}

const BAKE_VERT = 'varying vec3 vDir;\nvoid main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';

function contextLost(gl) {
  try {
    const ctx = gl.getContext && gl.getContext();
    return !ctx || (ctx.isContextLost && ctx.isContextLost());
  } catch {
    return true;
  }
}

// True when this renderer can render into and filter a half-float cube map.
export function craterSupported(gl) {
  if (!gl || !gl.capabilities || !gl.extensions) return false;
  if (!gl.capabilities.isWebGL2) return false;
  if (contextLost(gl)) return false;
  try {
    return !!(gl.extensions.has('EXT_color_buffer_float') || gl.extensions.has('EXT_color_buffer_half_float'));
  } catch {
    return false;
  }
}

// One bake per renderer: StrictMode's double render and a Plasma/Pulse toggle
// remount both get the same texture back instead of baking (and leaking)
// another 16 MB.
const baked = new WeakMap();
let probe = null;
let drawMs = 0; // compile + draw submission, before the read-back waits on the GPU

export function bakeCraterMap(gl) {
  if (!gl || typeof gl !== 'object') return null;
  if (baked.has(gl)) return baked.get(gl);
  let tex = null;
  probe = null;
  const t0 = typeof performance !== 'undefined' ? performance.now() : 0;
  try {
    if (craterSupported(gl)) tex = bake(gl);
  } catch (err) {
    console.warn('craterMap: bake failed, spheres drawn without craters.', err);
    tex = null;
  }
  const ms = typeof performance !== 'undefined' ? performance.now() - t0 : 0;
  baked.set(gl, tex);
  if (typeof window !== 'undefined') {
    window.__crater = {
      ok: !!tex,
      size: tex ? CRATER_MAP_SIZE : 0,
      bytes: tex ? gpuBytes(CRATER_MAP_SIZE) : 0,
      bakeMs: Math.round(ms * 100) / 100,
      drawMs: Math.round(drawMs * 100) / 100,
      probe, // the +X face centre texel read back after the bake (+Y and -Z are checked too)
      texture: tex,
    };
  }
  return tex;
}

export function gpuBytes(size) {
  let texels = 0;
  for (let s = size; s >= 1; s = Math.floor(s / 2)) texels += s * s;
  return texels * 6 * 8; // RGBA16F
}

function bake(gl) {
  const rt = new THREE.WebGLCubeRenderTarget(CRATER_MAP_SIZE, {
    type: THREE.HalfFloatType,
    format: THREE.RGBAFormat,
    generateMipmaps: true,
    minFilter: THREE.LinearMipmapLinearFilter,
    magFilter: THREE.LinearFilter,
    depthBuffer: false,
    stencilBuffer: false,
  });
  rt.texture.colorSpace = THREE.NoColorSpace;
  rt.texture.name = 'craterMap';

  const mat = new THREE.ShaderMaterial({
    vertexShader: BAKE_VERT,
    fragmentShader: craterBakeSource(),
    side: THREE.BackSide,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
  });
  const geo = new THREE.BoxGeometry(2, 2, 2);
  const box = new THREE.Mesh(geo, mat);
  box.frustumCulled = false;
  const scene = new THREE.Scene();
  scene.add(box);
  const cam = new THREE.CubeCamera(0.1, 10, rt);

  const prevAutoClear = gl.autoClear;
  gl.autoClear = false; // the box covers every texel of every face
  let ok = false;
  try {
    const td = performance.now();
    cam.update(gl, scene);
    drawMs = performance.now() - td;
    const program = gl.properties.get(mat).currentProgram;
    const runnable = !(program && program.diagnostics && program.diagnostics.runnable === false);
    ok = runnable && readBackSane(gl, rt);
  } finally {
    gl.autoClear = prevAutoClear;
    geo.dispose();
    mat.dispose();
  }
  if (!ok) {
    rt.dispose();
    console.warn('craterMap: bake produced no usable map, spheres drawn without craters.');
    return null;
  }
  return rt.texture;
}

// Reads back the centre texel of three faces (+X, +Y, -Z). This waits for the
// bake to finish (so the measured time is the real time) and catches a driver
// that rendered nothing or garbage: on every probed face each channel is
// finite, the floor value is inside [0, 1], and the texel is not all zero (a
// blank target reads back as zeros, and a zero floor everywhere would draw
// every sphere with a flat dark crater floor). Three 1 x 1 reads, once.
const PROBE_FACES = [0, 2, 5]; // +X, +Y, -Z in three's cube face order
function readBackSane(gl, rt) {
  const ctx = gl.getContext();
  const prev = gl.getRenderTarget();
  const prevFace = gl.getActiveCubeFace();
  const prevMip = gl.getActiveMipmapLevel();
  const reads = [];
  try {
    const c = CRATER_MAP_SIZE >> 1;
    for (const face of PROBE_FACES) {
      const px = new Float32Array(4);
      gl.setRenderTarget(rt, face);
      ctx.readPixels(c, c, 1, 1, ctx.RGBA, ctx.FLOAT, px);
      reads.push(px);
    }
  } finally {
    gl.setRenderTarget(prev, prevFace, prevMip);
  }
  if (ctx.getError() !== ctx.NO_ERROR) return false;
  probe = Array.from(reads[0]);
  return reads.every(texelSane);
}

function texelSane(px) {
  return px.every(Number.isFinite)
    && px[3] >= 0 && px[3] <= 1
    && px.some((v) => v !== 0);
}
