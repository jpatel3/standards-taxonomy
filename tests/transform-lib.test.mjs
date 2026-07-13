import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deriveIds, classifyNgss, dimensionType, levelFor } from '../scripts/transform-lib.mjs';
import { readJson } from '../scripts/lib.mjs';

const math = Object.values(readJson('tests/fixtures/mini-math-set.json').standards);
const ngss = Object.values(readJson('tests/fixtures/mini-ngss-set.json').standards);

test('deriveIds uses notation verbatim, derives cluster prefix, falls back to asn:', () => {
  const used = new Set();
  const ids = deriveIds(math, used);
  assert.equal(ids.get('G1'), 'CCSS.Math.Content.6.RP');
  assert.equal(ids.get('G2'), 'CCSS.Math.Content.6.RP.A'); // common prefix of 6.RP.A.1, 6.RP.A.2(.a)
  assert.equal(ids.get('G3'), 'CCSS.Math.Content.6.RP.A.1');
  const noNotationNoKids = [{ id: 'X1', asnIdentifier: 'S999', depth: 1, parentId: null, ancestorIds: [], statementNotation: null, description: 'orphan' }];
  assert.equal(deriveIds(noNotationNoKids, new Set()).get('X1'), 'asn:S999');
});

test('deriveIds resolves collisions deterministically', () => {
  const dupes = [
    { id: 'A', asnIdentifier: 'S1', depth: 0, parentId: null, ancestorIds: [], statementNotation: 'MP1', description: '' },
    { id: 'B', asnIdentifier: 'S2', depth: 0, parentId: null, ancestorIds: [], statementNotation: 'MP1', description: '' },
  ];
  const ids = deriveIds(dupes, new Set());
  assert.equal(ids.get('A'), 'MP1');
  assert.equal(ids.get('B'), 'MP1~S2');
});

test('classifyNgss', () => {
  const byGuid = Object.fromEntries(ngss.map(r => [r.id, r]));
  assert.equal(classifyNgss(byGuid.N1, ngss), 'topic');
  assert.equal(classifyNgss(byGuid.N2, ngss), 'group');
  assert.equal(classifyNgss(byGuid.N3, ngss), 'pe');
  assert.equal(classifyNgss(byGuid.N4, ngss), 'foundation');
});

test('dimensionType', () => {
  assert.equal(dimensionType('SEP.2.6-8.3'), 'sep');
  assert.equal(dimensionType('CCC.1.6-8.2'), 'ccc');
  assert.equal(dimensionType('PS1.A.6-8.1'), 'dci');
});

test('levelFor prefers statementLabel, falls back to depth name', () => {
  assert.equal(levelFor({ statementLabel: 'Performance Expectation', depth: 2 }, 'ngss'), 'performance-expectation');
  assert.equal(levelFor({ statementLabel: null, depth: 1 }, 'ccss-math'), 'cluster');
  assert.equal(levelFor({ statementLabel: null, depth: 9 }, 'ccss-ela'), 'node');
});
