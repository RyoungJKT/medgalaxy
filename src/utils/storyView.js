// Which sizing a story step shows: 'papers', 'deaths' or null (no story).
// A step of kind 'none' (a caption only) keeps what the story showed before.
export function storyViewFor(kind, previous) {
  if (kind === 'papers') return 'papers';
  if (kind === 'deaths' || kind === 'ratio') return 'deaths';
  return previous;
}
