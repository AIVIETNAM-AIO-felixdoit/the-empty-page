import test from 'node:test';
import assert from 'node:assert/strict';
import { buildIndex, analyseChapterText, findPronouns, givenNameLean, sameName } from '../app/src/pipeline/text.js';
import { splitSentences, passages, focus } from '../app/src/pipeline/suggest.js';
import { clean, outlines, grow } from '../app/src/pipeline/trace.js';
import { labelFrom } from '../app/src/pipeline/models.js';

const rows = [
  ['Edwin Hubble', 'M', 140, 1889, 'Q1'], ['Henrietta Swan Leavitt', 'F', 70, 1868, 'Q2'], ['Marie Curie', 'F', 250, 1867, 'Q3'],
  ['Pierre Curie', 'M', 120, 1859, 'Q4'], ['Isaac Newton', 'M', 260, 1643, 'Q5'], ['Vera Rubin', 'F', 60, 1928, 'Q6'],
  ['Maria A', 'F', 12, 1900, 'a'], ['Maria B', 'F', 12, 1900, 'b'], ['Maria C', 'F', 12, 1900, 'c'], ['Maria D', 'F', 12, 1900, 'd'],
];
const idx = buildIndex(rows);
const names = (pages, spotted) => analyseChapterText(pages, idx, spotted).flat().filter((h) => h.kind === 'name').map((h) => [h.text, h.g]);

test('a full name uses the recorded gender, then the surname follows it', () => {
  assert.deepEqual(names(['Edwin Hubble looked up.', 'Later Hubble wrote it down.']), [['Edwin Hubble', 'M'], ['Hubble', 'M']]);
});
test('things named after people are not people', () => {
  assert.deepEqual(names(['Edwin Hubble was first. The Hubble Space Telescope and the Hubble constant came later.']), [['Edwin Hubble', 'M']]);
});
test('a middle name in the record does not hide her', () => {
  assert.deepEqual(names(['The method of Henrietta Leavitt was used.']), [['Henrietta Leavitt', 'F']]);
});
test('a surname shared by a man and a woman stays unclear', () => {
  assert.deepEqual(names(['Marie Curie and Pierre Curie worked together. Curie won again.']).at(-1), ['Curie', 'U']);
});
test('no record and an uncommon first name stays unclear', () => {
  const t = 'Then Brandon Lawton spoke to Maria Lopez.';
  const span = (s) => ({ start: t.indexOf(s), end: t.indexOf(s) + s.length });
  assert.deepEqual(names([t], [[span('Brandon Lawton'), span('Maria Lopez')]]), [['Brandon Lawton', 'U'], ['Maria Lopez', 'F']]);
  assert.equal(givenNameLean(idx, 'Vera'), null);
});
test('a name the model cut short is read to the end of the word', () => {
  const t = 'A portrait by Godfrey Kneller, now lost.'; const at = t.indexOf('Godfrey');
  assert.deepEqual(names([t], [[{ start: at, end: at + 'Godfrey Knell'.length }]]), [['Godfrey Kneller', 'U']]);
});
test('a shorter form of a name is the same person', () => {
  assert.ok(sameName('Anna Draper', 'Mary Anna Draper')); assert.ok(sameName('Annie Cannon', 'Annie Jump Cannon'));
  assert.ok(!sameName('Draper', 'Henry Draper')); assert.ok(!sameName('Anna Draper', 'Henry Draper'));
});
test('pronouns are whole words', () => {
  assert.deepEqual(findPronouns('She saw the helium; his theory, then hers.').map((p) => p.g), ['F', 'M', 'F']);
});
test('sentences survive initials', () => { assert.equal(splitSentences('Work by J. Smith began. It ended later.').length, 2); });
test('life stories and page footers are left out of matching', () => {
  const life = 'He went to the old college and then he worked with his brother for several years there. He later moved away with his family to the north coast of the country.';
  assert.equal(passages([life]).length, 0);
});
test('focus shows the sentence that overlaps the biography', () => {
  const p = 'Many things happen in the sky at night. Recent measurements of galaxy rotation suggest hidden matter.';
  assert.match(focus(p, 'She pioneered work on galaxy rotation rates.'), /rotation/);
});
test('small or doubtful pictures are never called', () => {
  assert.equal(labelFrom({ M: 0.9, F: 0.05, X: 0.05 }, 20), 'U');
  assert.equal(labelFrom({ M: 0.5, F: 0.4, X: 0.1 }, 200), 'U');
  assert.equal(labelFrom({ M: 0.1, F: 0.1, X: 0.8 }, 200, false), 'X');
  // Detector sure, judge says it is no person: keep them, claim nothing (Chemistry, page 38).
  assert.equal(labelFrom({ M: 0.07, F: 0.01, X: 0.92 }, 200, true), 'U');
  assert.equal(labelFrom({ M: 0.8, F: 0.05, X: 0.15 }, 200), 'M');
});
test('outlines close, specks go, holes fill', () => {
  const w = 40, h = 40, m = new Uint8Array(w * h);
  for (let y = 5; y < 30; y++) for (let x = 5; x < 30; x++) m[y * w + x] = 1;
  m[15 * w + 15] = 0; m[38 * w + 38] = 1;
  const c = clean(m, w, h); assert.equal(c[15 * w + 15], 1); assert.equal(c[38 * w + 38], 0);
  assert.equal(outlines(c, w, h).length, 1); assert.ok(grow(c, w, h, 2)[3 * w + 10]);
});
