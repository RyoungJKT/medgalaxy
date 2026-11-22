// The opacity of one halo instance in GlowSprites: the group fade (intro gate)
// times the film's glow suppression, then the node's own flight brightness
// while the opening assembly owns the field, then the supernova boost on its
// one target, which can only raise it.
export function glowOpacity({ group, suppress, flying, bright, boost }) {
  let o = group * (1 - suppress);
  if (flying) o *= Math.min(1, bright);
  if (boost > 0) o = Math.max(o, boost);
  return o;
}
