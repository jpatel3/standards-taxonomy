import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  peUrl, toCcssId, parseConnections, parseFoundationBoxes, parseStatement, normalizeText,
} from '../scripts/crosswalks-lib.mjs';

const fixture = readFileSync('tests/fixtures/pe-page.html', 'utf8');

test('peUrl builds the real nextgenscience.org slug (Pathauto drops short stopwords like "in"/"for"/"of"/"to")', () => {
  assert.equal(peUrl('MS-PS1-1', 'Matter and Its Interactions'),
    'https://www.nextgenscience.org/pe/ms-ps1-1-matter-and-its-interactions');
  assert.equal(peUrl('5-ESS1-1', "Earth's Place in the Universe"),
    'https://www.nextgenscience.org/pe/5-ess1-1-earths-place-universe');
  assert.equal(peUrl('MS-PS4-1', 'Waves and Their Applications in Technologies for Information Transfer'),
    'https://www.nextgenscience.org/pe/ms-ps4-1-waves-and-their-applications-technologies-information-transfer');
  assert.equal(peUrl('1-LS1-1', 'From Molecules to Organisms: Structures and Processes'),
    'https://www.nextgenscience.org/pe/1-ls1-1-molecules-organisms-structures-and-processes');
  assert.equal(peUrl('3-LS3-1', 'Heredity: Inheritance and Variation of Traits'),
    'https://www.nextgenscience.org/pe/3-ls3-1-heredity-inheritance-and-variation-traits');
});

test('toCcssId', () => {
  assert.equal(toCcssId('6.RP.A.1', 'math'), 'CCSS.Math.Content.6.RP.A.1');
  assert.equal(toCcssId('MP.4', 'math'), 'CCSS.Math.Practice.MP4');
  assert.equal(toCcssId('MP4', 'math'), 'CCSS.Math.Practice.MP4');
  // Real pages are inconsistent about the HS domain separator: some PEs render
  // "HSN-Q.A.1" (hyphen), others "HSN.Q.A.1" (dot) for the exact same standard.
  // Our catalog only has the hyphen form, so both must normalize to it.
  assert.equal(toCcssId('HSN-Q.A.1', 'math'), 'CCSS.Math.Content.HSN-Q.A.1');
  assert.equal(toCcssId('HSN.Q.A.1', 'math'), 'CCSS.Math.Content.HSN-Q.A.1');
  assert.equal(toCcssId('HSA-CED.A.2', 'math'), 'CCSS.Math.Content.HSA-CED.A.2');
  assert.equal(toCcssId('RST.6-8.1', 'ela'), 'CCSS.ELA-Literacy.RST.6-8.1');
  assert.equal(toCcssId('WHST.6-8.7', 'ela'), 'CCSS.ELA-Literacy.WHST.6-8.7');
  assert.equal(toCcssId('W.5.7', 'ela'), 'CCSS.ELA-Literacy.W.5.7');
  // Several HS-LS4 pages render the grade band with dot/hyphen swapped
  // ("RST-11.12.1" instead of "RST.11-12.1"); normalize it.
  assert.equal(toCcssId('RST-11.12.1', 'ela'), 'CCSS.ELA-Literacy.RST.11-12.1');
});

test('parseConnections extracts math and ela codes from the real page fixture (MS-PS1-1)', () => {
  const { math, ela } = parseConnections(fixture);
  assert.deepEqual(ela, ['RST.6-8.7']);
  assert.deepEqual(math, ['MP.2', 'MP.4', '6.RP.A.3', '8.EE.A.3']);
});

test('parseConnections returns empty arrays when the page has no Common Core section', () => {
  assert.deepEqual(parseConnections('<html><body>nothing here</body></html>'), { math: [], ela: [] });
});

test('parseConnections handles a page with only one subject present (header for the other subject omitted entirely)', () => {
  const html = `
    <p>Common Core State Standards Connections:</p>
    <table><tbody>
      <tr><td class="head" colspan="2">Mathematics - </td>
      <tr><th><a href="http://www.corestandards.org/Math/Practice/MP2">MP.2</a></th><td>x</td></tr>
    </tbody></table>`;
  assert.deepEqual(parseConnections(html), { math: ['MP.2'], ela: [] });
});

test('parseFoundationBoxes extracts SEP/DCI/CCC bullets from the real page fixture (MS-PS1-1)', () => {
  const { sep, dci, ccc } = parseFoundationBoxes(fixture);
  assert.deepEqual(sep, ['Develop a model to predict and/or describe phenomena.']);
  assert.deepEqual(dci, [{
    code: 'PS1.A',
    texts: [
      'Substances are made from different types of atoms, which combine with one another in various ways. Atoms form molecules that range in size from two to thousands of atoms.',
      'Solids may be formed from molecules, or they may be extended structures with repeating subunits (e.g., crystals).',
    ],
  }]);
  assert.deepEqual(ccc, ['Time, space, and energy phenomena can be observed at various scales using models to study systems that are too large or too small.']);
});

test('parseFoundationBoxes handles multiple DCI codes in one box and a nested "Connections to Nature of Science" block in the SEP box', () => {
  const html = `
    <tr class="row3">
      <td class="blue">
        <h2>Science and Engineering Practices</h2>
        <h3><a href="#">Planning and Carrying Out Investigations</a></h3>
        <ul><li>Plan and conduct an investigation collaboratively. </li></ul>
        <h3>&nbsp;<em>Connections to Nature of Science</em></h3>
        <h3>Scientific Investigations Use a Variety of Methods</h3>
        <ul><li>Science investigations use a variety of methods, tools, and techniques. </li></ul>
      </td>
      <td class="orange">
        <h2>Disciplinary Core Ideas</h2>
        <a href="#"><h3>PS2.A:  Forces and Motion</h3>
        <ul><li>Each force acts on one particular object. </li></ul></a>
        <h3><a href="#">PS2.B:  Types of Interactions </a></h3>
        <ul><li>Objects in contact exert forces on each other. </li></ul>
      </td>
      <td class="green">
        <h2>Crosscutting Concepts</h2>
        <h3><a href="#">Cause and Effect</a></h3>
        <ul><li>Cause and effect relationships are routinely identified. </li></ul>
      </td>
    </tr>`;
  const { sep, dci, ccc } = parseFoundationBoxes(html);
  assert.deepEqual(sep, [
    'Plan and conduct an investigation collaboratively.',
    'Science investigations use a variety of methods, tools, and techniques.',
  ]);
  assert.deepEqual(dci, [
    { code: 'PS2.A', texts: ['Each force acts on one particular object.'] },
    { code: 'PS2.B', texts: ['Objects in contact exert forces on each other.'] },
  ]);
  assert.deepEqual(ccc, ['Cause and effect relationships are routinely identified.']);
});

test('parseFoundationBoxes does not let a missing </li> swallow an unrelated "Connections to..." subsection into the previous bullet (seen on 4-ESS3-2: CCC bullet closed with only </ul>, no </li>)', () => {
  const html = `
    <tr class="row3">
      <td class="blue"><h2>Science and Engineering Practices</h2><h3><a href="#">X</a></h3><ul><li>sep bullet.</li></ul></td>
      <td class="orange"><h2>Disciplinary Core Ideas</h2><a href="#"><h3>PS1.A: X</h3><ul><li>dci bullet.</li></ul></a></td>
      <td class="green">
        <h2>Crosscutting Concepts</h2>
        <h3><a href="#">Cause and Effect</a></h3><ul><li><a href="#">Cause and effect relationships are routinely identified, tested, and used to explain change. </a></ul>
        - - - - - - - - - - - - - - - - - - - -
        <h3><em>Connections to Engineering, Technology, and Applications of Science</em></h3>
        <h3><a href="#">Influence of Engineering, Technology, and Science on Society and the Natural World</a></h3>
        <ul><li><a href="#">Engineers improve existing technologies or develop new ones. </a></li></ul>
      </td>
    </tr>`;
  const { ccc } = parseFoundationBoxes(html);
  assert.deepEqual(ccc, [
    'Cause and effect relationships are routinely identified, tested, and used to explain change.',
    'Engineers improve existing technologies or develop new ones.',
  ]);
});

test('parseFoundationBoxes tolerates a stray leading space in the row3/box class attributes (seen on all four K-ESS3/K-LS1 pages: class=" row3")', () => {
  const html = `
    <tr class=" row3">
      <td class="blue"> <h2>Science and Engineering Practices</h2><h3><a href="#">X</a></h3><ul><li>sep bullet.</li></ul></td>
      <td class="orange"> <h2>Disciplinary Core Ideas</h2><a href="#"><h3>ESS3.A: X</h3><ul><li>dci bullet.</li></ul></a></td>
      <td class="green"> <h2>Crosscutting Concepts</h2><h3><a href="#">Y</a></h3><ul><li>ccc bullet.</li></ul></td>
    </tr>`;
  const { sep, dci, ccc } = parseFoundationBoxes(html);
  assert.deepEqual(sep, ['sep bullet.']);
  assert.deepEqual(dci, [{ code: 'ESS3.A', texts: ['dci bullet.'] }]);
  assert.deepEqual(ccc, ['ccc bullet.']);
});

test('parseFoundationBoxes returns empty arrays when there is no row3', () => {
  assert.deepEqual(parseFoundationBoxes('<html></html>'), { sep: [], dci: [], ccc: [] });
});

test('parseStatement extracts the visible PE statement text (popup span concatenation), excluding clarification/assessment', () => {
  assert.equal(parseStatement(fixture, 'MS-PS1-1'),
    'Develop models to describe the atomic composition of simple molecules and extended structures.');
});

test('parseStatement strips raw unescaped HTML inside a popup title attribute (seen on many pages, unlike the entity-escaped MS-PS1-1 fixture)', () => {
  const html = `<tr><th>2-PS1-1.</th><td>
    <span class="popup" title="<h4>Planning and Carrying Out Investigations</h4><p>Planning...</p><ul><li>Plan and conduct an investigation collaboratively to answer a question.</li></ul>">Plan and conduct an investigation</span>
    <span class="popup" title="<h4>Patterns</h4><ul><li>Patterns can be observed.</li></ul>">to describe and classify</span>
    <span class="popup" title="<h4>PS1.A</h4><ul><li>Matter can be described by its properties.</li></ul>">different kinds of materials by their observable properties.</span>
  </td></tr>`;
  assert.equal(parseStatement(html, '2-PS1-1'),
    'Plan and conduct an investigation to describe and classify different kinds of materials by their observable properties.');
});

test('normalizeText lowercases, strips punctuation, and collapses whitespace', () => {
  assert.equal(normalizeText('Solids may be formed from molecules, or they may be extended structures with repeating subunits (e.g., crystals). '),
    'solids may be formed from molecules or they may be extended structures with repeating subunits eg crystals');
});
