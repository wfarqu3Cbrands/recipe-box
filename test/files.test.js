import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { docxText, xlsxSheets, sheetRecipes, csvRows, pagesToText } from '../js/files.js';
import { parseText, looksComplete } from '../js/parse.js';

const load = (f) => { const b = readFileSync(new URL(`./fixtures/${f}`, import.meta.url)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); };
const book = async (f) => (await xlsxSheets(load(f))).flatMap((s) => { const r = sheetRecipes(s); return r.recipes || parseText(r.text); });
const five = ["Nonna's Cannoli", "Grandpa's Chili", 'Buttermilk Pancakes', 'Lemon Herb Salmon', 'Beef Tacos'];

test('a Word book of 35 recipes is split, numbering past 99 included', async () => {
  const rs = parseText(await docxText(load('w1_headings.docx')));
  assert.equal(rs.length, 35); assert.ok(looksComplete(rs)); assert.deepEqual(rs.at(-1).steps.length, 3);
  assert.ok(rs.every((r) => r.steps.every((s) => !/^\d/.test(s))));
});
test('Word files with only bold titles, or side-by-side tables, are split', async () => {
  for (const f of ['w2_bold_nolabels.docx', 'w4_table.docx']) {
    const rs = parseText(await docxText(load(f)));
    assert.deepEqual(rs.map((r) => r.title), f.startsWith('w2') ? five : five); assert.deepEqual(rs.map((r) => r.ingredients.length), [5, 6, 5, 4, 4]); assert.deepEqual(rs.map((r) => r.steps.length), [4, 3, 3, 3, 3]);
  }
});
test('Excel: one recipe per row, per tab, or spread over rows', async () => {
  assert.equal((await book('x1_table.xlsx')).length, 35);
  for (const f of ['x2_tabs.xlsx', 'x3_rows.xlsx']) {
    const rs = await book(f);
    assert.deepEqual(rs.map((r) => r.ingredients.length), [5, 6, 5, 4, 4]);
    assert.equal(rs[0].ingredients[2], '1/2 cup mini chocolate chips'); // Excel had turned 1/2 into a date
  }
});
test('CSV with quotes and commas', () => {
  const { recipes: [r] } = sheetRecipes({ name: 'x', rows: csvRows('Name,Ingredients,Directions\r\n"Toast, plain","2 slices bread\n1 tbsp butter","Toast it. Butter it."\r\n') });
  assert.equal(r.title, 'Toast, plain'); assert.deepEqual(r.ingredients, ['2 slices bread', '1 tbsp butter']); assert.equal(r.steps.length, 2);
});
test('page numbers go, but an amount standing apart from its ingredient stays', () => {
  const t = (s, x, y) => ({ s, x, y, w: s.length * 5, h: 10 });
  const text = pagesToText([[t('Toast', 60, 20), t('Ingredients', 60, 40), t('2', 60, 55), t('slices bread', 80, 55), t('3', 60, 70), t('tablespoons butter', 80, 70)], [t('Directions', 60, 20), t('Toast the bread well.', 60, 40), t('2', 300, 90)]]);
  assert.match(text, /3 tablespoons butter/); assert.doesNotMatch(text, /\n2$/);
});
