// Turns text, web pages and Word files into recipes without needing AI.
import { classify, canonicalCategory } from './classify.js';

const str = (v) => (v == null ? '' : String(typeof v === 'object' ? v.text || v.name || '' : v)).trim();
const lines = (v) => (Array.isArray(v) ? v : str(v).split('\n')).map(str).filter(Boolean);
const mins = (v) => { const n = Math.round(Number(v)); return n > 0 && n < 100000 ? n : null; };

/** Any recipe-ish object -> the one shape the app stores. */
export function normalize(o, { auto = true } = {}) {
  const r = {
    title: str(o.title || o.name) || 'Untitled recipe', description: str(o.description), servings: str(o.servings),
    prepMinutes: mins(o.prepMinutes), cookMinutes: mins(o.cookMinutes),
    ingredients: lines(o.ingredients), steps: lines(o.steps || o.instructions), notes: str(o.notes), source: str(o.source),
  };
  const given = (Array.isArray(o.categories) ? o.categories : []).map(canonicalCategory).filter(Boolean);
  r.categories = [...new Set([...given, ...(auto ? classify(r) : [])])];
  return r;
}

const duration = (s) => {
  const iso = /^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?/i.exec(str(s));
  if (iso && iso[0].length > 1) return (+iso[1] || 0) * 1440 + (+iso[2] || 0) * 60 + (+iso[3] || 0) || null;
  const h = /([\d.]+)\s*(?:hours?|hrs?|h)\b/i.exec(s), m = /(\d+)\s*(?:minutes?|mins?|m)\b/i.exec(s);
  return h || m ? Math.round((h ? +h[1] * 60 : 0) + (m ? +m[1] : 0)) : null;
};

function schemaRecipes(node, out = []) {
  if (Array.isArray(node)) node.forEach((n) => schemaRecipes(n, out));
  else if (node && typeof node === 'object') {
    if ([].concat(node['@type']).includes('Recipe')) {
      const steps = [];
      const walk = (s) => {
        if (Array.isArray(s)) s.forEach(walk);
        else if (s?.itemListElement) { if (s.name) steps.push(s.name + ':'); walk(s.itemListElement); }
        else steps.push(...lines(s?.text || s));
      };
      walk(node.recipeInstructions || []);
      out.push(normalize({ title: node.name, description: node.description, ingredients: node.recipeIngredient,
        steps, servings: [].concat(node.recipeYield || '')[0], prepMinutes: duration(node.prepTime),
        cookMinutes: duration(node.cookTime), source: str(node.url),
        categories: [].concat(node.recipeCuisine || [], node.recipeCategory || []).flatMap((c) => str(c).split(',')) }));
    } else Object.values(node).forEach((v) => typeof v === 'object' && schemaRecipes(v, out));
  }
  return out;
}

function fromJson(text) {
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(text);
  const starts = [text.indexOf('{'), text.indexOf('[')].filter((i) => i >= 0);
  const candidates = [fenced?.[1], text];
  if (starts.length) candidates.push(text.slice(Math.min(...starts), Math.max(text.lastIndexOf('}'), text.lastIndexOf(']')) + 1));
  for (const c of candidates) {
    if (!c || !/^\s*[[{]/.test(c)) continue;
    let data;
    // Chat apps sometimes swap in curly quotes when copying.
    try { data = JSON.parse(c); } catch { try { data = JSON.parse(c.replace(/[“”]/g, '"')); } catch { continue; } }
    const schema = schemaRecipes(data);
    if (schema.length) return schema;
    const list = (Array.isArray(data) ? data : data.recipes || [data]).filter((r) => r && (r.title || r.name) && (r.ingredients || r.steps));
    if (list.length) return list.map((r) => normalize(r));
  }
  return null;
}

const H = {
  ingredients: /^(?:the )?ingredients?(?: list)?\b.{0,20}$|^what you(?:'|’)?(?:ll)? need$|^you(?:'|’)?ll need$/i,
  steps: /^(?:cooking |baking )?(?:instructions?|directions?|method|preparation|steps|procedure|how to make(?: it)?)$/i,
  notes: /^(?:recipe |cook'?s |chef'?s )?(?:notes?|tips?|storage)$/i,
};
export const BULLET = /^\s*(?:[-*•▢◦‣□☐]|\[[ x]?\])\s*/i;
export const QTY = /^(?:about |~)?(?:\d|[¼½¾⅓⅔⅛⅜⅝⅞]|an? (?:pinch|dash|handful|cup|can|clove|few|splash)|one |two |three |four |half |pinch |dash |salt\b|pepper\b)/i;
export const NUMBERED = /^\s*(?:step\s*\d+\s*[:.)-]?|\d{1,3}\s*[.)](?!\d))\s*/i;

const META = /^(?:prep|cook|bak|total|servings?|serves|yields?|makes|source|from)\b/i;
export const headingKind = (l) => { const m = l.replace(/^#+\s*/, '').replace(/\*\*|__/g, '').trim(); const k = m.replace(/[:\s]+$/, ''); return Object.keys(H).find((x) => H[x].test(k)) || (/^ingredients\s*:/i.test(m) ? 'ingredients' : /^(?:instructions|directions|method)\s*:/i.test(m) ? 'steps' : /^notes?\s*:/i.test(m) ? 'notes' : null); };

/** Cuts a document holding several recipes into one piece of text per recipe. */
export function splitRecipes(text) {
  const L = text.split('\n'), kinds = L.map(headingKind), marked = (i) => /^\s*#+\s*\S/.test(L[i]) && !kinds[i];
  // Where does the recipe owning this "Ingredients" heading begin? Look upward for its name.
  const titleAbove = (at, floor) => {
    for (let i = at - 1; i > floor; i--) if (marked(i) && !META.test(L[i].replace(/^[#\s]+/, ''))) return i;
    let found = -1, gap = false;
    for (let i = at - 1; i > floor; i--) {
      const l = L[i].trim();
      if (!l) { gap = found >= 0; continue; }
      if (kinds[i] || NUMBERED.test(l) || BULLET.test(l) || gap) break;
      if (META.test(l) && /\d|:/.test(l)) continue;
      if (l.length < 80 && !/[.;,]$/.test(l)) found = i;
      else if (found >= 0) break;
    }
    return found;
  };
  // A recipe begins at an "Ingredients" heading, or at a few amounts in a row when nothing is labelled.
  // Either way there must have been steps since the last one, so "For the sauce" stays inside its recipe.
  const isQty = (i) => { const l = L[i]?.replace(/^#+\s*/, '') || ''; return !NUMBERED.test(l) && !kinds[i] && l.length < 110 && (QTY.test(l.replace(BULLET, '').trim()) || (BULLET.test(l) && l.length < 60)) && !(/[.!]$/.test(l) && l.length > 45) && !META.test(l); };
  const isStep = (i) => !isQty(i) && !marked(i) && !kinds[i] && (NUMBERED.test(L[i]) ? L[i].trim().length > 8 : L[i].trim().length > 24 || /[a-z]{2}\.$/.test(L[i]));
  const starts = []; let since = 0, open = false, stepped = false, stepAt = -1;
  for (let i = 0; i < L.length; i++) {
    if (kinds[i] === 'steps') { stepped = true; stepAt = i; continue; }
    if (!L[i].trim()) continue;
    const label = kinds[i] === 'ingredients', ahead = []; if (!label && isQty(i)) for (let j = i; j < L.length && ahead.length < 3 && j < i + 6; j++) { if (isQty(j)) ahead.push(j); else if (L[j].trim() && !/:$/.test(L[j].trim())) break; }
    if (label || (ahead.length >= (marked(i - 1) ? 2 : 3) && !(open && !stepped))) {
      if (!open) { starts.push(Math.max(0, titleAbove(i, -1))); open = true; stepped = false; since = i; continue; }
      if (stepped) { const t = titleAbove(i, stepAt); if (t > since) { starts.push(t); stepped = false; since = i; continue; } }
    }
    if (open && !label && isStep(i)) { if (!stepped) stepAt = i; stepped = true; }
  }
  if (starts.length > 1) {
    const intro = L.slice(0, starts[0]).join('\n');
    const cut = starts.map((s, n) => L.slice(s, starts[n + 1]).join('\n'));
    // Usually a cover title or contents list, but keep it if it is a recipe too.
    return looksComplete([parseOne(intro)].filter(Boolean)) ? [intro, ...cut] : cut;
  }
  // Last resort: the document's own headings, if every section reads as a recipe.
  const heads = L.map((_, i) => i).filter(marked);
  const parts = heads.map((s, n) => L.slice(s, heads[n + 1]).join('\n')).filter((p) => p.trim().split('\n').length > 1);
  return parts.length > 1 && parts.every((p) => looksComplete([parseOne(p)])) ? parts : starts.length && marked(starts[0]) ? [L.slice(starts[0]).join('\n')] : [text];
}

export function parseText(text) {
  text = text.replace(/\r\n?/g, '\n').replace(/\u00a0/g, ' ').replace(/\f/g, '\n\n').trim();
  if (!text) return [];
  return fromJson(text) || splitRecipes(text).map(parseOne).filter(Boolean);
}

function parseOne(text) {
  if (!text.trim()) return null;
  const r = { title: '', ingredients: [], steps: [] }, desc = [], notes = [];
  let mode = 'intro', headings = false;
  for (const raw of text.split('\n')) {
    let line = raw.replace(/^#+\s*/, '').replace(/\*\*|__/g, '').trim();
    if (!line) continue;
    const inline = /^(ingredients|instructions|directions|method|notes?)\s*:\s*(\S.*)$/i.exec(line);
    const bare = (inline ? inline[1] : line).replace(/[:\s]+$/, '');
    const heading = Object.keys(H).find((k) => H[k].test(bare));
    if (heading && r.title) { mode = heading; headings = true; if (!inline) continue; line = inline[2]; }
    const meta = /^(prep(?:aration)?(?: time)?|cook(?:ing)?(?: time)?|bak(?:e|ing) time|total(?: time)?|servings?|serves|yields?|makes|source|from)\s*[:\-–]?\s+(.+)$/i.exec(line);
    if (meta && r.title && mode !== 'steps' && line.length < 90) {
      const k = meta[1].toLowerCase(), d = duration(meta[2]);
      if (k.startsWith('prep') && d) { r.prepMinutes = d; continue; }
      if (/^(cook|bak)/.test(k) && d && !r.steps.length && (/time|:/.test(line.slice(0, 16).toLowerCase()) || /^\d/.test(meta[2]))) { r.cookMinutes = d; continue; }
      if (k.startsWith('total') && d) continue;
      if (/^(serv|yield|makes)/.test(k) && /\d/.test(meta[2])) { r.servings = meta[2]; continue; }
      if (k === 'source') { r.source = meta[2]; continue; }
    }
    if (!r.title) { r.title = line.replace(/^(?:recipe|title)\s*:\s*/i, ''); continue; }
    const numbered = NUMBERED.test(line), clean = line.replace(BULLET, '');
    if (mode === 'ingredients' && headings) {
      // Some recipes never label the steps: "1. Preheat..." or a long sentence gives it away.
      if ((numbered && line.length > 25) || clean.length > 140) { mode = 'steps'; r.steps.push(line.replace(NUMBERED, '')); }
      else r.ingredients.push(clean);
    } else if (mode === 'steps') r.steps.push(line.replace(BULLET, '').replace(NUMBERED, ''));
    else if (mode === 'notes') notes.push(clean);
    else if (!r.steps.length && /^for (?:the|a)\b.{0,40}$|^[^.]{2,40}:$/i.test(clean)) r.ingredients.push(clean.replace(/:?$/, ':'));
    else if (numbered && (clean.length > 20 || r.steps.length || r.ingredients.length)) r.steps.push(line.replace(NUMBERED, ''));
    else if ((QTY.test(clean) || BULLET.test(line)) && clean.length < 120) r.ingredients.push(clean);
    else if (r.ingredients.length) r.steps.push(clean);
    else desc.push(clean);
  }
  r.steps = r.steps.filter(Boolean);
  if (!headings && r.steps.length) while (r.ingredients.at(-1)?.endsWith(':')) r.steps.unshift(r.ingredients.pop());
  return normalize({ ...r, description: desc.join('\n'), notes: notes.join('\n') });
}

/** Good enough without asking AI? Very long lists suggest several recipes ran together. */
export const looksComplete = (rs) => rs.length > 0 && rs.every((r) => r.ingredients.length >= 2 && r.steps.length >= 1 && r.ingredients.length <= 40 && r.steps.length <= 40);

export function parseHtml(html) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  for (const s of doc.querySelectorAll('script[type="application/ld+json"]')) {
    try { const rs = schemaRecipes(JSON.parse(s.textContent)); if (rs.length) return { recipes: rs, text: '' }; } catch { /* next */ }
  }
  doc.querySelectorAll('script,style,nav,footer,header,noscript').forEach((e) => e.remove());
  doc.querySelectorAll('p,li,h1,h2,h3,h4,h5,h6,div,tr,br').forEach((e) => e.after('\n'));
  const text = doc.body.textContent.replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n\n');
  return { recipes: parseText(text), text };
}
