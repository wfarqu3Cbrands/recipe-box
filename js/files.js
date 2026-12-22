// Reads PDF, Word, Excel, CSV and pictures on this device. Nothing is uploaded.
import { headingKind, normalize, BULLET, NUMBERED, QTY } from './parse.js';

/* ---------- Office files are zips of XML ---------- */
async function unzip(buffer, want) {
  const b = new Uint8Array(buffer), v = new DataView(buffer), out = {};
  let end = b.length - 22;
  while (end >= 0 && v.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw new Error('That file could not be opened. If it has a password, remove it first.');
  let p = v.getUint32(end + 16, true);
  for (let n = v.getUint16(end + 10, true); n > 0; n--) {
    const method = v.getUint16(p + 10, true), size = v.getUint32(p + 20, true), len = v.getUint16(p + 28, true), at = v.getUint32(p + 42, true);
    const name = new TextDecoder().decode(b.subarray(p + 46, p + 46 + len));
    if (want.test(name)) {
      const start = at + 30 + v.getUint16(at + 26, true) + v.getUint16(at + 28, true), data = new Blob([b.subarray(start, start + size)]);
      out[name] = method === 0 ? await data.text() : await new Response(data.stream().pipeThrough(new DecompressionStream('deflate-raw'))).text();
    }
    p += 46 + len + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
  }
  return out;
}
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const plain = (xml) => xml.replace(/<[^>]+>/g, '').replace(/&#(x?)([\da-f]+);/gi, (_, x, d) => String.fromCodePoint(parseInt(d, x ? 16 : 10))).replace(/&(\w+);/g, (m, e) => ENT[e] ?? m);

/* ---------- Word ---------- */
export async function docxText(buffer) {
  const z = await unzip(buffer, /^word\/(?:document|numbering)\.xml$/), doc = z['word/document.xml'];
  if (!doc) throw new Error('That does not look like a Word document.');
  // Word keeps list numbers and bullets out of the text; put them back, since they tell steps from ingredients.
  const kinds = {}, abs = {}, num = z['word/numbering.xml'] || '';
  for (const m of num.matchAll(/<w:abstractNum [^>]*w:abstractNumId="(\d+)"[\s\S]*?<\/w:abstractNum>/g)) abs[m[1]] = /<w:numFmt w:val="(\w+)"/.exec(m[0])?.[1];
  for (const m of num.matchAll(/<w:num [^>]*w:numId="(\d+)"[^>]*>\s*<w:abstractNumId w:val="(\d+)"/g)) kinds[m[1]] = abs[m[2]];
  const out = [], counts = {};
  for (const [p] of doc.replace(/<mc:Fallback>[\s\S]*?<\/mc:Fallback>/g, '').matchAll(/<w:p[ >][\s\S]*?<\/w:p>|<w:p\/>/g)) {
    if (/w:type="page"|<w:pageBreakBefore\/>/.test(p)) out.push('');
    const text = plain(p.replace(/<w:pPr>[\s\S]*?<\/w:pPr>/, '').replace(/<w:(?:br|cr)\b[^>]*>/g, '\n').replace(/<w:tab\b[^>]*>/g, ' ').replace(/<w:(?:instrText|delText)\b[\s\S]*?<\/w:(?:instrText|delText)>/g, '')).trim();
    if (!text) { out.push(''); continue; }
    const style = /<w:pStyle w:val="([^"]+)"/.exec(p)?.[1] || '', id = /<w:numId w:val="(\d+)"/.exec(p)?.[1];
    const list = id && id !== '0' ? kinds[id] || 'bullet' : /^ListBullet/i.test(style) ? 'bullet' : /^ListNumber/i.test(style) ? 'decimal' : null;
    // A short line that is all bold or extra large is a title, even without a heading style.
    const runs = [...p.matchAll(/<w:r[ >][\s\S]*?<\/w:r>/g)].map((m) => m[0]).filter((r) => plain(r.replace(/<w:rPr>[\s\S]*?<\/w:rPr>/, '')).trim());
    const loud = !list && text.length < 80 && !text.includes('\n') && runs.length > 0 && runs.every((r) => /<w:b(?: w:val="(?:1|true)")?\/>/.test(r) || +(/<w:sz w:val="(\d+)"/.exec(r)?.[1] || 0) >= 30);
    if (/^(?:Title|Heading\d)/i.test(style) || loud) out.push(`# ${text}`);
    else if (list === 'bullet') out.push(`• ${text}`);
    else if (list && list !== 'none') { counts[id] = (counts[id] || 0) + 1; out.push(`${counts[id]}. ${text}`); }
    else out.push(text);
  }
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

/* ---------- Excel and CSV ---------- */
const nice = (n) => { const w = Math.floor(n), f = [[0.25, '¼'], [1 / 3, '⅓'], [0.5, '½'], [2 / 3, '⅔'], [0.75, '¾'], [0.125, '⅛']].find(([x]) => Math.abs(n - w - x) < 0.006); return f ? `${w || ''}${f[1]}` : String(+n.toFixed(3)); };
export async function xlsxSheets(buffer) {
  const z = await unzip(buffer, /^xl\/(?:workbook|sharedStrings|styles|_rels\/workbook\.xml|worksheets\/[^/]+)\.(?:xml|rels)$/i);
  if (!z['xl/workbook.xml']) throw new Error('That does not look like an Excel file.');
  const shared = [...(z['xl/sharedStrings.xml'] || '').matchAll(/<si>([\s\S]*?)<\/si>|<si\/>/g)].map((m) => plain((m[1] || '').replace(/<rPh[\s\S]*?<\/rPh>/g, '')));
  const styles = z['xl/styles.xml'] || '', custom = Object.fromEntries([...styles.matchAll(/<numFmt [^>]*numFmtId="(\d+)"[^>]*formatCode="([^"]*)"/g)].map((m) => [m[1], m[2]]));
  const isDate = [...(/<cellXfs[\s\S]*?<\/cellXfs>/.exec(styles)?.[0] || '').matchAll(/<xf [^>]*numFmtId="(\d+)"/g)].map((m) => (+m[1] >= 14 && +m[1] <= 17) || /d.*m|m.*d/i.test((custom[m[1]] || '').replace(/"[^"]*"|\[[^\]]*\]/g, '')));
  const rels = Object.fromEntries([...(z['xl/_rels/workbook.xml.rels'] || '').matchAll(/<Relationship [^>]*>/g)].map(([r]) => [/Id="([^"]+)"/.exec(r)[1], /Target="([^"]+)"/.exec(r)[1].replace(/^\/?(?:xl\/)?/, 'xl/')]));
  return [...z['xl/workbook.xml'].matchAll(/<sheet [^>]*>/g)].map(([t]) => {
    const rows = [], xml = z[rels[/r:id="([^"]+)"/.exec(t)?.[1]]] || '';
    for (const m of xml.matchAll(/<c ([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const [, col, row] = /r="([A-Z]+)(\d+)"/.exec(m[1]) || []; if (!col) continue;
      const type = /t="(\w+)"/.exec(m[1])?.[1], raw = /<v>([\s\S]*?)<\/v>/.exec(m[2] || '')?.[1]; let val = '';
      if (type === 's') val = shared[+raw] || ''; else if (type === 'inlineStr') val = plain(m[2]); else if (type === 'str') val = plain(raw || '');
      else if (raw != null && type !== 'b' && type !== 'e') {
        // Typing 1/2 into Excel turns it into January 2nd; turn it back.
        if (isDate[+(/s="(\d+)"/.exec(m[1])?.[1] || 0)]) { const d = new Date(Math.round((+raw - 25569) * 864e5)); val = `${d.getUTCMonth() + 1}/${d.getUTCDate()}`; } else val = nice(+raw);
      }
      const c = [...col].reduce((a, x) => a * 26 + x.charCodeAt(0) - 64, 0) - 1; (rows[row - 1] ||= [])[c] = val.trim();
    }
    return { name: plain(/name="([^"]*)"/.exec(t)?.[1] || ''), rows: Array.from(rows, (r) => Array.from(r || [], (c) => c || '')) };
  });
}
export function csvRows(text) {
  const sep = (text.split('\n')[0].match(/\t/g) || []).length ? '\t' : (text.split('\n')[0].match(/;/g) || []).length > (text.split('\n')[0].match(/,/g) || []).length ? ';' : ',';
  const rows = [[]]; let cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') q = false; else cell += c; }
    else if (c === '"') q = true; else if (c === sep) { rows.at(-1).push(cell.trim()); cell = ''; }
    else if (c === '\n') { rows.at(-1).push(cell.trim()); cell = ''; rows.push([]); } else if (c !== '\r') cell += c;
  }
  rows.at(-1).push(cell.trim()); return rows;
}
const COLS = { title: /^(?:recipe|recipe ?name|name|title|dish)$/i, ingredients: /^ingredients?(?: list| name)?$|^items?$/i, amount: /^(?:amount|qty|quantity|measure(?:ment)?)$/i, unit: /^units?$/i, steps: /^(?:instructions?|directions?|method|steps?|preparation|procedure)$/i,
  categories: /^(?:categor(?:y|ies)|cuisine|course|tags?|type|meal)$/i, servings: /^(?:servings?|serves|yields?|makes)$/i, prepMinutes: /^prep(?: ?time)?(?: ?\(?min(?:ute)?s?\)?)?$/i, cookMinutes: /^(?:cook|bake|cooking)(?: ?time)?(?: ?\(?min(?:ute)?s?\)?)?$/i, notes: /^(?:notes?|comments?|tips?)$/i, source: /^(?:source|from|url|link|website)$/i, description: /^description$/i };
const pieces = (s, kind) => {
  if (/\n/.test(s)) return s.split('\n'); if (/;/.test(s)) return s.split(';'); if (/•/.test(s)) return s.split('•');
  if (kind === 'steps') return /\b1[.)]\s.*\b2[.)]\s/.test(s) ? s.split(/\s*\b\d{1,2}[.)]\s+/) : s.split(/(?<=[.!])\s+(?=[A-Z])/);
  return (s.match(/,/g) || []).length >= 2 ? s.split(/,(?![^(]*\))/) : [s];
};
/** One spreadsheet tab -> { recipes } when it is a table, or { text } to be read like a document. */
export function sheetRecipes({ name, rows }) {
  const head = rows.slice(0, 15).findIndex((r) => r.some((c) => COLS.title.test(c)) && r.some((c) => COLS.ingredients.test(c)));
  if (head >= 0) {
    const col = {}; rows[head].forEach((c, i) => { const k = Object.keys(COLS).find((x) => COLS[x].test(c.replace(/[:*]/g, '').trim()) && (x === 'categories' || !(x in col))); if (k === 'categories') (col.categories ||= []).push(i); else if (k) col[k] = i; });
    const got = []; let cur;
    for (const r of rows.slice(head + 1)) {
      const at = (k) => (k in col ? r[col[k]] || '' : '');
      if (at('title') && at('title') !== cur?.title) got.push(cur = { title: at('title'), ingredients: [], steps: [], categories: [] });
      if (!cur) continue;
      const amount = [at('amount'), at('unit')].filter(Boolean).join(' ');
      if (at('ingredients')) cur.ingredients.push(...(amount ? [`${amount} ${at('ingredients')}`] : pieces(at('ingredients'), 'ingredients')));
      if (at('steps')) cur.steps.push(...pieces(at('steps'), 'steps'));
      for (const c of col.categories || []) cur.categories.push(...(r[c] || '').split(/[,;/\n]/));
      for (const k of ['servings', 'notes', 'source', 'description']) cur[k] ||= at(k);
      for (const k of ['prepMinutes', 'cookMinutes']) { const t = at(k), h = /([\d.]+)\s*h/i.exec(t); cur[k] ||= h ? h[1] * 60 + (+/(\d+)\s*m/i.exec(t)?.[1] || 0) : parseFloat(t) || null; }
    }
    const strip = (l) => l.map((x) => x.replace(BULLET, '').replace(NUMBERED, '').trim()).filter(Boolean);
    return { recipes: got.filter((r) => r.ingredients.length || r.steps.length).map((r) => normalize({ ...r, ingredients: r.ingredients.map((x) => x.replace(BULLET, '').trim()).filter(Boolean), steps: strip(r.steps), categories: [...new Set(r.categories.map((c) => c.trim()).filter(Boolean))] })) };
  }
  // Laid out like a page, maybe with ingredients on the left and directions on the right.
  const out = [], line = (r) => (r || []).filter(Boolean).join(' '), sides = rows.map((r) => { const a = r.findIndex((c) => headingKind(c) === 'ingredients'), b = r.findIndex((c, i) => i > a && headingKind(c) === 'steps'); return a >= 0 && b > a ? [a, b] : null; });
  for (let i = 0; i < rows.length; i++) {
    if (!sides[i]) { out.push(line(rows[i])); continue; }
    let next = sides.findIndex((s, j) => j > i && s), stop = next < 0 ? rows.length : next;
    if (next > 0) while (stop - 1 > i && line(rows[stop - 1])) stop--;
    const [, b] = sides[i], body = rows.slice(i + 1, stop);
    out.push('Ingredients', ...body.map((r) => line(r.slice(0, b))).filter(Boolean), 'Directions', ...body.map((r) => line(r.slice(b))).filter(Boolean), ''); i = stop - 1;
  }
  const first = out.find(Boolean) || '';
  if (!first) return { recipes: [] };
  return { text: (headingKind(first) || QTY.test(first) ? `# ${name}\n` : '') + out.join('\n') };
}

/* ---------- page layout: loose words on a page -> lines in reading order ---------- */
const median = (a) => [...a].sort((x, y) => x - y)[a.length >> 1] || 0;
/** pages: arrays of { x, y, w, h, s, bold } with y measured down from the top. */
export function pagesToText(pages, { big = 1.2 } = {}) {
  const sizes = {}; let boldChars = 0, chars = 0;
  pages.flat().forEach((t) => { const k = Math.round(t.h * 2) / 2; sizes[k] = (sizes[k] || 0) + t.s.length; chars += t.s.length; if (t.bold) boldChars += t.s.length; });
  const body = +Object.entries(sizes).sort((a, b) => b[1] - a[1])[0]?.[0] || 10, boldMeans = boldChars < chars * 0.4;
  const rowsOf = (items) => { const rows = []; for (const t of [...items].sort((a, b) => a.y - b.y)) { const r = rows.at(-1); if (r && Math.abs(t.y - r.y) < Math.min(t.h, r.h) * 0.5) r.items.push(t); else rows.push({ y: t.y, h: t.h, items: [t] }); } rows.forEach((r) => r.items.sort((a, b) => a.x - b.x)); return rows; };
  const say = (items) => { let s = '', end = null, h = 0; for (const t of items) { if (end != null && t.x - end > Math.max(h, t.h) * 0.12 && !/\s$/.test(s)) s += ' '; s += t.s; end = t.x + t.w; h = t.h; } return s.replace(/\s+/g, ' ').trim(); };
  const amounts = /^(?:[\d¼½¾⅓⅔⅛⅜⅝⅞./\s–-]*(?:cups?|c|tbsps?|tablespoons?|tsps?|teaspoons?|oz|ounces?|lbs?|pounds?|g|kg|ml|l|cans?|cloves?|pinch|dash|sticks?|large|small|medium)?\.?|[•*·-]|\d+[.)])$/i;

  function columns(items) {
    const rows = rowsOf(items); if (rows.length < 3) return null;
    const x0 = Math.min(...items.map((t) => t.x)), x1 = Math.max(...items.map((t) => t.x + t.w)); let best = null;
    for (let g = x0 + (x1 - x0) * 0.15; g < x0 + (x1 - x0) * 0.85; g += 4) {
      const pad = body * 0.55, side = (r) => ({ L: r.items.filter((t) => t.x + t.w <= g - pad), R: r.items.filter((t) => t.x >= g + pad) });
      let from = 0;
      const close = (to) => {
        const run = rows.slice(from, to), L = run.filter((r) => side(r).L.length), R = run.filter((r) => side(r).R.length); from = to;
        if (L.length < 3 || R.length < 3) return;
        const overlap = Math.min(L.at(-1).y, R.at(-1).y) - Math.max(L[0].y, R[0].y); if (overlap < body * 2) return;
        // "2 cups | flour" is a table, not two columns of writing.
        if (L.filter((r) => amounts.test(say(side(r).L))).length > L.length * 0.5) return;
        const score = Math.min(L.length, R.length) * 2 + run.length; if (!best || score > best.score) best = { score, g, first: Math.min(...run[0].items.map((t) => t.y)) - 0.1, last: Math.max(...run.at(-1).items.map((t) => t.y)) + 0.1 };
      };
      rows.forEach((r, i) => {
        const { L, R } = side(r);
        if (L.length + R.length < r.items.length) { close(i); from = i + 1; return; }
        // A new recipe title standing alone starts a new two-column area.
        const s = say(r.items), alone = !R.length && !items.some((t) => t.x >= g && Math.abs(t.y - r.y) < body * 1.4);
        if (i > from && alone && r.h >= body * 1.25 && !headingKind(s)) { close(i); from = i; }
      });
      close(rows.length);
    }
    return best;
  }
  function read(items) {
    if (!items.length) return [];
    const c = columns(items); if (!c) return paragraphs(items);
    const mid = (t) => t.y >= c.first && t.y <= c.last;
    return [...read(items.filter((t) => t.y < c.first)), '', ...read(items.filter((t) => mid(t) && t.x < c.g)), '', ...read(items.filter((t) => mid(t) && t.x >= c.g)), '', ...read(items.filter((t) => t.y > c.last))];
  }
  function paragraphs(items) {
    const rows = rowsOf(items).map((r) => ({ y: r.y, h: Math.max(...r.items.map((t) => t.h)), s: say(r.items), x: r.items[0].x, r: Math.max(...r.items.map((t) => t.x + t.w)), bold: r.items.every((t) => t.bold || !t.s.trim()) })).filter((r) => r.s);
    const right = Math.max(...rows.map((r) => r.r)), left = Math.min(...rows.map((r) => r.x)), pitch = median(rows.slice(1).map((r, i) => r.y - rows[i].y).filter((d) => d > 0)), out = []; let prev;
    for (const r of rows) {
      const cw = (r.r - r.x) / r.s.length, head = r.s.length < 80 && (r.h >= body * big || (boldMeans && r.bold)), gap = prev ? r.y - prev.y : 0;
      const wouldFit = prev && prev.r + cw * (1 + r.s.split(' ')[0].length) < right - cw, wide = (right - left) / cw > 45;
      const wraps = prev && gap < Math.max(pitch, r.h) * 1.6 && prev.head === head && Math.abs(prev.h - r.h) < body * 0.25 && !wouldFit && !BULLET.test(r.s) && !NUMBERED.test(r.s) && !headingKind(r.s) && !headingKind(prev.s)
        && (/^[a-z(]/.test(r.s) || (wide && !/[.!?:]$/.test(prev.s))); // a full stop at the line's end reads as the end of a step
      if (wraps) out[out.length - 1] += (/[a-z]-$/.test(prev.s) ? '' : ' ') + r.s;
      else { if (prev && gap > Math.max(pitch, r.h) * 1.6) out.push(''); out.push(head ? `# ${r.s}` : r.s); }
      prev = { ...r, head, first: wraps ? prev.first : r.s };
    }
    return out;
  }
  // Running headers and footers repeat in the same place on many pages.
  const seen = {}, key = (t) => `${Math.round(t.y / 6)}|${t.s.replace(/\d+/g, '#').trim()}`, edge = (p) => { const ys = p.map((t) => t.y); const lo = Math.min(...ys), hi = Math.max(...ys); return (t) => t.y < lo + body * 1.5 || t.y > hi - body * 1.5; };
  pages.forEach((p) => { const e = edge(p); new Set(p.filter(e).map(key)).forEach((k) => { seen[k] = (seen[k] || 0) + 1; }); });
  return pages.map((p) => { const e = edge(p); const alone = (t) => !p.some((o) => o !== t && o.s.trim() && Math.abs(o.y - t.y) < t.h * 0.5 && Math.abs(o.x - t.x) < t.h * 20); // "3" beside "tablespoons" is an amount, not a page number
    const listed = (t) => p.some((o) => Math.abs(o.y - t.y) < 3 && (NUMBERED.test(o.s) || BULLET.test(o.s)));
    return read(p.filter((t) => t.s.trim() && !(e(t) && ((alone(t) && /^(?:page\s*)?[-–]?\s*\d{1,4}\s*[-–]?(?:\s*(?:of|\/)\s*\d+)?$/i.test(t.s.trim())) || (pages.length > 2 && !headingKind(t.s) && !QTY.test(t.s) && !listed(t) && seen[key(t)] >= Math.max(3, pages.length * 0.5)))))).filter((l) => !/(?:\.\s?){4,}\s*\d+$/.test(l)).join('\n'); }).join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

/* ---------- pictures ---------- */
let reader;
async function ocr(canvas) {
  const at = (f) => new URL(`../vendor/ocr/${f}`, import.meta.url).href;
  reader ||= import('../vendor/ocr/tesseract.esm.min.js').then(async ({ default: T }) => {
    const w = await T.createWorker('eng', 1, { workerPath: at('worker.min.js'), corePath: at('tesseract-core-simd-lstm.wasm.js'), langPath: at('').replace(/\/$/, ''), workerBlobURL: false });
    await w.setParameters({ tessedit_pageseg_mode: '3' }); return w;
  });
  try { const { data } = await (await reader).recognize(canvas, {}, { blocks: true });
    return (data.blocks || []).flatMap((b) => b.paragraphs.flatMap((p) => p.lines)).filter((l) => l.confidence > 30 && /[\p{L}\d]/u.test(l.text)).flatMap((l) => {
      // Word by word, because recognition often runs two side-by-side columns together.
      const h = l.rowAttributes?.rowHeight || l.bbox.y1 - l.bbox.y0, y = l.baseline ? (l.baseline.y0 + l.baseline.y1) / 2 : l.bbox.y1;
      return l.words.map((w, i) => ({ x: w.bbox.x0, y, w: w.bbox.x1 - w.bbox.x0, h, s: i === 0 && /^[«»©®¢*+~e]$/.test(w.text) ? '•' : /^[1I|]bs?$/.test(w.text) ? w.text.replace(/^./, 'l') : w.text }));
    });
  } catch (e) { reader = null; throw e; }
}
async function done() { const r = reader; reader = null; try { await (await r)?.terminate(); } catch { /* already gone */ } }
export async function photoText(files, progress = () => {}) {
  const pages = [];
  try { for (const [i, f] of files.entries()) {
    progress(files.length > 1 ? `Reading photo ${i + 1} of ${files.length}…` : 'Reading the photo…');
    let bmp; try { bmp = await createImageBitmap(f); } catch { throw new Error(`This browser cannot open "${f.name}". Try a JPG, PNG or a screenshot of it.`); }
    const k = Math.min(2, 2600 / Math.max(bmp.width, bmp.height)), c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
    const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(bmp, 0, 0, c.width, c.height); pages.push(await ocr(c));
  } } finally { await done(); }
  return pagesToText(pages, { big: 1.45 });
}

/* ---------- PDF ---------- */
export async function pdfPages(doc, progress = () => {}, scan) {
  const pages = [];
  for (let n = 1; n <= doc.numPages; n++) {
    progress(`Reading page ${n} of ${doc.numPages}…`);
    const page = await doc.getPage(n), view = page.getViewport({ scale: 1 }), { items } = await page.getTextContent();
    const bold = {};
    if (items.length) { try { await page.getOperatorList(); for (const f of new Set(items.map((i) => i.fontName))) { const o = page.commonObjs.get(f); bold[f] = !!(o?.bold || o?.black || /bold|black|heavy/i.test(o?.name || '')); } } catch { /* sizes still help */ } }
    let list = items.filter((i) => i.str?.trim()).map((i) => { const [a, b, , , e, f] = i.transform, h = i.height || Math.hypot(a, b), [x, y] = view.convertToViewportPoint(e, f); return { x, y, w: i.width, h, s: i.str.replace(/[\uf0b7\uf0a7\uf0d8\uf076\uf0fc]/g, '•'), bold: bold[i.fontName] }; });
    if (list.reduce((a, t) => a + t.s.length, 0) < 25 && scan) { const k = Math.min(4, 2400 / Math.max(view.width, view.height)), got = await scan(page, k); if (got.length) list = got.map((t) => ({ ...t, x: t.x / k, y: t.y / k, w: t.w / k, h: t.h / k })); }
    pages.push(list); page.cleanup();
  }
  return pages;
}
export async function pdfText(buffer, progress) {
  const pdf = await import('../vendor/pdf/pdf.min.js'); let scanned = 0;
  pdf.GlobalWorkerOptions.workerSrc = new URL('../vendor/pdf/pdf.worker.min.js', import.meta.url).href;
  const task = pdf.getDocument({ data: buffer, isEvalSupported: false }); let doc;
  try { doc = await task.promise; } catch (e) { throw new Error(e?.name === 'PasswordException' ? 'That PDF has a password. Save a copy without one and try again.' : 'That PDF could not be opened. It may be damaged.'); }
  try {
    const pages = await pdfPages(doc, progress, async (page, scale) => {
      const view = page.getViewport({ scale }), c = document.createElement('canvas'); c.width = view.width; c.height = view.height;
      await page.render({ canvas: c, canvasContext: c.getContext('2d'), viewport: view }).promise; scanned++; return ocr(c);
    });
    return { text: pagesToText(pages, { big: scanned > pages.length / 2 ? 1.45 : 1.2 }), scanned };
  } finally { if (scanned) await done(); await task.destroy(); }
}
