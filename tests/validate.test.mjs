import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { writeJson } from '../scripts/lib.mjs';
import { validate } from '../scripts/validate.mjs';

function makeDataset(dir, mutate = x => x) {
  const std = (id, extra = {}) => ({ id, framework: 'ngss', grade: '6-8', subject: 'science', level: 'performance-expectation', path: [], parent: null, children: [], statement: 'S', notes: null, ...extra });
  const d = mutate({
    'frameworks.json': { frameworks: [{ id: 'ngss', name: 'N', publisher: 'P', subject: 'science', license: 'L', hierarchyLevels: ['topic', 'performance-expectation'], standardsFile: 'standards/ngss.json', extensionFiles: ['extensions/ngss-dimensions.json'], source: {} }, { id: 'ccss-math', name: 'M', publisher: 'P', subject: 'math', license: 'L', hierarchyLevels: ['standard'], standardsFile: 'standards/ccss-math.json', extensionFiles: [], source: {} }, { id: 'ccss-ela', name: 'E', publisher: 'P', subject: 'ela', license: 'L', hierarchyLevels: ['standard'], standardsFile: 'standards/ccss-ela.json', extensionFiles: ['extensions/ccss-ela-anchors.json'], source: {} }] },
    'standards/ngss.json': { framework: 'ngss', standards: [std('MS-PS1', { level: 'topic', children: ['MS-PS1-1'] }), std('MS-PS1-1', { parent: 'MS-PS1', path: ['MS-PS1'] })] },
    'standards/ccss-math.json': { framework: 'ccss-math', standards: [std('CCSS.Math.Content.6.RP.A.1', { framework: 'ccss-math', subject: 'math', grade: '6', level: 'standard' })] },
    'standards/ccss-ela.json': { framework: 'ccss-ela', standards: [std('CCSS.ELA-Literacy.RI.6.1', { framework: 'ccss-ela', subject: 'ela', grade: '6', level: 'standard' })] },
    'extensions/ngss-dimensions.json': { dimensions: [{ id: 'SEP.1', type: 'sep', description: 'D' }], links: [{ pe: 'MS-PS1-1', dimensions: ['SEP.1'] }] },
    'extensions/ccss-ela-anchors.json': { anchors: [std('CCSS.ELA-Literacy.CCRA.R.1', { framework: 'ccss-ela', subject: 'ela', grade: 'K-12', level: 'anchor' })], links: [{ standard: 'CCSS.ELA-Literacy.RI.6.1', anchor: 'CCSS.ELA-Literacy.CCRA.R.1', source: 'CCSS doc' }] },
    'crosswalks.json': { edges: [{ from: 'MS-PS1-1', to: 'CCSS.Math.Content.6.RP.A.1', type: 'ngss-ccss-connection', source: 'https://www.nextgenscience.org/pe/x' }] },
  });
  for (const [p, v] of Object.entries(d)) writeJson(join(dir, p), v);
  return dir;
}

test('valid mini dataset → no errors', () => {
  const dir = makeDataset(mkdtempSync(join(tmpdir(), 'val-')));
  const { errors } = validate({ dataDir: dir, checkCounts: false, checkManifest: false });
  assert.deepEqual(errors, []);
});

test('dangling parent → error', () => {
  const dir = makeDataset(mkdtempSync(join(tmpdir(), 'val-')), d => {
    d['standards/ngss.json'].standards[1].parent = 'NOPE';
    return d;
  });
  const { errors } = validate({ dataDir: dir, checkCounts: false, checkManifest: false });
  assert.ok(errors.some(e => e.includes('NOPE')), errors.join('\n'));
});

test('duplicate id → error', () => {
  const dir = makeDataset(mkdtempSync(join(tmpdir(), 'val-')), d => {
    d['standards/ccss-math.json'].standards.push(d['standards/ccss-math.json'].standards[0]);
    return d;
  });
  const { errors } = validate({ dataDir: dir, checkCounts: false, checkManifest: false });
  assert.ok(errors.some(e => /duplicate/i.test(e)), errors.join('\n'));
});

test('standard level not in framework\'s hierarchyLevels → error', () => {
  const dir = makeDataset(mkdtempSync(join(tmpdir(), 'val-')), d => {
    d['standards/ngss.json'].standards[0].level = 'bogus-level';
    return d;
  });
  const { errors } = validate({ dataDir: dir, checkCounts: false, checkManifest: false });
  assert.ok(errors.some(e => /hierarchyLevels/.test(e) && e.includes('bogus-level')), errors.join('\n'));
});

test('bad grade pattern → error', () => {
  const dir = makeDataset(mkdtempSync(join(tmpdir(), 'val-')), d => {
    d['standards/ngss.json'].standards[0].grade = 'sixth';
    return d;
  });
  const { errors } = validate({ dataDir: dir, checkCounts: false, checkManifest: false });
  assert.ok(errors.some(e => /grade/i.test(e)), errors.join('\n'));
});

// --- unexpected/missing field coverage across record shapes (Task 8 review fix) ---

test('unexpected field on a standard → error', () => {
  const dir = makeDataset(mkdtempSync(join(tmpdir(), 'val-')), d => {
    d['standards/ngss.json'].standards[0].bogus = 'x';
    return d;
  });
  const { errors } = validate({ dataDir: dir, checkCounts: false, checkManifest: false });
  assert.ok(errors.some(e => /unexpected/i.test(e) && e.includes('bogus')), errors.join('\n'));
});

test('missing required field on a standard → error', () => {
  const dir = makeDataset(mkdtempSync(join(tmpdir(), 'val-')), d => {
    delete d['standards/ngss.json'].standards[0].statement;
    return d;
  });
  const { errors } = validate({ dataDir: dir, checkCounts: false, checkManifest: false });
  assert.ok(errors.some(e => /missing/i.test(e) && e.includes('statement')), errors.join('\n'));
});

test('unexpected field on a crosswalk edge → error', () => {
  const dir = makeDataset(mkdtempSync(join(tmpdir(), 'val-')), d => {
    d['crosswalks.json'].edges[0].bogus = 'x';
    return d;
  });
  const { errors } = validate({ dataDir: dir, checkCounts: false, checkManifest: false });
  assert.ok(errors.some(e => /unexpected/i.test(e) && e.includes('bogus')), errors.join('\n'));
});

test('unexpected field on a frameworks entry → error', () => {
  const dir = makeDataset(mkdtempSync(join(tmpdir(), 'val-')), d => {
    d['frameworks.json'].frameworks[0].bogus = 'x';
    return d;
  });
  const { errors } = validate({ dataDir: dir, checkCounts: false, checkManifest: false });
  assert.ok(errors.some(e => /unexpected/i.test(e) && e.includes('bogus')), errors.join('\n'));
});

// --- corrections.json (extra file beyond the brief; conditional check) ---

test('mini dataset without corrections.json → no errors (file is optional)', () => {
  const dir = makeDataset(mkdtempSync(join(tmpdir(), 'val-')));
  const { errors } = validate({ dataDir: dir, checkCounts: false, checkManifest: false });
  assert.deepEqual(errors, []);
});

test('valid corrections.json → no errors', () => {
  const dir = makeDataset(mkdtempSync(join(tmpdir(), 'val-')));
  writeJson(join(dir, 'corrections.json'), {
    corrections: [{
      id: 'MS-PS1-1',
      field: 'statement',
      replaced: 'old text',
      official: 'S',
      source: 'https://www.nextgenscience.org/pe/ms-ps1-1',
    }],
  });
  const { errors } = validate({ dataDir: dir, checkCounts: false, checkManifest: false });
  assert.deepEqual(errors, []);
});

test('correction with dangling id → error', () => {
  const dir = makeDataset(mkdtempSync(join(tmpdir(), 'val-')));
  writeJson(join(dir, 'corrections.json'), {
    corrections: [{
      id: 'NOPE-1',
      field: 'statement',
      replaced: 'old text',
      official: 'S',
      source: 'https://www.nextgenscience.org/pe/nope-1',
    }],
  });
  const { errors } = validate({ dataDir: dir, checkCounts: false, checkManifest: false });
  assert.ok(errors.some(e => e.includes('NOPE-1')), errors.join('\n'));
});

test('correction whose official text does not match current statement → error', () => {
  const dir = makeDataset(mkdtempSync(join(tmpdir(), 'val-')));
  writeJson(join(dir, 'corrections.json'), {
    corrections: [{
      id: 'MS-PS1-1',
      field: 'statement',
      replaced: 'old text',
      official: 'This does not match the current statement',
      source: 'https://www.nextgenscience.org/pe/ms-ps1-1',
    }],
  });
  const { errors } = validate({ dataDir: dir, checkCounts: false, checkManifest: false });
  assert.ok(errors.some(e => /official/i.test(e) || /statement/i.test(e)), errors.join('\n'));
});

test('correction with wrong field → error', () => {
  const dir = makeDataset(mkdtempSync(join(tmpdir(), 'val-')));
  writeJson(join(dir, 'corrections.json'), {
    corrections: [{
      id: 'MS-PS1-1',
      field: 'notes',
      replaced: 'old text',
      official: 'S',
      source: 'https://www.nextgenscience.org/pe/ms-ps1-1',
    }],
  });
  const { errors } = validate({ dataDir: dir, checkCounts: false, checkManifest: false });
  assert.ok(errors.some(e => /field/i.test(e)), errors.join('\n'));
});

test('correction with bad source → error', () => {
  const dir = makeDataset(mkdtempSync(join(tmpdir(), 'val-')));
  writeJson(join(dir, 'corrections.json'), {
    corrections: [{
      id: 'MS-PS1-1',
      field: 'statement',
      replaced: 'old text',
      official: 'S',
      source: 'https://example.com/pe/ms-ps1-1',
    }],
  });
  const { errors } = validate({ dataDir: dir, checkCounts: false, checkManifest: false });
  assert.ok(errors.some(e => /source/i.test(e)), errors.join('\n'));
});

test('correction missing official field → error', () => {
  const dir = makeDataset(mkdtempSync(join(tmpdir(), 'val-')));
  writeJson(join(dir, 'corrections.json'), {
    corrections: [{
      id: 'MS-PS1-1',
      field: 'statement',
      replaced: 'old text',
      source: 'https://www.nextgenscience.org/pe/ms-ps1-1',
    }],
  });
  const { errors } = validate({ dataDir: dir, checkCounts: false, checkManifest: false });
  assert.ok(errors.some(e => /missing/i.test(e) && e.includes('official')), errors.join('\n'));
});
