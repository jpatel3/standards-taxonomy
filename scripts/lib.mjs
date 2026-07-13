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
