// Plain words for the disease panel, pure so tests can hold them against
// every row in data/diseases.json without rendering the panel.
import { ringGroup, GROUP } from './lookState';
import { mortalitySourceLabel } from './mortalityLabel';
import { sourceName } from '../content/plainWords';
import { fmtWord } from './captions';

// Trims, capitalises the first letter and adds a full stop unless the string
// already ends in one, or in a question or exclamation mark.
export function sentence(str) {
  if (str == null) return '';
  const s = String(str).trim();
  if (!s) return '';
  const head = s.charAt(0).toUpperCase() + s.slice(1);
  return /[.?!]$/.test(head) ? head : head + '.';
}

// The panel names the body behind a deaths figure in full. mortalitySourceLabel
// gives the short form the old 11px tile needed ("GHE 2021", "WMR 2024",
// "GBD 2021, with dementias"); this spells that out for a general reader and
// keeps what the short form says: which body, any limit on the figure, and
// the year the figure describes (not the year its report was published, which
// is why the year gets its own sentence and never sits beside a report name).
const BODY = {
  'GBD': 'Global Burden of Disease study',
  'GRAM/GBD': 'Global Research on Antimicrobial Resistance and Global Burden of Disease studies',
  'GHE': 'WHO Global Health Estimates',
  'GLOBOCAN': 'Global Cancer Observatory',
  'WMR': 'WHO World Malaria Report',
  'GTB': 'WHO Global Tuberculosis Report',
  'WHO hepatitis': 'WHO Global Hepatitis Report',
  'WHO measles': 'WHO measles estimates',
  'WHO reported': 'deaths reported to WHO',
};
const LIMIT = {
  'with dementias': 'counted together with other dementias',
  'all LRI': 'all lower respiratory infections',
  'sepsis-associated': 'deaths linked to sepsis',
  'under-5': 'children under 5',
};
const YEAR = '((?:19|20)\\d\\d)';
const forYear = (y) => (y ? ` Figure for ${y}.` : '');

export function sourceNote(short) {
  if (short == null || short === '') return '';
  if (short === 'registries, not a global estimate') {
    return 'Counted from patient registries, not a worldwide estimate.';
  }
  let m = new RegExp(`^modelled, (\\S+)(?: ${YEAR})?$`).exec(short);
  if (m) return `Source: a modelled estimate by ${m[1]} and others.${forYear(m[2])}`;
  m = new RegExp(`^reported, WHO/ECDC(?: ${YEAR})?$`).exec(short);
  if (m) return `Source: deaths reported to WHO and the European Centre for Disease Prevention and Control.${forYear(m[1])}`;
  m = new RegExp(`^US only, CDC(?: ${YEAR})?$`).exec(short);
  if (m) return `Source: United States figures only, from the Centers for Disease Control and Prevention.${forYear(m[1])}`;
  m = new RegExp(`^(.+?)(?: ${YEAR})?(?:, (.+))?$`).exec(short);
  const body = BODY[m[1]] || sourceName(m[1]);
  const limit = m[3] ? ', ' + (LIMIT[m[3]] || m[3]) : '';
  return `Source: ${body}${limit}.${forYear(m[2])}`;
}

// How many other diseases a disease is studied together with: the heading of
// the panel's list, and the last line of the box that follows the pointer.
export function studiedWith(n) {
  return n === 1 ? 'Studied together with 1 other disease' : `Studied together with ${n} other diseases`;
}

export const DEATHS_LABEL = 'deaths each year';
export const NOT_GLOBAL_NOTE = 'No worldwide estimate is published. Methodology names where this figure comes from.';
export const NO_FIGURE_NOTE = 'No worldwide estimate is published.';
// The stories' own sentence for these rows (plainWords NONE_COUNTED), split
// across the figure and its label: "No deaths counted under this disease
// worldwide".
export const ZERO_DEATHS_FIGURE = 'No deaths';
export const ZERO_DEATHS_LABEL = 'counted under this disease worldwide';

// The deaths row of the panel's numbers: a figure, a label beside it and a
// note under it. A number is printed only where the stored figure is above 0,
// the same rule the panel has always used.
export function deathsRow(disease) {
  const g = ringGroup(disease);
  if (g === GROUP.GLOBAL) {
    return {
      figure: fmtWord(disease.mortality),
      label: DEATHS_LABEL,
      note: sourceNote(mortalitySourceLabel(disease.mortalitySource, disease.mortalityYear)),
    };
  }
  if (g === GROUP.NOT_GLOBAL) {
    return { figure: fmtWord(disease.mortality), label: DEATHS_LABEL, note: NOT_GLOBAL_NOTE };
  }
  if (g === GROUP.NO_FIGURE) {
    return { figure: 'No count', label: 'of deaths each year', note: NO_FIGURE_NOTE };
  }
  return { figure: ZERO_DEATHS_FIGURE, label: ZERO_DEATHS_LABEL, note: '' };
}
