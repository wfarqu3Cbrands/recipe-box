import { GROUPS, OTHER, classify, canonicalCategory, groupOf } from './classify.js';
import { normalize } from './parse.js';
import { GitHub, SyncError, sync } from './sync.js';
import { importAnything, NeedsClaude } from './import.js';
import { CHAT_PROMPT } from './ai.js';
import { h, $ } from './dom.js';
import { markDuplicates } from './dupes.js';
import { rowEditor, isSub } from './rows.js';
import { convert, findTimes, swapsFor, fridgeMatches } from './cook.js';
import { startTimer } from './timers.js';

/* ---------- storage ---------- */
const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const items = load('rb.items', {});
let config = load('rb.config', {});
const store = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { toast('This device is out of storage space, so that was not saved here.'); return false; } };
const saveItems = () => store('rb.items', items);
// Another tab changed something: take its version, except where this tab has a newer unsynced edit.
addEventListener('storage', (e) => {
  if (e.key === 'rb.config') config = load('rb.config', {});
  if (e.key !== 'rb.items') return;
  const theirs = load('rb.items', {}), mineIsNewer = (id) => items[id].dirty && (items[id].recipe.updatedAt || 0) > (theirs[id]?.recipe.updatedAt || 0);
  for (const id of Object.keys(items)) if (!theirs[id] && !mineIsNewer(id)) delete items[id];
  for (const id of Object.keys(theirs)) if (!items[id] || !mineIsNewer(id)) items[id] = theirs[id];
  refresh();
});
const recipes = () => Object.values(items).filter((i) => !i.deleted).map((i) => i.recipe);
const put = (r) => { const old = items[r.id]; items[r.id] = { ...old, recipe: { ...r, updatedAt: Date.now() }, sha: old?.sha ?? null, dirty: true }; };

// Keeps the GitHub position of a deleted recipe so bringing it back never clashes.
const restore = (list) => { list.forEach((x) => { const cur = items[x.id]; items[x.id] = { recipe: { ...x, updatedAt: Date.now() }, sha: cur?.sha ?? null, past: cur?.past, dirty: true }; }); saveItems(); route(); syncNow(); };
function remove(list) {
  list.forEach((x) => { items[x.id] = { ...items[x.id], deleted: true, dirty: true }; }); saveItems(); go('#/'); syncNow();
  toast(list.length === 1 ? 'Recipe deleted.' : `${list.length} recipes deleted.`, () => restore(list));
}

/* ---------- tiny page helpers ---------- */
const main = $('#main');
const page = (...kids) => main.replaceChildren(...kids.flat().filter(Boolean));
let toastTimer;
function toast(msg, undo) {
  const clear = () => $('#toast').replaceChildren();
  $('#toast').replaceChildren(h('span', {}, msg), ...(undo ? [h('button', { type: 'button', onclick: () => { clear(); undo(); } }, 'Undo')] : []));
  clearTimeout(toastTimer); toastTimer = setTimeout(clear, undo ? 9000 : 5000);
}
async function copy(text, msg) { try { await navigator.clipboard.writeText(text); toast(msg); } catch { prompt('Copy this:', text); } }
const go = (hash) => { if (location.hash === hash) route(); else location.hash = hash; };
const count = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const time = (m) => (m >= 60 ? `${Math.floor(m / 60)} hr${m % 60 ? ` ${m % 60} min` : ''}` : `${m} min`);

/* ---------- syncing ---------- */
let running = null, again = false, status = '', failed = false;
const connected = () => config.owner && config.repo && config.token;
function showSync() {
  const b = $('#sync'), waiting = Object.values(items).filter((i) => i.dirty).length;
  b.className = 'sync' + (failed ? ' bad' : '');
  b.textContent = b.title = !connected() ? 'Not connected' : running ? 'Syncing…' : failed ? 'Not synced' : waiting ? `${waiting} to sync` : 'Synced';
  const m = $('#syncside'); if (m) { m.textContent = b.textContent; m.className = `slim${failed ? ' warn' : ''}`; }
}
$('#sync').onclick = () => { if (!connected()) return go('#/settings'); if (failed) toast(status); syncNow(); };
async function syncNow() {
  if (!connected()) return showSync();
  if (running) { again = true; return running; }
  running = (async () => {
    // Only one tab syncs at a time.
    const work = async () => { const n = await sync(new GitHub(config), items, saveItems); if (n) refresh(); };
    try { await (navigator.locks ? navigator.locks.request('rb-sync', work) : work()); failed = false; status = ''; }
    catch (e) { failed = true; status = e instanceof SyncError ? e.message : 'Something went wrong while syncing. It will retry.'; if (!(e instanceof SyncError)) console.error(e); }
  })();
  showSync(); await running; running = null; showSync();
  if (again) { again = false; return syncNow(); }
}
addEventListener('online', syncNow);
document.addEventListener('visibilitychange', () => { if (!document.hidden) syncNow(); });
setInterval(() => { if (!document.hidden) syncNow(); }, 60000);

/* ---------- sorting saved recipes again ---------- */
// Only ever adds categories. One tap, with undo, so devices never fight over it.
const unsorted = () => recipes().filter((r) => !r.categories.length);
const newCats = (r) => classify(r).filter((c) => !r.categories.includes(c));
function resort(list) {
  const old = list.filter((r) => newCats(r).length);
  if (!old.length) return toast('Nothing to add. Every recipe is up to date.');
  old.forEach((r) => put({ ...r, categories: [...r.categories, ...newCats(r)] })); saveItems(); route(); syncNow();
  toast(`Added categories to ${count(old.length, 'recipe')}.`, () => { old.forEach((o) => { if (items[o.id] && !items[o.id].deleted) put({ ...items[o.id].recipe, categories: o.categories }); }); saveItems(); route(); syncNow(); });
}

/* ---------- side menu ---------- */
const side = $('#side'), narrow = matchMedia('(max-width: 899px)');
const link = (...cats) => `#/c/${cats.map(encodeURIComponent).join('/')}`;
const tally = (list) => { const n = {}; list.forEach((r) => r.categories.forEach((c) => { n[c] = (n[c] || 0) + 1; })); return n; };
const shut = new Set(load('rb.shut', []));
const TITLES = { Cuisine: 'Cuisine', Course: 'Course', 'Main ingredient': 'Main ingredient', 'Eggs, dairy & produce': 'Eggs, dairy & produce', 'Diet (only if the recipe says so)': 'Diet', 'Cooking method': 'Cooking method', 'Occasion & style': 'Occasion & style', [OTHER]: OTHER };
function drawSide() {
  const all = recipes(), n = tally(all), here = location.hash || '#/', top = side.querySelector('.browse')?.scrollTop || 0;
  const item = (href, label, count) => h('a', { href, 'aria-current': (href === here || (href === '#/' && here === '#')) && 'page' }, h('span', {}, label), count != null && h('b', {}, String(count)));
  const theme = window.recipeTheme.get();
  side.replaceChildren(
    h('div', { className: 'sidehead' }, h('a', { className: 'brand', href: '#/' }, 'Recipe Box'), h('button', { className: 'icon close', type: 'button', 'aria-label': 'Close menu', onclick: () => menu(false) }, '✕')),
    h('nav', { className: 'browse', 'aria-label': 'Recipes' }, item('#/', 'All recipes', all.length), item('#/fridge', 'What\'s in your fridge?'), (here === '#/none' || unsorted().length > 0) && item('#/none', 'No category yet', unsorted().length),
      Object.entries(TITLES).map(([g, label]) => {
        const names = Object.keys(n).filter((c) => groupOf(c) === g).sort((a, b) => a.localeCompare(b));
        return names.length > 0 && h('details', { open: !shut.has(g), ontoggle: (e) => { e.target.open ? shut.delete(g) : shut.add(g); store('rb.shut', [...shut]); } }, h('summary', {}, label), names.map((c) => item(link(c), c, n[c])));
      })),
    h('nav', { className: 'tools', 'aria-label': 'App' }, item('#/add', 'Add recipe'), item('#/cookbook', 'Printable cookbook'), item('#/settings', 'Settings'),
      h('button', { id: 'syncside', className: 'slim', type: 'button', onclick: () => { menu(false); $('#sync').click(); } }),
      h('fieldset', { className: 'theme' }, h('legend', {}, 'Theme'), [['light', 'Light'], ['dark', 'Dark'], ['auto', 'Auto']].map(([v, t]) =>
        h('label', {}, h('input', { type: 'radio', name: 'theme', value: v, checked: v === theme, onchange: () => window.recipeTheme.set(v) }), h('span', {}, t))))));
  side.querySelector('.browse').scrollTop = top; showSync();
}
// Computers and big tablets: the menu sits beside the page and stays how you left it.
// Phones: it slides over the page and closes once you pick something.
const isOpen = () => document.body.classList.contains('menu');
function menu(open, { focus = true } = {}) {
  const was = isOpen();
  document.body.classList.toggle('menu', open);
  $('#menu').setAttribute('aria-expanded', String(open)); $('#menu').setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
  $('#page').inert = open && narrow.matches;
  if (!narrow.matches) store('rb.menu', open);
  if (focus && open && narrow.matches) side.querySelector('.close').focus(); else if (focus && was && !open) $('#menu').focus({ preventScroll: true });
}
$('#menu').onclick = () => menu(!isOpen()); $('#scrim').onclick = () => menu(false);
addEventListener('keydown', (e) => { if (e.key === 'Escape' && isOpen() && narrow.matches) menu(false); });
const settleMenu = () => menu(!narrow.matches && load('rb.menu', false), { focus: false });
narrow.addEventListener('change', settleMenu); settleMenu();

/* ---------- list ---------- */
let query = '', selecting = null; // selecting: a Set of recipe ids while choosing several
const only = new Set();
const total = (r) => (r.prepMinutes || 0) + (r.cookMinutes || 0), parts = (r) => r.ingredients.filter((x) => !isSub(x)).length;
const FILTERS = { quick: ['30 min or less', (r) => total(r) > 0 && total(r) <= 30], few: ['5 ingredients or fewer', (r) => parts(r) > 0 && parts(r) <= 5] };
const byName = (a, b) => a.title.localeCompare(b.title);
const SORTS = { name: ['Name', byName], new: ['Newest', (a, b) => (b.createdAt || 0) - (a.createdAt || 0)], quick: ['Quickest', (a, b) => (total(a) || 1e9) - (total(b) || 1e9)], made: ['Not made lately', (a, b) => (a.lastMade || 0) - (b.lastMade || 0)] };
const CHAPTERS = ['Appetizer', 'Snack', 'Breakfast', 'Soup', 'Salad', 'Sandwich & wrap', 'Main dish', 'Side dish', 'Bread & baking', 'Sauce & condiment', 'Dessert', 'Drink', 'More recipes'];
const day = (t) => new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
const brief = (r, note) => [...r.categories.slice(0, 2), note || (total(r) > 0 && time(total(r)))].filter(Boolean).join(' · ');
const phone = matchMedia('(max-width: 640px)');
const cardBody = (r, note) => [h('strong', {}, r.title), h('span', { className: `soft small meta${note || total(r) ? '' : ' bare'}` }, note || [total(r) > 0 && time(total(r)), h('span', { className: 'parts' }, `${total(r) ? ', ' : ''}${count(parts(r), 'ingredient')}`)]), h('span', { className: 'tags' }, r.categories.slice(0, 4).map((c) => h('span', { className: 'tag' }, c))), brief(r, note) && h('span', { className: 'slim brief' }, brief(r, note))];
function home(cats = [], bare = false) {
  const all = recipes(), loose = unsorted(), fixable = loose.filter((r) => newCats(r).length);
  if (!all.length) {
    selecting = null; drawBulk();
    return page(h('div', { className: 'narrow panel welcome' }, h('h1', {}, 'Your recipe box is empty'),
      h('p', {}, 'Add a photo, a Google Doc, a link, or type one in. It will be sorted into categories for you.'),
      h('div', { className: 'row' }, h('a', { className: 'btn primary', href: '#/add' }, 'Add your first recipe'),
        !connected() && h('a', { className: 'btn', href: '#/settings' }, 'Connect to my recipes'))));
  }
  const inCats = bare ? loose : all.filter((r) => cats.every((c) => r.categories.includes(c))), n = tally(inCats);
  // Only offer categories that would actually shorten this list.
  const more = Object.keys(n).filter((c) => !cats.includes(c) && n[c] < inCats.length).sort((a, b) => n[b] - n[a] || a.localeCompare(b)).slice(0, 12);
  const results = h('section', { 'aria-live': 'polite' }), tools = h('div', { className: 'strip' }), number = h('span', {});
  let shown = [];
  const search = h('input', { type: 'search', value: query, placeholder: cats.length ? `Search ${cats.join(' + ')}` : phone.matches ? `Search ${count(inCats.length, 'recipe')}` : 'Search by name or ingredient', 'aria-label': 'Search recipes', oninput: (e) => { query = e.target.value; draw(); } });
  const sort = h('select', { 'aria-label': 'Sort by', onchange: () => { store('rb.sort', sort.value); draw(); } }, Object.entries(SORTS).map(([v, [t]]) => h('option', { value: v, selected: v === load('rb.sort', 'name') }, v === 'name' ? 'Sort: name' : t)));
  const choose = h('button', { className: 'link', type: 'button', onclick: () => { selecting = selecting ? null : new Set(); draw(); } });
  // Phones: everything that is not search lives behind this one button.
  const filter = h('button', { className: 'slim filter', type: 'button', onclick: () => filterSheet() }, h('span', { className: 'unseen' }, 'Filter and sort'));
  filter.insertAdjacentHTML('beforeend', '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M7 12h10M10 17h4"/></svg>');
  function filterSheet() {
    const show = h('button', { className: 'btn primary', type: 'button', onclick: () => dlg.close() });
    const tell = () => { draw(); show.textContent = shown.length ? `Show ${count(shown.length, 'recipe')}` : 'Nothing matches'; lucky.disabled = !shown.length; };
    const lucky = h('button', { className: 'opt', type: 'button', onclick: () => { dlg.close(); go(`#/r/${shown[Math.floor(Math.random() * shown.length)].id}`); } }, 'Surprise me');
    const dlg = h('dialog', { className: 'bottom', 'aria-labelledby': 'filterhead', onclose: () => dlg.remove(), onclick: (e) => { if (e.target === dlg) dlg.close(); } }, h('div', {}, h('h2', { id: 'filterhead' }, 'Filter and sort'),
      h('fieldset', { className: 'seg' }, h('legend', {}, 'Sort by'), h('div', {}, Object.entries(SORTS).map(([v, [t]]) => h('label', {}, h('input', { type: 'radio', name: 'sortby', checked: sort.value === v, onchange: () => { sort.value = v; store('rb.sort', v); tell(); } }), h('span', {}, t))))),
      h('fieldset', {}, h('legend', {}, 'Show only'), Object.entries(FILTERS).map(([f, [t]]) => h('label', { className: 'opt' }, h('span', {}, t), h('input', { type: 'checkbox', className: 'switch', checked: only.has(f), onchange: (e) => { e.target.checked ? only.add(f) : only.delete(f); tell(); } })))),
      h('fieldset', {}, h('legend', {}, 'More'), lucky, h('button', { className: 'opt', type: 'button', onclick: () => { dlg.close(); selecting = new Set(); draw(); } }, 'Select several recipes')), show));
    document.body.append(dlg); tell(); dlg.showModal();
  }
  function draw() {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean), how = SORTS[sort.value] ? sort.value : 'name';
    shown = inCats.filter((r) => [...only].every((f) => FILTERS[f][1](r)) && words.every((w) => [r.title, r.description, ...r.ingredients, ...r.categories].join(' ').toLowerCase().includes(w))).sort((a, b) => SORTS[how][1](a, b) || byName(a, b));
    number.textContent = count(shown.length, 'recipe'); choose.textContent = selecting ? 'Cancel' : 'Select';
    tools.replaceChildren(sort, ...Object.entries(FILTERS).map(([f, [t]]) => h('button', { className: 'chip', type: 'button', 'aria-pressed': String(only.has(f)), onclick: () => { only.has(f) ? only.delete(f) : only.add(f); draw(); } }, t)),
      h('button', { className: 'chip', type: 'button', disabled: !shown.length, onclick: () => go(`#/r/${shown[Math.floor(Math.random() * shown.length)].id}`) }, 'Surprise me'));
    results.replaceChildren(shown.length ? h('ul', { className: 'grid' }, shown.map((r) => {
      const body = cardBody(r, how === 'made' && (r.lastMade ? `Last made ${day(r.lastMade)}` : 'Not made yet'));
      return h('li', {}, selecting ? h('button', { className: 'card pick', type: 'button', 'aria-pressed': String(selecting.has(r.id)), onclick: (e) => { selecting.has(r.id) ? selecting.delete(r.id) : selecting.add(r.id); e.currentTarget.setAttribute('aria-pressed', String(selecting.has(r.id))); drawBulk(); } }, body)
        : h('a', { className: 'card', href: `#/r/${r.id}` }, body));
    })) : h('p', { className: 'none' }, only.has('quick') ? 'Nothing matches. The time filter only finds recipes with their minutes filled in.' : query || only.size ? 'Nothing matches that.' : 'No recipes here yet.'));
    filter.classList.toggle('on', only.size > 0 || how !== 'name');
    drawBulk();
  }
  draw();
  page(h('div', { className: `listhead${cats.length || bare ? '' : ' first'}` }, h('h1', {}, bare ? 'No category yet' : cats.join(' + ') || 'All recipes'), number, choose),
    !cats.length && fixable.length > 0 && h('p', { className: 'notice' }, h('span', {}, `${count(fixable.length, 'recipe')} ${fixable.length === 1 ? 'has' : 'have'} no category.`), h('button', { className: 'btn', type: 'button', onclick: () => resort(fixable) }, 'Sort now')), h('div', { className: 'find' }, search, filter), tools,
    cats.length > 0 && h('div', { className: `strip${cats.length === 1 ? ' one' : ''}` }, cats.map((c) => { const rest = cats.filter((x) => x !== c); return h('a', { className: 'chip on', href: rest.length ? link(...rest) : '#/', 'aria-label': `Remove ${c}` }, c, h('b', {}, '✕')); }),
      more.map((c) => h('a', { className: 'chip', href: link(...cats, c), 'aria-label': `Also ${c}, ${n[c]}` }, `+ ${c}`, h('b', {}, String(n[c]))))), results);
}
function drawBulk() {
  const n = selecting?.size || 0, picked = () => [...selecting].filter((id) => items[id] && !items[id].deleted).map((id) => items[id].recipe);
  $('#bulk').replaceChildren(...(selecting ? [h('span', {}, n ? `${n} selected` : 'Tap recipes to select'),
    n > 0 && h('button', { type: 'button', onclick: () => bulkCats(picked()) }, 'Categories'),
    n > 0 && h('button', { type: 'button', onclick: () => { const list = picked(); if (confirm(`Delete ${count(list.length, 'recipe')} from all your devices?`)) { selecting = null; remove(list); } } }, 'Delete'),
    h('button', { className: 'slim', type: 'button', onclick: () => { selecting = null; route(); } }, 'Cancel')].filter(Boolean) : []));
}
function bulkCats(list) {
  const box = h('input', { list: 'allcats', autocomplete: 'off' }), names = [...new Set([...Object.values(GROUPS).flatMap(Object.keys), ...recipes().flatMap((r) => r.categories)])].sort();
  const change = (fn, said) => () => { const c = canonicalCategory(box.value); if (!c) return box.focus(); list.forEach((r) => put({ ...r, categories: fn(r.categories.filter((x) => x !== c), c) })); saveItems(); dlg.close(); selecting = null; route(); toast(`${said} ${c}: ${count(list.length, 'recipe')}.`, () => { list.forEach((r) => put(r)); saveItems(); route(); syncNow(); }); syncNow(); };
  const dlg = h('dialog', { onclose: () => dlg.remove(), 'aria-label': 'Change categories' }, h('label', {}, `Category for ${count(list.length, 'recipe')}`, box), h('datalist', { id: 'allcats' }, names.map((x) => h('option', { value: x }))),
    h('div', { className: 'row' }, h('button', { className: 'btn primary', type: 'button', onclick: change((c, x) => [...c, x], 'Added') }, 'Add'), h('button', { className: 'btn', type: 'button', onclick: change((c) => c, 'Removed') }, 'Remove'), h('button', { className: 'btn', type: 'button', onclick: () => dlg.close() }, 'Cancel')));
  document.body.append(dlg); dlg.showModal();
}

/* ---------- fridge ---------- */
let fridgeText = '';
function fridge() {
  let have = load('rb.fridge', []);
  const box = h('input', { value: fridgeText, placeholder: 'eggs, chicken, spinach', 'aria-label': 'Ingredients you have', autocapitalize: 'off', enterKeyHint: 'done', oninput: () => { fridgeText = box.value; if (/[,\n]/.test(box.value)) add(box.value.slice(0, box.value.lastIndexOf(',')), box.value.slice(box.value.lastIndexOf(',') + 1).trimStart()); } });
  const staples = h('input', { type: 'checkbox', checked: load('rb.staples', true), onchange: () => { store('rb.staples', staples.checked); draw(); } });
  const chips = h('div', { className: 'chips' }), out = h('section', { 'aria-live': 'polite' });
  function add(text, rest = '') { have = [...new Set([...have, ...text.split(',').map((x) => x.trim().toLowerCase()).filter((x) => /[a-z]/i.test(x))])]; box.value = fridgeText = rest; store('rb.fridge', have); draw(); }
  function draw() {
    chips.replaceChildren(...have.map((i) => h('button', { className: 'chip on', type: 'button', 'aria-label': `Remove ${i}`, onclick: () => { have = have.filter((x) => x !== i); store('rb.fridge', have); draw(); box.focus(); } }, i, h('b', {}, '✕'))),
      ...(have.length > 1 ? [h('button', { className: 'link', type: 'button', onclick: () => { have = []; store('rb.fridge', have); draw(); box.focus(); } }, 'Clear all')] : []));
    const found = fridgeMatches(recipes(), have, { staples: staples.checked });
    out.replaceChildren(!have.length ? h('p', { className: 'none' }, 'Type what you have and matching recipes appear here.') : !found.length ? h('p', { className: 'none' }, 'None of your recipes use those yet.')
      : h('ul', { className: 'grid' }, found.map((m) => h('li', {}, h('a', { className: 'card', href: `#/r/${m.recipe.id}` }, h('strong', {}, m.recipe.title), h('span', { className: 'small' }, `Uses your ${m.uses.join(', ')}`),
        h('span', { className: 'small soft' }, m.need.length ? `Still need: ${m.need.slice(0, 5).join(', ')}${m.need.length > 5 ? ` and ${m.need.length - 5} more` : ''}` : h('span', { className: 'ready' }, 'You have everything')))))));
  }
  draw();
  page(h('h1', {}, 'What\'s in your fridge?'), h('form', { className: 'oneline', onsubmit: (e) => { e.preventDefault(); add(box.value); } }, box, h('button', { className: 'btn primary' }, 'Add')), chips,
    h('label', { className: 'row small staples' }, staples, h('span', {}, 'I always have salt, pepper, oil and water')), out);
}

/* ---------- one recipe ---------- */
const UNIT_CHOICES = [['written', 'As written'], ['us', 'Cups and °F'], ['metric', 'Grams and °C']];
const linksOf = (r) => recipes().filter((x) => x.id !== r.id && ((r.links || []).includes(x.id) || (x.links || []).includes(r.id))).sort(byName);
function view(id) {
  const it = items[id];
  if (!it || it.deleted) return page(h('p', {}, 'That recipe is not here. ', h('a', { href: '#/' }, 'See all recipes')));
  const r = it.recipe, web = /^https?:\/\//i.test(r.source), linked = linksOf(r), ing = h('ul', { className: 'ing' }), ol = h('ol', { className: 'steps' });
  const units = h('select', { 'aria-label': 'Units', onchange: () => { store('rb.units', units.value); draw(); } }, UNIT_CHOICES.map(([v, t]) => h('option', { value: v, selected: v === load('rb.units', 'written') }, t)));
  const note = h('p', { className: 'soft small' }, 'Converted amounts are approximate.');
  function draw() {
    const ticked = new Set([...ing.querySelectorAll('input')].flatMap((x, i) => (x.checked ? [i] : []))); let row = 0, n = 0;
    note.hidden = units.value === 'written';
    ing.replaceChildren(...r.ingredients.map((x) => {
      if (isSub(x)) return h('li', { className: 'sub' }, x);
      const tips = swapsFor(x), tip = tips && h('ul', { className: 'swap small', hidden: true }, tips.map((t) => h('li', {}, t)));
      const btn = tips && h('button', { className: 'swapbtn noprint', type: 'button', 'aria-expanded': 'false', 'aria-label': `Swaps for ${x}`, onclick: () => { tip.hidden = !tip.hidden; btn.setAttribute('aria-expanded', String(!tip.hidden)); } }, 'Swap');
      return h('li', {}, h('div', { className: 'line' }, h('label', {}, h('input', { type: 'checkbox', checked: ticked.has(row++) }), h('span', {}, convert(x, units.value))), btn), tip);
    }));
    ol.replaceChildren(...r.steps.map((x) => { if (isSub(x)) return h('li', { className: 'sub' }, x);
      const no = ++n; return h('li', { value: no }, findTimes(convert(x, units.value)).map((p) => (p.seconds ? h('button', { className: 'time', type: 'button', 'aria-label': `Start a ${p.text} timer`, onclick: () => { startTimer({ seconds: p.seconds, label: `Step ${no}`, recipe: id, title: r.title }); } }, p.text) : p))); }));
  }
  draw();
  const made = h('button', { className: 'btn', type: 'button', onclick: () => { const before = items[id].recipe; put({ ...before, lastMade: Date.now() }); saveItems(); view(id); syncNow(); toast('Marked as made today.', () => { put({ ...items[id].recipe, lastMade: before.lastMade }); saveItems(); route(); syncNow(); }); } }, 'I made this');
  page(h('article', { className: 'sheet' }, h('h1', {}, r.title), r.description && h('p', { className: 'pre' }, r.description),
    h('div', { className: 'facts' }, r.servings && h('span', {}, `Serves/makes: ${r.servings}`), r.prepMinutes && h('span', {}, `Prep: ${time(r.prepMinutes)}`), r.cookMinutes && h('span', {}, `Cook: ${time(r.cookMinutes)}`), r.lastMade && h('span', {}, `Last made ${day(r.lastMade)}`)),
    h('div', { className: 'tags' }, r.categories.map((c) => h('a', { className: 'tag', href: link(c) }, c))),
    linked.length > 0 && h('p', { className: 'goes' }, 'Goes with: ', linked.flatMap((x, i) => [i ? ', ' : '', h('a', { href: `#/r/${x.id}` }, x.title)])),
    h('div', { className: 'recipe' }, h('section', {}, h('div', { className: 'inghead' }, h('h2', {}, 'Ingredients'), units), ing, note),
      h('section', {}, h('h2', {}, 'Steps'), ol, r.notes && [h('h2', {}, 'Notes'), h('p', { className: 'pre' }, r.notes)],
        r.source && h('p', { className: 'soft small pre' }, 'From: ', web ? h('a', { href: r.source, target: '_blank', rel: 'noopener noreferrer' }, r.source) : r.source))),
    h('div', { className: 'row noprint' }, made, h('a', { className: 'btn wide', href: `#/edit/${id}` }, 'Edit'),
      h('details', { className: 'more' }, h('summary', { className: 'btn' }, 'More'), h('div', { className: 'row' }, h('button', { className: 'btn', type: 'button', onclick: () => print() }, 'Print'), h('a', { className: 'btn', href: `#/history/${id}` }, 'Earlier versions'),
        h('button', { className: 'btn danger', type: 'button', onclick: () => { if (confirm(`Delete "${r.title}" from all your devices?`)) remove([items[id].recipe]); } }, 'Delete'))))));
}

/* ---------- earlier versions and deleted recipes ---------- */
async function versionsPage(id) {
  const now = items[id] && !items[id].deleted ? items[id].recipe : null, box = h('div', {}, h('p', { className: 'soft' }, 'Looking on GitHub…'));
  page(h('div', { className: 'narrow' }, h('h1', {}, id ? 'Earlier versions' : 'Deleted recipes'), now && h('p', {}, h('a', { href: `#/r/${id}` }, `Back to ${now.title}`)), box));
  if (!connected()) return box.replaceChildren(h('p', {}, 'This needs the GitHub connection. ', h('a', { href: '#/settings' }, 'Open Settings')));
  const gh = new GitHub(config);
  try {
    let list = id ? (await gh.versions(id)).slice(now && !items[id].dirty ? 1 : 0) : await gh.deleted();
    if (!id) { const seen = new Set(); list = list.filter((d) => !(items[d.id] && !items[d.id].deleted) && !seen.has(d.id) && seen.add(d.id)); }
    if (!list.length) return box.replaceChildren(h('p', {}, id ? 'No earlier versions yet. They build up as you edit.' : 'Nothing has been deleted lately.'));
    box.replaceChildren(h('ul', { className: 'plain' }, list.map((v) => {
      let old; const inside = h('div'), row = h('details', { ontoggle: async () => {
        if (!row.open || old) return;
        inside.textContent = 'Loading…';
        try { old = await gh.readAt(id || v.id, v.ref); } catch (e) { inside.textContent = e.message; return; }
        inside.replaceChildren(h('h3', {}, old.title), h('p', { className: 'small pre' }, old.ingredients.join('\n')), h('p', { className: 'small pre' }, old.steps.join('\n')),
          h('button', { className: 'btn primary', type: 'button', onclick: () => { restore([old]); go(`#/r/${old.id}`); toast('Brought back.', now && (() => restore([now]))); } }, id ? 'Use this version' : 'Bring it back'));
      } }, h('summary', {}, h('span', {}, v.title || 'Untitled recipe'), h('span', { className: 'soft small' }, new Date(v.when).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }))), inside);
      return h('li', {}, row);
    })));
  } catch (e) { box.replaceChildren(h('p', { className: 'err' }, e instanceof SyncError ? e.message : 'Could not load that. Try again.')); }
}

/* ---------- printable cookbook ---------- */
function cookbook() {
  const all = recipes(), names = Object.keys(tally(all)).sort((a, b) => a.localeCompare(b)), courses = [...Object.keys(GROUPS.Course), 'More recipes'];
  if (!all.length) return page(h('h1', {}, 'Printable cookbook'), h('p', {}, 'Add some recipes first, then come back to print them. ', h('a', { href: '#/add' }, 'Add a recipe')));
  const title = h('input', { value: load('rb.book', {}).title || 'Our Family Recipes', oninput: draw }), by = h('input', { value: load('rb.book', {}).by || '', placeholder: 'Optional', oninput: draw });
  const which = h('select', { onchange: draw }, h('option', { value: '' }, `All recipes (${all.length})`), names.map((c) => h('option', { value: c }, `${c} (${tally(all)[c]})`))), book = h('div', { className: 'book' });
  function draw() {
    store('rb.book', { title: title.value, by: by.value });
    const list = all.filter((r) => !which.value || r.categories.includes(which.value)), units = load('rb.units', 'written'); let no = 0;
    const chapters = CHAPTERS.map((c) => [c, list.filter((r) => (courses.find((x) => r.categories.includes(x)) || 'More recipes') === c).sort(byName).map((r) => [++no, r])]).filter(([, rs]) => rs.length);
    book.replaceChildren(h('section', { className: 'cover' }, h('h1', {}, title.value || 'Recipes'), by.value && h('p', {}, by.value)),
      h('section', { className: 'toc' }, h('h2', {}, 'Contents'), chapters.map(([c, rs]) => h('div', {}, h('h3', {}, c), h('ul', {}, rs.map(([n, r]) => h('li', {}, h('span', {}, r.title), h('span', {}, `No. ${n}`))))))),
      ...chapters.flatMap(([c, rs]) => rs.map(([n, r]) => h('section', { className: 'leaf' }, h('p', { className: 'soft small' }, `No. ${n}, ${c}`), h('h2', {}, r.title), r.description && h('p', {}, r.description),
        h('p', { className: 'soft small' }, [r.servings && `Serves/makes: ${r.servings}`, r.prepMinutes && `Prep: ${time(r.prepMinutes)}`, r.cookMinutes && `Cook: ${time(r.cookMinutes)}`].filter(Boolean).join('   ')),
        h('div', { className: 'recipe' }, h('ul', { className: 'bookings' }, r.ingredients.map((x) => h('li', { className: isSub(x) ? 'sub' : '' }, isSub(x) ? x : convert(x, units)))), h('div', {}, h('ol', { className: 'steps' }, steps(r.steps.map((x) => (isSub(x) ? x : convert(x, units))))), r.notes && h('p', { className: 'pre' }, r.notes)))))));
  }
  draw();
  page(h('div', { className: 'noprint' }, h('h1', {}, 'Printable cookbook'), h('div', { className: 'three' }, h('label', {}, 'Title', title), h('label', {}, 'By', by), h('label', {}, 'Recipes', which)),
    h('div', { className: 'row' }, h('button', { className: 'btn primary', type: 'button', onclick: () => print() }, 'Print or save as PDF'), h('span', { className: 'soft small' }, 'To get a PDF, choose "Save as PDF" as the printer.')), h('h2', { className: 'preview' }, 'Preview')), book);
}
function steps(list) { let n = 0; return list.map((s) => (isSub(s) ? h('li', { className: 'sub' }, s) : h('li', { value: ++n }, s))); }

/* ---------- add ---------- */
let addText = '';
// Kept until the tab closes, so a refresh does not lose recipes waiting to be checked.
let drafts = (() => { try { return JSON.parse(sessionStorage.getItem('rb.drafts')) || []; } catch { return []; } })();
const setDrafts = (d) => { drafts = d; try { sessionStorage.setItem('rb.drafts', JSON.stringify(d)); } catch { /* memory only */ } };
// A recipe being typed in is kept apart, so bringing in a document never replaces it.
const typedDraft = () => { try { return JSON.parse(sessionStorage.getItem('rb.typed')); } catch { return null; } };
const setTyped = (d) => { try { d ? sessionStorage.setItem('rb.typed', JSON.stringify(d)) : sessionStorage.removeItem('rb.typed'); } catch { /* not kept */ } };
let shared = false;
function found() {
  const fresh = drafts.filter((d) => !d.skip), skipped = drafts.filter((d) => d.skip), at = (d) => drafts.indexOf(d);
  const boxes = new Map(fresh.map((d) => [d, h('input', { type: 'checkbox', checked: d.pick ?? true, 'aria-label': `Save ${d.title}`, onchange: (e) => { d.pick = e.target.checked; setDrafts(drafts); label(); } })]));
  const save = h('button', { className: 'btn primary', type: 'button', onclick: () => {
    const keep = fresh.filter((d) => boxes.get(d).checked);
    keep.forEach(({ pick, skip, clash, removed, ...d }) => put({ ...d, id: crypto.randomUUID(), createdAt: Date.now() }));
    if (!saveItems()) return;
    setDrafts([]); go('#/'); toast(`${count(keep.length, 'recipe')} saved and sorted.${skipped.length ? ` ${count(skipped.length, 'duplicate')} ignored.` : ''}`); syncNow();
  } });
  const label = () => { const n = fresh.filter((d) => boxes.get(d).checked).length; save.disabled = !n; save.textContent = `Save ${count(n, 'recipe')}`; };
  label();
  const why = ({ title: own, skip: { where, title, id, near } }) => [where === 'saved' ? 'Already in your recipe box' : 'Appears twice in what you added', where === 'saved' ? [' as ', items[id] && !items[id].deleted ? h('a', { href: `#/r/${id}` }, title) : title] : own === title ? ', so one copy is kept' : `. It is the same as ${title}`, near ? '. A few words or amounts are different.' : '.'].flat();
  page(h('div', { className: 'narrow' }, h('h1', {}, fresh.length ? `Found ${count(fresh.length, skipped.length ? 'new recipe' : 'recipe')}` : 'Nothing new to add'),
    skipped.length > 0 && h('p', { className: 'notice', role: 'status' }, h('span', {}, `${count(skipped.length, 'duplicate')} ignored. ${skipped.length === 1 ? 'It is' : 'They are'} listed ${fresh.length ? 'at the bottom' : 'below'}.`)),
    fresh.length > 0 && h('div', { className: 'panel' }, h('p', {}, 'Untick any you do not want. Open one to check or fix it before saving.'),
      h('ul', { className: 'found' }, fresh.map((d) => h('li', {}, boxes.get(d), h('div', {}, h('strong', {}, d.title),
        h('p', { className: 'soft small' }, `${count(d.ingredients.filter((s) => !isSub(s)).length, 'ingredient')}, ${count(d.steps.filter((s) => !isSub(s)).length, 'step')}`, d.clash && h('span', { className: 'warn' }, ' Same name as another recipe, but different ingredients.'), !(d.ingredients.length && d.steps.length) && h('span', { className: 'warn' }, d.steps.length ? ' No ingredients found.' : ' No steps found.')),
        h('div', { className: 'tags' }, d.categories.map((c) => h('span', { className: 'tag' }, c)))), h('a', { className: 'btn', href: `#/new/${at(d)}`, 'aria-label': `Check ${d.title}` }, 'Check'))))),
    h('div', { className: 'row' }, fresh.length > 0 ? save : h('button', { className: 'btn primary', type: 'button', onclick: () => { setDrafts([]); go('#/'); } }, 'Done'),
      fresh.length > 0 && h('button', { className: 'btn', type: 'button', onclick: () => { if (confirm('Discard all of these?')) { setDrafts([]); go('#/add'); } } }, 'Discard all')),
    skipped.length > 0 && h('div', { className: 'panel' }, h('h2', {}, 'Ignored duplicates'), h('ul', { className: 'found' }, skipped.map((d) => h('li', {}, h('div', {}, h('strong', {}, d.title), h('p', { className: 'soft small' }, why(d))),
      h('button', { className: 'btn', type: 'button', 'aria-label': `Add ${d.title} anyway`, onclick: () => { delete d.skip; d.pick = true; setDrafts(drafts); found(); } }, 'Add anyway')))))));
}
function add() {
  const files = [], names = h('p', { className: 'small', role: 'status' }), err = h('p', { className: 'err', role: 'alert' });
  const box = h('textarea', { rows: 7, value: addText, placeholder: 'Paste a recipe, a Google Docs link, or a web address', oninput: () => { addText = box.value; } });
  const accept = (list) => { files.push(...list); names.textContent = files.length ? `Ready: ${files.map((f) => f.name || 'photo').join(', ')}` : ''; };
  const pick = (label, props) => { const i = h('input', { type: 'file', hidden: true, onchange: () => { accept(i.files); i.value = ''; }, ...props }); return [h('button', { className: 'btn', type: 'button', onclick: () => i.click() }, label), i]; };
  const help = h('div');
  const read = h('button', { className: 'btn', type: 'button', onclick: async () => {
    if (!box.value.trim() && !files.length) { err.textContent = 'Add some text, a link, or a file first.'; return; }
    err.textContent = ''; help.replaceChildren(); read.disabled = true; read.textContent = 'Reading the recipe…';
    try {
      const got = await importAnything({ text: box.value, files, key: config.claudeKey, progress: (m) => { read.textContent = m; } });
      if (!box.isConnected) return;
      setDrafts(markDuplicates(got, recipes())); addText = ''; go(drafts.length > 1 || drafts[0].skip || drafts[0].clash ? '#/found' : '#/new/0');
    } catch (e) {
      err.textContent = e.message;
      if (e instanceof NeedsClaude || (!config.claudeKey && /picture/.test(e.message))) help.replaceChildren(chatHelp());
    } finally { read.disabled = false; read.textContent = 'Read this recipe'; }
  } }, 'Read this recipe');
  const title = h('h2', { tabIndex: -1 }, 'Or bring one in'), jump = () => { panel.scrollIntoView(); title.focus({ preventScroll: true }); };
  const panel = h('section', { className: 'panel drop' }, title, h('p', {}, 'From a document, a photo or a link.'),
  h('label', {}, 'Text or link', box), h('div', { className: 'row' }, pick('Take a photo', { accept: 'image/*', capture: 'environment' }), pick('Choose photos or files', { multiple: true, accept: 'image/*,.pdf,.docx,.docm,.xlsx,.xlsm,.csv,.tsv,.txt,.md,.html,.htm,.json,.doc,.xls' })),
  names, err, help, h('p', { className: 'soft small' }, 'Adding several photos at once? They are read together, so one recipe can cover two pages. A document with many recipes is split into separate ones for you to check.'),
  h('div', { className: 'row' }, read));
  // Files can be dropped or pasted anywhere on the page.
  const hasFiles = (e) => [...e.dataTransfer.types].includes('Files');
  form(typedDraft() || { ...normalize({}, { auto: false }), title: '' }, { isNew: true, typing: true, noFocus: shared,
    intro: h('p', { className: 'jump' }, h('button', { className: 'link', type: 'button', onclick: jump }, 'Have a document, photo or link instead?')),
    wrap: (el) => h('div', {
      ondragover: (e) => { if (hasFiles(e)) { e.preventDefault(); panel.classList.add('over'); } }, ondragleave: () => panel.classList.remove('over'),
      ondrop: (e) => { if (!hasFiles(e)) return; e.preventDefault(); panel.classList.remove('over'); accept(e.dataTransfer.files); jump(); },
      onpaste: (e) => { if (e.clipboardData.files.length) { e.preventDefault(); accept(e.clipboardData.files); jump(); } } },
    el, h('div', { className: 'narrow bring' }, panel, !config.claudeKey && h('p', { className: 'soft small' }, 'PDF, Word, Excel and photos are read on this device, for free. Printed pages read best; handwriting is hit and miss.'))) });
  // Something shared from another app is waiting in the box, so go straight to it.
  if (shared) { shared = false; requestAnimationFrame(jump); }
}
const chatHelp = () => h('div', { className: 'panel' }, h('h2', {}, 'Other ways to read this'),
  h('p', {}, h('strong', {}, 'Automatic: '), h('a', { href: '#/settings' }, 'add a Claude key in Settings'), '. It usually costs a few cents per photo.'),
  h('p', {}, h('strong', {}, 'With the Claude app: '), 'copy the instructions, paste them into a Claude chat with your photo or file, then paste its whole reply into the box above.'),
  h('button', { className: 'btn', type: 'button', onclick: () => copy(CHAT_PROMPT, 'Instructions copied. Paste them into Claude.') }, 'Copy instructions for Claude'));

/* ---------- edit ---------- */
function form(recipe, { isNew, at = 0, typing, intro, noFocus, wrap = (x) => x }) {
  const many = isNew && !typing && drafts.length > 1, clear = () => (typing ? setTyped(null) : setDrafts([]));
  // Categories keep filling in as you type. The ones you add stay, and the ones you take off do not come back.
  let cats = new Set(recipe.categories); const mineOn = new Set(recipe.categories), mineOff = new Set(recipe.removed);
  const f = {}, rows = {}, field = (k, label, rows, hint) => { f[k] = h(rows ? 'textarea' : 'input', { value: Array.isArray(recipe[k]) ? recipe[k].join('\n') : recipe[k] ?? '', ...(rows && { rows }), oninput: changed }); return h('label', {}, label, hint && h('span', { className: 'soft small' }, ` ${hint}`), f[k]); };
  // Times are kept in minutes but typed as hours and minutes.
  const clock = (k, label) => { const m = recipe[k] || 0, box = (v, unit) => h('input', { type: 'number', min: 0, inputMode: 'numeric', value: v || '', 'aria-label': `${label} ${unit}`, oninput: changed }), hr = box(Math.floor(m / 60), 'hours'), min = box(m % 60, 'minutes');
    rows[k] = { value: () => (+hr.value || 0) * 60 + (+min.value || 0) }; return h('fieldset', { className: 'clock' }, h('legend', {}, label), hr, h('span', {}, 'hr'), min, h('span', {}, 'min')); };
  rows.ingredients = rowEditor({ kind: 'ingredient', list: recipe.ingredients, onchange: () => changed() }); rows.steps = rowEditor({ kind: 'step', list: recipe.steps, onchange: () => changed() });
  const collect = () => normalize({ ...Object.fromEntries([...Object.entries(f).map(([k, e]) => [k, e.value]), ...Object.entries(rows).map(([k, e]) => [k, e.value()])]), categories: [...cats] }, { auto: false });
  // What you type survives a refresh or a wrong tap until you save or discard it.
  function changed() { guess(); if (isNew && !many) { const d = { ...(typing ? {} : drafts[at]), ...collect(), title: f.title.value, categories: [...mineOn], removed: [...mineOff] }; if (typing) setTyped(d); else { drafts[at] = d; setDrafts(drafts); } } }
  const chips = h('div', { className: 'row' });
  function guess() { if (isNew) { cats = new Set([...mineOn, ...classify({ ...collect(), title: f.title.value }).filter((c) => !mineOff.has(c))]); draw(); } }
  const set = (c, on) => { (on ? mineOn : mineOff).add(c); (on ? mineOff : mineOn).delete(c); on ? cats.add(c) : cats.delete(c); draw(); changed(); };
  const toggle = (c) => set(c, !cats.has(c));
  const choices = h('div'), err = h('p', { className: 'err', role: 'alert' });
  const openGroups = new Set();
  const custom = h('input', { placeholder: 'Make your own, like "Grandma\'s"', 'aria-label': 'New category', onkeydown: (e) => { if (e.key === 'Enter') { e.preventDefault(); own(); } } });
  const own = () => { const c = canonicalCategory(custom.value); if (c) { custom.value = ''; set(c, true); } };
  const chip = (c) => h('button', { type: 'button', className: 'chip', 'aria-pressed': String(cats.has(c)), onclick: () => toggle(c) }, c);
  function draw() {
    chips.replaceChildren(...(cats.size ? [...cats].map(chip) : [h('span', { className: 'soft' }, 'None yet. They appear as you fill in the recipe.')]));
    const mine = [...new Set([...recipes().flatMap((r) => r.categories), ...cats])].filter((c) => groupOf(c) === OTHER);
    choices.replaceChildren(...[...Object.entries(GROUPS).map(([g, o]) => [g, Object.keys(o)]), ...(mine.length ? [[OTHER, mine]] : [])].map(([g, names]) => { const on = names.filter((c) => cats.has(c)).length;
      return h('details', { className: 'group', open: openGroups.has(g), ontoggle: (e) => { e.target.open ? openGroups.add(g) : openGroups.delete(g); } }, h('summary', {}, h('span', {}, g), h('span', { className: 'soft small' }, on ? `${on} chosen` : '')), h('div', { className: 'row' }, names.map(chip))); }));
  }
  let links = isNew ? [] : linksOf(recipe).map((x) => x.id);
  const linkRow = h('div', { className: 'chips' }), others = recipes().filter((x) => x.id !== recipe.id).sort(byName);
  const linkPick = h('select', { 'aria-label': 'Link another recipe', onchange: () => { if (linkPick.value) links.push(linkPick.value); drawLinks(); } });
  function drawLinks() {
    linkPick.replaceChildren(h('option', { value: '' }, 'Choose a recipe'), ...others.filter((x) => !links.includes(x.id)).map((x) => h('option', { value: x.id }, x.title)));
    linkRow.replaceChildren(...links.map((l) => h('button', { className: 'chip on', type: 'button', 'aria-label': `Unlink ${items[l]?.recipe.title}`, onclick: () => { links = links.filter((x) => x !== l); drawLinks(); } }, items[l]?.recipe.title, h('b', {}, '✕'))));
  }
  drawLinks();
  // A link shows on both recipes, so removing it must clear it from both.
  const unlinkOthers = (id) => recipes().filter((x) => x.links?.includes(id) && !links.includes(x.id)).forEach((x) => put({ ...x, links: x.links.filter((l) => l !== id) }));
  const el = h('form', { className: 'narrow', onsubmit: (e) => {
    e.preventDefault(); const r = collect();
    if (!f.title.value.trim()) { err.textContent = 'Give the recipe a name first.'; f.title.focus(); return; }
    if (many) { setDrafts(drafts.map((d, i) => (i === at ? { ...r, pick: true, removed: [...mineOff] } : d))); go('#/found'); return; }
    if (isNew) { const id = crypto.randomUUID(); put({ ...r, id, createdAt: Date.now(), links }); if (!saveItems()) return; clear(); toast(`Saved in ${r.categories.join(', ') || 'your recipes'}.`); go(`#/r/${id}`); }
    else { put({ ...recipe, ...items[recipe.id]?.recipe, ...r, links }); unlinkOthers(recipe.id); if (!saveItems()) return; toast('Changes saved.'); go(`#/r/${recipe.id}`); }
    syncNow();
  } }, h('h1', {}, !isNew ? 'Edit recipe' : typing ? 'Add a recipe' : 'Check this recipe'), intro,
  h('section', { className: 'panel' }, h('h2', {}, 'The basics'), field('title', 'Name'), h('div', { className: 'three' }, field('servings', 'Serves or makes'), clock('prepMinutes', 'Prep time'), clock('cookMinutes', 'Cook time'))),
  h('section', { className: 'panel' }, h('h2', {}, 'Ingredients'), h('p', { className: 'soft small' }, 'Press Enter for the next one. You can also paste a whole list.'), rows.ingredients.el),
  h('section', { className: 'panel' }, h('h2', {}, 'Steps'), h('p', { className: 'soft small' }, 'One step per box. They are numbered for you.'), rows.steps.el),
  h('div', { className: 'panel' }, h('h2', {}, 'Categories'), chips, h('details', {}, h('summary', { className: 'link' }, 'Change categories'), choices, h('h3', {}, 'Your own'), h('div', { className: 'row' }, custom, h('button', { className: 'btn', type: 'button', onclick: own }, 'Add category')))),
  h('section', { className: 'panel' }, h('details', { className: 'extras', open: !!(recipe.description || recipe.notes || recipe.source) }, h('summary', {}, h('h2', {}, 'Extras'), h('span', { className: 'soft small' }, 'Description, notes, where it came from')), field('description', 'Description', 2), field('notes', 'Notes', 3), field('source', 'Where it came from'))),
  !many && others.length > 0 && h('div', { className: 'panel' }, h('details', { open: links.length > 0 }, h('summary', { className: 'link' }, 'Link to other recipes'), h('p', { className: 'soft small' }, 'Like a sauce or crust this one uses.'), linkPick, linkRow)),
  h('div', { className: 'savebar' }, err, h('button', { className: 'btn primary' }, many ? 'Done checking' : 'Save recipe'), h('button', { className: 'btn', type: 'button', onclick: () => { if (isNew && !many) clear(); go(many ? '#/found' : isNew ? '#/' : `#/r/${recipe.id}`); } }, isNew && !many ? 'Discard' : 'Cancel')));
  draw(); if (typing) guess(); page(wrap(el)); rows.steps.fit(); if (typing && !noFocus && !recipe.title && !narrow.matches) f.title.focus();
}

/* ---------- settings ---------- */
const encode = (o) => btoa(encodeURIComponent(JSON.stringify(o)));
const decode = (s) => { const o = JSON.parse(decodeURIComponent(atob(s.trim().replace(/^.*#setup=/s, '')))); if (![o.owner, o.repo, o.token].every((v) => v && typeof v === 'string')) throw 0; return o; };
async function connect(next, status) {
  next = { ...next, owner: next.owner.trim(), repo: next.repo.trim(), token: next.token.trim() };
  await new GitHub(next).check();
  if (next.owner !== config.owner || next.repo !== config.repo) {
    // Different repository: forget old positions and offer everything here to the new one.
    for (const [id, it] of Object.entries(items)) { if (it.deleted) delete items[id]; else items[id] = { recipe: it.recipe, sha: null, dirty: true }; }
    saveItems();
  }
  config = { ...config, ...next }; store('rb.config', config); await syncNow();
  if (!status?.isConnected) return; route(); toast('Connected. This device now shares your recipes.');
}
function settings() {
  const guessOwner = /^([\w-]+)\.github\.io$/.exec(location.hostname)?.[1] || '';
  const err = h('p', { className: 'err', role: 'alert' }), err2 = h('p', { className: 'err', role: 'alert' });
  const owner = h('input', { value: config.owner || guessOwner, autocapitalize: 'off', autocomplete: 'off', spellcheck: false }), repo = h('input', { value: config.repo || 'my-recipes', autocapitalize: 'off', autocomplete: 'off', spellcheck: false }),
    token = h('input', { type: 'password', value: config.token || '', autocomplete: 'off', placeholder: 'github_pat_…' }), code = h('input', { autocomplete: 'off', placeholder: 'Paste setup code' }),
    key = h('input', { type: 'password', value: config.claudeKey || '', autocomplete: 'off', placeholder: 'sk-ant-…' });
  const attempt = (get, out) => async (e) => {
    e.preventDefault(); const b = e.submitter || e.target.querySelector('button'); out.textContent = ''; b.disabled = true;
    try { await connect(get(), out); } catch (x) { out.textContent = x instanceof SyncError ? x.message : 'That did not work. Check for missing characters and try again.'; } finally { b.disabled = false; }
  };
  const share = h('div'), withKey = h('input', { type: 'checkbox', checked: true });
  const payload = () => encode({ owner: config.owner, repo: config.repo, token: config.token, ...(withKey.checked && config.claudeKey && { claudeKey: config.claudeKey }) });
  const showQr = () => { const q = window.qrcode(0, 'L'); q.addData(`${location.origin}${location.pathname}#setup=${payload()}`); q.make(); share.replaceChildren(h('img', { className: 'qr', alt: 'Setup code to scan with your phone or tablet camera', src: q.createDataURL(4, 12) }), h('p', { className: 'small soft' }, 'Point the other device\'s camera at this. Do not share a picture of it: it unlocks your recipes.')); };
  page(h('div', { className: 'narrow' }, h('h1', {}, 'Settings'),
    connected() && h('section', { className: 'panel' }, h('h2', {}, 'Add another device'), h('p', {}, 'On your phone or tablet, scan the code below. Or copy the setup code and paste it into Settings there.'),
      config.claudeKey && h('label', { className: 'row' }, h('span', {}, 'Include my Claude key'), Object.assign(withKey, { className: 'tick', onchange: () => share.replaceChildren() })),
      h('div', { className: 'row' }, h('button', { className: 'btn primary', type: 'button', onclick: showQr }, 'Show code to scan'), h('button', { className: 'btn', type: 'button', onclick: () => copy(payload(), 'Setup code copied. Treat it like a password.') }, 'Copy setup code')), share),
    !connected() && h('form', { className: 'panel', onsubmit: attempt(() => decode(code.value), err2) }, h('h2', {}, 'Already set up on another device?'), h('label', {}, 'Setup code', code), err2, h('button', { className: 'btn' }, 'Connect with code')),
    h('form', { className: 'panel', onsubmit: attempt(() => ({ owner: owner.value, repo: repo.value, token: token.value }), err) }, h('h2', {}, connected() ? 'GitHub connection' : 'First device: connect to GitHub'),
      failed && status && h('p', { className: 'err' }, status),
      h('label', {}, 'GitHub username', owner), h('label', {}, 'Recipe repository', repo), h('label', {}, 'Access token', token), err,
      h('div', { className: 'row' }, h('button', { className: 'btn primary' }, connected() ? 'Save connection' : 'Connect'), h('a', { href: 'https://github.com/settings/personal-access-tokens/new', target: '_blank', rel: 'noopener' }, 'Make a token on GitHub'))),
    h('form', { className: 'panel', onsubmit: (e) => { e.preventDefault(); config = { ...config, claudeKey: key.value.trim() }; if (store('rb.config', config)) { route(); toast(config.claudeKey ? 'Claude key saved on this device.' : 'Claude key removed.'); } } }, h('h2', {}, 'Optional: better reading with Claude'),
      h('p', {}, 'The app already reads PDF, Word, Excel and printed photos by itself. A Claude key adds handwriting, difficult photos and web links. You pay Anthropic per use, usually a few cents a recipe. Set a monthly spending limit when you make the key.'), h('label', {}, 'Claude API key', key),
      h('div', { className: 'row' }, h('button', { className: 'btn primary' }, 'Save key'), h('a', { href: 'https://platform.claude.com/settings/keys', target: '_blank', rel: 'noopener' }, 'Get a key'))),
    recipes().length > 0 && h('section', { className: 'panel' }, h('h2', {}, 'Categories'), h('p', {}, 'Check every saved recipe against the latest category list. This only adds categories. It may bring back ones you removed.'), h('button', { className: 'btn', type: 'button', onclick: () => resort(recipes()) }, 'Sort all recipes again')),
    h('section', { className: 'panel' }, h('h2', {}, 'Backup and undo'), h('p', {}, 'Download every recipe as one file. You can add it back from the Add recipe page.'), h('div', { className: 'row' }, h('button', { className: 'btn', type: 'button', onclick: () => {
      const a = h('a', { href: URL.createObjectURL(new Blob([JSON.stringify({ recipes: recipes() }, null, 2)], { type: 'application/json' })), download: 'recipes-backup.json' }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    } }, 'Download backup'), connected() && h('a', { className: 'btn', href: '#/deleted' }, 'Deleted recipes'),
    connected() && h('button', { className: 'btn danger', type: 'button', onclick: () => {
      const waiting = Object.values(items).filter((i) => i.dirty).length;
      if (!confirm(waiting ? `${waiting} changes have not synced yet and will be lost. Disconnect anyway?` : 'Remove your recipes and keys from this device? They stay on GitHub.')) return;
      localStorage.removeItem('rb.items'); localStorage.removeItem('rb.config'); location.hash = '#/'; location.reload();
    } }, 'Disconnect this device')))));
}

/* ---------- routing ---------- */
let current = '';
const catsHere = () => location.hash.split('/').slice(2).filter(Boolean).map((c) => { try { return decodeURIComponent(c); } catch { return c; } });
function route() {
  const [, name, id] = location.hash.split('/');
  current = name || ''; document.body.classList.toggle('reading', current === 'r'); if (current === 'r') $('#editlink').href = `#/edit/${id}`;
  if (name && name !== 'c') selecting = null;
  drawBulk(); drawSide(); if (isOpen() && narrow.matches) menu(false);
  if (name === 'r') view(id);
  else if (name === 'c' && id) home(catsHere());
  else if (name === 'none') home([], true);
  else if (name === 'fridge') fridge();
  else if (name === 'cookbook') cookbook();
  else if (name === 'history' && id) versionsPage(id);
  else if (name === 'deleted') versionsPage();
  else if (name === 'edit' && items[id]) form(items[id].recipe, { isNew: false });
  else if (name === 'found' && drafts.length) found();
  else if (name === 'new' && drafts[+id || 0]) form(drafts[+id || 0], { isNew: true, at: +id || 0 });
  else if (['add', 'new', 'found'].includes(name)) add();
  else if (name === 'settings') settings();
  else home();
}
// New data arrived: redraw reading screens only, never one being typed in.
function refresh() {
  if ($('dialog[open]')) return showSync();
  showSync(); if (!(isOpen() && narrow.matches)) drawSide();
  if (['', 'c', 'none'].includes(current) && !selecting && !/^(?:search|select-one)$/.test(document.activeElement?.type)) home(current === 'c' ? catsHere() : [], current === 'none');
  else if (current === 'r' && !main.querySelector('.ing input:checked, details[open], [aria-expanded=true]')) view(location.hash.split('/')[2]);
}
// Back returns to the list you came from, at the same spot and with the same search.
let lastList = { hash: '#/', y: 0, query: '' }, returning = false;
$('#back').onclick = () => { returning = true; go(lastList.hash); };
addEventListener('hashchange', () => {
  if (setupLink()) return;
  document.querySelectorAll('dialog[open]').forEach((d) => d.close());
  const back = returning; returning = false;
  if (!back && ['', 'c', 'none', 'fridge'].includes(current)) lastList = { hash: here, y: scrollY, query };
  query = back ? lastList.query : ''; selecting = null; route(); here = location.hash || '#/'; scrollTo(0, back ? lastList.y : 0); main.focus({ preventScroll: true });
});
let here = location.hash || '#/';

function setupLink() {
  if (!location.hash.startsWith('#setup=')) return false;
  const raw = location.hash; history.replaceState(null, '', location.pathname + '#/settings'); route();
  let c; try { c = decode(raw); } catch { toast('That setup code is incomplete. Try scanning it again.'); return true; }
  if (confirm(`Connect this device to the recipes in ${c.owner}/${c.repo}? Only continue if this is yours.`)) {
    toast('Connecting…'); connect(c, main).catch((e) => toast(e instanceof SyncError ? e.message : 'Could not connect. Try again.'));
  }
  return true;
}
// Android "Share to Recipe Box" arrives as ?title=&text=&url=
const q = new URLSearchParams(location.search);
if (['text', 'url', 'title'].some((k) => q.get(k))) {
  addText = q.get('url') || [q.get('title'), q.get('text')].filter(Boolean).join('\n');
  shared = true; history.replaceState(null, '', location.pathname + '#/add');
}
if (!setupLink()) route();
showSync(); syncNow();
navigator.storage?.persist?.();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
