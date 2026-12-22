import { GROUPS, OTHER, classify, canonicalCategory, groupOf } from './classify.js';
import { normalize } from './parse.js';
import { GitHub, SyncError, sync } from './sync.js';
import { importAnything, NeedsClaude } from './import.js';
import { CHAT_PROMPT } from './ai.js';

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

/* ---------- tiny page helpers ---------- */
// Text always goes in as text, never HTML, so an imported recipe cannot run code.
function h(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (k in e && k !== 'list') e[k] = v; else e.setAttribute(k, v);
  }
  e.append(...kids.flat(9).filter((x) => x != null && x !== false)); return e;
}
const $ = (s) => document.querySelector(s), main = $('#main');
const page = (...kids) => main.replaceChildren(...kids.flat().filter(Boolean));
let toastTimer;
function toast(msg) { $('#toast').textContent = msg; clearTimeout(toastTimer); toastTimer = setTimeout(() => { $('#toast').textContent = ''; }, 5000); }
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
  b.textContent = !connected() ? 'Not connected' : running ? 'Syncing…' : failed ? 'Not synced' : waiting ? `${waiting} to sync` : 'Synced';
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

/* ---------- side menu ---------- */
const side = $('#side'), narrow = matchMedia('(max-width: 899px)');
const link = (...cats) => `#/c/${cats.map(encodeURIComponent).join('/')}`;
const tally = (list) => { const n = {}; list.forEach((r) => r.categories.forEach((c) => { n[c] = (n[c] || 0) + 1; })); return n; };
const shut = new Set(load('rb.shut', []));
const TITLES = { Cuisine: 'Cuisine', Course: 'Course', 'Main ingredient': 'Main ingredient', 'Diet (only if the recipe says so)': 'Diet', 'Method & occasion': 'Method & occasion', [OTHER]: OTHER };
function drawSide() {
  const all = recipes(), n = tally(all), here = location.hash || '#/', top = side.querySelector('.browse')?.scrollTop || 0;
  const item = (href, label, count) => h('a', { href, 'aria-current': (href === here || (href === '#/' && here === '#')) && 'page' }, h('span', {}, label), count != null && h('b', {}, String(count)));
  const theme = window.recipeTheme.get();
  side.replaceChildren(
    h('div', { className: 'sidehead' }, h('a', { className: 'brand', href: '#/' }, 'Recipe Box'), h('button', { className: 'icon close', type: 'button', 'aria-label': 'Close menu', onclick: () => menu(false) }, '✕')),
    h('nav', { className: 'browse', 'aria-label': 'Recipes' }, item('#/', 'All recipes', all.length),
      Object.entries(TITLES).map(([g, label]) => {
        const names = Object.keys(n).filter((c) => groupOf(c) === g).sort((a, b) => a.localeCompare(b));
        return names.length > 0 && h('details', { open: !shut.has(g), ontoggle: (e) => { e.target.open ? shut.delete(g) : shut.add(g); store('rb.shut', [...shut]); } }, h('summary', {}, label), names.map((c) => item(link(c), c, n[c])));
      })),
    h('nav', { className: 'tools', 'aria-label': 'App' }, item('#/add', 'Add recipe'), item('#/settings', 'Settings'),
      h('fieldset', { className: 'theme' }, h('legend', {}, 'Theme'), [['light', 'Light'], ['dark', 'Dark'], ['auto', 'Auto']].map(([v, t]) =>
        h('label', {}, h('input', { type: 'radio', name: 'theme', value: v, checked: v === theme, onchange: () => window.recipeTheme.set(v) }), h('span', {}, t))))));
  side.querySelector('.browse').scrollTop = top;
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
let query = '';
function home(cats = []) {
  const all = recipes();
  if (!all.length) {
    return page(h('div', { className: 'narrow panel welcome' }, h('h1', {}, 'Your recipe box is empty'),
      h('p', {}, 'Add a photo, a Google Doc, a link, or type one in. It will be sorted into categories for you.'),
      h('div', { className: 'row' }, h('a', { className: 'btn primary', href: '#/add' }, 'Add your first recipe'),
        !connected() && h('a', { className: 'btn', href: '#/settings' }, 'Connect to my recipes'))));
  }
  const inCats = all.filter((r) => cats.every((c) => r.categories.includes(c))), n = tally(inCats);
  // Only offer categories that would actually shorten this list.
  const more = Object.keys(n).filter((c) => !cats.includes(c) && n[c] < inCats.length).sort((a, b) => n[b] - n[a] || a.localeCompare(b)).slice(0, 12);
  const results = h('section', { 'aria-live': 'polite' });
  const search = h('input', { type: 'search', value: query, placeholder: cats.length ? `Search ${cats.join(' + ')}` : 'Search by name or ingredient', 'aria-label': 'Search recipes', oninput: (e) => { query = e.target.value; draw(); } });
  function draw() {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    const shown = inCats.filter((r) => words.every((w) => [r.title, r.description, ...r.ingredients, ...r.categories].join(' ').toLowerCase().includes(w))).sort((a, b) => a.title.localeCompare(b.title));
    results.replaceChildren(shown.length ? h('ul', { className: 'grid' }, shown.map((r) => h('li', {}, h('a', { className: 'card', href: `#/r/${r.id}` }, h('strong', {}, r.title),
      h('span', { className: 'soft small' }, [(r.prepMinutes || r.cookMinutes) && time((r.prepMinutes || 0) + (r.cookMinutes || 0)), count(r.ingredients.filter((s) => !isSub(s)).length, 'ingredient')].filter(Boolean).join(', ')),
      h('span', { className: 'tags' }, r.categories.slice(0, 4).map((c) => h('span', { className: 'tag' }, c)))))))
      : h('p', { className: 'panel' }, query ? 'Nothing matches that search.' : 'No recipes here yet.'));
  }
  draw();
  page(h('div', { className: 'listhead' }, h('h1', {}, cats.join(' + ') || 'All recipes'), h('span', {}, count(inCats.length, 'recipe'))), search,
    cats.length > 0 && h('div', { className: 'chips' }, cats.map((c) => { const rest = cats.filter((x) => x !== c); return h('a', { className: 'chip on', href: rest.length ? link(...rest) : '#/', 'aria-label': `Remove ${c}` }, c, h('b', {}, '✕')); }),
      more.map((c) => h('a', { className: 'chip', href: link(...cats, c), 'aria-label': `Also ${c}, ${n[c]}` }, `+ ${c}`, h('b', {}, String(n[c]))))), results);
}

/* ---------- one recipe ---------- */
const isSub = (s) => s.endsWith(':') && s.length < 60;
function view(id) {
  const it = items[id];
  if (!it || it.deleted) return page(h('p', {}, 'That recipe is not here. ', h('a', { href: '#/' }, 'See all recipes')));
  const r = it.recipe, web = /^https?:\/\//i.test(r.source);
  page(h('article', { className: 'sheet' }, h('h1', {}, r.title), r.description && h('p', { className: 'pre' }, r.description),
    h('div', { className: 'facts' }, r.servings && h('span', {}, `Serves/makes: ${r.servings}`), r.prepMinutes && h('span', {}, `Prep: ${time(r.prepMinutes)}`), r.cookMinutes && h('span', {}, `Cook: ${time(r.cookMinutes)}`)),
    h('div', { className: 'tags' }, r.categories.map((c) => h('a', { className: 'tag', href: link(c) }, c))),
    h('div', { className: 'recipe' },
      h('section', {}, h('h2', {}, 'Ingredients'), h('ul', { className: 'ing' }, r.ingredients.map((s) => (isSub(s) ? h('li', { className: 'sub' }, s) : h('li', {}, h('label', {}, h('input', { type: 'checkbox' }), h('span', {}, s))))))),
      h('section', {}, h('h2', {}, 'Steps'), h('ol', { className: 'steps' }, steps(r.steps)),
        r.notes && [h('h2', {}, 'Notes'), h('p', { className: 'pre' }, r.notes)],
        r.source && h('p', { className: 'soft small pre' }, 'From: ', web ? h('a', { href: r.source, target: '_blank', rel: 'noopener noreferrer' }, r.source) : r.source))),
    h('div', { className: 'row noprint' }, h('a', { className: 'btn', href: `#/edit/${id}` }, 'Edit'), h('button', { className: 'btn', type: 'button', onclick: () => print() }, 'Print'),
      h('button', { className: 'btn danger', type: 'button', onclick: () => {
        if (!confirm(`Delete "${r.title}" from all your devices?`)) return;
        items[id] = { ...items[id], deleted: true, dirty: true }; saveItems(); go('#/'); toast('Recipe deleted.'); syncNow();
      } }, 'Delete'))));
}
function steps(list) { let n = 0; return list.map((s) => (isSub(s) ? h('li', { className: 'sub' }, s) : h('li', { value: ++n }, s))); }

/* ---------- add ---------- */
let addText = '';
// Kept until the tab closes, so a refresh does not lose recipes waiting to be checked.
let drafts = (() => { try { return JSON.parse(sessionStorage.getItem('rb.drafts')) || []; } catch { return []; } })();
const setDrafts = (d) => { drafts = d; try { sessionStorage.setItem('rb.drafts', JSON.stringify(d)); } catch { /* memory only */ } };
const sameName = (t) => recipes().some((r) => r.title.trim().toLowerCase() === t.trim().toLowerCase());
function found() {
  const picks = drafts.map((d) => { const dup = sameName(d.title); return { dup, box: h('input', { type: 'checkbox', checked: d.pick ?? !dup, 'aria-label': `Save ${d.title}`, onchange: () => { d.pick = picks[drafts.indexOf(d)].box.checked; setDrafts(drafts); label(); } }) }; });
  const save = h('button', { className: 'btn primary', type: 'button', onclick: () => {
    const keep = drafts.filter((_, i) => picks[i].box.checked);
    keep.forEach(({ pick, ...d }) => put({ ...d, id: crypto.randomUUID(), createdAt: Date.now() }));
    if (!saveItems()) return;
    setDrafts([]); go('#/'); toast(`${count(keep.length, 'recipe')} saved and sorted.`); syncNow();
  } });
  const label = () => { const n = picks.filter((p) => p.box.checked).length; save.disabled = !n; save.textContent = `Save ${count(n, 'recipe')}`; };
  label();
  page(h('div', { className: 'narrow' }, h('h1', {}, `Found ${count(drafts.length, 'recipe')}`), h('div', { className: 'panel' }, h('p', {}, 'Untick any you do not want. Open one to check or fix it before saving.'),
    h('ul', { className: 'found' }, drafts.map((d, i) => h('li', {}, picks[i].box, h('div', {}, h('strong', {}, d.title),
      h('p', { className: 'soft small' }, `${count(d.ingredients.filter((s) => !isSub(s)).length, 'ingredient')}, ${count(d.steps.filter((s) => !isSub(s)).length, 'step')}`, picks[i].dup && h('span', { className: 'warn' }, ' You already have one with this name.')),
      h('div', { className: 'tags' }, d.categories.map((c) => h('span', { className: 'tag' }, c)))), h('a', { className: 'btn', href: `#/new/${i}`, 'aria-label': `Check ${d.title}` }, 'Check'))))),
  h('div', { className: 'row' }, save, h('button', { className: 'btn', type: 'button', onclick: () => { if (confirm('Discard all of these?')) { setDrafts([]); go('#/add'); } } }, 'Discard all'))));
}
function add() {
  const files = [], names = h('p', { className: 'small', role: 'status' }), err = h('p', { className: 'err', role: 'alert' });
  const box = h('textarea', { rows: 7, value: addText, placeholder: 'Paste a recipe, a Google Docs link, or a web address', oninput: () => { addText = box.value; } });
  const accept = (list) => { files.push(...list); names.textContent = files.length ? `Ready: ${files.map((f) => f.name || 'photo').join(', ')}` : ''; };
  const pick = (label, props) => { const i = h('input', { type: 'file', hidden: true, onchange: () => { accept(i.files); i.value = ''; }, ...props }); return [h('button', { className: 'btn', type: 'button', onclick: () => i.click() }, label), i]; };
  const help = h('div');
  const read = h('button', { className: 'btn primary', type: 'button', onclick: async () => {
    if (!box.value.trim() && !files.length) { err.textContent = 'Add some text, a link, or a file first.'; return; }
    err.textContent = ''; help.replaceChildren(); read.disabled = true; read.textContent = 'Reading the recipe…';
    try {
      const got = await importAnything({ text: box.value, files, key: config.claudeKey });
      if (!box.isConnected) return;
      setDrafts(got); addText = ''; go(got.length > 1 ? '#/found' : '#/new/0');
    } catch (e) {
      err.textContent = e.message;
      if (e instanceof NeedsClaude) help.replaceChildren(chatHelp());
    } finally { read.disabled = false; read.textContent = 'Read this recipe'; }
  } }, 'Read this recipe');
  const panel = h('div', { className: 'panel drop',
    ondragover: (e) => { e.preventDefault(); panel.classList.add('over'); }, ondragleave: () => panel.classList.remove('over'),
    ondrop: (e) => { e.preventDefault(); panel.classList.remove('over'); accept(e.dataTransfer.files); },
    onpaste: (e) => { if (e.clipboardData.files.length) { e.preventDefault(); accept(e.clipboardData.files); } } },
  h('label', {}, 'Text or link', box), h('div', { className: 'row' }, pick('Take a photo', { accept: 'image/*', capture: 'environment' }), pick('Choose photos or files', { multiple: true, accept: 'image/*,.pdf,.docx,.txt,.md,.html,.htm,.json' })),
  names, err, help, h('p', { className: 'soft small' }, 'Adding several photos at once? They are read together, so one recipe can cover two pages. A document with many recipes is split into separate ones.'),
  h('div', { className: 'row' }, read, h('button', { className: 'btn', type: 'button', onclick: () => { setDrafts([{ ...normalize({}, { auto: false }), title: '' }]); go('#/new/0'); } }, 'Type it in myself')));
  page(h('div', { className: 'narrow' }, h('h1', {}, 'Add a recipe'), panel, !config.claudeKey && h('p', { className: 'soft small' }, 'Pasted text and Word files work right now. ', h('a', { href: '#/settings' }, 'Add a Claude key'), ' so the app can also read photos, PDFs and links.')));
}
const chatHelp = () => h('div', { className: 'panel' }, h('h2', {}, 'Two ways to read this'),
  h('p', {}, h('strong', {}, 'Automatic: '), h('a', { href: '#/settings' }, 'add a Claude key in Settings'), '. It usually costs a few cents per photo.'),
  h('p', {}, h('strong', {}, 'With the Claude app: '), 'copy the instructions, paste them into a Claude chat with your photo or file, then paste its whole reply into the box above.'),
  h('button', { className: 'btn', type: 'button', onclick: () => copy(CHAT_PROMPT, 'Instructions copied. Paste them into Claude.') }, 'Copy instructions for Claude'));

/* ---------- edit ---------- */
function form(recipe, { isNew, at = 0 }) {
  let cats = new Set(recipe.categories), touched = !isNew;
  const f = {}, field = (k, label, rows, hint) => { f[k] = h(rows ? 'textarea' : 'input', { value: Array.isArray(recipe[k]) ? recipe[k].join('\n') : recipe[k] ?? '', ...(rows && { rows }), ...(k.endsWith('Minutes') && { type: 'number', min: 0, inputMode: 'numeric' }), oninput: guess }); return h('label', {}, label, hint && h('span', { className: 'soft small' }, ` ${hint}`), f[k]); };
  const collect = () => normalize({ ...Object.fromEntries(Object.entries(f).map(([k, e]) => [k, e.value])), categories: [...cats] }, { auto: false });
  const chips = h('div', { className: 'row' }), given = [...recipe.categories];
  function guess() { if (!touched) { cats = new Set([...given, ...classify(collect())]); draw(); } }
  const toggle = (c) => { touched = true; cats.has(c) ? cats.delete(c) : cats.add(c); draw(); };
  const choices = h('div'), err = h('p', { className: 'err', role: 'alert' });
  const custom = h('input', { placeholder: 'Make your own, like "Grandma\'s"', 'aria-label': 'New category', onkeydown: (e) => { if (e.key === 'Enter') { e.preventDefault(); own(); } } });
  const own = () => { const c = canonicalCategory(custom.value); if (c) { touched = true; cats.add(c); custom.value = ''; draw(); } };
  const chip = (c) => h('button', { type: 'button', className: 'chip', 'aria-pressed': String(cats.has(c)), onclick: () => toggle(c) }, c);
  function draw() {
    chips.replaceChildren(...(cats.size ? [...cats].map(chip) : [h('span', { className: 'soft' }, 'None yet. They appear as you fill in the recipe.')]));
    const mine = [...new Set([...recipes().flatMap((r) => r.categories), ...cats])].filter((c) => groupOf(c) === OTHER);
    choices.replaceChildren(...[...Object.entries(GROUPS).map(([g, o]) => [g, Object.keys(o)]), ...(mine.length ? [[OTHER, mine]] : [])].map(([g, names]) => h('div', {}, h('h3', {}, g), h('div', { className: 'row' }, names.map(chip)))));
  }
  const many = isNew && drafts.length > 1;
  const el = h('form', { className: 'narrow', onsubmit: (e) => {
    e.preventDefault(); const r = collect();
    if (!f.title.value.trim()) { err.textContent = 'Give the recipe a name first.'; f.title.focus(); return; }
    if (many) { setDrafts(drafts.map((d, i) => (i === at ? { ...r, pick: true } : d))); go('#/found'); return; }
    if (isNew) { const id = crypto.randomUUID(); put({ ...r, id, createdAt: Date.now() }); if (!saveItems()) return; setDrafts([]); toast(`Saved in ${r.categories.join(', ') || 'your recipes'}.`); go(`#/r/${id}`); }
    else { put({ ...items[recipe.id]?.recipe, ...recipe, ...r }); if (!saveItems()) return; toast('Changes saved.'); go(`#/r/${recipe.id}`); }
    syncNow();
  } }, h('h1', {}, !isNew ? 'Edit recipe' : recipe.title ? 'Check this recipe' : 'New recipe'),
  h('div', { className: 'panel' }, field('title', 'Name'), field('description', 'Description', 2), h('div', { className: 'three' }, field('servings', 'Serves or makes'), field('prepMinutes', 'Prep minutes'), field('cookMinutes', 'Cook minutes')),
    field('ingredients', 'Ingredients', 9, 'one per line; end a heading with a colon'), field('steps', 'Steps', 9, 'one per line'), field('notes', 'Notes', 3), field('source', 'Where it came from')),
  h('div', { className: 'panel' }, h('h2', {}, 'Categories'), chips, h('details', {}, h('summary', { className: 'link' }, 'Change categories'), choices, h('h3', {}, 'Your own'), h('div', { className: 'row' }, custom, h('button', { className: 'btn', type: 'button', onclick: own }, 'Add category')))),
  err, h('div', { className: 'row' }, h('button', { className: 'btn primary' }, many ? 'Done checking' : 'Save recipe'), h('button', { className: 'btn', type: 'button', onclick: () => { if (isNew && !many) setDrafts([]); go(many ? '#/found' : isNew ? '#/' : `#/r/${recipe.id}`); } }, isNew && !many ? 'Discard' : 'Cancel')));
  draw(); page(el);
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
    h('form', { className: 'panel', onsubmit: (e) => { e.preventDefault(); config = { ...config, claudeKey: key.value.trim() }; if (store('rb.config', config)) { route(); toast(config.claudeKey ? 'Claude key saved on this device.' : 'Claude key removed.'); } } }, h('h2', {}, 'Reading photos, PDFs and links'),
      h('p', {}, 'Claude reads these for you using your own API key. You pay Anthropic per use, usually a few cents a recipe. Set a monthly spending limit when you make the key.'), h('label', {}, 'Claude API key', key),
      h('div', { className: 'row' }, h('button', { className: 'btn primary' }, 'Save key'), h('a', { href: 'https://platform.claude.com/settings/keys', target: '_blank', rel: 'noopener' }, 'Get a key'))),
    h('section', { className: 'panel' }, h('h2', {}, 'Backup'), h('p', {}, 'Download every recipe as one file. You can add it back from the Add recipe page.'), h('div', { className: 'row' }, h('button', { className: 'btn', type: 'button', onclick: () => {
      const a = h('a', { href: URL.createObjectURL(new Blob([JSON.stringify({ recipes: recipes() }, null, 2)], { type: 'application/json' })), download: 'recipes-backup.json' }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    } }, 'Download backup'),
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
  current = name || '';
  drawSide(); if (isOpen() && narrow.matches) menu(false);
  if (name === 'r') view(id);
  else if (name === 'c' && id) home(catsHere());
  else if (name === 'edit' && items[id]) form(items[id].recipe, { isNew: false });
  else if (name === 'found' && drafts.length) found();
  else if (name === 'new' && drafts[+id || 0]) form(drafts[+id || 0], { isNew: true, at: +id || 0 });
  else if (['add', 'new', 'found'].includes(name)) add();
  else if (name === 'settings') settings();
  else home();
}
// New data arrived: redraw reading screens only, never one being typed in.
function refresh() {
  showSync(); if (!(isOpen() && narrow.matches)) drawSide();
  if ((current === '' || current === 'c') && document.activeElement?.type !== 'search') home(current === 'c' ? catsHere() : []);
  else if (current === 'r' && !main.querySelector('.ing input:checked')) view(location.hash.split('/')[2]);
}
addEventListener('hashchange', () => { if (setupLink()) return; query = ''; route(); scrollTo(0, 0); main.focus({ preventScroll: true }); });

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
  history.replaceState(null, '', location.pathname + '#/add');
}
if (!setupLink()) route();
showSync(); syncNow();
navigator.storage?.persist?.();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
