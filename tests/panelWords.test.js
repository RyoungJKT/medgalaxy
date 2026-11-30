import { describe, it, expect } from 'vitest';
import diseases from '../data/diseases.json';
import { ringGroup, GROUP } from '../src/utils/lookState';
import { mortalitySourceLabel } from '../src/utils/mortalityLabel';
import { fmtWord } from '../src/utils/captions';
import {
  sentence, deathsRow, sourceNote, studiedWith, NOT_GLOBAL_NOTE, NO_FIGURE_NOTE,
} from '../src/utils/panelWords';
import connections from '../data/connections.json';
import { processData } from '../src/utils/helpers';

describe('sentence', () => {
  it('capitalises the first letter and adds a full stop', () => {
    expect(sentence('a brain disease that slowly destroys memory'))
      .toBe('A brain disease that slowly destroys memory.');
  });
  it('trims, and adds no second full stop', () => {
    expect(sentence('  research papers up 66% in ten years.  '))
      .toBe('Research papers up 66% in ten years.');
  });
  it('keeps a closing question or exclamation mark', () => {
    expect(sentence('why so few?')).toBe('Why so few?');
    expect(sentence('none!')).toBe('None!');
  });
  it('gives an empty string for empty input', () => {
    expect(sentence('')).toBe('');
    expect(sentence('   ')).toBe('');
    expect(sentence(null)).toBe('');
    expect(sentence(undefined)).toBe('');
  });
});

describe('deathsRow', () => {
  const first = (g) => diseases.find((d) => ringGroup(d) === g);

  it('GLOBAL: the figure in words, with its source', () => {
    const d = first(GROUP.GLOBAL);
    expect(d).toBeTruthy();
    const src = mortalitySourceLabel(d.mortalitySource, d.mortalityYear);
    const row = deathsRow(d);
    expect(row.figure).toBe(fmtWord(d.mortality));
    expect(row.label).toBe('deaths each year');
    expect(row.note).toBe(sourceNote(src));
  });

  it('spells out the short source labels, and gives the year its own sentence', () => {
    expect(sourceNote('GHE 2021')).toBe('Source: WHO Global Health Estimates. Figure for 2021.');
    expect(sourceNote('WMR 2024')).toBe('Source: WHO World Malaria Report. Figure for 2024.');
    expect(sourceNote('GBD 2021, with dementias'))
      .toBe('Source: Global Burden of Disease study, counted together with other dementias. Figure for 2021.');
    expect(sourceNote('GBD 2021, all LRI'))
      .toBe('Source: Global Burden of Disease study, all lower respiratory infections. Figure for 2021.');
    expect(sourceNote('modelled, Costa 2015')).toBe('Source: a modelled estimate by Costa and others. Figure for 2015.');
    expect(sourceNote('WHO fact sheet')).toBe('Source: WHO fact sheet.');
    expect(sourceNote('registries, not a global estimate')).toBe('Counted from patient registries, not a worldwide estimate.');
    expect(sourceNote(null)).toBe('');
  });

  it('leaves no bare abbreviation in the note of any row with a worldwide figure', () => {
    const rows = diseases.filter((d) => ringGroup(d) === GROUP.GLOBAL);
    expect(rows.length).toBeGreaterThan(50);
    for (const d of rows) {
      const { note } = deathsRow(d);
      expect(note, d.id).not.toMatch(/\b(GHE|GBD|WMR|GTB|LRI|GRAM|GLOBOCAN|ECDC|CDC)\b/);
      expect(note, d.id).toMatch(/\.$/);
      // Where the short label carries the year the figure describes (the
      // registries label drops it on purpose), the note says it in words.
      const short = mortalitySourceLabel(d.mortalitySource, d.mortalityYear);
      if (d.mortalityYear && short.includes(String(d.mortalityYear))) {
        expect(note, d.id).toContain(`Figure for ${d.mortalityYear}.`);
      } else {
        expect(note, d.id).not.toMatch(/Figure for/);
      }
    }
  });

  it('NOT_GLOBAL: the figure, with the no-worldwide-estimate note', () => {
    const d = first(GROUP.NOT_GLOBAL);
    if (!d) {
      expect(diseases.some((x) => ringGroup(x) === GROUP.NOT_GLOBAL)).toBe(false);
      return;
    }
    const row = deathsRow(d);
    expect(row.figure).toBe(fmtWord(d.mortality));
    expect(row.label).toBe('deaths each year');
    expect(row.note).toBe(NOT_GLOBAL_NOTE);
  });

  it('NO_FIGURE: no number printed', () => {
    const d = first(GROUP.NO_FIGURE);
    if (!d) {
      expect(diseases.some((x) => ringGroup(x) === GROUP.NO_FIGURE)).toBe(false);
      return;
    }
    expect(deathsRow(d)).toEqual({ figure: 'No count', label: 'of deaths each year', note: NO_FIGURE_NOTE });
  });

  it('ZERO_DEATHS: no number printed', () => {
    const d = first(GROUP.ZERO_DEATHS);
    if (!d) {
      expect(diseases.some((x) => ringGroup(x) === GROUP.ZERO_DEATHS)).toBe(false);
      return;
    }
    expect(deathsRow(d)).toEqual({ figure: 'No deaths', label: 'counted under this disease worldwide', note: '' });
  });

  it('prints fmtWord(mortality) for every row with deaths above 0, and no number otherwise', () => {
    for (const d of diseases) {
      const row = deathsRow(d);
      if (d.mortality > 0) expect(row.figure, d.id).toBe(fmtWord(d.mortality));
      else expect(row.figure, d.id).not.toMatch(/\d/);
    }
  });

  it('writes no dash, section sign or deaths/yr into any note', () => {
    for (const d of diseases) {
      const { note, label } = deathsRow(d);
      expect(note + label, d.id).not.toMatch(/[–—§]|deaths\/yr/);
    }
  });
});

describe('studiedWith', () => {
  it('counts the other diseases, one or many', () => {
    expect(studiedWith(1)).toBe('Studied together with 1 other disease');
    expect(studiedWith(38)).toBe('Studied together with 38 other diseases');
  });
  // The panel's heading and the box that follows the pointer both print it,
  // and neither has a sentence for "none".
  it('is never asked about a disease studied with no other', () => {
    const { diseases: rows, connCounts } = processData(diseases, connections);
    for (let i = 0; i < rows.length; i++) expect(connCounts.get(i), rows[i].id).toBeGreaterThan(0);
  });
});
