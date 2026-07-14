import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { readJson, writeJson } from './lib.mjs';
import { peUrl, parseConnections, parseStatement, toCcssId, normalizeText } from './crosswalks-lib.mjs';

const ngss = readJson('data/standards/ngss.json').standards;
const byId = Object.fromEntries(ngss.map(s => [s.id, s]));
const pes = ngss.filter(s => s.level === 'performance-expectation');
const mathIds = new Set(readJson('data/standards/ccss-math.json').standards.map(s => s.id));
const elaIds = new Set(readJson('data/standards/ccss-ela.json').standards.map(s => s.id));
const sleep = ms => new Promise(r => setTimeout(r, ms));

mkdirSync('raw/ngss-pages', { recursive: true });
const edges = [];
let missPages = 0;
const unresolved = {};
const mismatches = [];

for (const pe of pes) {
  const topic = byId[pe.parent]?.statement ?? '';
  const url = peUrl(pe.id, topic);
  const cache = `raw/ngss-pages/${pe.id}.html`;
  let html;
  if (existsSync(cache)) {
    html = readFileSync(cache, 'utf8');
  } else {
    const res = await fetch(url, { headers: { 'User-Agent': 'standards-taxonomy-builder' } });
    await sleep(300);
    if (!res.ok) { console.log(`MISS ${res.status} ${url}`); missPages++; continue; }
    html = await res.text();
    writeFileSync(cache, html);
  }

  const { math, ela } = parseConnections(html);
  for (const [codes, subject, idSet] of [[math, 'math', mathIds], [ela, 'ela', elaIds]]) {
    for (const code of codes) {
      const to = toCcssId(code, subject);
      if (idSet.has(to)) edges.push({ from: pe.id, to, type: 'ngss-ccss-connection', source: url });
      else unresolved[to] = (unresolved[to] ?? 0) + 1;
    }
  }

  // Addendum B: report-only statement verification against the live page.
  const pageStatement = parseStatement(html, pe.id);
  if (pageStatement && normalizeText(pageStatement) !== normalizeText(pe.statement)) {
    mismatches.push({ id: pe.id, ours: pe.statement, page: pageStatement });
  }
}

edges.sort((a, b) => a.from.localeCompare(b.from) || a.to.localeCompare(b.to));
writeJson('data/crosswalks.json', { edges });

console.log(`edges: ${edges.length}; PEs with no page: ${missPages}/${pes.length}`);
const un = Object.entries(unresolved).sort((a, b) => b[1] - a[1]);
console.log(`unresolved codes (${un.length}):`, un.slice(0, 30));

console.log(`\nSTATEMENT MISMATCHES (${mismatches.length}):`);
for (const m of mismatches) {
  console.log(`- ${m.id}`);
  console.log(`  ours: ${m.ours}`);
  console.log(`  page: ${m.page}`);
}
