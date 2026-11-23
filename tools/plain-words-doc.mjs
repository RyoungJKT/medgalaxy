// Writes docs/content/plain-words.md from src/content/plainWords.js and the data.
// Run: npx vite-node tools/plain-words-doc.mjs
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { PLAIN, CATEGORY_WORDS } from '../src/content/plainWords.js';
import { CATS, CL } from '../src/utils/constants.js';
const root = fileURLToPath(new URL('../', import.meta.url));
const d = JSON.parse(fs.readFileSync(root + 'data/diseases.json', 'utf8'));
const ins = JSON.parse(fs.readFileSync(root + 'data/disease-insights.json', 'utf8'));
const esc = (s) => String(s ?? '').replace(/\|/g, '\\|');
let out = `# Plain words for every disease

Generated: regenerate with \`npx vite-node tools/plain-words-doc.mjs\` after any change to the glosses.

Each disease has a short plain description (the "gloss") that a story shows under the disease's name, for a viewer with no science or medical background. The gloss is a simplification of what the site already says: the \`description\` in \`data/diseases.json\` and the \`whatItIs\` in \`data/disease-insights.json\`. It may say less than they do, never more.

Source of truth: \`src/content/plainWords.js\`. This page is a reading copy of that file beside the data.

Rules for every gloss: 12 to 48 characters (it sits on one line under the name), starts lower case unless it starts with a proper noun, no full stop, reads correctly after "<name>: ", describes the disease and not the patient, and uses none of the clinical words listed in \`tests/plainWords.test.js\`.

A "plain name" is set only where the data's label is hard to show in a story; otherwise the label is shown.

A disease not in the list falls back to its category phrase:

| category | fallback |
|---|---|
${CATS.map((c) => `| ${CL[c]} | ${CATEGORY_WORDS[c]} |`).join('\n')}

`;
for (const c of CATS) {
  const rows = d.filter((r) => r.category === c).sort((a, b) => a.label.localeCompare(b.label));
  out += `## ${CL[c]} (${rows.length})\n\n| label | plain name | gloss | description (site) | what it is (site) |\n|---|---|---|---|---|\n`;
  for (const r of rows) {
    const p = PLAIN[r.id] || {};
    out += `| ${esc(r.label)} | ${esc(p.name || '')} | ${esc(p.gloss)} | ${esc(r.description)} | ${esc(ins[r.id]?.whatItIs)} |\n`;
  }
  out += '\n';
}
fs.writeFileSync(root + 'docs/content/plain-words.md', out);
console.log('rows', d.length);
