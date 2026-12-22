import test from 'node:test';
import assert from 'node:assert/strict';
import { splitAmount } from '../js/rows.js';
test('amounts split off, and always join back to the same line', () => {
  const want = { '2 cups flour': '2 cups', '1 1/2 tsp. vanilla': '1 1/2 tsp.', '½ cup mini chocolate chips': '½ cup', '1½ lb beef': '1½ lb', '2-3 cloves garlic, minced': '2-3 cloves', '3 eggs': '3', '2 large eggs': '2', '200g sugar': '200g', '1 (14 oz) can beans': '1 (14 oz) can', 'a pinch salt': 'a pinch', 'Salt and pepper': '', '12-ounce steak': '', 'about 2 cups milk': 'about 2 cups', '1 clove': '1', '2 to 3 tablespoons oil': '2 to 3 tablespoons', '1 lemon': '1', 'a few herbs': '', '2 garlic cloves': '2', '1 cantaloupe': '1' };
  for (const [line, amount] of Object.entries(want)) { const [a, b] = splitAmount(line); assert.equal(a, amount, line); assert.equal([a, b].filter(Boolean).join(' '), line); }
});
