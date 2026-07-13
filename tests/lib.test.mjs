import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FRAMEWORKS, normalizeGrade, gradeBand, slugify, writeJson, readJson } from '../scripts/lib.mjs';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

test('FRAMEWORKS registry has the exact verified set counts', () => {
  const byId = Object.fromEntries(FRAMEWORKS.map(f => [f.id, f]));
  assert.deepEqual(Object.keys(byId).sort(), ['ccss-ela', 'ccss-math', 'ngss']);
  assert.equal(byId['ccss-math'].setIds.length, 14);
  assert.equal(byId['ccss-ela'].setIds.length, 11);
  assert.equal(byId['ngss'].setIds.length, 8);
  for (const f of FRAMEWORKS)
    for (const id of f.setIds)
      assert.ok(id.startsWith(`${f.jurisdiction}_${f.document}_`), id);
});

test('normalizeGrade', () => {
  assert.equal(normalizeGrade('grade-k'), 'K');
  assert.equal(normalizeGrade('grade-01'), '1');
  assert.equal(normalizeGrade('grade-08'), '8');
  assert.equal(normalizeGrade('grades-06-07-08'), '6-8');
  assert.equal(normalizeGrade('grades-09-10-11-12'), '9-12');
  assert.equal(normalizeGrade('grades-09-10'), '9-10');
  assert.equal(normalizeGrade('grades-11-12'), '11-12');
  assert.equal(normalizeGrade('high-school-statistics-and-probability'), '9-12');
});

test('gradeBand merges to min-max band', () => {
  assert.equal(gradeBand(['4']), '4');
  assert.equal(gradeBand(['6', '7', '8']), '6-8');
  assert.equal(gradeBand(['6-8', '7']), '6-8');
  assert.equal(gradeBand(['K', '3', '9-12']), 'K-12');
});

test('slugify', () => {
  assert.equal(slugify('Matter and Its Interactions'), 'matter-and-its-interactions');
  assert.equal(slugify("Earth's Systems"), 'earth-s-systems');
});

test('writeJson sorts keys recursively and ends with newline', () => {
  const dir = mkdtempSync(join(tmpdir(), 'st-'));
  const p = join(dir, 'x.json');
  writeJson(p, { b: 1, a: { d: [ { z: 1, y: 2 } ], c: 3 } });
  const text = readFileSync(p, 'utf8');
  assert.ok(text.endsWith('\n'));
  assert.ok(text.indexOf('"a"') < text.indexOf('"b"'));
  assert.ok(text.indexOf('"y"') < text.indexOf('"z"'));
  assert.deepEqual(readJson(p), { a: { c: 3, d: [{ y: 2, z: 1 }] }, b: 1 });
});
