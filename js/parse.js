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
const BULLET = /^\s*(?:[-*•▢◦‣□☐]|\[[ x]?\])\s*/i;
const QTY = /^(?:about |~)?(?:\d|[¼½¾⅓⅔⅛⅜⅝⅞]|an? (?:pinch|dash|handful|cup|can|clove|few|splash)|one |two |three |four |half |pinch |dash |salt\b|pepper\b)/i;
const NUMBERED = /^\s*(?:step\s*\d+\s*[:.)-]?|\d{1,2}\s*[.)](?!\d))\s*/i;

export function parseText(text) {
  text = text.replace(/\r\n?/g, '\n').replace(/\u00a0/g, ' ').trim();
  if (!text) return [];
  const json = fromJson(text);
  if (json) return json;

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
      if (/^(cook|bak)/.test(k) && d) { r.cookMinutes = d; continue; }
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
    else if (numbered && clean.length > 20) r.steps.push(line.replace(NUMBERED, ''));
    else if ((QTY.test(clean) || BULLET.test(line)) && clean.length < 120) r.ingredients.push(clean);
    else if (r.ingredients.length) r.steps.push(clean);
    else desc.push(clean);
  }
  r.steps = r.steps.filter(Boolean);
  return [normalize({ ...r, description: desc.join('\n'), notes: notes.join('\n') })];
}

/** Good enough to save without a second look from AI? */
export const looksComplete = (rs) => rs.length > 0 && rs.every((r) => r.ingredients.length >= 2 && r.steps.length >= 1);

export function parseHtml(html) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  for (const s of doc.querySelectorAll('script[type="application/ld+json"]')) {
    try { const rs = schemaRecipes(JSON.parse(s.textContent)); if (rs.length) return { recipes: rs, text: '' }; } catch { /* next */ }
  }
  doc.querySelectorAll('script,style,nav,footer,header,noscript').forEach((e) => e.remove());
  doc.querySelectorAll('p,li,h1,h2,h3,h4,h5,h6,div,tr,br').forEach((e) => e.after('\n'));
  const text = doc.body.textContent.replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n');
  return { recipes: parseText(text), text };
}

/** A .docx is a zip; pull out word/document.xml and read its paragraphs. */
export async function docxText(buffer) {
  const b = new Uint8Array(buffer), v = new DataView(buffer);
  let end = b.length - 22;
  while (end >= 0 && v.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw new Error('That Word file could not be opened.');
  let p = v.getUint32(end + 16, true);
  for (let n = v.getUint16(end + 10, true); n > 0; n--) {
    const method = v.getUint16(p + 10, true), size = v.getUint32(p + 20, true), nameLen = v.getUint16(p + 28, true);
    const at = v.getUint32(p + 42, true), name = new TextDecoder().decode(b.subarray(p + 46, p + 46 + nameLen));
    if (name === 'word/document.xml') {
      const start = at + 30 + v.getUint16(at + 26, true) + v.getUint16(at + 28, true);
      const data = new Blob([b.subarray(start, start + size)]);
      const xml = method === 0 ? await data.text()
        : await new Response(data.stream().pipeThrough(new DecompressionStream('deflate-raw'))).text();
      const ent = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
      return xml.replace(/<w:p[ >]/g, '\n$&').replace(/<w:(?:br|cr)\b[^>]*>/g, '\n').replace(/<w:tab\b[^>]*>/g, ' ')
        .replace(/<[^>]+>/g, '').replace(/&#(x?)([\da-f]+);/gi, (_, x, d) => String.fromCodePoint(parseInt(d, x ? 16 : 10)))
        .replace(/&(\w+);/g, (m, e) => ent[e] ?? m).replace(/\n{2,}/g, '\n').trim();
    }
    p += 46 + nameLen + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
  }
  throw new Error('That does not look like a Word document.');
}
