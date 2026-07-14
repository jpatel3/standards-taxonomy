import { createHash } from 'node:crypto';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { readJson } from './lib.mjs';

const GRADE_RE = /^(K|[0-9]{1,2})(-(K|[0-9]{1,2}))?$/;
const SUBJECTS = ['science', 'math', 'ela'];
const isStrArray = v => Array.isArray(v) && v.every(x => typeof x === 'string');
const isNonEmptyStr = v => typeof v === 'string' && v.length > 0;
const isPlainObject = v => v !== null && typeof v === 'object' && !Array.isArray(v);

export function validate({ dataDir = 'data', checkCounts = true, checkManifest = true } = {}) {
  const errors = [], warnings = [];
  const err = m => errors.push(m), warn = m => warnings.push(m);
  const load = p => { try { return readJson(join(dataDir, p)); } catch (e) { err(`${p}: ${e.message}`); return null; } };

  // Generic hand-coded shape checker mirroring a schema's {required, additionalProperties:false}
  // contract: flags any field not in `required`'s key set, any required field that's absent, and
  // (via each field's predicate) values with the wrong type/enum/pattern. Reused for every
  // record shape below instead of one copy-pasted block per file.
  const checkShape = (obj, { required, where }) => {
    if (!isPlainObject(obj)) { err(`${where}: not an object`); return; }
    const fields = Object.keys(required);
    for (const k of Object.keys(obj)) if (!fields.includes(k)) err(`${where}: unexpected field ${k}`);
    for (const k of fields) {
      if (!(k in obj)) { err(`${where}: missing field ${k}`); continue; }
      if (!required[k](obj[k], obj)) err(`${where}: bad field ${k} (${JSON.stringify(obj[k])})`);
    }
  };

  // schema/standards.schema.json (also used for extensions/ccss-ela-anchors.json's anchors[])
  const STANDARD_FIELDS = {
    id: isNonEmptyStr,
    framework: isNonEmptyStr,
    grade: v => typeof v === 'string' && GRADE_RE.test(v),
    subject: v => SUBJECTS.includes(v),
    level: isNonEmptyStr,
    path: isStrArray,
    parent: v => v === null || typeof v === 'string',
    children: isStrArray,
    statement: isNonEmptyStr,
    notes: v => v === null || typeof v === 'string',
  };
  const checkStandardShape = (s, where) => checkShape(s, { required: STANDARD_FIELDS, where: `${where} ${s?.id ?? '?'}` });

  const fwFile = load('frameworks.json');
  const files = { 'standards/ngss.json': null, 'standards/ccss-math.json': null, 'standards/ccss-ela.json': null };
  for (const p of Object.keys(files)) files[p] = load(p);
  const dims = load('extensions/ngss-dimensions.json');
  const anchors = load('extensions/ccss-ela-anchors.json');
  const xwalk = load('crosswalks.json');
  if (errors.length) return { errors, warnings };

  // schema/frameworks.schema.json
  const FRAMEWORK_FIELDS = {
    id: isNonEmptyStr,
    name: isNonEmptyStr,
    publisher: isNonEmptyStr,
    subject: v => SUBJECTS.includes(v),
    license: isNonEmptyStr,
    hierarchyLevels: isStrArray,
    standardsFile: isNonEmptyStr,
    extensionFiles: isStrArray,
    source: isPlainObject,
  };
  for (const fw of fwFile.frameworks ?? []) checkShape(fw, { required: FRAMEWORK_FIELDS, where: `frameworks.json[${fw?.id ?? '?'}]` });

  const hierarchyLevelsByFw = new Map((fwFile.frameworks ?? []).map(fw => [fw.id, new Set(fw.hierarchyLevels ?? [])]));

  const allByFile = {};
  for (const [p, f] of Object.entries(files)) {
    const fwId = p.match(/standards\/(.+)\.json/)[1];
    if (f.framework !== fwId) err(`${p}: framework field ${f.framework} != ${fwId}`);
    const allowedLevels = hierarchyLevelsByFw.get(fwId);
    const byId = new Map();
    for (const s of f.standards) {
      checkStandardShape(s, p);
      if (byId.has(s.id)) err(`${p}: duplicate id ${s.id}`);
      byId.set(s.id, s);
      if (s.framework !== fwId) err(`${p} ${s.id}: wrong framework`);
      if (allowedLevels && s.level != null && !allowedLevels.has(s.level)) {
        err(`${p} ${s.id}: level "${s.level}" not in frameworks.json hierarchyLevels for ${fwId}`);
      }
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

  // extensions/ngss-dimensions.json: dimensions[] and links[] shapes (schema/ngss-dimensions.schema.json)
  const DIMENSION_FIELDS = {
    id: isNonEmptyStr,
    type: v => ['sep', 'ccc', 'dci'].includes(v),
    description: isNonEmptyStr,
  };
  for (const d of dims.dimensions) checkShape(d, { required: DIMENSION_FIELDS, where: `dimensions[${d?.id ?? '?'}]` });
  const DIM_LINK_FIELDS = {
    pe: isNonEmptyStr,
    dimensions: v => isStrArray(v) && v.length >= 1,
  };
  for (const l of dims.links) checkShape(l, { required: DIM_LINK_FIELDS, where: `dimension link[${l?.pe ?? '?'}]` });

  const dimIds = new Set(dims.dimensions.map(d => d.id));
  const peIds = new Set([...allByFile['ngss'].values()].filter(s => s.level === 'performance-expectation').map(s => s.id));
  for (const l of dims.links) {
    if (!peIds.has(l.pe)) err(`dimension link: ${l.pe} is not a PE`);
    for (const d of l.dimensions) if (!dimIds.has(d)) err(`dimension link ${l.pe}: dangling ${d}`);
  }

  // extensions/ccss-ela-anchors.json: anchors[] via standard shape, links[] shape (schema/ccss-ela-anchors.schema.json)
  const anchorIds = new Set(anchors.anchors.map(a => a.id));
  for (const a of anchors.anchors) checkStandardShape(a, 'anchors');
  const ANCHOR_LINK_FIELDS = {
    standard: isNonEmptyStr,
    anchor: isNonEmptyStr,
    source: isNonEmptyStr,
  };
  for (const l of anchors.links) checkShape(l, { required: ANCHOR_LINK_FIELDS, where: `anchor link[${l?.standard ?? '?'}]` });
  for (const l of anchors.links) {
    if (!allByFile['ccss-ela'].has(l.standard)) err(`anchor link: dangling standard ${l.standard}`);
    if (!anchorIds.has(l.anchor)) err(`anchor link: dangling anchor ${l.anchor}`);
  }

  // crosswalks.json: edges[] shape (schema/crosswalks.schema.json)
  const EDGE_FIELDS = {
    from: isNonEmptyStr,
    to: isNonEmptyStr,
    type: v => v === 'ngss-ccss-connection',
    source: v => typeof v === 'string' && /^https?:\/\//.test(v),
  };
  for (const e of xwalk.edges) checkShape(e, { required: EDGE_FIELDS, where: `crosswalk[${e?.from ?? '?'}->${e?.to ?? '?'}]` });
  for (const e of xwalk.edges) {
    if (!allByFile['ngss'].has(e.from)) err(`crosswalk: dangling from ${e.from}`);
    if (!allByFile['ccss-math'].has(e.to) && !allByFile['ccss-ela'].has(e.to)) err(`crosswalk: dangling to ${e.to}`);
    // stricter than the schema's generic https?:// pattern: crosswalk provenance must be an
    // official NGSS page (rule 4), not merely shape-valid.
    if (!/^https:\/\/www\.nextgenscience\.org\//.test(e.source ?? '')) err(`crosswalk ${e.from}: bad source`);
  }

  // corrections.json — optional file (not part of the original brief's dataset; only validated
  // when present, so synthetic mini datasets without it are unaffected). No schema/*.json
  // counterpart exists for it, so its shape is hand-coded here per {id, field, replaced,
  // official, source}.
  const CORRECTION_FIELDS = {
    id: isNonEmptyStr,
    field: v => v === 'statement',
    replaced: v => typeof v === 'string',
    official: isNonEmptyStr,
    source: isNonEmptyStr,
  };
  const correctionsPath = join(dataDir, 'corrections.json');
  if (existsSync(correctionsPath)) {
    let corrections;
    try { corrections = readJson(correctionsPath); } catch (e) { err(`corrections.json: ${e.message}`); corrections = null; }
    if (corrections) {
      const seenIds = new Set();
      for (const c of corrections.corrections ?? []) {
        checkShape(c, { required: CORRECTION_FIELDS, where: `corrections.json[${c?.id ?? '?'}]` });
        if (seenIds.has(c.id)) err(`corrections.json: duplicate id ${c.id}`);
        seenIds.add(c.id);
        const standard = allByFile['ngss']?.get(c.id);
        if (!standard) { err(`corrections.json: dangling id ${c.id}`); continue; }
        if (!/^https:\/\/www\.nextgenscience\.org\//.test(c.source ?? '')) err(`corrections.json ${c.id}: bad source "${c.source}"`);
        if (typeof c.official === 'string' && standard.statement !== c.official) err(`corrections.json ${c.id}: standard's current statement does not match correction's official text`);
      }
    }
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
      // schema/manifest.schema.json: top-level shape, then each files[] entry's shape.
      const MANIFEST_FILE_FIELDS = {
        sha256: v => typeof v === 'string' && /^[0-9a-f]{64}$/.test(v),
        bytes: v => Number.isInteger(v),
        records: v => Number.isInteger(v),
      };
      const MANIFEST_FIELDS = {
        version: isNonEmptyStr,
        generated: v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v),
        files: isPlainObject,
        counts: v => isPlainObject(v) && Object.values(v).every(Number.isInteger),
      };
      checkShape(manifest, { required: MANIFEST_FIELDS, where: 'manifest.json' });
      for (const [p, meta] of Object.entries(manifest.files ?? {})) {
        checkShape(meta, { required: MANIFEST_FILE_FIELDS, where: `manifest.json.files[${p}]` });
        const buf = readFileSync(join(dataDir, p));
        const sha = createHash('sha256').update(buf).digest('hex');
        if (sha !== meta.sha256) err(`manifest: sha mismatch for ${p}`);
        if (buf.length !== meta.bytes) err(`manifest: byte mismatch for ${p}`);
      }
    }
  }
  return { errors, warnings };
}

// CLI entry point: run only when this file is executed directly (`node scripts/validate.mjs`),
// not when imported by tests.
if (process.argv[1] && import.meta.url === `file://${process.argv[1]}`) {
  const { errors, warnings } = validate({});
  for (const w of warnings) console.log(`WARN  ${w}`);
  for (const e of errors) console.log(`ERROR ${e}`);
  console.log(`${errors.length} errors, ${warnings.length} warnings`);
  process.exit(errors.length ? 1 : 0);
}
