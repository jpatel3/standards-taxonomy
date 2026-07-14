import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { readJson } from './lib.mjs';

const payload = {
  frameworks: readJson('data/frameworks.json').frameworks,
  standards: {
    ngss: readJson('data/standards/ngss.json').standards,
    'ccss-math': readJson('data/standards/ccss-math.json').standards,
    'ccss-ela': readJson('data/standards/ccss-ela.json').standards,
  },
  dimensions: readJson('data/extensions/ngss-dimensions.json'),
  anchors: readJson('data/extensions/ccss-ela-anchors.json'),
  crosswalks: readJson('data/crosswalks.json'),
  counts: readJson('data/manifest.json').counts,
};

const tpl = readFileSync('docs/explorer-template.html', 'utf8');
if (!tpl.includes('/*__DATA__*/null')) throw new Error('template missing data token /*__DATA__*/null');

// Inline the payload; escape any </script sequences so the closing tag can't break out of the script block.
const json = JSON.stringify(payload).replace(/<\/script/gi, '<\\/script');
const fragment = tpl.replace('/*__DATA__*/null', json);

mkdirSync('dist', { recursive: true });
writeFileSync('dist/artifact.html', fragment);

writeFileSync(
  'docs/index.html',
  `<!doctype html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n</head>\n<body>\n${fragment}\n</body>\n</html>\n`,
);

console.log(`explorer built: docs/index.html (${(fragment.length / 1024 / 1024).toFixed(1)} MB fragment)`);
