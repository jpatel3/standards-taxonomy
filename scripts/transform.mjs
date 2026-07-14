import { existsSync } from 'node:fs';
import { FRAMEWORKS, API, normalizeGrade, gradeBand, writeJson, readJson } from './lib.mjs';
import { deriveIds, classifyNgss, levelFor, dimensionType, deriveHierarchyLevels } from './transform-lib.mjs';

const CORRECTIONS_PATH = 'data/corrections.json';

// Applies committed field-level corrections (data/corrections.json) to a
// framework's transformed standards, in place. Corrections are sourced from
// the live nextgenscience.org pages (see scripts/statement-corrections.mjs)
// and supersede the 2013 ASN/Common Standards Project export text, which has
// drifted from the site's post-2013 errata on a handful of PEs. This is the
// only place `data/corrections.json` gets consumed — regenerating it
// requires the page cache (raw/ngss-pages/, git-ignored), but *applying* the
// already-committed file requires nothing beyond the repo itself, so
// `npm run transform` stays deterministic on a fresh checkout.
export function applyCorrections(standards, corrections) {
  const byId = new Map(standards.map(s => [s.id, s]));
  let applied = 0;
  for (const c of corrections) {
    const s = byId.get(c.id);
    if (s && Object.prototype.hasOwnProperty.call(s, c.field)) {
      s[c.field] = c.official;
      applied++;
    }
  }
  return applied;
}

const EXTENSION_FILES = {
  ngss: ['extensions/ngss-dimensions.json'],
  'ccss-math': [],
  'ccss-ela': ['extensions/ccss-ela-anchors.json'],
};

const norm = s => (s ?? '').replace(/\s+/g, ' ').trim();

// ELA anchor strand -> CCRA anchor strand letter (RL/RI/RH/RST all anchor to
// Reading "R"; W/WHST anchor to Writing "W"; SL and L map to themselves).
const STRAND_TO_ANCHOR = { RL: 'R', RI: 'R', RH: 'R', RST: 'R', W: 'W', WHST: 'W', SL: 'SL', L: 'L' };

export function transformFramework(fw, rawSets) {
  const out = new Map(); // finalId -> standard (plus _grades/_conflict scratch, stripped before return)
  const anchors = new Map(); // ELA CCRA anchors: finalId -> standard
  const dimById = new Map(); // NGSS foundation dimensions: id -> {id, type, description}
  const peLinks = new Map(); // NGSS PE id -> Set(dimension ids)
  let excludedOther = 0;

  for (const { setSlug, data } of rawSets) {
    const grade = normalizeGrade(setSlug);
    const records = Object.values(data.standards).sort((a, b) => a.position - b.position);
    const byGuid = Object.fromEntries(records.map(r => [r.id, r]));
    // Fresh `used` per set: deriveIds only needs to resolve collisions within
    // this set. Cross-set identity (MP, CCRA, RH/RST/WHST reappearing in
    // every grade's set) is handled below purely by matching final ids.
    const ids = deriveIds(records, new Set());

    // Classify every record for routing (standard / group / foundation / anchor / other-excluded).
    const routeOf = new Map();
    for (const r of records) {
      if (fw.id === 'ngss') {
        const c = classifyNgss(r, records);
        routeOf.set(r.id, c === 'pe' || c === 'topic' ? 'standard' : c);
      } else if (fw.id === 'ccss-ela') {
        const id = ids.get(r.id);
        const isAnchorRoot = r.depth === 0 && /College and Career Readiness Anchor/i.test(r.description ?? '');
        routeOf.set(r.id, id.includes('.CCRA.') || isAnchorRoot ? 'anchor' : 'standard');
      } else {
        routeOf.set(r.id, 'standard');
      }
    }

    // Nearest ancestor sharing the record's own route (skips dropped NGSS
    // group nodes so PEs reparent directly onto their topic; skips non-anchor
    // ancestors so ELA anchor standards reparent onto the CCRA anchor root
    // rather than an unrelated 'standard'-routed ancestor).
    const finalParent = guid => {
      const myRoute = routeOf.get(guid);
      let p = byGuid[guid]?.parentId;
      while (p && routeOf.get(p) !== myRoute) p = byGuid[p]?.parentId;
      return p ? ids.get(p) : null;
    };

    for (const r of records) {
      const route = routeOf.get(r.id);
      const id = ids.get(r.id);

      if (route === 'group') continue;
      if (route === 'other') { excludedOther++; continue; }

      if (route === 'foundation') {
        if (!dimById.has(id)) dimById.set(id, { id, type: dimensionType(id), description: norm(r.description) });
        // Only record a PE link when this foundation element is actually
        // nested under a PE (a shape some fixtures assume). In the real NGSS
        // API export, SEP/CCC/DCI foundation-box catalogs are standalone
        // trees with no structural link to individual PEs, so most real
        // foundation elements get captured here without a link.
        if (byGuid[r.parentId]?.statementLabel === 'Performance Expectation') {
          const pe = ids.get(r.parentId);
          if (!peLinks.has(pe)) peLinks.set(pe, new Set());
          peLinks.get(pe).add(id);
        }
        continue;
      }

      const target = route === 'anchor' ? anchors : out;
      const existing = target.get(id);
      const notes = (r.comments ?? []).filter(Boolean).join('\n\n') || null;

      if (existing) {
        // Cross-set identity: same final id (== same statementNotation) means
        // the same record reappearing in a different grade's set. Merge the
        // grade band and flag (but keep) any statement-text disagreement.
        existing._grades.push(grade);
        existing.grade = gradeBand(existing._grades);
        if (norm(existing.statement) !== norm(r.description)) existing._conflict = true;
        continue;
      }

      target.set(id, {
        id,
        framework: fw.id,
        grade,
        subject: fw.subject,
        level: levelFor(r, fw.id),
        path: [],
        parent: finalParent(r.id),
        children: [],
        statement: norm(r.description),
        notes,
        _grades: [grade],
      });
    }
  }

  // Wire children + path from parent pointers (both standards and anchors
  // participate so anchor->anchor nesting, if any, resolves too).
  const all = [...out.values(), ...anchors.values()];
  const byId = new Map(all.map(s => [s.id, s]));
  for (const s of all) if (s.parent && byId.has(s.parent)) byId.get(s.parent).children.push(s.id);
  for (const s of all) {
    s.children = [...new Set(s.children)].sort();
    const path = [];
    const seen = new Set([s.id]);
    for (let p = s.parent; p && byId.has(p); p = byId.get(p).parent) {
      if (seen.has(p) || seen.size > 25) {
        throw new Error(`transformFramework: cycle (or excessive depth) detected in parent chain at id "${p}"`);
      }
      seen.add(p);
      path.unshift(p);
    }
    s.path = path;
  }

  const conflicts = all.filter(s => s._conflict).map(s => s.id);
  for (const s of all) { delete s._grades; delete s._conflict; }

  if (excludedOther) console.log(`  [${fw.id}] excluded ${excludedOther} non-PE narrative/grouping records (topic connections text, foundation-box category and grade-band headers, etc.)`);
  if (conflicts.length) console.log(`  [${fw.id}] WARNING statement-text conflicts on merge: ${conflicts.join(', ')}`);

  const result = { standards: [...out.values()].sort((a, b) => a.id.localeCompare(b.id)) };

  if (fw.id === 'ngss') {
    result.dimensions = {
      dimensions: [...dimById.values()].sort((a, b) => a.id.localeCompare(b.id)),
      links: [...peLinks.entries()]
        .map(([pe, dims]) => ({ pe, dimensions: [...dims].sort() }))
        .sort((a, b) => a.pe.localeCompare(b.pe)),
    };
  }

  if (fw.id === 'ccss-ela') {
    const anchorIds = new Set(anchors.keys());
    const links = [];
    for (const s of result.standards) {
      const m = s.id.match(/^CCSS\.ELA-Literacy\.(RL|RI|RH|RST|WHST|W|SL|L)\.([^.]+)\.(\d+)$/);
      if (!m) continue;
      const anchor = `CCSS.ELA-Literacy.CCRA.${STRAND_TO_ANCHOR[m[1]]}.${m[3]}`;
      if (anchorIds.has(anchor)) {
        links.push({
          standard: s.id,
          anchor,
          source: 'CCSS ELA/Literacy document: grade-specific standards correspond to CCR anchor standards by number',
        });
      }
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
  const retrieved = new Date().toISOString().slice(0, 10);
  const corrections = existsSync(CORRECTIONS_PATH) ? readJson(CORRECTIONS_PATH).corrections : [];

  for (const fw of FRAMEWORKS) {
    const rawSets = fw.setIds.map(setId => {
      const p = `raw/${fw.id}/${setId}.json`;
      if (!existsSync(p)) throw new Error(`missing ${p} — run npm run fetch first`);
      return { setSlug: setId.split('_').pop(), data: readJson(p) };
    });

    const { standards, dimensions, anchors } = transformFramework(fw, rawSets);

    if (corrections.length) {
      const applied = applyCorrections(standards, corrections);
      if (applied) console.log(`${fw.id}: applied ${applied} correction(s) from ${CORRECTIONS_PATH}`);
    }

    writeJson(`data/standards/${fw.id}.json`, { framework: fw.id, standards });
    console.log(`${fw.id}: ${standards.length} standards`);

    if (dimensions) {
      writeJson('data/extensions/ngss-dimensions.json', dimensions);
      console.log(`ngss dimensions: ${dimensions.dimensions.length}, links: ${dimensions.links.length}`);
    }
    if (anchors) {
      writeJson('data/extensions/ccss-ela-anchors.json', anchors);
      console.log(`ela anchors: ${anchors.anchors.length}, links: ${anchors.links.length}`);
    }

    frameworksOut.push({
      id: fw.id,
      name: fw.name,
      publisher: fw.publisher,
      subject: fw.subject,
      license: fw.license,
      hierarchyLevels: deriveHierarchyLevels(standards),
      standardsFile: `standards/${fw.id}.json`,
      extensionFiles: EXTENSION_FILES[fw.id],
      source: { api: API, setIds: fw.setIds, retrieved },
    });
  }

  writeJson('data/frameworks.json', { frameworks: frameworksOut });
  console.log('wrote data/frameworks.json');
}
