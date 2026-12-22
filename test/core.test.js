import test from 'node:test';
import assert from 'node:assert/strict';
import { classify, canonicalCategory } from '../js/classify.js';
import { parseText, looksComplete } from '../js/parse.js';
import { GitHub, sync } from '../js/sync.js';

const has = (r, yes, no = []) => { const c = classify(r); yes.forEach((x) => assert.ok(c.includes(x), `${r.title}: wants ${x}, got ${c}`)); no.forEach((x) => assert.ok(!c.includes(x), `${r.title}: should not be ${x}, got ${c}`)); };
test('recipes sort into every category that applies', () => {
  has({ title: 'Cannoli', ingredients: ['2 cups ricotta', '1/2 cup chocolate chips'] }, ['Italian', 'Dessert', 'Chocolate']);
  has({ title: 'Chicken Tikka Masala', ingredients: ['1 lb chicken thighs'] }, ['Indian', 'Main dish', 'Chicken']);
  has({ title: 'Shepherd’s Pie', ingredients: ['1 lb ground lamb', '4 potatoes'] }, ['British & Irish', 'Main dish', 'Lamb', 'Potato'], ['Dessert']);
  has({ title: 'Tiramisu' }, ['Italian', 'Dessert']); has({ title: 'Apple Pie' }, ['American', 'Dessert']);
  has({ title: 'Mushroom Soup', ingredients: ['4 cups chicken broth', '1 tbsp fish sauce'] }, ['Soup'], ['Chicken', 'Fish & seafood', 'Main dish']);
  has({ title: 'Egg Rolls' }, ['Chinese', 'Appetizer'], ['Bread & baking']);
  has({ title: 'French Fries', ingredients: ['4 potatoes'] }, ['Side dish', 'Potato'], ['French']);
  has({ title: 'Slow Cooker Beef Tacos' }, ['Mexican', 'Slow cooker', 'Beef']);
  has({ title: 'Green Beans with Garlic', ingredients: ['1 lb green beans', '1 tsp vanilla bean'] }, [], ['Beans & lentils']);
  assert.equal(canonicalCategory('desert'), 'Dessert'); assert.equal(canonicalCategory('italian'), 'Italian'); assert.equal(canonicalCategory("grandma's"), "Grandma's");
});
test('a name that says nothing is sorted by its ingredients', () => {
  has({ title: "Aunt Carol's Favorite", ingredients: ['2 lb ground beef', '1 onion', '1 can tomatoes'] }, ['Main dish', 'Beef', 'Ground meat']);
  has({ title: "Grandma's Special", ingredients: ['2 cups flour', '1 cup sugar', '2 eggs', '1 stick butter'] }, ['Dessert'], ['Main dish']);
  has({ title: "Uncle Bob's Rub", ingredients: ['1 tbsp paprika', '1 tsp salt', '1 tsp cumin'] }, ['Sauce & condiment'], ['Main dish']);
});
test('look-alike words do not mislead', () => {
  has({ title: 'Crab Cakes', ingredients: ['1 lb crab'] }, ['Appetizer'], ['Dessert', 'Cakes & cupcakes']);
  has({ title: 'Coffee Cake', ingredients: ['2 cups flour'] }, ['Breakfast', 'Dessert'], ['Drink']);
  has({ title: 'Chicken Pot Pie', ingredients: ['2 cups chicken'] }, ['Main dish'], ['Dessert', 'Pies & tarts']);
  has({ title: 'Buffalo Chicken Dip', ingredients: ['2 cups chicken'] }, ['Appetizer'], ['Main dish']);
});
test('reads headed text', () => {
  const [r] = parseText(`Nonna's Cannoli\nCrispy shells.\nPrep time: 1 hour 30 mins\nServes: 12\n\nIngredients:\n• 2 cups ricotta\n• 1 cup sugar\nFor the shells:\n- 2 cups flour\n\nDirections:\n1. Drain the ricotta.\n2) Fry the shells.\nNotes: Best fresh.`);
  assert.equal(r.title, "Nonna's Cannoli"); assert.equal(r.prepMinutes, 90); assert.equal(r.servings, '12');
  assert.deepEqual(r.ingredients, ['2 cups ricotta', '1 cup sugar', 'For the shells:', '2 cups flour']);
  assert.deepEqual(r.steps, ['Drain the ricotta.', 'Fry the shells.']); assert.equal(r.notes, 'Best fresh.');
  assert.ok(r.categories.includes('Italian') && r.categories.includes('Dessert')); assert.ok(looksComplete([r]));
});
test('reads text with no headings', () => {
  const [r] = parseText('Pancakes\n1 cup flour\n2 eggs\n½ cup milk\nMix everything together.\nCook on a hot griddle.');
  assert.equal(r.ingredients.length, 3); assert.equal(r.steps.length, 2); assert.ok(r.categories.includes('Breakfast'));
});
test('reads a pasted Claude reply', () => {
  const [r] = parseText('Here you go!\n```json\n{"recipes":[{"title":"Pho","ingredients":["noodles"],"steps":["Boil"],"categories":["Weeknight"]}]}\n```');
  assert.equal(r.title, 'Pho'); assert.ok(r.categories.includes('Weeknight') && r.categories.includes('Vietnamese'));
});

/** A pretend GitHub shared by several pretend devices. */
function fakeGitHub() {
  const files = new Map(); let n = 0, stale = null;
  const ok = (data, status = 200) => new Response(status === 204 ? null : JSON.stringify(data), { status });
  return { files, freeze: () => { stale = new Map(files); }, thaw: () => { stale = null; }, blobs: new Map(),
    async fetch(url, { method, body }) {
      const p = new URL(url).pathname.replace(/^\/repos\/me\/r/, ''), b = body && JSON.parse(body), path = p.replace('/contents/', '');
      if (p === '') return ok({ default_branch: 'main' });
      if (p.startsWith('/git/trees/')) { const f = stale || files; return f.size ? ok({ tree: [...f].map(([path, sha]) => ({ path, sha })) }) : ok({}, 409); }
      if (p.startsWith('/git/blobs/')) return ok({ content: this.blobs.get(p.slice(11)) });
      if (method === 'PUT') { if (files.has(path) ? files.get(path) !== b.sha : b.sha) return ok({}, 409); const sha = `s${++n}`; files.set(path, sha); this.blobs.set(sha, b.content); return ok({ content: { sha } }, 201); }
      if (method === 'DELETE') { if (!files.has(path)) return ok({}, 404); if (files.get(path) !== b.sha) return ok({}, 409); files.delete(path); return ok({}); }
      throw new Error(method + p);
    } };
}
function setup() {
  const hub = fakeGitHub(); let clock = 1e6, ids = 0;
  const device = () => { const items = {}; return { items, saves: 0,
    edit(id, title) { items[id] = { ...items[id], recipe: { id, title, updatedAt: ++clock }, sha: items[id]?.sha ?? null, dirty: true }; },
    del(id) { items[id] = { ...items[id], deleted: true, dirty: true }; },
    sync: () => sync(new GitHub({ owner: 'me', repo: 'r', token: 't' }, (u, o) => hub.fetch(u, o)), items, () => {}, () => clock, () => `copy${++ids}`),
    titles: () => Object.values(items).filter((i) => !i.deleted).map((i) => i.recipe.title).sort() }; };
  return { hub, phone: device(), laptop: device(), later: () => { clock += 200000; } };
}
test('add, edit and delete travel between devices', async () => {
  const { phone, laptop, later } = setup();
  phone.edit('a', 'Crème brûlée 🍮'); await phone.sync(); await laptop.sync(); assert.deepEqual(laptop.titles(), ['Crème brûlée 🍮']);
  later(); laptop.edit('a', 'Better'); await laptop.sync(); await phone.sync(); assert.deepEqual(phone.titles(), ['Better']);
  later(); phone.del('a'); await phone.sync(); await laptop.sync(); assert.deepEqual(laptop.titles(), []);
  later(); await phone.sync(); assert.deepEqual(phone.items, {});
});
test('editing on two devices at once keeps both versions', async () => {
  const { phone, laptop, later } = setup();
  phone.edit('a', 'One'); await phone.sync(); await laptop.sync(); later();
  phone.edit('a', 'Phone'); laptop.edit('a', 'Laptop'); await phone.sync(); await laptop.sync(); later(); await phone.sync();
  const want = ['Laptop', 'Phone (other version)']; assert.deepEqual(laptop.titles(), want); assert.deepEqual(phone.titles(), want);
});
test('an edit beats a delete', async () => {
  const { phone, laptop, later } = setup();
  phone.edit('a', 'One'); await phone.sync(); await laptop.sync(); later();
  phone.del('a'); laptop.edit('a', 'Edited'); await phone.sync(); await laptop.sync(); later(); await phone.sync();
  assert.deepEqual(phone.titles(), ['Edited']); assert.deepEqual(laptop.titles(), ['Edited']);
});
test('an out-of-date listing never removes or revives a recipe', async () => {
  const { hub, phone, later } = setup();
  phone.edit('z', 'Z'); await phone.sync(); hub.freeze();
  phone.edit('a', 'New'); await phone.sync(); await phone.sync(); assert.deepEqual(phone.titles(), ['New', 'Z']);
  phone.del('z'); await phone.sync(); await phone.sync(); assert.deepEqual(phone.titles(), ['New']);
  hub.thaw(); later(); await phone.sync(); assert.deepEqual(phone.titles(), ['New']); assert.equal(hub.files.size, 1);
});
test('quick back-and-forth edits arrive right away', async () => {
  const { phone, laptop } = setup();
  phone.edit('a', '1'); await phone.sync(); await laptop.sync();
  laptop.edit('a', '2'); await laptop.sync(); await phone.sync(); assert.deepEqual(phone.titles(), ['2']);
  phone.edit('a', '3'); await phone.sync(); await laptop.sync(); assert.deepEqual(laptop.titles(), ['3']);
});
test('an out-of-date listing does not undo an edit', async () => {
  const { hub, phone } = setup();
  phone.edit('a', '1'); await phone.sync(); hub.freeze();
  phone.edit('a', '2'); await phone.sync(); phone.edit('a', '3'); await phone.sync(); await phone.sync();
  assert.deepEqual(phone.titles(), ['3']);
});
test('a bad token is explained and loses nothing', async () => {
  const { phone } = setup(); phone.edit('a', 'Keep');
  await assert.rejects(sync(new GitHub({ owner: 'me', repo: 'r', token: 'x' }, async () => new Response('{}', { status: 401 })), phone.items, () => {}), /token/);
  assert.deepEqual(phone.titles(), ['Keep']);
});

const names = (t) => parseText(t).map((r) => r.title);
test('splits a document of several recipes', () => {
  const doc = `Family Recipes\n\nNonna's Cannoli\nServes 12\nIngredients\n* 2 cups ricotta\n* 1 cup sugar\nDirections\n1. Mix.\n2. Fill the shells.\nNotes: Best fresh.\n\n\nGrandpa's Chili\nA warm bowl for cold nights.\nPrep time: 10 minutes\nIngredients:\n2 lb ground beef\n1 can beans\nInstructions:\nBrown the beef.\nSimmer for 2 hours.\n\nPancakes\n\nIngredients\n1 cup flour\n2 eggs\nMethod\nWhisk and fry.`;
  const rs = parseText(doc);
  assert.deepEqual(rs.map((r) => r.title), ["Nonna's Cannoli", "Grandpa's Chili", 'Pancakes']);
  assert.deepEqual(rs.map((r) => [r.ingredients.length, r.steps.length]), [[2, 2], [2, 2], [2, 1]]);
  assert.equal(rs[1].prepMinutes, 10); assert.equal(rs[1].description, 'A warm bowl for cold nights.'); assert.ok(looksComplete(rs));
});
test('a recipe with parts stays one recipe', () => {
  assert.deepEqual(names('Lasagna\nIngredients for the sauce\n1 can tomatoes\n1 onion\nIngredients for the filling\n2 cups ricotta\nDirections\nLayer.\nBake.'), ['Lasagna']);
  assert.deepEqual(names('Lasagna\nIngredients\n1 can tomatoes\n1 onion\nDirections\n1. Layer it all in a dish.\n2. Bake.\nNotes\nFreezes well.'), ['Lasagna']);
});
test('uses document headings when nothing is labelled', () => {
  assert.deepEqual(names('# My Cookbook\n# Pancakes\n1 cup flour\n2 eggs\nMix and fry.\n# Lemonade\n4 lemons\n1 cup sugar\nStir well.'), ['Pancakes', 'Lemonade']);
});
test('a cover title is not mistaken for the first recipe', () => {
  const one = (n) => `# ${n}\nIngredients\n1 cup flour\n2 eggs\nDirections\nMix.\nBake`;
  assert.deepEqual(names(`# Family Recipes\n${one('Cannoli')}\n${one('Scones')}`), ['Cannoli', 'Scones']);
});
