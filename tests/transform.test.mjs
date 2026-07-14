import { test } from 'node:test';
import assert from 'node:assert/strict';
import { transformFramework, applyCorrections } from '../scripts/transform.mjs';
import { readJson, FRAMEWORKS } from '../scripts/lib.mjs';

const mathFw = FRAMEWORKS.find(f => f.id === 'ccss-math');
const ngssFw = FRAMEWORKS.find(f => f.id === 'ngss');

test('math fixture: hierarchy, derived cluster id, component linkage', () => {
  const { standards } = transformFramework(mathFw, [{ setSlug: 'grade-06', data: readJson('tests/fixtures/mini-math-set.json') }]);
  const byId = Object.fromEntries(standards.map(s => [s.id, s]));
  const cluster = byId['CCSS.Math.Content.6.RP.A'];
  assert.ok(cluster, 'derived cluster id exists');
  assert.equal(cluster.parent, 'CCSS.Math.Content.6.RP');
  assert.deepEqual(cluster.children, ['CCSS.Math.Content.6.RP.A.1', 'CCSS.Math.Content.6.RP.A.2']);
  const std = byId['CCSS.Math.Content.6.RP.A.2'];
  assert.deepEqual(std.path, ['CCSS.Math.Content.6.RP', 'CCSS.Math.Content.6.RP.A']);
  assert.equal(std.grade, '6');
  assert.equal(std.subject, 'math');
  assert.equal(std.framework, 'ccss-math');
  assert.equal(byId['CCSS.Math.Content.6.RP.A.2.a'].parent, 'CCSS.Math.Content.6.RP.A.2');
});

test('ngss fixture: group dropped, PE reparented to topic, foundations to extension, notes from comments', () => {
  const { standards, dimensions } = transformFramework(ngssFw, [{ setSlug: 'grades-06-07-08', data: readJson('tests/fixtures/mini-ngss-set.json') }]);
  const byId = Object.fromEntries(standards.map(s => [s.id, s]));
  assert.deepEqual(Object.keys(byId).sort(), ['MS-PS1', 'MS-PS1-1']);
  assert.equal(byId['MS-PS1-1'].parent, 'MS-PS1');
  assert.deepEqual(byId['MS-PS1'].children, ['MS-PS1-1']);
  assert.equal(byId['MS-PS1-1'].grade, '6-8');
  assert.match(byId['MS-PS1-1'].notes, /Clarification Statement/);
  assert.match(byId['MS-PS1-1'].notes, /Assessment Boundary/);
  assert.equal(dimensions.dimensions.length, 2);
  assert.deepEqual(dimensions.links, [{ pe: 'MS-PS1-1', dimensions: ['PS1.A.6-8.1', 'SEP.2.6-8.3'] }]);
  assert.equal(dimensions.dimensions.find(d => d.id === 'SEP.2.6-8.3').type, 'sep');
});

test('ngss standalone SEP/CCC/DCI catalog tree (real API shape): leaf captured as dimension, no bogus PE link', () => {
  const raw = readJson('tests/fixtures/mini-ngss-set.json');
  const catalogSet = {
    ...raw,
    standards: {
      ...raw.standards,
      R: { id: 'R', asnIdentifier: 'SR', position: 6000, depth: 0, parentId: null, ancestorIds: [], statementNotation: 'SEP', description: 'Science and Engineering Practices' },
      M1: { id: 'M1', asnIdentifier: 'SM1', position: 7000, depth: 1, parentId: 'R', ancestorIds: ['R'], statementNotation: 'SEP.7', description: 'Planning and Carrying Out Investigations' },
      M2: { id: 'M2', asnIdentifier: 'SM2', position: 8000, depth: 2, parentId: 'M1', ancestorIds: ['M1', 'R'], statementNotation: 'SEP.7.6-8', description: 'Planning and carrying out investigations in 6-8 builds on...' },
      L1: { id: 'L1', asnIdentifier: 'SL1', position: 9000, depth: 3, parentId: 'M2', ancestorIds: ['M2', 'M1', 'R'], statementNotation: 'SEP.7.6-8.1', description: 'Plan an investigation individually and collaboratively.' },
    },
  };

  const { dimensions } = transformFramework(ngssFw, [{ setSlug: 'grades-06-07-08', data: catalogSet }]);
  const dimIds = dimensions.dimensions.map(d => d.id);
  assert.ok(dimIds.includes('SEP.7.6-8.1'), 'standalone catalog leaf captured as a dimension');
  assert.ok(!dimIds.includes('SEP.7.6-8'), 'grade-band header not captured as a dimension');
  assert.ok(!dimIds.includes('SEP.7'), 'category header not captured as a dimension');
  assert.ok(!dimIds.includes('SEP'), 'catalog root not captured as a dimension');
  // No PE links this standalone leaf, since it isn't nested under a PE.
  assert.ok(!dimensions.links.some(l => l.dimensions.includes('SEP.7.6-8.1')));
  // The original PE-nested foundation elements from the base fixture still link normally.
  assert.deepEqual(dimensions.links.find(l => l.pe === 'MS-PS1-1').dimensions, ['PS1.A.6-8.1', 'SEP.2.6-8.3']);
});

test('duplicate notations across sets merge with grade band', () => {
  const raw = readJson('tests/fixtures/mini-math-set.json');
  const { standards } = transformFramework(mathFw, [
    { setSlug: 'grade-06', data: raw },
    { setSlug: 'grade-07', data: raw },
  ]);
  const std = standards.find(s => s.id === 'CCSS.Math.Content.6.RP.A.1');
  assert.equal(std.grade, '6-7');
  assert.equal(standards.filter(s => s.id === 'CCSS.Math.Content.6.RP.A.1').length, 1);
});

test('applyCorrections replaces a matching id+field statement in place and reports how many applied', () => {
  const { standards } = transformFramework(ngssFw, [{ setSlug: 'grades-06-07-08', data: readJson('tests/fixtures/mini-ngss-set.json') }]);
  const before = standards.find(s => s.id === 'MS-PS1-1').statement;

  const applied = applyCorrections(standards, [
    { id: 'MS-PS1-1', field: 'statement', replaced: before, official: 'Corrected official statement text.', source: 'https://www.nextgenscience.org/pe/ms-ps1-1-matter-and-its-interactions' },
    { id: 'NO-SUCH-PE', field: 'statement', replaced: 'x', official: 'y', source: 'https://example.com' },
  ]);

  assert.equal(applied, 1, 'only the matching id applies; an id absent from these standards is a no-op');
  assert.equal(standards.find(s => s.id === 'MS-PS1-1').statement, 'Corrected official statement text.');
  // Unrelated fields/ids are untouched.
  assert.equal(standards.find(s => s.id === 'MS-PS1').children.length, 1);
});

test('parent cycle in path building throws naming the offending id, instead of looping forever', () => {
  const cyclicSet = {
    id: 'cyclic-test-set',
    title: 'Grade 6',
    subject: 'Mathematics',
    standards: {
      A1: {
        id: 'A1', asnIdentifier: 'SA1', position: 1000, depth: 0,
        parentId: 'B1', ancestorIds: ['B1'],
        statementNotation: 'CCSS.Math.Content.6.X', statementLabel: 'Standard',
        description: 'A points at B', comments: [],
      },
      B1: {
        id: 'B1', asnIdentifier: 'SB1', position: 2000, depth: 0,
        parentId: 'A1', ancestorIds: ['A1'],
        statementNotation: 'CCSS.Math.Content.6.Y', statementLabel: 'Standard',
        description: 'B points at A', comments: [],
      },
    },
  };

  assert.throws(
    () => transformFramework(mathFw, [{ setSlug: 'grade-06', data: cyclicSet }]),
    err => err instanceof Error && /CCSS\.Math\.Content\.6\.[XY]/.test(err.message),
  );
});
