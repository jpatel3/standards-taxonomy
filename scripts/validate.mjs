import { createHash } from 'node:crypto';
import { readFileSync, existsSync } from 'node:fs';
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

  const checkStandardShape = (s, where) => {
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

  // corrections.json — optional file (not part of the original brief's dataset;
  // only validated when present, so synthetic mini datasets without it are unaffected)
  const correctionsPath = join(dataDir, 'corrections.json');
  if (existsSync(correctionsPath)) {
    let corrections;
    try { corrections = readJson(correctionsPath); } catch (e) { err(`corrections.json: ${e.message}`); corrections = null; }
    if (corrections) {
      const seenIds = new Set();
      for (const c of corrections.corrections ?? []) {
        if (seenIds.has(c.id)) err(`corrections.json: duplicate id ${c.id}`);
        seenIds.add(c.id);
        const standard = allByFile['ngss']?.get(c.id);
        if (!standard) { err(`corrections.json: dangling id ${c.id}`); continue; }
        if (c.field !== 'statement') err(`corrections.json ${c.id}: field must be "statement", got "${c.field}"`);
        if (!/^https:\/\/www\.nextgenscience\.org\//.test(c.source ?? '')) err(`corrections.json ${c.id}: bad source "${c.source}"`);
        if (standard.statement !== c.official) err(`corrections.json ${c.id}: standard's current statement does not match correction's official text`);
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

// CLI entry point: run only when this file is executed directly (`node scripts/validate.mjs`),
// not when imported by tests.
if (process.argv[1] && import.meta.url === `file://${process.argv[1]}`) {
  const { errors, warnings } = validate({});
  for (const w of warnings) console.log(`WARN  ${w}`);
  for (const e of errors) console.log(`ERROR ${e}`);
  console.log(`${errors.length} errors, ${warnings.length} warnings`);
  process.exit(errors.length ? 1 : 0);
}
