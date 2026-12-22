import test from 'node:test';
import assert from 'node:assert/strict';
import { markDuplicates } from '../js/dupes.js';
const R = (title, ingredients, steps = ['Mix it all together well.', 'Bake for 20 minutes.'], id) => ({ id, title, ingredients, steps });
const muffin = (b, id) => R(`${b} Muffins`, ['2 cups flour', '1 cup sugar', '2 eggs', `1 cup ${b.toLowerCase()}`], undefined, id);
const saved = [muffin('Blueberry', 'a'), R('Chili', ['2 lb beef', '1 onion', '2 cans beans'], undefined, 'b')];

test('a saved recipe is skipped, however it is typed', () => {
  const [x] = markDuplicates([R('the BLUEBERRY muffins recipe', ['• 2 Cups flour', '1 cup sugar', '2 eggs', '1 cup blueberry'])], saved);
  assert.deepEqual(x.skip, { where: 'saved', title: 'Blueberry Muffins', id: 'a', near: false });
});
test('a small change is still a duplicate, and says so', () => {
  const [x] = markDuplicates([R('Chili', ['2 lb beef', '1 onion', '3 cans beans'])], saved); assert.equal(x.skip.near, true);
});
test('repeats inside one upload keep the first copy', () => {
  const [a, b, c] = markDuplicates([muffin('Lemon'), muffin('Raspberry'), muffin('Lemon')], []);
  assert.ok(!a.skip && !b.skip); assert.equal(c.skip.where, 'upload');
});
test('different recipes are never skipped', () => {
  const [a, b] = markDuplicates([R('Chili', ['1 lb chicken', '4 cups broth', '1 can corn', 'cumin']), muffin('Raspberry')], saved);
  assert.equal(a.clash, 'Chili'); assert.ok(!a.skip && !b.skip && !b.clash);
});
test('an exact copy under another name is skipped', () => assert.equal(markDuplicates([{ ...saved[1], title: "Dad's Chili" }], saved)[0].skip.title, 'Chili'));
