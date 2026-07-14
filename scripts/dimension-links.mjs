import { existsSync, readFileSync } from 'node:fs';
import { readJson, writeJson } from './lib.mjs';
import { parseFoundationBoxes, normalizeText } from './crosswalks-lib.mjs';

const ngss = readJson('data/standards/ngss.json').standards;
const pes = ngss.filter(s => s.level === 'performance-expectation');
const ext = readJson('data/extensions/ngss-dimensions.json');
const dims = ext.dimensions;

// Maps a PE's own grade (single grade or band) to the coarser grade-band
// tokens used by the dimensions catalog (K-2, 3-5, 6-8, 9-12).
function bandFor(grade) {
  if (['K', '1', '2', 'K-2'].includes(grade)) return 'K-2';
  if (['3', '4', '5', '3-5'].includes(grade)) return '3-5';
  if (grade === '6-8') return '6-8';
  if (grade === '9-12') return '9-12';
  return null;
}

// SEP / CCC: exact normalized-description match against the catalog.
const byNormDesc = { sep: new Map(), ccc: new Map() };
for (const d of dims) {
  if (d.type !== 'sep' && d.type !== 'ccc') continue;
  const key = normalizeText(d.description);
  const arr = byNormDesc[d.type].get(key) ?? [];
  arr.push(d.id);
  byNormDesc[d.type].set(key, arr);
}

// DCI: grouped by code prefix (e.g. "PS1.A") for both the substring-text
// match and the code+grade-band fallback.
const dciByCode = new Map();
for (const d of dims) {
  if (d.type !== 'dci') continue;
  const code = d.id.match(/^DCI\.([A-Za-z]+\d?\.[A-Z])\./)?.[1];
  if (!code) { console.log(`WARN: could not extract DCI code from id ${d.id}`); continue; }
  const arr = dciByCode.get(code) ?? [];
  arr.push(d);
  dciByCode.set(code, arr);
}

const links = [];
const unmatchedSep = new Map();
const unmatchedCcc = new Map();
const unmatchedDci = [];
let pagesRead = 0;

for (const pe of pes) {
  const cache = `raw/ngss-pages/${pe.id}.html`;
  if (!existsSync(cache)) continue;
  pagesRead++;
  const html = readFileSync(cache, 'utf8');
  const { sep, dci, ccc } = parseFoundationBoxes(html);
  const dimensionIds = new Set();

  for (const text of sep) {
    const ids = byNormDesc.sep.get(normalizeText(text));
    if (ids) ids.forEach(id => dimensionIds.add(id));
    else unmatchedSep.set(text, (unmatchedSep.get(text) ?? 0) + 1);
  }
  for (const text of ccc) {
    const ids = byNormDesc.ccc.get(normalizeText(text));
    if (ids) ids.forEach(id => dimensionIds.add(id));
    else unmatchedCcc.set(text, (unmatchedCcc.get(text) ?? 0) + 1);
  }
  for (const { code, texts } of dci) {
    const candidates = dciByCode.get(code) ?? [];
    const boxNorm = normalizeText(texts.join(' '));
    const textMatches = candidates.filter(d => boxNorm.includes(normalizeText(d.description)));
    if (textMatches.length) {
      textMatches.forEach(d => dimensionIds.add(d.id));
    } else {
      // Fallback per addendum: code-prefix + grade-band match (text match failed,
      // e.g. the page box wording drifted from the catalog's stored text).
      const band = bandFor(pe.grade);
      const bandMatches = candidates.filter(d => band && d.id.includes(band));
      if (bandMatches.length) bandMatches.forEach(d => dimensionIds.add(d.id));
      else unmatchedDci.push({ pe: pe.id, code, texts });
    }
  }

  if (dimensionIds.size) links.push({ pe: pe.id, dimensions: [...dimensionIds].sort() });
}

links.sort((a, b) => a.pe.localeCompare(b.pe));
writeJson('data/extensions/ngss-dimensions.json', { dimensions: dims, links });

const coverage = (100 * links.length / pes.length).toFixed(1);
console.log(`pages read: ${pagesRead}/${pes.length}`);
console.log(`PEs with >=1 dimension link: ${links.length}/${pes.length} (${coverage}%)`);
console.log(`unmatched SEP texts (${unmatchedSep.size}):`, [...unmatchedSep.entries()]);
console.log(`unmatched CCC texts (${unmatchedCcc.size}):`, [...unmatchedCcc.entries()]);
console.log(`unmatched DCI code/PE (${unmatchedDci.length}):`, unmatchedDci);
