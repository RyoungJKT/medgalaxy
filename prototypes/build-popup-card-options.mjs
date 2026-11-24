// prototypes/build-popup-card-options.mjs
// Builds prototypes/popup-card-options.html: three candidate designs for the
// card shown beside a selected disease, drawn with the site's real figures and
// the site's own plain-word helpers, so no wording or number in the gallery
// can drift from what the app would print. Also builds
// prototypes/popup-card-font-options.html: option 1 in six type styles.
//
//   npx vite-node prototypes/build-popup-card-options.mjs
//
// The output is one self-contained page (data inline). It is a prototype for
// choosing a design; nothing in src/ reads it.
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import diseasesRaw from '../data/diseases.json';
import connections from '../data/connections.json';
import { processData } from '../src/utils/helpers';
import { CC, CL } from '../src/utils/constants';
import { glossOf, plainName } from '../src/content/plainWords';
import { isShortName } from '../src/content/shortNames';
import { perDeath, decadeTrend } from '../src/utils/storyTiming';
import { fmtFull, fmtWord } from '../src/utils/captions';
import { ringGroup, GROUP } from '../src/utils/lookState';
import { isNoGlobalEstimate } from '../src/utils/mortalityLabel';

const here = path.dirname(fileURLToPath(import.meta.url));
const { diseases, displayEdges } = processData(diseasesRaw, connections);

// The comparisons today's card makes (src/components/ui/CompareCards.jsx),
// copied rule for rule so option 2 shows the same pairs the app shows now.
function comparisons(idx) {
  const disease = diseases[idx];
  const used = new Set([idx]);
  const pick = (fn) => {
    let best = null, bestScore = -Infinity;
    for (let i = 0; i < diseases.length; i++) {
      if (used.has(i)) continue;
      const score = fn(diseases[i], i);
      if (score !== null && score > bestScore) { best = i; bestScore = score; }
    }
    if (best !== null) used.add(best);
    return best;
  };
  let more = null, deadlier = null;
  if (disease.mortality > 0) {
    const selM = disease.mortality, selP = disease.papers;
    more = pick((d) => {
      if (d.mortality <= 0) return null;
      const mRatio = d.mortality / selM;
      if (mRatio < 0.2 || mRatio > 5) return null;
      if (d.papers <= selP) return null;
      return d.papers / selP;
    });
  }
  const selNoEst = isNoGlobalEstimate(disease.mortalitySource);
  const selNoNum = selNoEst || !(disease.mortality > 0);
  if (disease.papers > 0) {
    const selP = disease.papers, selM = disease.mortality;
    deadlier = pick((d) => {
      if (d.mortality <= 0) return null;
      if (isNoGlobalEstimate(d.mortalitySource)) return null;
      const pRatio = d.papers / selP;
      if (pRatio < 0.2 || pRatio > 5) return null;
      if (selM > 0 && d.mortality <= selM) return null;
      return selM > 0 ? d.mortality / selM : d.mortality;
    });
  }
  const links = displayEdges
    .filter((e) => !e.termOverlap)
    .filter((e) => e.si === idx || e.ti === idx)
    .map((e) => ({ i: e.si === idx ? e.ti : e.si, sp: e.sharedPapers }))
    .sort((a, b) => b.sp - a.sp)
    .filter((cn) => !used.has(cn.i))
    .slice(0, 2)
    .map((cn) => ({ i: cn.i, sp: cn.sp, spf: fmtFull(cn.sp) }));
  return { more, deadlier, selNoNum, selNoEst, links };
}

const rows = diseases.map((d, i) => {
  const group = ringGroup(d);
  const hasRatio = d.mortality > 0 && d.papers > 0;
  // The picture: the same rounding as perDeath(), so the symbols drawn always
  // match the sentence above them.
  let n = null, side = null;
  if (hasRatio) {
    const r = d.papers / d.mortality;
    n = Math.round(r >= 1 ? r : 1 / r);
    if (n <= 1) { n = 1; side = 'even'; } else side = r >= 1 ? 'papers' : 'deaths';
  }
  return {
    // `name` is the short form the stories show (no parenthesis), for sentences
    // and rows; the card's heading keeps the full label.
    i, id: d.id, label: d.label, name: plainName(d), gloss: glossOf(d),
    // A bare abbreviation (COPD, ALS) gets its plain description beside it.
    short: isShortName(d),
    color: CC[d.category], cat: CL[d.category],
    papers: d.papers, pf: fmtFull(d.papers),
    deaths: d.mortality, dw: d.mortality > 0 ? fmtWord(d.mortality) : null,
    group, per: perDeath(d, true), n, side,
    trend: decadeTrend(d.trend, '').trim(), trendDir: Math.sign(d.trend || 0),
    onLine: group === GROUP.GLOBAL && hasRatio,
    ratio: hasRatio ? d.papers / d.mortality : null,
    ...comparisons(i),
  };
});

// The line-up: every disease with a worldwide death count, least research for
// its deaths first.
const line = rows.filter((r) => r.onLine).map((r) => ({ i: r.i, r: r.ratio })).sort((a, b) => a.r - b.r);

const quick = ['alzheimers-disease', 'sepsis', 'leprosy', 'cystic-fibrosis', 'sleeping-sickness', 'migraine', 'buruli-ulcer']
  .filter((id) => rows.some((r) => r.id === id));

const data = JSON.stringify({ rows, line, quick }).replace(/</g, '\\u003c');
// Two pages share the data: the three options, and option 1 in six type styles.
for (const name of ['popup-card-options', 'popup-card-font-options']) {
  const template = readFileSync(path.join(here, `${name}.template.html`), 'utf8');
  if (!template.includes('/*__DATA__*/null')) throw new Error(`${name}: template has no data slot`);
  const out = path.join(here, `${name}.html`);
  writeFileSync(out, template.replace('/*__DATA__*/null', () => data));
  console.log(`wrote ${path.relative(process.cwd(), out)}: ${rows.length} diseases, ${line.length} on the line, ${(data.length / 1024).toFixed(0)} KB of data`);
}
