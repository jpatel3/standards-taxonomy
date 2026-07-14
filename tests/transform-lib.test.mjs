import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deriveIds, classifyNgss, dimensionType, levelFor, deriveHierarchyLevels } from '../scripts/transform-lib.mjs';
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

test('deriveIds does not let a no-notation parent steal a descendant\'s verbatim notation id (order-independent)', () => {
  const parent = { id: 'P', asnIdentifier: 'S500', depth: 0, parentId: null, ancestorIds: [], statementNotation: null, description: 'cluster' };
  const child = { id: 'C', asnIdentifier: 'S501', depth: 1, parentId: 'P', ancestorIds: ['P'], statementNotation: 'CCSS.Math.Content.6.RP.A.1', description: 'standard' };

  const idsParentFirst = deriveIds([parent, child], new Set());
  const idsChildFirst = deriveIds([child, parent], new Set());

  // Child must always get its verbatim notation, and the parent must never steal it.
  assert.equal(idsParentFirst.get('C'), 'CCSS.Math.Content.6.RP.A.1');
  assert.equal(idsParentFirst.get('P'), 'asn:S500');

  assert.equal(idsChildFirst.get('C'), 'CCSS.Math.Content.6.RP.A.1');
  assert.equal(idsChildFirst.get('P'), 'asn:S500');

  // Result must not depend on processing order.
  assert.deepEqual(
    [...idsParentFirst.entries()].sort(),
    [...idsChildFirst.entries()].sort(),
  );
});

test('deriveIds common-prefix derivation is segment-aware (no mid-token truncation)', () => {
  const parent = { id: 'P2', asnIdentifier: 'S510', depth: 0, parentId: null, ancestorIds: [], statementNotation: null, description: 'cluster' };
  const child1 = { id: 'C1', asnIdentifier: 'S511', depth: 1, parentId: 'P2', ancestorIds: ['P2'], statementNotation: 'CCSS.Math.Content.6.RP.A.1', description: '' };
  const child2 = { id: 'C2', asnIdentifier: 'S512', depth: 1, parentId: 'P2', ancestorIds: ['P2'], statementNotation: 'CCSS.Math.Content.6.RB.A.2', description: '' };

  const ids = deriveIds([parent, child1, child2], new Set());
  const derived = ids.get('P2');

  // Must land on a whole dot-segment boundary, never mid-token (e.g. the old
  // buggy "CCSS.Math.Content.6.R"), or fall back to asn:.
  assert.notEqual(derived, 'CCSS.Math.Content.6.R');
  assert.ok(
    /^asn:/.test(derived) || /^[A-Za-z0-9]+(\.[A-Za-z0-9]+)*$/.test(derived),
    `expected segment-boundary id or asn: fallback, got ${derived}`,
  );
  assert.equal(derived, 'CCSS.Math.Content.6');
});

test('classifyNgss', () => {
  const byGuid = Object.fromEntries(ngss.map(r => [r.id, r]));
  assert.equal(classifyNgss(byGuid.N1, ngss), 'topic');
  assert.equal(classifyNgss(byGuid.N2, ngss), 'group');
  assert.equal(classifyNgss(byGuid.N3, ngss), 'pe');
  assert.equal(classifyNgss(byGuid.N4, ngss), 'foundation');
});

// The real NGSS API export has SEP/CCC/DCI foundation-box catalogs as their
// own standalone trees (rooted at a depth-0 "SEP"/"CCC"/"DCI" node), entirely
// disconnected from individual PEs — unlike the mini-ngss-set fixture above,
// which models foundation elements as direct depth-3 children of a PE. Only
// the leaf statements (no children of their own) should count as dimensions;
// the SEP/CCC/DCI root and its mid-level category/grade-band nodes should not.
test('classifyNgss recognizes standalone SEP/CCC/DCI catalog trees (real API shape)', () => {
  const catalog = [
    { id: 'R', asnIdentifier: 'S1', depth: 0, parentId: null, ancestorIds: [], statementNotation: 'SEP', statementLabel: null, description: 'Science and Engineering Practices' },
    { id: 'M1', asnIdentifier: 'S2', depth: 1, parentId: 'R', ancestorIds: ['R'], statementNotation: 'SEP.7', statementLabel: null, description: 'Planning and Carrying Out Investigations' },
    { id: 'M2', asnIdentifier: 'S3', depth: 2, parentId: 'M1', ancestorIds: ['M1', 'R'], statementNotation: 'SEP.7.K-2', statementLabel: null, description: 'Planning and carrying out investigations in K-2 builds on prior experiences' },
    { id: 'L1', asnIdentifier: 'S4', depth: 3, parentId: 'M2', ancestorIds: ['M2', 'M1', 'R'], statementNotation: 'SEP.7.K-2.2', statementLabel: null, description: 'Make observations to collect data.' },
  ];
  assert.equal(classifyNgss(catalog[0], catalog), 'other'); // SEP root itself
  assert.equal(classifyNgss(catalog[1], catalog), 'other'); // category header
  assert.equal(classifyNgss(catalog[2], catalog), 'other'); // grade-band header
  assert.equal(classifyNgss(catalog[3], catalog), 'foundation'); // leaf bullet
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

test('deriveHierarchyLevels orders levels root -> leaf by shallowest observed depth, ties broken alphabetically', () => {
  // Mirrors real ccss-math shape: two depth-0 roots ("category-or-domain" for
  // HS categories, "domain" for grade-band domains) that both eventually
  // reach "standard" then "component"; "cluster" only appears under "domain".
  const standards = [
    { level: 'domain', path: [] },
    { level: 'category-or-domain', path: [] },
    { level: 'cluster', path: ['x'] },
    { level: 'standard', path: ['x', 'y'] }, // via domain -> cluster -> standard
    { level: 'standard', path: ['z'] }, // via category-or-domain -> standard directly
    { level: 'component', path: ['x', 'y', 'z'] },
  ];
  assert.deepEqual(
    deriveHierarchyLevels(standards),
    ['category-or-domain', 'domain', 'cluster', 'standard', 'component'],
  );
});

test('deriveHierarchyLevels: single-branch tree (e.g. NGSS) yields depth order', () => {
  const standards = [
    { level: 'performance-expectation', path: ['MS-PS1'] },
    { level: 'disciplinary-core-idea', path: [] },
  ];
  assert.deepEqual(deriveHierarchyLevels(standards), ['disciplinary-core-idea', 'performance-expectation']);
});

test('deriveHierarchyLevels: empty input yields empty array', () => {
  assert.deepEqual(deriveHierarchyLevels([]), []);
});
