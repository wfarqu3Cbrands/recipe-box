// One front door for everything someone might hand the app.
import { parseText, parseHtml, looksComplete } from './parse.js';
import { docxText, xlsxSheets, csvRows, sheetRecipes, pdfText, photoText } from './files.js';
import { readWithClaude } from './ai.js';

export class NeedsClaude extends Error {}
const b64 = (blob) => new Promise((ok, no) => {
  const r = new FileReader(); r.onload = () => ok(r.result.split(',')[1]); r.onerror = () => no(new Error('Could not read that file.')); r.readAsDataURL(blob);
});

async function photo(file) {
  let bmp;
  try { bmp = await createImageBitmap(file); } catch { throw new Error(`This browser cannot open "${file.name}". Try a JPG, PNG or a screenshot of it.`); }
  const k = Math.min(1, 2200 / Math.max(bmp.width, bmp.height)), c = document.createElement('canvas');
  c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(bmp, 0, 0, c.width, c.height);
  const blob = await new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.88));
  return { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: await b64(blob) } };
}

const whole = (r) => looksComplete([r]);
export async function importAnything({ text = '', files = [], key = '', progress = () => {} }) {
  text = text.trim();
  const blocks = [], done = [], rough = [], pictures = [];
  // Read here first. Claude is only asked, if there is a key, when most of it did not come out as recipes.
  const take = (recipes, block) => {
    const useful = recipes.length > 1 ? recipes.filter((r) => r.ingredients.length || r.steps.length > 1) : recipes;
    if (useful.length && useful.filter(whole).length >= useful.length * 0.6) done.push(...useful);
    else { rough.push(...useful); blocks.push(block); }
  };
  const asText = (t) => ({ type: 'text', text: `<material>\n${t}\n</material>` });
  const words = (t) => take(parseText(t), asText(t));
  const workbook = (sheets) => sheets.forEach((s) => { const { recipes, text: t } = sheetRecipes(s); if (recipes) { if (recipes.length) take(recipes, asText(s.rows.map((r) => r.join('\t')).join('\n'))); } else words(t); });

  const link = /^https?:\/\/\S+$/i.exec(text)?.[0] || (text.length < 400 && !files.length && /https?:\/\/\S+/i.exec(text)?.[0]);
  if (link) {
    const google = /^https:\/\/docs\.google\.com\/(document|spreadsheets)\/(?:u\/\d+\/)?d\/([\w-]+)/.exec(link), isDoc = google?.[1] === 'document';
    let urls = [link];
    if (google) {
      progress('Opening the Google file…');
      const base = `https://docs.google.com/${google[1]}/d/${google[2]}`;
      urls = isDoc ? [`${base}/export?format=txt`, `${base}/mobilebasic`] : [`${base}/export?format=csv`];
      let data;
      try { const res = await fetch(`${base}/export?format=${isDoc ? 'docx' : 'xlsx'}`, { signal: AbortSignal.timeout(20000), credentials: 'omit' }); if (res.ok) data = await res.arrayBuffer(); } catch { /* not shared, or Google said no */ }
      if (data) { try { if (isDoc) words(await docxText(data)); else workbook(await xlsxSheets(data)); } catch { /* a sign-in page, not a file */ } }
      const found = done.length ? done : !key ? rough : [];
      if (found.length) return found.map((r) => ({ ...r, source: r.source || link }));
    }
    const how = `Could not open that Google ${isDoc ? 'Doc' : 'Sheet'} from its link. In Google, use File > Download > ${isDoc ? 'Microsoft Word' : 'Microsoft Excel'}, then add that file here.`;
    if (!key) { if (google) throw new Error(how); throw new NeedsClaude('Web pages cannot be opened from here without a Claude key. Copy the recipe text and paste it instead, or save the page as a PDF and add that.'); }
    const rs = await readWithClaude(key, [], { urls, source: link });
    if (!rs.length) throw new Error(google ? how : 'No recipe found at that link. Some sites block readers: try copying the recipe text, or a screenshot.');
    return rs;
  }
  if (text) words(text);

  for (const f of files) {
    const name = f.name.toLowerCase(), picture = f.type.startsWith('image/') || /\.(heic|heif|jpe?g|png|webp)$/.test(name);
    if (f.size > 150e6 && !picture) throw new Error(`"${f.name}" is too large (150 MB is the limit).`);
    progress(`Opening ${f.name || 'the file'}…`);
    if (picture) pictures.push(f);
    else if (f.type === 'application/pdf' || name.endsWith('.pdf')) {
      const { text: t } = await pdfText(await f.arrayBuffer(), progress);
      take(parseText(t), key && f.size < 20e6 ? { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: await b64(f) } } : asText(t));
    } else if (/\.doc[xm]$/.test(name)) words(await docxText(await f.arrayBuffer()));
    else if (/\.xls[xm]$/.test(name)) workbook(await xlsxSheets(await f.arrayBuffer()));
    else if (/\.(csv|tsv)$/.test(name)) workbook([{ name: f.name.replace(/\.\w+$/, ''), rows: csvRows(await f.text()) }]);
    else if (/\.(doc|xls|rtf|odt|ods|pages|numbers)$/.test(name)) throw new Error(`"${f.name}" is in an older or different format. Open it, choose Save As or Export, pick ${/\.(xls|ods|numbers)$/.test(name) ? 'Excel (.xlsx)' : 'Word (.docx) or PDF'}, and add that copy.`);
    else if (/\.html?$/.test(name)) { const { recipes, text: t } = parseHtml(await f.text()); take(recipes, asText(t)); }
    else if (/\.(txt|md|json)$/.test(name) || f.type.startsWith('text/')) words(await f.text());
    else throw new Error(`"${f.name}" is not a type this app can read. PDF, Word, Excel, CSV, text, web page and photo files all work.`);
  }
  if (pictures.length) {
    if (key) for (const f of pictures) blocks.push(await photo(f));
    else words(await photoText(pictures, progress));
  }

  if (blocks.length && key) { progress('Asking Claude to read the rest…'); done.push(...await readWithClaude(key, blocks)); } else done.push(...rough);
  const usable = done.filter((r) => r.ingredients.length || r.steps.length);
  if (!usable.length) throw new Error(pictures.length ? 'Could not find a recipe in that picture. Handwriting and blurry photos are hard to read here. Try a flat, bright, close-up photo, or use Claude below.' : 'No recipes found in that. If it is a document, check that it has ingredients and steps in it.');
  return usable;
}
