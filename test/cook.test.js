import test from 'node:test';
import assert from 'node:assert/strict';
import { convert, findTimes, swapsFor, ingredientName, hasItem, fridgeMatches, toNumber } from '../js/cook.js';
const eq = (rows, fn) => rows.forEach(([a, b]) => assert.equal(fn(a), b, a));
test('reads amounts', () => eq([['1 1/2', 1.5], ['½', 0.5], ['1½', 1.5], ['1 ½', 1.5], ['3/4', 0.75], ['2.5', 2.5], ['10', 10]], toNumber));
test('converts to metric', () => eq([
  ['2 cups all-purpose flour', '250 g all-purpose flour'], ['1 cup milk', '240 ml milk'], ['1½ cups sugar', '300 g sugar'], ['1 lb ground beef', '455 g ground beef'], ['3 lbs pork', '1.36 kg pork'],
  ['1-2 cups broth', '240-480 ml broth'], ['1 stick butter', '113 g butter'.replace('113', '115')], ['2 cinnamon sticks', '2 cinnamon sticks'], ['1 (14-oz) can tomatoes', '1 (395 g) can tomatoes'],
  ['1 cup (240 ml) milk', '1 cup (240 ml) milk'], ['1 cup (8 oz) cream cheese', '1 cup (225 g) cream cheese'], ['1 tsp salt', '1 tsp salt'], ['3 large eggs', '3 large eggs'], ['2 cups whole-milk ricotta', '490 g whole-milk ricotta'],
  ['Bake at 350°F for 20 minutes', 'Bake at 175°C for 20 minutes'], ['Heat oven to 425 degrees F.', 'Heat oven to 220°C.'], ['Bake at 350 degrees until done', 'Bake at 175°C until done'], ['Cook to 165°F inside', 'Cook to 74°C inside'], ['350°F (180°C)', '350°F (180°C)'],
], (s) => convert(s, 'metric')));
test('converts to US', () => eq([
  ['250 g flour', '2 cups flour'], ['500 ml milk', '2 cups milk'], ['15 ml soy sauce', '1 tbsp soy sauce'], ['5 ml vanilla', '1 tsp vanilla'], ['500 g ground beef', '1 lb ground beef'], ['1 kg potatoes', '2¼ lb potatoes'], ['200 g chicken', '7 oz chicken'],
  ['Bake at 180°C', 'Bake at 355°F'], ['Cook to 74 °C', 'Cook to 165°F'], ['1 cup milk', '1 cup milk'],
], (s) => convert(s, 'us')));
test('leaves text alone when asked', () => assert.equal(convert('2 cups flour at 350°F', 'written'), '2 cups flour at 350°F'));
test('finds timers in steps', () => {
  const t = (s) => findTimes(s).filter((x) => x.seconds).map((x) => x.seconds);
  assert.deepEqual(t('Simmer 20 minutes, then rest for 5 min.'), [1200, 300]); assert.deepEqual(t('Bake 1 hour and 30 minutes'), [5400]); assert.deepEqual(t('Roast 1 1/2 hours'), [5400]);
  assert.deepEqual(t('Bake 20-25 minutes'), [1200]); assert.deepEqual(t('Whisk 30 seconds'), [30]); assert.deepEqual(t('Bake at 350 with 2 eggs'), []);
  const s = 'Simmer 20 minutes, stirring.'; assert.equal(findTimes(s).map((x) => x.text || x).join(''), s);
});
test('offers swaps only for the real ingredient', () => {
  for (const s of ['1 cup buttermilk', '2 eggs', '1/2 cup unsalted butter', '1 cup milk', '2 cloves garlic', '1 cup heavy cream']) assert.ok(swapsFor(s), s);
  for (const s of ['1/2 cup peanut butter', '1 eggplant', '8 oz egg noodles', '1 can coconut milk', '4 oz milk chocolate', '1 butternut squash', '1 tsp garlic powder', 'For the butter sauce:', '2 cups whole-milk ricotta x'.replace('ricotta x', 'mozzarella')]) assert.equal(swapsFor(s), null, s);
  assert.match(swapsFor('1 cup buttermilk')[0], /lemon/);
});
test('names an ingredient', () => eq([['2 cups flour, sifted', 'flour'], ['1 (14-oz) can diced tomatoes', 'diced tomatoes'], ['3 large eggs', 'eggs'], ['Salt to taste', 'Salt'], ['1/2 tsp. vanilla', 'vanilla'], ['2 cloves of garlic', 'garlic']], ingredientName));
test('matches what is in the fridge', () => {
  for (const [l, i] of [['3 large eggs', 'egg'], ['2 tomatoes, diced', 'tomato'], ['1 lb boneless chicken thighs', 'chicken'], ['4 cups chicken broth', 'chicken broth'], ['1 red bell pepper', 'peppers'], ['2 potatoes', 'potatoes']]) assert.ok(hasItem(l, i), `${l} / ${i}`);
  for (const [l, i] of [['4 cups chicken broth', 'chicken'], ['1 eggplant', 'eggs'], ['1 cup coconut milk', 'milk'], ['1/2 cup peanut butter', 'butter'], ['1 tsp black pepper', 'pepper'], ['2 sweet potatoes', 'potato']]) assert.ok(!hasItem(l, i), `${l} / ${i}`);
  const R = [{ title: 'Omelet', ingredients: ['3 eggs', '1 tbsp butter', 'Salt', '2 tbsp olive oil'] }, { title: 'Cake', ingredients: ['For the cake:', '2 eggs', '2 cups flour', '1 cup sugar', '1/2 cup butter'] }, { title: 'Soup', ingredients: ['1 onion'] }];
  const m = fridgeMatches(R, ['eggs', 'butter']); assert.deepEqual(m.map((x) => [x.recipe.title, x.need]), [['Omelet', []], ['Cake', ['flour', 'sugar']]]);
  assert.equal(fridgeMatches(R, ['eggs', 'butter'], { staples: false }).find((x) => x.recipe.title === 'Omelet').need.length, 2);
});
