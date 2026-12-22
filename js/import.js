// One front door for everything someone might hand the app.
import { parseText, parseHtml, docxText, looksComplete } from './parse.js';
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

export async function importAnything({ text = '', files = [], key = '' }) {
  text = text.trim();
  const blocks = [], done = [], rough = [];
  const take = (recipes, raw) => {
    if (looksComplete(recipes)) done.push(...recipes);
    else { rough.push(...recipes); blocks.push({ type: 'text', text: `<material>\n${raw}\n</material>` }); }
  };

  const link = /^https?:\/\/\S+$/i.exec(text)?.[0] || (text.length < 400 && !files.length && /https?:\/\/\S+/i.exec(text)?.[0]);
  if (link) {
    const doc = /^https:\/\/docs\.google\.com\/document\/(?:u\/\d+\/)?d\/([\w-]+)/.exec(link);
    let urls = [link];
    if (doc) {
      const base = `https://docs.google.com/document/d/${doc[1]}`;
      urls = [`${base}/export?format=txt`, `${base}/mobilebasic`];
      const word = `${base}/export?format=docx`; // keeps headings, which helps tell recipes apart
      try { // free and instant when Google allows it
        const res = await fetch(word, { signal: AbortSignal.timeout(8000), credentials: 'omit' });
        const rs = res.ok ? parseText(await docxText(await res.arrayBuffer())) : [];
        if (looksComplete(rs)) done.push(...rs.map((r) => ({ ...r, source: r.source || link })));
      } catch { /* fall through to Claude */ }
    }
    if (!done.length) {
      if (!key) throw new NeedsClaude('Opening links needs a Claude key.');
      const rs = await readWithClaude(key, [], { urls, source: link });
      if (!rs.length) throw new Error(doc
        ? 'Could not open that Google Doc. In Google Docs, set Share to "Anyone with the link", or use File > Download > Word and choose that file here.'
        : 'No recipe found at that link. Some sites block readers: try copying the recipe text, or a screenshot.');
      done.push(...rs);
    }
  } else if (text) take(parseText(text), text);

  for (const f of files) {
    const name = f.name.toLowerCase();
    if (f.size > 20e6 && !f.type.startsWith('image/')) throw new Error(`"${f.name}" is too large (20 MB is the limit).`);
    if (f.type.startsWith('image/') || /\.(heic|heif|jpe?g|png|webp)$/.test(name)) {
      if (!key) throw new NeedsClaude('Reading photos needs a Claude key.');
      blocks.push(await photo(f));
    } else if (f.type === 'application/pdf' || name.endsWith('.pdf')) {
      if (!key) throw new NeedsClaude('Reading PDFs needs a Claude key.');
      blocks.push({ type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: await b64(f) } });
    } else if (name.endsWith('.docx')) { const t = await docxText(await f.arrayBuffer()); take(parseText(t), t); }
    else if (/\.html?$/.test(name)) { const { recipes, text: t } = parseHtml(await f.text()); take(recipes, t); }
    else if (/\.(txt|md|json)$/.test(name) || f.type.startsWith('text/')) { const t = await f.text(); take(parseText(t), t); }
    else throw new Error(`"${f.name}" is not a type this app can read. Photos, PDF, Word (.docx), web page and text files all work.`);
  }

  if (blocks.length) done.push(...(key ? await readWithClaude(key, blocks) : rough));
  if (!done.length) throw new Error('No recipe found in that. Try a clearer photo, or paste the text.');
  return done;
}
