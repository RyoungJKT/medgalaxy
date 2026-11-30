// The white spark of the two longer stories ("One minute"): one new research
// paper on a disease, drawn as a small white glint on the disease's own
// sphere (Sparks.jsx, spark.vert.glsl). It used to ride the disease's white
// ring; no sphere wears a ring while a story plays (storyRings.js), and a
// phone draws no dots, so the glint is the one mark of a new paper that every
// screen shows. Pure: the sizes the shader is handed, and the reads the
// component makes of the node frame.

// Half the glint's side, CSS px: the sphere's radius on screen times
// SPARK_BALL_SHARE, never under SPARK_MIN_PX (a far, small sphere in the wide
// shot still shows its spark) and never over SPARK_MAX_PX (a sphere seen
// close does not wear a flare across its face).
export const SPARK_MIN_PX = 16;
export const SPARK_MAX_PX = 40;
export const SPARK_BALL_SHARE = 1.0;
// The glint opens from this share short of its size as the spark rises, and
// closes the same way as it fades.
export const SPARK_GROW = 0.35;
// Where on the sphere's outline it sits: up and to the right, 45 degrees.
export const SPARK_RIM = Math.SQRT1_2;
// Linear grey of the glint and its strongest alpha. Under 0.85 in every
// channel, as the flash and the rings are: it never reaches the bloom.
export const SPARK_LIT = 0.84;
export const SPARK_ALPHA = 0.95;
// Below this spark * show * dim on every disease the mesh is not drawn.
export const SPARK_VISIBLE_MIN = 0.004;

// Half the glint's side in CSS px for a sphere `ballPx` CSS px in radius on
// screen, at spark strength `spark` (0..1).
export function sparkHalfPx(ballPx, spark = 1) {
  const b = ballPx > 0 ? ballPx * SPARK_BALL_SHARE : 0;
  const base = b < SPARK_MIN_PX ? SPARK_MIN_PX : b > SPARK_MAX_PX ? SPARK_MAX_PX : b;
  const s = spark > 0 ? (spark < 1 ? spark : 1) : 0;
  return base * (1 - SPARK_GROW + SPARK_GROW * s);
}

// Whether any disease sparks this frame: node frame row 3, y (the spark)
// times row 1, z and w (the disease is shown, and how far a filter or a
// search has dimmed it), the product the shader draws with.
export function anySpark(frame) {
  if (!frame || !frame.data) return false;
  const d = frame.data;
  const n = frame.count;
  for (let i = 0, o1 = n * 4, o3 = n * 12; i < n; i++, o1 += 4, o3 += 4) {
    if (d[o3 + 1] * d[o1 + 2] * d[o1 + 3] > SPARK_VISIBLE_MIN) return true;
  }
  return false;
}
