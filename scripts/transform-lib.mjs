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

// Longest common string prefix shared by every entry in `strings`.
function longestCommonPrefix(strings) {
  if (!strings.length) return '';
  let prefix = strings[0];
  for (const s of strings.slice(1)) {
    while (prefix && !s.startsWith(prefix)) prefix = prefix.slice(0, -1);
    if (!prefix) break;
  }
  return prefix;
}

export function deriveIds(records, used) {
  const ids = new Map();

  const claim = (guid, wanted, asnIdentifier) => {
    const id = used.has(wanted) ? `${wanted}~${asnIdentifier}` : wanted;
    used.add(id);
    ids.set(guid, id);
  };

  for (const record of records) {
    if (record.statementNotation) {
      claim(record.id, record.statementNotation, record.asnIdentifier);
      continue;
    }

    const descendantNotations = records
      .filter(r => r.ancestorIds?.includes(record.id) && r.statementNotation)
      .map(r => r.statementNotation);

    // Trim the trailing dot left behind when the common prefix stops mid-segment
    // (e.g. "…6.RP.A.1" / "…6.RP.A.2" share "…6.RP.A." → "…6.RP.A").
    const prefix = longestCommonPrefix(descendantNotations).replace(/\.$/, '');

    if (prefix.length >= 4 && !used.has(prefix)) {
      claim(record.id, prefix, record.asnIdentifier);
    } else {
      claim(record.id, `asn:${record.asnIdentifier}`, record.asnIdentifier);
    }
  }

  return ids;
}
