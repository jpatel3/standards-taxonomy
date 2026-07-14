// Generates data/corrections.json: PE `statement` corrections sourced from
// the live nextgenscience.org pages, superseding data/standards/ngss.json's
// text (a 2013 ASN/Common Standards Project export that has since drifted
// from the site's post-2013 errata).
//
// This is a *report generator*, not part of the regular pipeline: it reads
// the cached PE pages under raw/ngss-pages/ (populated by `npm run
// crosswalks`, git-ignored) and reuses the same statement parser Task 7
// wrote for report-only verification (scripts/crosswalks-lib.mjs). Running
// this script requires the page cache to exist; `npm run transform` never
// runs this script itself — it only consumes the committed
// data/corrections.json output, so a fresh checkout without raw/ngss-pages/
// can still regenerate ngss.json deterministically with corrections applied.
import { existsSync, readFileSync } from 'node:fs';
import { readJson, writeJson } from './lib.mjs';
import { peUrl, parseStatement, normalizeText } from './crosswalks-lib.mjs';

const ngss = readJson('data/standards/ngss.json').standards;
const byId = Object.fromEntries(ngss.map(s => [s.id, s]));
const pes = ngss.filter(s => s.level === 'performance-expectation');

const corrections = [];
let pagesRead = 0;
let missingPages = 0;

for (const pe of pes) {
  const cache = `raw/ngss-pages/${pe.id}.html`;
  if (!existsSync(cache)) { missingPages++; continue; }
  pagesRead++;
  const html = readFileSync(cache, 'utf8');
  const official = parseStatement(html, pe.id);
  if (!official) continue;
  if (normalizeText(official) === normalizeText(pe.statement)) continue;

  const topic = byId[pe.parent]?.statement ?? '';
  corrections.push({
    id: pe.id,
    field: 'statement',
    replaced: pe.statement,
    official,
    source: peUrl(pe.id, topic),
  });
}

corrections.sort((a, b) => a.id.localeCompare(b.id));
writeJson('data/corrections.json', { corrections });

console.log(`pages read: ${pagesRead}/${pes.length} (${missingPages} not cached)`);
console.log(`corrections written: ${corrections.length}`);
for (const c of corrections) console.log(`- ${c.id}`);
