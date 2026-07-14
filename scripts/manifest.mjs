import { createHash } from 'node:crypto';
import { readFileSync, existsSync } from 'node:fs';
import { readJson, writeJson } from './lib.mjs';

const FILES = ['frameworks.json', 'standards/ngss.json', 'standards/ccss-math.json', 'standards/ccss-ela.json', 'extensions/ngss-dimensions.json', 'extensions/ccss-ela-anchors.json', 'crosswalks.json'];
// corrections.json is optional (report-only output of scripts/statement-corrections.mjs;
// not produced by every pipeline run), so it's included only when present.
if (existsSync('data/corrections.json')) FILES.push('corrections.json');

const recordsOf = (p, j) => j.standards?.length ?? j.edges?.length ?? j.frameworks?.length ?? j.dimensions?.length ?? j.anchors?.length ?? j.corrections?.length ?? 0;

const files = {};
for (const p of FILES) {
  const buf = readFileSync(`data/${p}`);
  files[p] = { sha256: createHash('sha256').update(buf).digest('hex'), bytes: buf.length, records: recordsOf(p, readJson(`data/${p}`)) };
}
const ngss = readJson('data/standards/ngss.json').standards;
const counts = {
  'ngss-standards': ngss.length,
  'ngss-performance-expectations': ngss.filter(s => s.level === 'performance-expectation').length,
  'ccss-math-standards': readJson('data/standards/ccss-math.json').standards.length,
  'ccss-ela-standards': readJson('data/standards/ccss-ela.json').standards.length,
  'dimensions': readJson('data/extensions/ngss-dimensions.json').dimensions.length,
  'dimension-links': readJson('data/extensions/ngss-dimensions.json').links.length,
  'anchors': readJson('data/extensions/ccss-ela-anchors.json').anchors.length,
  'anchor-links': readJson('data/extensions/ccss-ela-anchors.json').links.length,
  'crosswalk-edges': readJson('data/crosswalks.json').edges.length,
};
if (existsSync('data/corrections.json')) counts.corrections = readJson('data/corrections.json').corrections.length;

writeJson('data/manifest.json', { version: '1.0.0', generated: new Date().toISOString().slice(0, 10), files, counts });
console.log('wrote data/manifest.json', counts);
