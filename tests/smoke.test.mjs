import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';

test('package.json declares ESM and test script', () => {
  const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  assert.equal(pkg.type, 'module');
  assert.match(pkg.scripts.test, /node --test/);
});

test('expected directories exist', () => {
  for (const d of ['data/standards', 'data/extensions', 'schema', 'scripts', 'docs', 'media'])
    assert.ok(existsSync(new URL(`../${d}`, import.meta.url)), `${d} missing`);
});
