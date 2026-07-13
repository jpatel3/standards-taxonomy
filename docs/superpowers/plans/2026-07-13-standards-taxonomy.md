# standards-taxonomy Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a public, machine-readable taxonomy of NGSS + Common Core (Math, ELA) K-12 standards with validation tooling and a self-contained browsable explorer, published to GitHub (with Pages) and as a Claude artifact.

**Architecture:** A reproducible data pipeline (`fetch → transform → extensions → crosswalks → manifest → validate`) pulls official standards from the Common Standards Project API (plus nextgenscience.org PE pages for crosswalks), normalizes them into per-framework JSON files with a minimal shared core schema, and a build script inlines the data into a single-file HTML explorer.

**Tech Stack:** Node.js ≥ 18 (built-in `fetch`, `node:test`), zero npm dependencies. Plain JS ESM (`.mjs`). Vanilla HTML/CSS/JS explorer.

**Spec:** `docs/superpowers/specs/2026-07-13-standards-taxonomy-design.md` (approved). The spec's data model, licensing, and success criteria are binding.

## Global Constraints

- Repo root: `/Users/jpatel/Development/Claude/standards-taxonomy` (git repo already initialized, branch `main`).
- Node ≥ 18; **no npm dependencies** (runtime or dev). Tests use `node:test` + `node:assert`.
- All scripts are ESM `.mjs` under `scripts/`; shared helpers in `scripts/lib.mjs`.
- All data files: UTF-8 JSON, 2-space indent, **recursively sorted object keys**, trailing newline — always written via `writeJson()` from `lib.mjs` (stable git diffs).
- Core standard record fields (exactly these, per spec): `id`, `framework`, `grade`, `subject`, `level`, `path`, `parent`, `children`, `statement`, `notes`. Framework-specific data goes in `data/extensions/`, never in the core record.
- Standard `id` = official `statementNotation` verbatim when present (e.g. `MS-PS1-1`, `CCSS.Math.Content.6.RP.A.1`, `CCSS.ELA-Literacy.RL.6.1`).
- `raw/` and `node_modules/` are git-ignored. Everything in `data/` is committed.
- Crosswalk edges MUST carry a `source` URL citation; no invented mappings.
- Commit after every task (at minimum). Test commands: `npm test` runs `node --test tests/`.

## API facts (verified 2026-07-13, do not re-derive)

- Base: `https://api.commonstandardsproject.com/api/v1` — **no API key required**.
- `GET /standard_sets/{id}` → `{ data: { id, title, subject, educationLevels, license, document, standards: { [guid]: record } } }`.
- Record fields: `id` (GUID), `asnIdentifier`, `position` (sort order), `depth`, `parentId`, `ancestorIds`, `statementNotation` (official code or null), `statementLabel` (e.g. `"Performance Expectation"` or null), `listId`, `description` (statement text), `comments` (array; NGSS clarification statements + assessment boundaries live here), `exactMatch`, `altStatementNotation`.
- Official document set IDs follow `{jurisdictionId}_{documentId}_{setSlug}`:
  - CCSS jurisdiction `67810E9EF6944F9383DCC602A3484C23`; Math document `D10003FB`; ELA document `D10003FC`.
  - NGSS jurisdiction `71E5AA409D894EB0B43A8CD82F727BFE`; document `D2454348`.
  - Other sets under these jurisdictions are community-contributed — **exclude them**.
- NGSS grade-set structure: depth 0 = topic/DCI arrangement (notation like `MS-PS1`, label `Disciplinary Core Idea`), depth 1 = grouping node ("Students who demonstrate understanding can:"), depth 2 = PEs (label `Performance Expectation`), depth 3 = foundation elements (notations like `SEP.1.6-8.1`, `CCC.*`, DCI codes) — these feed the dimensions extension.
- CCSS ELA grade sets include the CCRA anchor standards (`CCSS.ELA-Literacy.CCRA.R.1` …) and the literacy-in-history/science strands (`RH`, `RST`, `WHST`) — anchors repeat identically in every grade set (dedupe by notation).
- CCSS Math grade sets include the Standards for Mathematical Practice (`CCSS.Math.Practice.MP1`-`MP8`) in every set (dedupe by notation).
- Math clusters and some grouping nodes have `statementNotation: null` — IDs must be derived (see Task 3).
- The API contains **no NGSS→CCSS connection data** (verified: zero records mention CCSS in the NGSS sets). Crosswalks come from nextgenscience.org PE pages (Task 7).

---

### Task 1: Repo scaffold

**Files:**
- Create: `package.json`, `.gitignore`, `tests/smoke.test.mjs`

**Interfaces:**
- Produces: `npm test` → runs `node --test tests/`; directory layout `data/standards`, `data/extensions`, `schema/`, `scripts/`, `docs/`, `media/`, `raw/`.

- [ ] **Step 1: Write the failing smoke test**

`tests/smoke.test.mjs`:
```js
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
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd /Users/jpatel/Development/Claude/standards-taxonomy && node --test tests/`
Expected: FAIL (no package.json / directories).

- [ ] **Step 3: Create scaffold**

`package.json`:
```json
{
  "name": "standards-taxonomy",
  "version": "0.1.0",
  "description": "Open, machine-readable taxonomy of US K-12 learning standards: NGSS, Common Core Math, Common Core ELA.",
  "type": "module",
  "license": "MIT",
  "scripts": {
    "test": "node --test tests/",
    "fetch": "node scripts/fetch.mjs",
    "transform": "node scripts/transform.mjs",
    "crosswalks": "node scripts/crosswalks.mjs",
    "manifest": "node scripts/manifest.mjs",
    "validate": "node scripts/validate.mjs",
    "build:explorer": "node scripts/build-explorer.mjs",
    "pipeline": "npm run fetch && npm run transform && npm run crosswalks && npm run manifest && npm run validate && npm run build:explorer"
  },
  "engines": { "node": ">=18" }
}
```

`.gitignore`:
```
raw/
node_modules/
dist/
.DS_Store
```

Create dirs with keep-files: `mkdir -p data/standards data/extensions schema scripts tests media raw dist && touch media/.gitkeep`
(`docs/` already exists with the spec.)

- [ ] **Step 4: Run test to verify it passes**

Run: `npm test`
Expected: PASS (2 tests).

- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "chore: scaffold repo layout, package.json, smoke test"
```

---

### Task 2: Set registry + fetch script

**Files:**
- Create: `scripts/lib.mjs`, `scripts/fetch.mjs`, `tests/lib.test.mjs`

**Interfaces:**
- Produces (from `scripts/lib.mjs`, consumed by every later task):
  - `API: string` — API base URL
  - `FRAMEWORKS: Array<{id, name, publisher, subject, jurisdiction, document, license, setIds: string[]}>`
  - `normalizeGrade(setSlug: string): string` — `'grade-k'→'K'`, `'grade-06'→'6'`, `'grades-06-07-08'→'6-8'`, `'grades-09-10-11-12'→'9-12'`, `'high-school-algebra'→'9-12'`
  - `gradeBand(grades: string[]): string` — merges collected grades to one band: `['K','1',...,'12']→'K-12'`, `['6','7','8']→'6-8'`, `['4']→'4'`
  - `writeJson(path: string, obj: any): void` — sorted-keys, 2-space, trailing newline
  - `readJson(path: string): any`
  - `slugify(s: string): string` — lowercase, non-alphanumerics → `-`, collapse/trim dashes
- Produces: `node scripts/fetch.mjs` downloads every set to `raw/{frameworkId}/{setId}.json` (skips files that already exist; `--force` re-downloads).

- [ ] **Step 1: Write failing tests for lib helpers**

`tests/lib.test.mjs`:
```js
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
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test`
Expected: FAIL — `Cannot find module '../scripts/lib.mjs'`.

- [ ] **Step 3: Implement `scripts/lib.mjs`**

```js
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

export const API = 'https://api.commonstandardsproject.com/api/v1';

const CCSS_JUR = '67810E9EF6944F9383DCC602A3484C23';
const NGSS_JUR = '71E5AA409D894EB0B43A8CD82F727BFE';
const K8 = ['grade-k', 'grade-01', 'grade-02', 'grade-03', 'grade-04', 'grade-05', 'grade-06', 'grade-07', 'grade-08'];

export const FRAMEWORKS = [
  {
    id: 'ngss',
    name: 'Next Generation Science Standards',
    publisher: 'NGSS Lead States (© 2013 WestEd on behalf of the lead states)',
    subject: 'science',
    jurisdiction: NGSS_JUR,
    document: 'D2454348',
    license: 'Free use with attribution; see NOTICE.md',
    setIds: ['grade-k', 'grade-01', 'grade-02', 'grade-03', 'grade-04', 'grade-05', 'grades-06-07-08', 'grades-09-10-11-12']
      .map(s => `${NGSS_JUR}_D2454348_${s}`),
  },
  {
    id: 'ccss-math',
    name: 'Common Core State Standards for Mathematics',
    publisher: '© 2010 NGA Center for Best Practices and Council of Chief State School Officers',
    subject: 'math',
    jurisdiction: CCSS_JUR,
    document: 'D10003FB',
    license: 'NGA/CCSSO public license; see NOTICE.md',
    setIds: [...K8, 'high-school-number-and-quantity', 'high-school-algebra', 'high-school-functions', 'high-school-geometry', 'high-school-statistics-and-probability']
      .map(s => `${CCSS_JUR}_D10003FB_${s}`),
  },
  {
    id: 'ccss-ela',
    name: 'Common Core State Standards for English Language Arts & Literacy',
    publisher: '© 2010 NGA Center for Best Practices and Council of Chief State School Officers',
    subject: 'ela',
    jurisdiction: CCSS_JUR,
    document: 'D10003FC',
    license: 'NGA/CCSSO public license; see NOTICE.md',
    setIds: [...K8, 'grades-09-10', 'grades-11-12'].map(s => `${CCSS_JUR}_D10003FC_${s}`),
  },
];

const GRADE_ORDER = ['K', '1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12'];

export function normalizeGrade(setSlug) {
  if (setSlug.startsWith('high-school-')) return '9-12';
  const m = setSlug.match(/^grades?-(.+)$/);
  if (!m) throw new Error(`unrecognized set slug: ${setSlug}`);
  const parts = m[1].split('-').map(p => (p === 'k' ? 'K' : String(Number(p))));
  return parts.length === 1 ? parts[0] : `${parts[0]}-${parts.at(-1)}`;
}

export function gradeBand(grades) {
  const idx = [];
  for (const g of grades)
    for (const part of String(g).split('-')) {
      const i = GRADE_ORDER.indexOf(part);
      if (i === -1) throw new Error(`bad grade: ${g}`);
      idx.push(i);
    }
  const lo = Math.min(...idx), hi = Math.max(...idx);
  return lo === hi ? GRADE_ORDER[lo] : `${GRADE_ORDER[lo]}-${GRADE_ORDER[hi]}`;
}

export function slugify(s) {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

function sortKeys(v) {
  if (Array.isArray(v)) return v.map(sortKeys);
  if (v && typeof v === 'object')
    return Object.fromEntries(Object.keys(v).sort().map(k => [k, sortKeys(v[k])]));
  return v;
}

export function writeJson(path, obj) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, JSON.stringify(sortKeys(obj), null, 2) + '\n');
}

export function readJson(path) {
  return JSON.parse(readFileSync(path, 'utf8'));
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm test` — Expected: PASS.

- [ ] **Step 5: Implement `scripts/fetch.mjs`**

```js
import { existsSync } from 'node:fs';
import { API, FRAMEWORKS, writeJson } from './lib.mjs';

const force = process.argv.includes('--force');
const sleep = ms => new Promise(r => setTimeout(r, ms));

for (const fw of FRAMEWORKS) {
  for (const setId of fw.setIds) {
    const out = `raw/${fw.id}/${setId}.json`;
    if (existsSync(out) && !force) { console.log(`skip ${out}`); continue; }
    const res = await fetch(`${API}/standard_sets/${setId}`, { headers: { Accept: 'application/json' } });
    if (!res.ok) throw new Error(`HTTP ${res.status} for ${setId}`);
    const body = await res.json();
    if (!body?.data?.standards) throw new Error(`no standards in ${setId}`);
    writeJson(out, body.data);
    console.log(`fetched ${out} (${Object.keys(body.data.standards).length} records)`);
    await sleep(300);
  }
}
console.log('fetch complete');
```

- [ ] **Step 6: Run the fetch for real and sanity-check**

Run: `node scripts/fetch.mjs`
Expected: 33 files under `raw/` (8 ngss + 14 ccss-math + 11 ccss-ela), each logging a record count > 20. If any set 404s, STOP and report — the registry IDs were verified 2026-07-13 and a 404 means the API changed.

- [ ] **Step 7: Commit**

```bash
git add -A && git commit -m "feat: framework/set registry, shared lib, fetch script"
```

---

### Task 3: Transform helpers (ID derivation, node classification)

**Files:**
- Create: `scripts/transform-lib.mjs`, `tests/transform-lib.test.mjs`, `tests/fixtures/mini-math-set.json`, `tests/fixtures/mini-ngss-set.json`

**Interfaces:**
- Consumes: `slugify` from `scripts/lib.mjs`.
- Produces (from `scripts/transform-lib.mjs`):
  - `deriveIds(records: Record[], used: Set<string>): Map<guid, id>` — id per source record: `statementNotation` verbatim if present; else longest common dot-prefix of descendant notations (trimmed of trailing `.`), if ≥ 4 chars and unused; else `asn:{asnIdentifier}`. On collision append `~{asnIdentifier}`. Adds every issued id to `used`.
  - `classifyNgss(record): 'topic' | 'group' | 'pe' | 'foundation' | 'other'` — depth 0 with PE descendants → `topic`; depth 1 desc starting "Students who demonstrate" → `group`; `statementLabel === 'Performance Expectation'` → `pe`; depth 3 under a PE → `foundation`; else `other`.
  - `dimensionType(notation: string): 'sep' | 'ccc' | 'dci'` — `/^SEP\./ → sep`, `/^CCC/ → ccc` (also matches `CC.` variants: `/^CCC?\./`), else `dci`.
  - `levelFor(record, frameworkId): string` — `statementLabel` slugified when present, else per-framework depth name: ngss `['topic','group','performance-expectation','foundation-element']`; ccss-math `['category-or-domain','cluster','standard','component']`; ccss-ela `['section','sub-group','standard','component']`; out-of-range depth → `'node'`.

- [ ] **Step 1: Create fixtures**

`tests/fixtures/mini-math-set.json` — a real-shaped miniature (domain → cluster(no notation) → 2 standards → 1 component):
```json
{
  "id": "67810E9EF6944F9383DCC602A3484C23_D10003FB_grade-06",
  "title": "Grade 6",
  "subject": "Mathematics",
  "standards": {
    "G1": { "id": "G1", "asnIdentifier": "S100", "position": 1000, "depth": 0, "parentId": null, "ancestorIds": [], "statementNotation": "CCSS.Math.Content.6.RP", "statementLabel": "Domain", "description": "Ratios and Proportional Relationships", "comments": [] },
    "G2": { "id": "G2", "asnIdentifier": "S101", "position": 2000, "depth": 1, "parentId": "G1", "ancestorIds": ["G1"], "statementNotation": null, "statementLabel": null, "listId": "A", "description": "Understand ratio concepts and use ratio reasoning to solve problems.", "comments": [] },
    "G3": { "id": "G3", "asnIdentifier": "S102", "position": 3000, "depth": 2, "parentId": "G2", "ancestorIds": ["G1", "G2"], "statementNotation": "CCSS.Math.Content.6.RP.A.1", "statementLabel": "Standard", "description": "Understand the concept of a ratio...", "comments": [] },
    "G4": { "id": "G4", "asnIdentifier": "S103", "position": 4000, "depth": 2, "parentId": "G2", "ancestorIds": ["G1", "G2"], "statementNotation": "CCSS.Math.Content.6.RP.A.2", "statementLabel": "Standard", "description": "Understand the concept of a unit rate...", "comments": [] },
    "G5": { "id": "G5", "asnIdentifier": "S104", "position": 5000, "depth": 3, "parentId": "G4", "ancestorIds": ["G1", "G2", "G4"], "statementNotation": "CCSS.Math.Content.6.RP.A.2.a", "statementLabel": "Component", "description": "Sub-part a.", "comments": [] }
  }
}
```

`tests/fixtures/mini-ngss-set.json` — topic → group → PE → 2 foundation elements:
```json
{
  "id": "71E5AA409D894EB0B43A8CD82F727BFE_D2454348_grades-06-07-08",
  "title": "Grades 6, 7, 8",
  "subject": "Science",
  "standards": {
    "N1": { "id": "N1", "asnIdentifier": "S200", "position": 1000, "depth": 0, "parentId": null, "ancestorIds": [], "statementNotation": "MS-PS1", "statementLabel": "Disciplinary Core Idea", "description": "Matter and Its Interactions", "comments": [] },
    "N2": { "id": "N2", "asnIdentifier": "S201", "position": 2000, "depth": 1, "parentId": "N1", "ancestorIds": ["N1"], "statementNotation": null, "statementLabel": null, "description": "Students who demonstrate understanding can:", "comments": [] },
    "N3": { "id": "N3", "asnIdentifier": "S202", "position": 3000, "depth": 2, "parentId": "N2", "ancestorIds": ["N1", "N2"], "statementNotation": "MS-PS1-1", "statementLabel": "Performance Expectation", "description": "Develop models to describe the atomic composition of simple molecules and extended structures.", "comments": ["Clarification Statement: Emphasis is on developing models.", "Assessment Boundary: Assessment does not include valence electrons."] },
    "N4": { "id": "N4", "asnIdentifier": "S203", "position": 4000, "depth": 3, "parentId": "N3", "ancestorIds": ["N1", "N2", "N3"], "statementNotation": "SEP.2.6-8.3", "statementLabel": null, "description": "Develop a model to predict and/or describe phenomena.", "comments": [] },
    "N5": { "id": "N5", "asnIdentifier": "S204", "position": 5000, "depth": 3, "parentId": "N3", "ancestorIds": ["N1", "N2", "N3"], "statementNotation": "PS1.A.6-8.1", "statementLabel": null, "description": "Substances are made from different types of atoms.", "comments": [] }
  }
}
```

- [ ] **Step 2: Write failing tests**

`tests/transform-lib.test.mjs`:
```js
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
```

- [ ] **Step 3: Run tests to verify they fail**

Run: `npm test` — Expected: FAIL (`transform-lib.mjs` missing).

- [ ] **Step 4: Implement `scripts/transform-lib.mjs`**

```js
import { slugify } from './lib.mjs';

const DEPTH_LEVELS = {
  ngss: ['topic', 'group', 'performance-expectation', 'foundation-element'],
  'ccss-math': ['category-or-domain', 'cluster', 'standard', 'component'],
  'ccss-ela': ['section', 'sub-group', 'standard', 'component'],
};

export function levelFor(record, frameworkId) {
  if (record.statementLabel) return slugify(record.statementLabel);
  return DEPTH_LEVELS[frameworkId]?.[record.depth] ?? 'node';
}

export function dimensionType(notation) {
  if (/^SEP\./.test(notation)) return 'sep';
  if (/^CCC?\./.test(notation)) return 'ccc';
  return 'dci';
}

export function classifyNgss(record, all) {
  if (record.statementLabel === 'Performance Expectation') return 'pe';
  if (record.depth === 1 && /^Students who demonstrate/i.test(record.description ?? '')) return 'group';
  if (record.depth === 0) {
    const hasPe = all.some(r => r.statementLabel === 'Performance Expectation' && r.ancestorIds?.includes(record.id));
    return hasPe ? 'topic' : 'other';
  }
  if (record.depth === 3) {
    const parent = all.find(r => r.id === record.parentId);
    if (parent?.statementLabel === 'Performance Expectation') return 'foundation';
  }
  return 'other';
}

function commonDotPrefix(notations) {
  if (!notations.length) return '';
  let prefix = notations[0];
  for (const n of notations.slice(1)) {
    while (prefix && !n.startsWith(prefix)) prefix = prefix.slice(0, -1);
  }
  return prefix.replace(/\.[^.]*$/, m => (m === '.' ? '' : /^\.\w+$/.test(m) && notations.every(n => n.startsWith(prefix)) ? '' : m)).replace(/\.$/, '') || prefix.replace(/\.$/, '');
}

export function deriveIds(records, used) {
  const ids = new Map();
  const claim = (guid, want, asn) => {
    let id = want;
    if (used.has(id)) id = `${want}~${asn}`;
    used.add(id);
    ids.set(guid, id);
  };
  for (const r of records) {
    if (r.statementNotation) { claim(r.id, r.statementNotation, r.asnIdentifier); continue; }
    const descendants = records.filter(o => o.ancestorIds?.includes(r.id) && o.statementNotation);
    let prefix = '';
    if (descendants.length) {
      let p = descendants.map(o => o.statementNotation).reduce((a, b) => {
        let x = a;
        while (x && !b.startsWith(x)) x = x.slice(0, -1);
        return x;
      });
      prefix = p.replace(/\.$/, '');
    }
    if (prefix.length >= 4 && !used.has(prefix)) claim(r.id, prefix, r.asnIdentifier);
    else claim(r.id, `asn:${r.asnIdentifier}`, r.asnIdentifier);
  }
  return ids;
}
```
Note: `deriveIds` computes the longest common string prefix of descendant notations then trims a trailing dot — for cluster `G2` with children `…6.RP.A.1` / `…6.RP.A.2` the common prefix is `…6.RP.A.` → `…6.RP.A`. Delete the unused `commonDotPrefix` sketch above if you wrote it — keep only the reduce-based version inside `deriveIds` (final file must have no dead code).

- [ ] **Step 5: Run tests to verify they pass**

Run: `npm test` — Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add -A && git commit -m "feat: transform helpers - id derivation, ngss classification, levels"
```

---

### Task 4: Transform — frameworks.json + standards/*.json (+ schemas)

**Files:**
- Create: `scripts/transform.mjs`, `tests/transform.test.mjs`, `schema/frameworks.schema.json`, `schema/standards.schema.json`
- Test fixtures: reuse `tests/fixtures/mini-math-set.json`, `tests/fixtures/mini-ngss-set.json`

**Interfaces:**
- Consumes: `FRAMEWORKS`, `normalizeGrade`, `gradeBand`, `writeJson`, `readJson` (lib); `deriveIds`, `classifyNgss`, `levelFor`, `dimensionType` (transform-lib).
- Produces:
  - `transformFramework(fw, rawSets: Array<{setSlug, data}>): { standards: Standard[], dimensions?, anchors? }` (exported for tests) — `Standard = {id, framework, grade, subject, level, path, parent, children, statement, notes}`.
  - Running `node scripts/transform.mjs` writes `data/frameworks.json`, `data/standards/{ngss,ccss-math,ccss-ela}.json`, `data/extensions/ngss-dimensions.json`, `data/extensions/ccss-ela-anchors.json` from `raw/`.
  - `data/standards/*.json` file shape: `{ "framework": "<id>", "standards": Standard[] }` (array sorted by id).
  - NGSS dimensions file shape: `{ "dimensions": [{id, type: 'sep'|'ccc'|'dci', description}], "links": [{pe: string, dimensions: string[]}] }`.
  - ELA anchors file shape: `{ "anchors": Standard-like[], "links": [{standard: string, anchor: string, source: string}] }`.

**Transform rules (binding):**
1. Per framework, process each raw set; run `deriveIds` per set with a per-framework shared `used` set primed with already-assigned notations so cross-set duplicates (MP, CCRA, RH/RST/WHST) map to the same id — dedupe BEFORE collision suffixing: if a record's `statementNotation` already exists in the framework's output, merge (append grade; assert identical `statement` text after whitespace normalization, else record a merge conflict and keep first).
2. `grade`: `normalizeGrade(setSlug)` per source set; merged records get `gradeBand(allGrades)`.
3. `statement` = `description`; `notes` = `comments` joined with `\n\n` when non-empty, else `null`.
4. NGSS routing: `group` nodes dropped (PEs reparent to topic); `foundation` records → dimensions extension (dedupe by notation; `links` maps PE id → sorted dimension ids); `other` subtrees (DCI narrative sections without PEs) are EXCLUDED from ngss.json (count them; the transform prints how many were excluded — no silent drops).
5. ELA routing: any record whose id contains `.CCRA.` and the depth-0 "College and Career Readiness Anchor Standards for X" section roots → anchors extension, not the standards file. Anchor links: for each remaining ELA standard with id matching `CCSS.ELA-Literacy.(RL|RI|RH|RST|W|WHST|SL|L)\.([^.]+)\.(\d+)` link to `CCSS.ELA-Literacy.CCRA.{R for RL/RI/RH/RST, W for W/WHST, SL, L}.{number}` when that anchor exists; `source`: `"CCSS ELA/Literacy document: grade-specific standards correspond to CCR anchor standards by number"`.
6. `parent`/`children`/`path` use final ids, computed AFTER routing/merging; a merged record keeps the union of children; `path` = chain of final ids from root.
7. Frameworks file: each registry entry + `hierarchyLevels` (the DEPTH_LEVELS values from transform-lib), `standardsFile`, `extensionFiles` (`ngss` → `['extensions/ngss-dimensions.json']`, `ccss-ela` → `['extensions/ccss-ela-anchors.json']`, `ccss-math` → `[]`), `source: { api: API, setIds, retrieved: <ISO date of transform run> }`.

- [ ] **Step 1: Write failing tests** (run transform on fixtures via exported function)

`tests/transform.test.mjs`:
```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { transformFramework } from '../scripts/transform.mjs';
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
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test` — Expected: FAIL (`transform.mjs` missing).

- [ ] **Step 3: Implement `scripts/transform.mjs`**

```js
import { existsSync } from 'node:fs';
import { FRAMEWORKS, API, normalizeGrade, gradeBand, writeJson, readJson } from './lib.mjs';
import { deriveIds, classifyNgss, levelFor, dimensionType } from './transform-lib.mjs';

const norm = s => (s ?? '').replace(/\s+/g, ' ').trim();

export function transformFramework(fw, rawSets) {
  const out = new Map(); // finalId -> standard (with _guidChildren scratch)
  const dimById = new Map(); // ngss dimensions
  const peLinks = new Map(); // peId -> Set(dimensionIds)
  const anchors = new Map(); // ela anchors
  let excluded = 0;
  const used = new Set();

  for (const { setSlug, data } of rawSets) {
    const grade = normalizeGrade(setSlug);
    const records = Object.values(data.standards).sort((a, b) => a.position - b.position);
    // pre-seed: notations already emitted by earlier sets are merges, not collisions
    const merges = new Set(records.filter(r => r.statementNotation && (out.has(r.statementNotation) || anchors.has(r.statementNotation))).map(r => r.id));
    const localUsed = new Set([...used].filter(id => !records.some(r => r.statementNotation === id && merges.has(r.id))));
    const ids = deriveIds(records, new Set()); // per-set derivation; cross-set identity is by notation
    const byGuid = Object.fromEntries(records.map(r => [r.id, r]));

    const routeOf = new Map();
    for (const r of records) {
      if (fw.id === 'ngss') {
        const c = classifyNgss(r, records);
        routeOf.set(r.id, c === 'pe' || c === 'topic' ? 'standard' : c);
      } else if (fw.id === 'ccss-ela') {
        const id = ids.get(r.id);
        const isAnchorRoot = r.depth === 0 && /College and Career Readiness Anchor/i.test(r.description ?? '');
        routeOf.set(r.id, id.includes('.CCRA.') || isAnchorRoot ? 'anchor' : 'standard');
      } else routeOf.set(r.id, 'standard');
    }

    const finalParent = guid => { // nearest ancestor routed to 'standard' (skips dropped ngss groups)
      let p = byGuid[guid]?.parentId;
      while (p && routeOf.get(p) !== 'standard') p = byGuid[p]?.parentId;
      return p ? ids.get(p) : null;
    };

    for (const r of records) {
      const route = routeOf.get(r.id);
      const id = ids.get(r.id);
      if (route === 'group' || route === 'other') { if (route === 'other') excluded++; continue; }
      if (route === 'foundation') {
        const pe = ids.get(r.parentId);
        if (!dimById.has(id)) dimById.set(id, { id, type: dimensionType(id), description: norm(r.description) });
        if (!peLinks.has(pe)) peLinks.set(pe, new Set());
        peLinks.get(pe).add(id);
        continue;
      }
      const target = route === 'anchor' ? anchors : out;
      const existing = target.get(id);
      const notes = (r.comments ?? []).filter(Boolean).join('\n\n') || null;
      if (existing) {
        existing._grades.push(grade);
        existing.grade = gradeBand(existing._grades);
        if (norm(existing.statement) !== norm(r.description)) existing._conflict = true;
        continue;
      }
      target.set(id, {
        id, framework: fw.id, grade, subject: fw.subject,
        level: levelFor(r, fw.id),
        path: [], parent: finalParent(r.id), children: [],
        statement: norm(r.description), notes,
        _grades: [grade],
      });
    }
  }

  // children + path from parent pointers (deterministic: sorted by id)
  const all = [...out.values(), ...anchors.values()];
  const byId = new Map(all.map(s => [s.id, s]));
  for (const s of all) if (s.parent && byId.has(s.parent)) byId.get(s.parent).children.push(s.id);
  for (const s of all) {
    s.children = [...new Set(s.children)].sort();
    const path = [];
    for (let p = s.parent; p && byId.has(p) && path.length < 20; p = byId.get(p).parent) path.unshift(p);
    s.path = path;
  }
  const conflicts = all.filter(s => s._conflict).map(s => s.id);
  for (const s of all) { delete s._grades; delete s._conflict; }
  if (excluded) console.log(`  [${fw.id}] excluded ${excluded} non-PE narrative records (DCI sections)`);
  if (conflicts.length) console.log(`  [${fw.id}] WARNING statement-text conflicts on merge: ${conflicts.join(', ')}`);

  const result = { standards: [...out.values()].sort((a, b) => a.id.localeCompare(b.id)) };
  if (fw.id === 'ngss') result.dimensions = {
    dimensions: [...dimById.values()].sort((a, b) => a.id.localeCompare(b.id)),
    links: [...peLinks.entries()].map(([pe, d]) => ({ pe, dimensions: [...d].sort() })).sort((a, b) => a.pe.localeCompare(b.pe)),
  };
  if (fw.id === 'ccss-ela') {
    const anchorIds = new Set(anchors.keys());
    const links = [];
    const strandToAnchor = { RL: 'R', RI: 'R', RH: 'R', RST: 'R', W: 'W', WHST: 'W', SL: 'SL', L: 'L' };
    for (const s of result.standards) {
      const m = s.id.match(/^CCSS\.ELA-Literacy\.(RL|RI|RH|RST|WHST|W|SL|L)\.[^.]+\.(\d+)$/);
      if (!m) continue;
      const anchor = `CCSS.ELA-Literacy.CCRA.${strandToAnchor[m[1]]}.${m[2]}`;
      if (anchorIds.has(anchor)) links.push({ standard: s.id, anchor, source: 'CCSS ELA/Literacy document: grade-specific standards correspond to CCR anchor standards by number' });
    }
    result.anchors = {
      anchors: [...anchors.values()].sort((a, b) => a.id.localeCompare(b.id)),
      links: links.sort((a, b) => a.standard.localeCompare(b.standard)),
    };
  }
  return result;
}

// ---- CLI ----
if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split('/').pop())) {
  const frameworksOut = [];
  for (const fw of FRAMEWORKS) {
    const rawSets = fw.setIds.map(setId => {
      const p = `raw/${fw.id}/${setId}.json`;
      if (!existsSync(p)) throw new Error(`missing ${p} — run npm run fetch first`);
      return { setSlug: setId.split('_').pop(), data: readJson(p) };
    });
    const { standards, dimensions, anchors } = transformFramework(fw, rawSets);
    writeJson(`data/standards/${fw.id}.json`, { framework: fw.id, standards });
    console.log(`${fw.id}: ${standards.length} standards`);
    if (dimensions) { writeJson('data/extensions/ngss-dimensions.json', dimensions); console.log(`ngss dimensions: ${dimensions.dimensions.length}, links: ${dimensions.links.length}`); }
    if (anchors) { writeJson('data/extensions/ccss-ela-anchors.json', anchors); console.log(`ela anchors: ${anchors.anchors.length}, links: ${anchors.links.length}`); }
    frameworksOut.push({
      id: fw.id, name: fw.name, publisher: fw.publisher, subject: fw.subject, license: fw.license,
      hierarchyLevels: { ngss: ['topic', 'group', 'performance-expectation', 'foundation-element'], 'ccss-math': ['category-or-domain', 'cluster', 'standard', 'component'], 'ccss-ela': ['section', 'sub-group', 'standard', 'component'] }[fw.id],
      standardsFile: `standards/${fw.id}.json`,
      extensionFiles: { ngss: ['extensions/ngss-dimensions.json'], 'ccss-math': [], 'ccss-ela': ['extensions/ccss-ela-anchors.json'] }[fw.id],
      source: { api: API, jurisdiction: fw.jurisdiction, document: fw.document, setIds: fw.setIds, retrieved: new Date().toISOString().slice(0, 10) },
    });
  }
  writeJson('data/frameworks.json', { frameworks: frameworksOut });
  console.log('wrote data/frameworks.json');
}
```

Implementation note on the merge/`localUsed` scratch in the set loop: cross-set identity is purely "same `statementNotation` ⇒ same record"; the per-set `deriveIds(records, new Set())` call handles within-set collisions only. Delete the unused `merges`/`localUsed` lines if the final implementation doesn't need them (no dead code).

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm test` — Expected: PASS. If the ngss fixture test fails on `finalParent` (PE's raw parent is the dropped group node), fix `finalParent` — it must skip any ancestor not routed to `'standard'`, which is what the `while` loop does; debug from there, don't weaken the test.

- [ ] **Step 5: Write the two schemas** (documentation-grade JSON Schema; validate.mjs enforces the same rules in code)

`schema/standards.schema.json`:
```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "$id": "https://raw.githubusercontent.com/OWNER/standards-taxonomy/main/schema/standards.schema.json",
  "title": "Standards file",
  "type": "object",
  "required": ["framework", "standards"],
  "additionalProperties": false,
  "properties": {
    "framework": { "type": "string" },
    "standards": {
      "type": "array",
      "items": {
        "type": "object",
        "required": ["id", "framework", "grade", "subject", "level", "path", "parent", "children", "statement", "notes"],
        "additionalProperties": false,
        "properties": {
          "id": { "type": "string", "minLength": 1 },
          "framework": { "type": "string" },
          "grade": { "type": "string", "pattern": "^(K|[0-9]{1,2})(-(K|[0-9]{1,2}))?$" },
          "subject": { "enum": ["science", "math", "ela"] },
          "level": { "type": "string" },
          "path": { "type": "array", "items": { "type": "string" } },
          "parent": { "type": ["string", "null"] },
          "children": { "type": "array", "items": { "type": "string" } },
          "statement": { "type": "string", "minLength": 1 },
          "notes": { "type": ["string", "null"] }
        }
      }
    }
  }
}
```

`schema/frameworks.schema.json`:
```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "$id": "https://raw.githubusercontent.com/OWNER/standards-taxonomy/main/schema/frameworks.schema.json",
  "title": "Framework registry",
  "type": "object",
  "required": ["frameworks"],
  "additionalProperties": false,
  "properties": {
    "frameworks": {
      "type": "array",
      "items": {
        "type": "object",
        "required": ["id", "name", "publisher", "subject", "license", "hierarchyLevels", "standardsFile", "extensionFiles", "source"],
        "additionalProperties": false,
        "properties": {
          "id": { "type": "string" },
          "name": { "type": "string" },
          "publisher": { "type": "string" },
          "subject": { "enum": ["science", "math", "ela"] },
          "license": { "type": "string" },
          "hierarchyLevels": { "type": "array", "items": { "type": "string" } },
          "standardsFile": { "type": "string" },
          "extensionFiles": { "type": "array", "items": { "type": "string" } },
          "source": { "type": "object" }
        }
      }
    }
  }
}
```
(Replace `OWNER` in `$id` with the GitHub username during Task 11 — it's known then from `gh api user`.)

- [ ] **Step 6: Commit**

```bash
git add -A && git commit -m "feat: transform pipeline producing frameworks + per-framework standards files"
```

---

### Task 5: Run the real pipeline (fetch + transform) and inventory-check

This task runs against live data and inspects the result — it exists to catch real-data surprises the fixtures can't.

- [ ] **Step 1: Run** `npm run fetch && npm run transform`
Expected: completes without throwing; prints per-framework counts.

- [ ] **Step 2: Inventory check** — run this and READ the output:
```bash
node -e "
import('./scripts/lib.mjs').then(({readJson}) => {
  for (const f of ['ngss','ccss-math','ccss-ela']) {
    const s = readJson(\`data/standards/\${f}.json\`).standards;
    const levels = {}; s.forEach(x => levels[x.level] = (levels[x.level]||0)+1);
    console.log(f, s.length, JSON.stringify(levels));
    console.log('  asn-fallback ids:', s.filter(x => x.id.startsWith('asn:')).length,
                'collision ids:', s.filter(x => x.id.includes('~')).length);
  }
  const d = readJson('data/extensions/ngss-dimensions.json');
  const types = {}; d.dimensions.forEach(x => types[x.type]=(types[x.type]||0)+1);
  console.log('dimensions', JSON.stringify(types), 'links', d.links.length);
  const a = readJson('data/extensions/ccss-ela-anchors.json');
  console.log('anchors', a.anchors.length, 'links', a.links.length);
});
"
```
Acceptance gates (investigate and fix transform rules if violated — do NOT hand-edit data files):
- NGSS `performance-expectation` count between 195 and 215.
- ccss-math total ≥ 400; ccss-ela total ≥ 600; anchors 32-40 (32 anchors + section roots may add a few — if section roots appear, that's fine only if they're `CCRA`-prefixed; plain-text roots should have been routed with the anchors).
- `asn:` fallback ids < 10% of each file; collision `~` ids < 20 total. If higher, improve prefix derivation.
- dimensions: all three types present (`sep`, `ccc`, `dci`); links cover ≥ 90% of PEs.

- [ ] **Step 3: Spot-check 5 standards against official sources**

Verify EXACT statement text for: `MS-PS1-1` and `5-ESS1-1` (nextgenscience.org), `CCSS.Math.Content.6.RP.A.1` and `CCSS.Math.Content.HSA-REI.B.4` (thecorestandards.org), `CCSS.ELA-Literacy.RI.8.1` (thecorestandards.org). Use WebFetch on the official pages. Mismatched text = transform bug or source-data issue; investigate before proceeding.

- [ ] **Step 4: Commit the generated data**

```bash
git add data/ && git commit -m "data: initial NGSS + CCSS Math + CCSS ELA extraction"
```

---

### Task 6: Extension + crosswalk schemas

**Files:**
- Create: `schema/ngss-dimensions.schema.json`, `schema/ccss-ela-anchors.schema.json`, `schema/crosswalks.schema.json`, `schema/manifest.schema.json`

- [ ] **Step 1: Write the four schemas**

`schema/ngss-dimensions.schema.json`:
```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "title": "NGSS three-dimensions extension",
  "type": "object",
  "required": ["dimensions", "links"],
  "additionalProperties": false,
  "properties": {
    "dimensions": {
      "type": "array",
      "items": {
        "type": "object",
        "required": ["id", "type", "description"],
        "additionalProperties": false,
        "properties": {
          "id": { "type": "string" },
          "type": { "enum": ["sep", "ccc", "dci"] },
          "description": { "type": "string", "minLength": 1 }
        }
      }
    },
    "links": {
      "type": "array",
      "items": {
        "type": "object",
        "required": ["pe", "dimensions"],
        "additionalProperties": false,
        "properties": {
          "pe": { "type": "string" },
          "dimensions": { "type": "array", "items": { "type": "string" }, "minItems": 1 }
        }
      }
    }
  }
}
```

`schema/ccss-ela-anchors.schema.json`:
```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "title": "CCSS ELA anchor standards extension",
  "type": "object",
  "required": ["anchors", "links"],
  "additionalProperties": false,
  "properties": {
    "anchors": { "type": "array", "items": { "$ref": "./standards.schema.json#/properties/standards/items" } },
    "links": {
      "type": "array",
      "items": {
        "type": "object",
        "required": ["standard", "anchor", "source"],
        "additionalProperties": false,
        "properties": {
          "standard": { "type": "string" },
          "anchor": { "type": "string" },
          "source": { "type": "string", "minLength": 1 }
        }
      }
    }
  }
}
```

`schema/crosswalks.schema.json`:
```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "title": "Cross-framework alignment edges",
  "type": "object",
  "required": ["edges"],
  "additionalProperties": false,
  "properties": {
    "edges": {
      "type": "array",
      "items": {
        "type": "object",
        "required": ["from", "to", "type", "source"],
        "additionalProperties": false,
        "properties": {
          "from": { "type": "string" },
          "to": { "type": "string" },
          "type": { "enum": ["ngss-ccss-connection"] },
          "source": { "type": "string", "pattern": "^https?://" }
        }
      }
    }
  }
}
```

`schema/manifest.schema.json`:
```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "title": "Dataset manifest",
  "type": "object",
  "required": ["version", "generated", "files", "counts"],
  "additionalProperties": false,
  "properties": {
    "version": { "type": "string" },
    "generated": { "type": "string", "pattern": "^\\d{4}-\\d{2}-\\d{2}$" },
    "files": {
      "type": "object",
      "additionalProperties": {
        "type": "object",
        "required": ["sha256", "bytes", "records"],
        "additionalProperties": false,
        "properties": {
          "sha256": { "type": "string", "pattern": "^[0-9a-f]{64}$" },
          "bytes": { "type": "integer" },
          "records": { "type": "integer" }
        }
      }
    },
    "counts": { "type": "object", "additionalProperties": { "type": "integer" } }
  }
}
```

- [ ] **Step 2: Commit**

```bash
git add schema/ && git commit -m "feat: JSON Schemas for extensions, crosswalks, manifest"
```

---

### Task 7: Crosswalks from nextgenscience.org PE pages

**Files:**
- Create: `scripts/crosswalks.mjs`, `scripts/crosswalks-lib.mjs`, `tests/crosswalks-lib.test.mjs`, `tests/fixtures/pe-page.html`

**Interfaces:**
- Consumes: `readJson`, `writeJson`, `slugify` (lib); `data/standards/ngss.json` (PE list + topic names).
- Produces (from `scripts/crosswalks-lib.mjs`):
  - `peUrl(peId: string, topicName: string): string` — `https://www.nextgenscience.org/pe/{lower(peId)}-{slugify(topicName)}`
  - `parseConnections(html: string): { math: string[], ela: string[] }` — extracts CCSS codes from the "Common Core State Standards Connections" section.
  - `toCcssId(code: string, subject: 'math'|'ela'): string` — maps page codes (`6.RP.A.1`, `MP.4`, `RST.6-8.1`, `WHST.6-8.7`) to our ids (`CCSS.Math.Content.6.RP.A.1`, `CCSS.Math.Practice.MP4`, `CCSS.ELA-Literacy.RST.6-8.1`).
- Running `node scripts/crosswalks.mjs` fetches each PE page (cached in `raw/ngss-pages/`, 300ms delay, 404s logged and skipped), writes `data/crosswalks.json` `{edges: [{from: peId, to: ccssId, type: 'ngss-ccss-connection', source: pageUrl}]}` — only edges whose `to` exists in our CCSS data (unresolved codes logged with counts, never silently dropped).

- [ ] **Step 1: Save a real fixture**

Fetch one real page and save the connections section (keep the fixture under ~50 lines by extracting just the relevant HTML container):
```bash
curl -sS "https://www.nextgenscience.org/pe/ms-ps1-1-matter-and-its-interactions" -o /tmp/pe-full.html
```
Then hand-extract the element containing "Common Core State Standards Connections" into `tests/fixtures/pe-page.html`. **If the page structure differs from expectations (no such section, different URL scheme), STOP and report back with what the page actually looks like — the parser below must be written against reality, and the plan's parser step should be adjusted to match before proceeding.**

- [ ] **Step 2: Write failing tests**

`tests/crosswalks-lib.test.mjs`:
```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { peUrl, parseConnections, toCcssId } from '../scripts/crosswalks-lib.mjs';

test('peUrl', () => {
  assert.equal(peUrl('MS-PS1-1', 'Matter and Its Interactions'),
    'https://www.nextgenscience.org/pe/ms-ps1-1-matter-and-its-interactions');
});

test('toCcssId', () => {
  assert.equal(toCcssId('6.RP.A.1', 'math'), 'CCSS.Math.Content.6.RP.A.1');
  assert.equal(toCcssId('MP.4', 'math'), 'CCSS.Math.Practice.MP4');
  assert.equal(toCcssId('HSN.Q.A.1', 'math'), 'CCSS.Math.Content.HSN.Q.A.1');
  assert.equal(toCcssId('RST.6-8.1', 'ela'), 'CCSS.ELA-Literacy.RST.6-8.1');
  assert.equal(toCcssId('WHST.6-8.7', 'ela'), 'CCSS.ELA-Literacy.WHST.6-8.7');
});

test('parseConnections extracts math and ela codes from real page fixture', () => {
  const html = readFileSync('tests/fixtures/pe-page.html', 'utf8');
  const { math, ela } = parseConnections(html);
  assert.ok(math.length + ela.length >= 2, `found ${math.length} math + ${ela.length} ela`);
  for (const c of [...math, ...ela]) assert.match(c, /^[A-Z0-9]{1,4}[.\-]/i, c);
});
```
(The fixture test asserts on the REAL page content saved in Step 1 — after saving the fixture, tighten the assertions to the exact codes visible in it, e.g. MS-PS1-1 connects to `RST.6-8.7` and `6.RP.A.3` per the published connection box; use whatever the fixture actually contains.)

- [ ] **Step 3: Run tests to verify they fail**

Run: `npm test` — Expected: FAIL (`crosswalks-lib.mjs` missing).

- [ ] **Step 4: Implement `scripts/crosswalks-lib.mjs`**

```js
import { slugify } from './lib.mjs';

export function peUrl(peId, topicName) {
  return `https://www.nextgenscience.org/pe/${peId.toLowerCase()}-${slugify(topicName)}`;
}

export function toCcssId(code, subject) {
  const c = code.trim().replace(/\s+/g, '');
  if (subject === 'math') {
    const mp = c.match(/^MP\.?(\d)$/);
    if (mp) return `CCSS.Math.Practice.MP${mp[1]}`;
    return `CCSS.Math.Content.${c}`;
  }
  return `CCSS.ELA-Literacy.${c}`;
}

// Strategy: isolate the section after "Common Core State Standards Connections",
// split into the "ELA/Literacy" and "Mathematics" sub-blocks, then pull standard
// codes, which the site renders as the text of links or bold/dt elements
// (pattern: token starting with strand letters or grade digits followed by dots).
const CODE_RE = /\b((?:MP\.?\d)|(?:[A-Z]{1,4}\.[A-Z0-9\-]{1,6}\.[A-Za-z0-9.\-]+)|(?:[K0-9]{1,2}\.[A-Z]{1,4}\.[A-Za-z0-9.\-]+))\b/g;

export function parseConnections(html) {
  const start = html.search(/Common Core State Standards Connections/i);
  if (start === -1) return { math: [], ela: [] };
  const section = html.slice(start, start + 20000);
  const mathStart = section.search(/Mathematics\s*[-–—<]/i);
  const elaStart = section.search(/ELA\/?Literacy\s*[-–—<]/i);
  const text = h => h.replace(/<[^>]+>/g, ' ');
  let elaBlock = '', mathBlock = '';
  if (elaStart !== -1 && mathStart !== -1) {
    if (elaStart < mathStart) { elaBlock = section.slice(elaStart, mathStart); mathBlock = section.slice(mathStart); }
    else { mathBlock = section.slice(mathStart, elaStart); elaBlock = section.slice(elaStart); }
  } else if (mathStart !== -1) mathBlock = section.slice(mathStart);
  else if (elaStart !== -1) elaBlock = section.slice(elaStart);
  const codes = block => [...new Set((text(block).match(CODE_RE) ?? []).map(s => s.trim()))];
  return { math: codes(mathBlock), ela: codes(elaBlock) };
}
```
**This parser was written blind against an unseen page.** Step 1's fixture is the ground truth — adjust `CODE_RE` and the section-splitting to match the real HTML, keeping the tests green against the fixture.

- [ ] **Step 5: Run tests to verify they pass**

Run: `npm test` — Expected: PASS.

- [ ] **Step 6: Implement `scripts/crosswalks.mjs`**

```js
import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { readJson, writeJson } from './lib.mjs';
import { peUrl, parseConnections, toCcssId } from './crosswalks-lib.mjs';

const ngss = readJson('data/standards/ngss.json').standards;
const byId = Object.fromEntries(ngss.map(s => [s.id, s]));
const pes = ngss.filter(s => s.level === 'performance-expectation');
const mathIds = new Set(readJson('data/standards/ccss-math.json').standards.map(s => s.id));
const elaIds = new Set(readJson('data/standards/ccss-ela.json').standards.map(s => s.id));
const sleep = ms => new Promise(r => setTimeout(r, ms));

mkdirSync('raw/ngss-pages', { recursive: true });
const edges = [];
let missPages = 0; const unresolved = {};

for (const pe of pes) {
  const topic = byId[pe.parent]?.statement ?? '';
  const url = peUrl(pe.id, topic);
  const cache = `raw/ngss-pages/${pe.id}.html`;
  let html;
  if (existsSync(cache)) html = readFileSync(cache, 'utf8');
  else {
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
}

edges.sort((a, b) => a.from.localeCompare(b.from) || a.to.localeCompare(b.to));
writeJson('data/crosswalks.json', { edges });
console.log(`edges: ${edges.length}; PEs with no page: ${missPages}/${pes.length}`);
const un = Object.entries(unresolved).sort((a, b) => b[1] - a[1]);
console.log(`unresolved codes (${un.length}):`, un.slice(0, 20));
```

- [ ] **Step 7: Run it for real**

Run: `node scripts/crosswalks.mjs` (takes a few minutes: ~208 pages × 300ms + fetch time).
Acceptance: page misses < 15% of PEs; edges ≥ 200; unresolved-code list reviewed — if a systematic pattern (e.g. all `HSN-Q` style codes unresolved because our math ids use a different HS notation), fix `toCcssId` and re-run (pages are cached, re-run is fast).
If ≥ 15% of pages miss because the URL slug scheme is wrong, adjust `peUrl` against real URLs (check 2-3 PE pages by hand via WebFetch) rather than accepting the loss. If the site is fundamentally unscrapeable, ship `data/crosswalks.json` with `{"edges": []}`, document the limitation in the README, and note it in the final report.

- [ ] **Step 8: Commit**

```bash
git add -A && git commit -m "feat: NGSS-CCSS crosswalk extraction from nextgenscience.org PE pages"
```

---

### Task 8: Manifest + validate

**Files:**
- Create: `scripts/manifest.mjs`, `scripts/validate.mjs`, `tests/validate.test.mjs`

**Interfaces:**
- Consumes: all `data/` files.
- Produces:
  - `node scripts/manifest.mjs` writes `data/manifest.json`: `{version, generated (YYYY-MM-DD), files: {relpath: {sha256, bytes, records}}, counts: {ngss-standards, ngss-performance-expectations, ccss-math-standards, ccss-ela-standards, dimensions, dimension-links, anchors, anchor-links, crosswalk-edges}}`. `records` = standards/edges/dimensions array length per file (frameworks.json → frameworks length).
  - `node scripts/validate.mjs` exits non-zero on any ERROR; prints WARN lines for soft issues. Exported `validate(): {errors: string[], warnings: string[]}` for tests.

**Validation rules (ERROR unless marked WARN):**
1. Every data file parses and has the exact top-level shape its schema declares (hand-coded checks mirroring `schema/*.json`: required fields present, no extra fields, types correct, enums respected, grade pattern matches).
2. Referential integrity: every `parent`, `children[]`, `path[]` id resolves within its file; parent/child symmetric (`x.parent === p` ⟺ `p.children` includes x); `path` equals the parent chain; hierarchy acyclic.
3. Extensions: every `links[].pe` is an NGSS PE id; every `links[].dimensions[]` resolves in `dimensions`; every anchors `links[].standard` resolves in ccss-ela standards, `links[].anchor` in anchors.
4. Crosswalks: every `from` is an NGSS standard id, every `to` a ccss-math or ccss-ela id; every `source` starts with `https://www.nextgenscience.org/`.
5. Unique ids within each standards file; framework field matches the file's framework.
6. Counts: NGSS PEs in [195, 215]; ccss-math ≥ 400; ccss-ela ≥ 600; anchors ≥ 32. Manifest counts and sha256 match recomputed values.
7. WARN: crosswalk edges < 200; any `asn:` ids; PEs without dimension links > 10%.

- [ ] **Step 1: Write failing tests** — `tests/validate.test.mjs` builds a tiny valid dataset in a temp dir, runs `validate({dataDir})`, expects zero errors; then corrupts it (dangling parent id, duplicate id, bad grade) and expects specific error substrings:

```js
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
    'frameworks.json': { frameworks: [{ id: 'ngss', name: 'N', publisher: 'P', subject: 'science', license: 'L', hierarchyLevels: ['topic'], standardsFile: 'standards/ngss.json', extensionFiles: ['extensions/ngss-dimensions.json'], source: {} }, { id: 'ccss-math', name: 'M', publisher: 'P', subject: 'math', license: 'L', hierarchyLevels: [], standardsFile: 'standards/ccss-math.json', extensionFiles: [], source: {} }, { id: 'ccss-ela', name: 'E', publisher: 'P', subject: 'ela', license: 'L', hierarchyLevels: [], standardsFile: 'standards/ccss-ela.json', extensionFiles: ['extensions/ccss-ela-anchors.json'], source: {} }] },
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

test('bad grade pattern → error', () => {
  const dir = makeDataset(mkdtempSync(join(tmpdir(), 'val-')), d => {
    d['standards/ngss.json'].standards[0].grade = 'sixth';
    return d;
  });
  const { errors } = validate({ dataDir: dir, checkCounts: false, checkManifest: false });
  assert.ok(errors.some(e => /grade/i.test(e)), errors.join('\n'));
});
```

- [ ] **Step 2: Run tests to verify they fail** — `npm test` → FAIL (validate.mjs missing).

- [ ] **Step 3: Implement `scripts/validate.mjs`** — `validate({dataDir = 'data', checkCounts = true, checkManifest = true})` implementing rules 1-7 with hand-coded checks. Structure:

```js
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { readJson } from './lib.mjs';

const CORE_FIELDS = ['id', 'framework', 'grade', 'subject', 'level', 'path', 'parent', 'children', 'statement', 'notes'];
const GRADE_RE = /^(K|[0-9]{1,2})(-(K|[0-9]{1,2}))?$/;

export function validate({ dataDir = 'data', checkCounts = true, checkManifest = true } = {}) {
  const errors = [], warnings = [];
  const err = m => errors.push(m), warn = m => warnings.push(m);
  const load = p => { try { return readJson(join(dataDir, p)); } catch (e) { err(`${p}: ${e.message}`); return null; } };

  const fwFile = load('frameworks.json');
  const files = { 'standards/ngss.json': null, 'standards/ccss-math.json': null, 'standards/ccss-ela.json': null };
  for (const p of Object.keys(files)) files[p] = load(p);
  const dims = load('extensions/ngss-dimensions.json');
  const anchors = load('extensions/ccss-ela-anchors.json');
  const xwalk = load('crosswalks.json');
  if (errors.length) return { errors, warnings };

  const checkStandardShape = (s, where, extraLevels = []) => {
    for (const k of Object.keys(s)) if (!CORE_FIELDS.includes(k)) err(`${where} ${s.id}: unexpected field ${k}`);
    for (const k of CORE_FIELDS) if (!(k in s)) err(`${where} ${s.id}: missing field ${k}`);
    if (typeof s.id !== 'string' || !s.id) err(`${where}: empty id`);
    if (!GRADE_RE.test(s.grade ?? '')) err(`${where} ${s.id}: bad grade "${s.grade}"`);
    if (!['science', 'math', 'ela'].includes(s.subject)) err(`${where} ${s.id}: bad subject`);
    if (typeof s.statement !== 'string' || !s.statement) err(`${where} ${s.id}: empty statement`);
    if (s.notes !== null && typeof s.notes !== 'string') err(`${where} ${s.id}: bad notes`);
    if (!Array.isArray(s.path) || !Array.isArray(s.children)) err(`${where} ${s.id}: path/children not arrays`);
  };

  const allByFile = {};
  for (const [p, f] of Object.entries(files)) {
    const fwId = p.match(/standards\/(.+)\.json/)[1];
    if (f.framework !== fwId) err(`${p}: framework field ${f.framework} != ${fwId}`);
    const byId = new Map();
    for (const s of f.standards) {
      checkStandardShape(s, p);
      if (byId.has(s.id)) err(`${p}: duplicate id ${s.id}`);
      byId.set(s.id, s);
      if (s.framework !== fwId) err(`${p} ${s.id}: wrong framework`);
    }
    for (const s of f.standards) {
      if (s.parent !== null && !byId.has(s.parent)) err(`${p} ${s.id}: dangling parent ${s.parent}`);
      for (const c of s.children) if (!byId.has(c)) err(`${p} ${s.id}: dangling child ${c}`);
      if (s.parent && byId.has(s.parent) && !byId.get(s.parent).children.includes(s.id)) err(`${p} ${s.id}: parent ${s.parent} missing back-link`);
      // path = parent chain
      const chain = [];
      const seen = new Set([s.id]);
      for (let cur = s.parent; cur; cur = byId.get(cur)?.parent ?? null) {
        if (seen.has(cur)) { err(`${p} ${s.id}: cycle via ${cur}`); break; }
        seen.add(cur); chain.unshift(cur);
        if (chain.length > 25) { err(`${p} ${s.id}: path too deep`); break; }
      }
      if (JSON.stringify(chain) !== JSON.stringify(s.path)) err(`${p} ${s.id}: path mismatch`);
    }
    allByFile[fwId] = byId;
  }

  // extensions
  const dimIds = new Set(dims.dimensions.map(d => d.id));
  for (const d of dims.dimensions) if (!['sep', 'ccc', 'dci'].includes(d.type)) err(`dimensions: bad type on ${d.id}`);
  const peIds = new Set([...allByFile['ngss'].values()].filter(s => s.level === 'performance-expectation').map(s => s.id));
  for (const l of dims.links) {
    if (!peIds.has(l.pe)) err(`dimension link: ${l.pe} is not a PE`);
    for (const d of l.dimensions) if (!dimIds.has(d)) err(`dimension link ${l.pe}: dangling ${d}`);
  }
  const anchorIds = new Set(anchors.anchors.map(a => a.id));
  for (const a of anchors.anchors) checkStandardShape(a, 'anchors');
  for (const l of anchors.links) {
    if (!allByFile['ccss-ela'].has(l.standard)) err(`anchor link: dangling standard ${l.standard}`);
    if (!anchorIds.has(l.anchor)) err(`anchor link: dangling anchor ${l.anchor}`);
    if (!l.source) err(`anchor link ${l.standard}: missing source`);
  }

  // crosswalks
  for (const e of xwalk.edges) {
    if (!allByFile['ngss'].has(e.from)) err(`crosswalk: dangling from ${e.from}`);
    if (!allByFile['ccss-math'].has(e.to) && !allByFile['ccss-ela'].has(e.to)) err(`crosswalk: dangling to ${e.to}`);
    if (e.type !== 'ngss-ccss-connection') err(`crosswalk ${e.from}: bad type`);
    if (!/^https:\/\/www\.nextgenscience\.org\//.test(e.source ?? '')) err(`crosswalk ${e.from}: bad source`);
  }

  if (checkCounts) {
    const n = id => allByFile[id].size;
    if (peIds.size < 195 || peIds.size > 215) err(`NGSS PE count ${peIds.size} outside [195,215]`);
    if (n('ccss-math') < 400) err(`ccss-math count ${n('ccss-math')} < 400`);
    if (n('ccss-ela') < 600) err(`ccss-ela count ${n('ccss-ela')} < 600`);
    if (anchorIds.size < 32) err(`anchors ${anchorIds.size} < 32`);
    if (xwalk.edges.length < 200) warn(`crosswalk edges ${xwalk.edges.length} < 200`);
    const linked = new Set(dims.links.map(l => l.pe));
    const unlinked = [...peIds].filter(p => !linked.has(p));
    if (unlinked.length > peIds.size * 0.1) warn(`${unlinked.length} PEs lack dimension links`);
    for (const byId of Object.values(allByFile)) {
      const asn = [...byId.keys()].filter(id => id.startsWith('asn:'));
      if (asn.length) warn(`${asn.length} asn: fallback ids`);
    }
  }

  if (checkManifest) {
    const manifest = load('manifest.json');
    if (manifest) {
      for (const [p, meta] of Object.entries(manifest.files)) {
        const buf = readFileSync(join(dataDir, p));
        const sha = createHash('sha256').update(buf).digest('hex');
        if (sha !== meta.sha256) err(`manifest: sha mismatch for ${p}`);
        if (buf.length !== meta.bytes) err(`manifest: byte mismatch for ${p}`);
      }
    }
  }
  return { errors, warnings };
}

if (process.argv[1] && import.meta.url.endsWith('validate.mjs') && process.argv[1].endsWith('validate.mjs')) {
  const { errors, warnings } = validate({});
  for (const w of warnings) console.log(`WARN  ${w}`);
  for (const e of errors) console.log(`ERROR ${e}`);
  console.log(`${errors.length} errors, ${warnings.length} warnings`);
  process.exit(errors.length ? 1 : 0);
}
```

- [ ] **Step 4: Run tests to verify they pass** — `npm test` → PASS.

- [ ] **Step 5: Implement `scripts/manifest.mjs`**

```js
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { readJson, writeJson } from './lib.mjs';

const FILES = ['frameworks.json', 'standards/ngss.json', 'standards/ccss-math.json', 'standards/ccss-ela.json', 'extensions/ngss-dimensions.json', 'extensions/ccss-ela-anchors.json', 'crosswalks.json'];
const recordsOf = (p, j) => j.standards?.length ?? j.edges?.length ?? j.frameworks?.length ?? j.dimensions?.length ?? j.anchors?.length ?? 0;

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
writeJson('data/manifest.json', { version: '1.0.0', generated: new Date().toISOString().slice(0, 10), files, counts });
console.log('wrote data/manifest.json', counts);
```

- [ ] **Step 6: Run for real** — `npm run manifest && npm run validate`
Expected: `0 errors`; warnings reviewed and individually explainable. If count errors fire, investigate the transform (Task 5 gates should have caught this).

- [ ] **Step 7: Commit**

```bash
git add -A && git commit -m "feat: manifest generation and full dataset validation"
```

---

### Task 9: README, NOTICE, LICENSE

**Files:**
- Create: `README.md`, `NOTICE.md`, `LICENSE.md`

- [ ] **Step 1: Write `LICENSE.md`** — three sections: (1) MIT license text (full, standard, © 2026 the repo owner) applying to `scripts/`, `docs/index.html`, and all code; (2) CC BY 4.0 notice applying to the original data structure/organization (`schema/`, the taxonomy arrangement in `data/`) with link `https://creativecommons.org/licenses/by/4.0/`; (3) pointer: "The standards text itself is NOT relicensed — see NOTICE.md."

- [ ] **Step 2: Write `NOTICE.md`** — verbatim attributions:
```markdown
# Notices and Attributions

This repository redistributes the text of published learning standards. That text is
not ours to relicense; it remains under its publishers' terms:

## Common Core State Standards (Mathematics; English Language Arts & Literacy)

© Copyright 2010. National Governors Association Center for Best Practices and
Council of Chief State School Officers. All rights reserved.

Used under the NGA Center/CCSSO public license terms
(https://www.thecorestandards.org/public-license/), which permit reproduction of the
Standards with this copyright notice.

## Next Generation Science Standards

"Next Generation Science Standards" © 2013 WestEd, on behalf of the lead states.
All rights reserved. NGSS Lead States. 2013. *Next Generation Science Standards:
For States, By States.* Washington, DC: The National Academies Press.
https://www.nextgenscience.org/

NGSS may be used freely with attribution per the NGSS trademark and copyright
guidelines (https://www.nextgenscience.org/trademark-and-copyright).

## Source data

Standards records were retrieved via the Common Standards Project API
(https://commonstandardsproject.com/), which aggregates ASN-derived standards data
(CC BY 3.0 US, rights holder D2L Corporation). NGSS↔CCSS crosswalk connections were
extracted from the published connection boxes on https://www.nextgenscience.org/ PE
pages; each edge in data/crosswalks.json cites its source page.
```

- [ ] **Step 3: Write `README.md`** with these sections (real values from `data/manifest.json`, no placeholders):
  - Title + one-paragraph description (open, machine-readable taxonomy of NGSS + CCSS Math + CCSS ELA; inspired by [withmarbleapp/os-taxonomy](https://github.com/withmarbleapp/os-taxonomy)).
  - **Live explorer** link (GitHub Pages URL, added in Task 11).
  - **What's inside**: table of counts from manifest (frameworks, standards per framework, PEs, dimensions, anchors, crosswalk edges).
  - **Data layout**: the `data/` tree with one-line descriptions; the core record fields table (id/framework/grade/subject/level/path/parent/children/statement/notes) with types and meaning.
  - **Design principles**: minimal core schema; framework-specific data in `extensions/`; new frameworks are purely additive; every crosswalk edge cites an official source.
  - **Usage examples**: 3 short snippets — Node (readJson + filter grade 6 math), Python (`json.load`, walk NGSS PE → dimensions), jq one-liner (all PEs for grade band 6-8).
  - **Reproducing / updating the dataset**: `npm run pipeline`; what each script does.
  - **Adding a framework**: 5-step recipe (registry entry in lib.mjs → fetcher/transform routing → optional extension file + schema → validate counts → PR).
  - **Validation**: what `npm run validate` checks.
  - **License**: summary + links to LICENSE.md / NOTICE.md.

- [ ] **Step 4: Commit**

```bash
git add README.md NOTICE.md LICENSE.md && git commit -m "docs: README, licensing, attribution notices"
```

---

### Task 10: Explorer

**Files:**
- Create: `docs/explorer-template.html`, `scripts/build-explorer.mjs`
- Generated: `docs/index.html` (committed), `dist/artifact.html` (git-ignored; for artifact publishing)

**Interfaces:**
- Consumes: all `data/` files.
- Produces: `node scripts/build-explorer.mjs` reads the template, replaces the literal token `/*__DATA__*/null` with the JSON payload `{frameworks, standards: {ngss: [...], 'ccss-math': [...], 'ccss-ela': [...]}, dimensions, anchors, crosswalks, counts}`, writes:
  - `docs/index.html` — full document (`<!doctype html><html><head>…</head><body>…</body></html>`) for GitHub Pages.
  - `dist/artifact.html` — SAME content but body-fragment form for the Artifact tool (no doctype/html/head/body wrappers; `<title>`, `<style>`, markup, `<script>` at top level).

**Explorer requirements (all must work in both outputs):**
- Header: title "K-12 Standards Taxonomy", dataset counts line, GitHub repo link.
- Controls row: framework tabs (NGSS / CCSS Math / CCSS ELA), grade `<select>` (populated from data distinct grades, sorted K→12), search `<input>` (case-insensitive substring over id + statement, 150ms debounce).
- Main split view: left = scrollable list of matching standards grouped by their top-level ancestor (group header = top ancestor's id + statement), indented by depth (`path.length`), showing id (monospace) + truncated statement; right = detail panel.
- Detail panel for the selected standard: breadcrumb (linked path), full statement, `notes` rendered with line breaks, grade + level badges, children list (linked), and when applicable: NGSS dimensions grouped by type (SEP/DCI/CCC) via `dimensions.links`; crosswalk connections (linked, switching framework tab on click); ELA anchor link (from `anchors.links`).
- Clicking any standard id anywhere navigates to it (`location.hash = id`; hash routing on load).
- Theme: CSS custom properties; `@media (prefers-color-scheme: dark)` defaults plus `:root[data-theme="dark"]` / `:root[data-theme="light"]` overrides (both directions), since the artifact viewer stamps `data-theme`.
- Responsive: split view collapses to stacked panels under 800px; no horizontal page scroll (`overflow-x: auto` on wide inner content).
- No external resources of any kind (artifact CSP blocks them). System font stack.
- Keep it dependency-free vanilla JS; render the visible list with a cap (e.g. first 400 matches + "N more — refine your search") so the ~1,500-record dataset stays snappy without virtualization.

- [ ] **Step 1: Write `docs/explorer-template.html`** — structure it as the body-fragment (title/style/markup/script), with two build markers: the data token and nothing else. The build script wraps it for the Pages output. Note for the implementer: before writing this file, load the `artifact-design` skill (the orchestrator will do this if you're a subagent — flag it in your report if you couldn't) and follow its guidance for visual quality; the requirements above are functional minimums, not the design ceiling.

- [ ] **Step 2: Write `scripts/build-explorer.mjs`**

```js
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
if (!tpl.includes('/*__DATA__*/null')) throw new Error('template missing data token');
const fragment = tpl.replace('/*__DATA__*/null', JSON.stringify(payload).replace(/<\/script/gi, '<\\/script'));
mkdirSync('dist', { recursive: true });
writeFileSync('dist/artifact.html', fragment);
writeFileSync('docs/index.html', `<!doctype html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n</head>\n<body>\n${fragment}\n</body>\n</html>\n`);
console.log(`explorer built: docs/index.html (${(fragment.length / 1024 / 1024).toFixed(1)} MB fragment)`);
```
(The fragment's own `<title>` and `<style>` land inside `<body>` in the Pages build — browsers hoist/honor both; if the implementer prefers strictness, split title/style into the head wrapper instead. Either is acceptable; pick one and keep the artifact fragment body-form.)

- [ ] **Step 3: Build and verify in a real browser**

Run: `npm run build:explorer`, then open `docs/index.html` (e.g. `open docs/index.html` on macOS or serve via `python3 -m http.server`). Verify each requirement above manually: tab switching, grade filter, search, detail panel with dimensions (check `MS-PS1-1`), crosswalks (check a PE with edges), anchor link (check `CCSS.ELA-Literacy.RI.6.1`), hash deep-link (`docs/index.html#MS-PS1-1`), dark mode (OS toggle), narrow window. Fix until all pass — this step is the explorer's test suite.

- [ ] **Step 4: Screenshot for README**

If a browser screenshot is possible in this environment, save one as `media/explorer.png` and reference it from the README; if not, skip and remove `media/.gitkeep` only if media stays empty — do not reference a nonexistent image from the README.

- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "feat: self-contained taxonomy explorer (Pages + artifact builds)"
```

---

### Task 11: Publish to GitHub (public repo + Pages)

- [ ] **Step 1: Confirm auth + username**

Run: `gh auth status && gh api user --jq .login`
The username is `OWNER` below. If auth fails, stop and ask the user to run `! gh auth login`.

- [ ] **Step 2: Fix `OWNER` placeholders** — replace `OWNER` in `schema/*.schema.json` `$id` fields and add the Pages URL + repo URL to `README.md` (explorer link: `https://OWNER.github.io/standards-taxonomy/`). Commit: `git commit -am "docs: repo and Pages URLs"`.

- [ ] **Step 3: Create repo and push**

```bash
gh repo create standards-taxonomy --public --description "Open machine-readable taxonomy of US K-12 standards: NGSS, Common Core Math & ELA" --source . --push
```

- [ ] **Step 4: Enable Pages from docs/**

```bash
gh api -X POST repos/OWNER/standards-taxonomy/pages -f "source[branch]=main" -f "source[path]=/docs"
```
(If it returns 409 "already exists", use `-X PUT` on the same path.) Then poll until built: `gh api repos/OWNER/standards-taxonomy/pages --jq .status` → `built`, and verify `curl -sS -o /dev/null -w "%{http_code}" https://OWNER.github.io/standards-taxonomy/` → 200. Pages builds can take a couple of minutes; retry, don't give up on the first 404.

- [ ] **Step 5: Verify the live page renders** — WebFetch `https://OWNER.github.io/standards-taxonomy/` and confirm it returns the explorer HTML (title present).

---

### Task 12: Publish the Claude artifact + final verification

- [ ] **Step 1: Publish artifact** — MUST be done by the main session (not a subagent): load the `artifact-design` skill, then call `Artifact` with `file_path: dist/artifact.html` (favicon suggestion: 📚, title "K-12 Standards Taxonomy Explorer", description "Browsable taxonomy of NGSS and Common Core standards"). The fragment is body-form as the Artifact tool requires.

- [ ] **Step 2: Final verification (use superpowers:verification-before-completion)**
  - `npm test` → all pass.
  - `npm run validate` → 0 errors.
  - Spot-check 20 RANDOM standards (5 NGSS, 8 math, 7 ELA — select with `node -e` random sample, seeded by manifest sha) against official sites via WebFetch; every statement must match verbatim (whitespace-normalized). Record the 20 ids + result in the final report.
  - Live Pages URL loads; artifact URL loads.
  - `git status` clean; repo pushed.

- [ ] **Step 3: Report** — final message to user: repo URL, Pages URL, artifact URL, dataset counts, spot-check results, any warnings (e.g. crosswalk coverage), and known limitations.

---

## Self-review notes (already applied)

- **Spec coverage:** every spec section maps to a task — repo structure (1), pipeline (2-8), schemas (4, 6), extensions (4), crosswalks (7), manifest+validate (8), licensing (9), explorer (10), publishing (11-12), success criteria (5, 8, 12).
- **Type consistency:** core record fields identical across Tasks 4/8/10; extension shapes identical across Tasks 4/6/8/10; `FRAMEWORKS` registry consumed by Tasks 2/4; `peUrl/parseConnections/toCcssId` signatures consistent across Task 7 steps.
- **Known judgment calls an implementer may hit:** (a) the Task 7 parser is written blind — the fixture step exists precisely to correct it against reality; (b) real-data surprises in ELA depth structure are absorbed by `levelFor` fallbacks and the Task 5 inventory gates; (c) `deriveIds` prefix trimming has a subtle edge (`6.RP.A.1` vs `6.RP.A.2` common prefix is `6.RP.A.` → trim to `6.RP.A`) — the Task 3 tests pin the expected behavior; make the tests pass, not the sketch.
