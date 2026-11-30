import { mortalitySourceLabel, isNoGlobalEstimate } from './mortalityLabel';
import { sourceName } from '../content/plainWords';

export const PUBMED_LINE = 'PubMed, refreshed weekly';

// The source of a row's deaths figure in words a general reader can take in:
// its plain name (plainWords.sourceName, abbreviations spelled out). Where
// that name is a citation ("Rudd et al., Lancet 2020") or says no figure is
// published (a registries count), the sidebar's short label spelled out the
// same way, which names the body and the year the figure describes instead.
function deathsSource(d) {
  const name = sourceName(d.mortalitySource);
  if (name.startsWith('No ') || /\bet al\b/.test(name)) {
    return sourceName(mortalitySourceLabel(d.mortalitySource, d.mortalityYear) || '');
  }
  return name;
}

// The 9 px provenance micro-line under a story caption (Task 3, 2026-09-10
// plan): once a story owns the frame the sidebar is gone, so the caption has
// to carry its own sourcing. `kind` says which figure the caption prints.
//   'papers'  a PubMed count
//   'deaths'  a mortality figure: the row's source, spelled out
//   'ratio'   papers per death: both, joined with a middle dot
//   'none'    a moral line with no figure
// A row whose source says no global estimate exists never gets a mortality
// source line, the same rule the compare card and the sidebar follow.
export function storyProvenance(kind, d) {
  if (!d || kind === 'none') return '';
  const deaths = isNoGlobalEstimate(d.mortalitySource) || !d.mortalitySource ? '' : deathsSource(d);
  if (kind === 'papers') return PUBMED_LINE;
  if (kind === 'deaths') return deaths;
  if (kind === 'ratio') return deaths ? `${PUBMED_LINE} · ${deaths}` : PUBMED_LINE;
  return '';
}
