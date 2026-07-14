import { slugify } from './lib.mjs';

// --- URL scheme -------------------------------------------------------
//
// nextgenscience.org runs on Drupal with the Pathauto module, which
// generates path aliases from the node title but drops a fixed list of
// short English "noise" words (Pathauto's default `ignore_words` setting)
// entirely rather than just hyphenating them. Confirmed against real pages:
//   "Earth's Place in the Universe"        -> .../earths-place-universe        (drops "in", "the")
//   "...Applications in Technologies for..." -> drops "in", "for"
//   "From Molecules to Organisms: ..."     -> drops "from", "to"
//   "Heredity: ... Variation of Traits"    -> drops "of"
// "and" and other longer/contentful words are always kept.
const PATHAUTO_STOPWORDS = new Set([
  'a', 'an', 'as', 'at', 'before', 'but', 'by', 'for', 'from', 'is', 'in',
  'into', 'like', 'of', 'off', 'on', 'onto', 'per', 'since', 'than', 'that',
  'the', 'this', 'to', 'when', 'with', 'without',
]);

function topicSlug(topicName) {
  const kept = topicName
    .split(/\s+/)
    .filter(word => !PATHAUTO_STOPWORDS.has(word.toLowerCase().replace(/[^a-z0-9]/g, '')));
  // Pathauto strips apostrophes rather than treating them as word breaks:
  // "Earth's" -> "earths", not "earth-s".
  return slugify(kept.join(' ').replace(/['’]/g, ''));
}

export function peUrl(peId, topicName) {
  return `https://www.nextgenscience.org/pe/${peId.toLowerCase()}-${topicSlug(topicName)}`;
}

// --- CCSS code normalization -------------------------------------------

export function toCcssId(code, subject) {
  const c = code.trim().replace(/\s+/g, '');
  if (subject === 'math') {
    const mp = c.match(/^MP\.?(\d)$/);
    if (mp) return `CCSS.Math.Practice.MP${mp[1]}`;
    // High-school domain codes are rendered inconsistently on the live site:
    // both "HSN-Q.A.1" (hyphen) and "HSN.Q.A.1" (dot) appear for the same
    // standard across different PE pages. Our catalog only has the hyphen
    // form (CCSS.Math.Content.HSN-Q.A.1), so normalize the separator.
    const hs = c.match(/^(HS[A-Z])[.-]([A-Z]+)\.(.+)$/);
    if (hs) return `CCSS.Math.Content.${hs[1]}-${hs[2]}.${hs[3]}`;
    return `CCSS.Math.Content.${c}`;
  }
  // A handful of HS-LS4 PE pages render the RST/WHST grade band with the
  // dot and hyphen swapped ("RST-11.12.1" instead of "RST.11-12.1") — a
  // copy-paste artifact repeated identically across that PE family. The
  // intended standard is unambiguous, so normalize it rather than losing it.
  const swapped = c.match(/^([A-Z]{2,4})-(\d{1,2})\.(\d{1,2})\.(.+)$/);
  if (swapped) return `CCSS.ELA-Literacy.${swapped[1]}.${swapped[2]}-${swapped[3]}.${swapped[4]}`;
  return `CCSS.ELA-Literacy.${c}`;
}

// --- Common Core connections box ---------------------------------------
//
// Written against the real MS-PS1-1 page (tests/fixtures/pe-page.html) and
// verified against ~15 other live pages. The page renders the "Common Core
// State Standards Connections" box as a small table whose only two-column
// header rows read literally "ELA/Literacy -" and "Mathematics -" (one or
// both may be entirely absent when a PE has no connections for that
// subject), followed by one <tr> per standard: <th><a href=".../corestandards.org/...">CODE</a></th>.
// corestandards.org links appear nowhere else on the page, so this token
// scan is safe to run over the whole document (which also means the 3x
// duplicated tab markup on the live page just produces harmless repeats,
// deduped below).
const TOKEN_RE = /(ELA\/Literacy|Mathematics)\s*-|<th>\s*<a\b[^>]*\bhref="[^"]*corestandards\.org[^"]*"[^>]*>\s*([^<]+?)\s*<\/a>\s*<\/th>/gi;

export function parseConnections(html) {
  if (!/Common Core State Standards Connections/i.test(html)) return { math: [], ela: [] };
  const math = [], ela = [];
  let subject = null;
  for (const m of html.matchAll(TOKEN_RE)) {
    if (m[1]) {
      subject = m[1].toLowerCase().startsWith('math') ? 'math' : 'ela';
    } else if (m[2] && subject) {
      const code = m[2].replace(/\s+/g, '');
      const arr = subject === 'math' ? math : ela;
      if (!arr.includes(code)) arr.push(code);
    }
  }
  return { math, ela };
}

// --- Foundation boxes (SEP / DCI / CCC) ---------------------------------

function decodeEntities(s) {
  return s
    .replace(/&nbsp;/g, ' ')
    .replace(/&ndash;|&#8211;/g, '–')
    .replace(/&mdash;|&#8212;/g, '—')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#39;|&rsquo;/g, '’')
    .replace(/&quot;/g, '"');
}

// The popup spans in the statement row carry a `title="..."` tooltip that,
// on some PE pages, contains *raw unescaped* HTML (e.g. `title="<h4>Foo</h4>
// <p>bar</p>">visible text`) rather than entity-escaped markup like the
// MS-PS1-1 fixture. A plain `<[^>]+>` strip would then chop the tag off at
// the first '>' inside that raw markup, leaking the tooltip's own text
// (practice/CCC/DCI descriptions) into the visible statement. Strip the
// whole `title="..."` (or '...') attribute value first, whichever quote
// style and whatever it contains, before removing tags.
function stripTitleAttrs(s) {
  return s.replace(/\btitle=(["'])[\s\S]*?\1/gi, '');
}

function stripTags(s) {
  return decodeEntities(stripTitleAttrs(s).replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
}

// Some pages leave a bullet's </li> out entirely (e.g. 4-ESS3-2's CCC box:
// "<li>Cause and effect...</a></ul>" with no </li>). A strict </li> match
// would then swallow everything up to the *next* bullet's </li> — including
// unrelated "- - -" divider text and an entire "Connections to..." h3/ul
// subsection in between. Treat </ul> as an equally valid bullet terminator.
function extractListItems(sectionHtml) {
  const items = [...sectionHtml.matchAll(/<li>([\s\S]*?)(?:<\/li>|<\/ul>)/gi)]
    .map(m => stripTags(m[1]))
    .filter(Boolean);
  return [...new Set(items)];
}

// A DCI section heading looks like "PS1.A: Structure and Properties of Matter"
// or "ETS1.A:  Defining and Delimiting Engineering Problems".
const DCI_CODE_RE = /^\s*(?:<[^>]*>\s*)*([A-Z]{2,4}\d\.[A-Z])\s*:/;

export function parseFoundationBoxes(html) {
  // Some pages render the row's class with a stray leading space
  // (class=" row3" — e.g. all four K-ESS3/K-LS1 pages), so match "row3" as
  // a whole word inside the attribute rather than requiring an exact value.
  const rowMatch = html.match(/<tr\s+class=["'][^"']*\brow3\b[^"']*["']>([\s\S]*?)<\/tr>/i);
  if (!rowMatch) return { sep: [], dci: [], ccc: [] };
  const row = rowMatch[1];
  const blueIdx = row.search(/class=["'][^"']*\bblue\b[^"']*["']/i);
  const orangeIdx = row.search(/class=["'][^"']*\borange\b[^"']*["']/i);
  const greenIdx = row.search(/class=["'][^"']*\bgreen\b[^"']*["']/i);
  const end = idx => (idx === -1 ? undefined : idx);

  const blue = blueIdx === -1 ? '' : row.slice(blueIdx, end(orangeIdx));
  const orange = orangeIdx === -1 ? '' : row.slice(orangeIdx, end(greenIdx));
  const green = greenIdx === -1 ? '' : row.slice(greenIdx);

  const sep = extractListItems(blue);
  const ccc = extractListItems(green);

  // Each <h3> inside the orange (DCI) box starts a new DCI code; the bullets
  // that follow (up to the next <h3> or the end of the box) belong to it.
  // A PE can integrate more than one DCI element (e.g. PS2.A and PS2.B).
  const dci = [];
  const chunks = orange.split(/<h3[^>]*>/i).slice(1);
  for (const chunk of chunks) {
    const codeMatch = chunk.match(DCI_CODE_RE);
    if (!codeMatch) continue;
    const texts = extractListItems(chunk);
    if (texts.length) dci.push({ code: codeMatch[1], texts });
  }
  return { sep, dci, ccc };
}

// --- PE statement (for verification against data/standards/ngss.json) --

export function normalizeText(s) {
  return s
    .toLowerCase()
    .replace(/[‘’]/g, "'")
    .replace(/[–—]/g, '-')
    .replace(/[^a-z0-9\s]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

// The statement row renders as:
//   <tr><th>{PE-ID}.</th><td>
//     <span class="popup" title="...">visible text</span>
//     ...
//     <span class='red'>[Clarification Statement: ...]</span>
//     <span class='red'>[<em>Assessment Boundary: ...</em>]</span>
//   </td></tr>
// The statement is the concatenation of the visible (non-title-attribute)
// text of everything before the red clarification/assessment spans.
export function parseStatement(html, peId) {
  const escapedId = peId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // Stop at the statement cell's own </td> (or the </table> that wraps this
  // whole "Students who demonstrate understanding" block, whichever comes
  // first) rather than at a following </tr>: the live site's row-closing
  // tags are unreliable — seen swapped (MS-ESS3-1's "...</span></tr></td>"),
  // simply missing before the next row opens (2-ESS2-3), and, in 3-ESS2-2,
  // the </td> itself is missing entirely and only the wrapping </table>
  // survives. The <td> we matched has no nested td/tr/table of its own
  // (just popup spans), so the first </td> or </table> is reliably the
  // row's real end regardless of what happens to </tr>.
  const rowRe = new RegExp(`<th>\\s*${escapedId}\\.\\s*<\\/th>\\s*<td>([\\s\\S]*?)(?:<\\/td>|<\\/table>)`, 'i');
  const m = html.match(rowRe);
  if (!m) return null;
  // The clarification/assessment notes always come after the real statement,
  // wrapped in <span class='red'>...</span> — except the closing </span> is
  // sometimes just missing in the source markup (e.g. MS-PS3-5). Rather than
  // matching a pair that may not exist, truncate at the *opening* red-span
  // marker: everything before it is the statement, everything from it on is
  // notes, closed or not.
  const cutIdx = m[1].search(/<span class=['"]red['"]/i);
  const withoutNotes = cutIdx === -1 ? m[1] : m[1].slice(0, cutIdx);
  return stripTags(withoutNotes);
}
