import { slugify } from './lib.mjs';

export const DEPTH_LEVELS = {
  ngss: ['topic', 'group', 'performance-expectation', 'foundation-element'],
  'ccss-math': ['category-or-domain', 'cluster', 'standard', 'component'],
  'ccss-ela': ['section', 'sub-group', 'standard', 'component'],
};

export function levelFor(record, frameworkId) {
  if (record.statementLabel) return slugify(record.statementLabel);
  return DEPTH_LEVELS[frameworkId]?.[record.depth] ?? 'node';
}

// Derives a framework's `hierarchyLevels` (root -> leaf) from the `level`
// values actually emitted onto its transformed standards, rather than from a
// hand-maintained constant that can silently drift from what levelFor()
// really produces (e.g. DEPTH_LEVELS above is a depth-index fallback table,
// but most real records get their level from `statementLabel` instead, so
// DEPTH_LEVELS alone is not a reliable list of what's actually emitted).
//
// Each distinct level is ordered by the shallowest `path.length` (depth) at
// which it's ever observed, root first; levels tied at the same shallowest
// depth are ordered alphabetically for a stable, deterministic result.
export function deriveHierarchyLevels(standards) {
  const minDepth = new Map();
  for (const s of standards) {
    const depth = s.path.length;
    const cur = minDepth.get(s.level);
    if (cur === undefined || depth < cur) minDepth.set(s.level, depth);
  }
  return [...minDepth.keys()].sort((a, b) => (minDepth.get(a) - minDepth.get(b)) || a.localeCompare(b));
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
    if (['SEP', 'CCC', 'DCI'].includes(record.statementNotation)) return 'other'; // foundation-box catalog root, not a PE topic
    const hasPe = all.some(r => r.statementLabel === 'Performance Expectation' && r.ancestorIds?.includes(record.id));
    return hasPe ? 'topic' : 'other';
  }

  // Foundation-box catalog: in the real NGSS API export, SEP/CCC/DCI reference
  // trees are standalone (rooted at their own depth-0 "SEP"/"CCC"/"DCI" node),
  // not nested under individual PEs — unlike the depth===3-under-a-PE shape
  // below, which some fixtures assume. Depth-to-root varies by type (SEP has
  // an extra grade-band level), so detect membership via the ancestor with
  // depth 0, and only take the leaf statements (no children of their own) as
  // meaningful dimension entries — mid-level category/grade-band nodes are
  // just grouping headers.
  if (record.depth > 0) {
    const root = all.find(r => r.depth === 0 && record.ancestorIds?.includes(r.id));
    if (root && ['SEP', 'CCC', 'DCI'].includes(root.statementNotation)) {
      const isLeaf = !all.some(r => r.parentId === record.id);
      return isLeaf && record.statementNotation ? 'foundation' : 'other';
    }
  }

  if (record.depth === 3) {
    const parent = all.find(r => r.id === record.parentId);
    if (parent?.statementLabel === 'Performance Expectation') return 'foundation';
  }
  return 'other';
}

// Longest common prefix shared by every entry in `strings`, compared whole
// `.`-separated segment at a time so the result always lands on a segment
// boundary (never mid-token, e.g. "CCSS.Math.Content.6.R").
function longestCommonPrefix(strings) {
  if (!strings.length) return '';
  const segmented = strings.map(s => s.split('.'));
  let commonLen = segmented[0].length;
  for (const segs of segmented.slice(1)) {
    const max = Math.min(commonLen, segs.length);
    let i = 0;
    while (i < max && segs[i] === segmented[0][i]) i++;
    commonLen = i;
  }
  return segmented[0].slice(0, commonLen).join('.');
}

export function deriveIds(records, used) {
  const ids = new Map();

  const claim = (guid, wanted, asnIdentifier) => {
    const id = used.has(wanted) ? `${wanted}~${asnIdentifier}` : wanted;
    used.add(id);
    ids.set(guid, id);
  };

  // Pass 1: claim every verbatim statementNotation id first, regardless of
  // input order. This must run to completion before any prefix is derived,
  // so a no-notation parent can never steal an id that rightfully belongs,
  // verbatim, to one of its descendants (which would otherwise depend on
  // whether the parent or child happened to be processed first).
  const noNotationRecords = [];
  for (const record of records) {
    if (record.statementNotation) {
      claim(record.id, record.statementNotation, record.asnIdentifier);
    } else {
      noNotationRecords.push(record);
    }
  }

  // Pass 2: derive segment-aware common-prefix ids for records without a
  // notation of their own, checked against the now-complete `used` set. If
  // the derived prefix collides with an id already claimed in pass 1 (e.g.
  // a single child whose whole notation the prefix reduces to), fall back
  // to asn: rather than suffixing — the prefix never had a rightful claim
  // to that exact id.
  for (const record of noNotationRecords) {
    const descendantNotations = records
      .filter(r => r.ancestorIds?.includes(record.id) && r.statementNotation)
      .map(r => r.statementNotation);

    const prefix = longestCommonPrefix(descendantNotations);

    if (prefix.length >= 4 && !used.has(prefix)) {
      claim(record.id, prefix, record.asnIdentifier);
    } else {
      claim(record.id, `asn:${record.asnIdentifier}`, record.asnIdentifier);
    }
  }

  return ids;
}
