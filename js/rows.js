// One box per ingredient and one per step, instead of a big block of text.
import { h } from './dom.js';

const NUM = '(?:\\d+(?:[.,/]\\d+)?(?:\\s+\\d+/\\d+)?\\s?[¼½¾⅓⅔⅛⅜⅝⅞]?|[¼½¾⅓⅔⅛⅜⅝⅞])';
const UNIT = '(?:cups?|c\\.|tablespoons?|tbsps?\\.?|teaspoons?|tsps?\\.?|(?:fl\\.? ?)?(?:ounces?|oz\\.?)|pounds?|lbs?\\.?|grams?|g|kg|ml|liters?|l|quarts?|qts?|pints?|cloves?|cans?|jars?|packages?|pkgs?\\.?|packets?|boxe?s?|bags?|sticks?|slices?|pinch(?:es)?|dash(?:es)?|handfuls?|bunch(?:es)?|heads?|stalks?|sprigs?)';
const SPLIT = new RegExp(`^((?:about\\s+)?(?:${NUM}(?:\\s*(?:-|–|to)\\s*${NUM})?|an?(?=\\s+${UNIT}\\s))(?:\\s*\\([^)]*\\))?(?:\\s*${UNIT}(?=\\s))?)\\s+(\\S.*)$`, 'i');
/** "2 cups flour" -> ["2 cups", "flour"]. Joining the two gives the same line back. */
export function splitAmount(line) { const m = SPLIT.exec(line); return m ? [m[1], m[2]] : ['', line]; }
export const isSub = (s) => s.endsWith(':') && s.length < 60;
const tidy = (s) => s.replace(/\s+/g, ' ').trim();
const clean = (s) => s.replace(/^\s*(?:[-*•▢◦‣□☐]|\[[ x]?\])\s*/i, '').trim();

/** kind: 'ingredient' or 'step'. Returns { el, value(), set(list) }. */
export function rowEditor({ kind, list, onchange }) {
  const step = kind === 'step', word = step ? 'Step' : 'Ingredient', ul = h('ul', { className: `rows ${kind}s` }), rows = () => [...ul.children];
  const grow = (t) => { if (t.tagName === 'TEXTAREA' && t.isConnected) { t.style.height = 'auto'; t.style.height = `${t.scrollHeight + 3}px`; } };
  const last = (li) => li.querySelector('.text'), focus = (li, end) => { const t = last(li); t.focus(); if (end) t.setSelectionRange(t.value.length, t.value.length); };
  function number() {
    let n = 0;
    rows().forEach((li) => { const sub = li.classList.contains('sub'), no = sub ? 0 : ++n, name = sub ? 'Heading' : `${word} ${no}`;
      if (step) li.querySelector('.no').textContent = no || '';
      if (!step && !sub) { const [q, x] = [['2 cups', 'flour'], ['1 tsp', 'vanilla'], ['3', 'eggs']][no - 1] || ['Amount', 'Ingredient']; li.querySelector('.amount').placeholder = q; li.querySelector('.text').placeholder = x; }
      li.querySelector('.text').setAttribute('aria-label', name); li.querySelector('.amount')?.setAttribute('aria-label', `Amount for ingredient ${no}`);
      li.querySelector('.grip').setAttribute('aria-label', `Move ${name.toLowerCase()}. Use the up and down arrow keys.`); li.querySelector('.rowx').setAttribute('aria-label', `Remove ${name.toLowerCase()}`); });
  }
  const changed = () => { number(); onchange(); };
  function removeRow(li) {
    const next = li.nextElementSibling || li.previousElementSibling; li.remove();
    if (!ul.children.length) ul.append(row('')); changed(); focus(next?.isConnected ? next : ul.firstElementChild, true);
  }
  function row(text, sub = isSub(text)) {
    const li = h('li', { className: sub ? 'sub' : '' }), [amt, rest] = step || sub ? ['', sub ? text.replace(/:$/, '') : text] : splitAmount(text);
    const next = () => { const n = li.nextElementSibling; if (n && !read(n)) return (n.querySelector('.amount') || last(n)).focus(); const made = row('', false); li.after(made); changed(); (made.querySelector('.amount') || last(made)).focus(); };
    const keys = (e) => {
      if (e.isComposing) return;
      if (e.key === 'Enter') { e.preventDefault(); if (e.target === amount) text1.focus(); else if (read(li)) next(); }
      else if (e.key === 'Backspace' && !read(li) && ul.children.length > 1) { e.preventDefault(); const p = li.previousElementSibling || li.nextElementSibling; li.remove(); changed(); focus(p, true); }
    };
    // A pasted list becomes one row per line.
    const paste = (e) => {
      const got = e.clipboardData.getData('text').split(/\r?\n/).map(clean).filter(Boolean); if (got.length < 2) return;
      e.preventDefault(); const lines = step ? got.map((x) => x.replace(/^(?:step\s*\d+\s*[:.)-]?|\d{1,3}\s*[.)](?!\d))\s*/i, '')) : got, made = lines.filter(Boolean).map((x) => row(x));
      li.after(...made); if (!read(li)) li.remove(); made.forEach((m) => grow(last(m))); changed(); focus(made.at(-1), true);
    };
    const input = (e) => { grow(e.target); onchange(); };
    const amount = !step && !sub && h('input', { className: 'amount', value: amt, placeholder: '2 cups', autocomplete: 'off', autocapitalize: 'off', enterKeyHint: 'next', oninput: input, onkeydown: keys, onpaste: paste });
    const text1 = h(step && !sub ? 'textarea' : 'input', { className: 'text', value: rest, ...(step && !sub && { rows: 1 }), placeholder: sub ? 'For the filling' : step ? 'What to do' : 'flour', autocomplete: 'off', autocapitalize: step || sub ? 'sentences' : 'off', enterKeyHint: 'next', oninput: input, onkeydown: keys, onpaste: paste });
    const grip = h('button', { className: 'grip', type: 'button', onkeydown: (e) => {
      const up = e.key === 'ArrowUp', to = up ? li.previousElementSibling : e.key === 'ArrowDown' && li.nextElementSibling; if (!to) return;
      e.preventDefault(); up ? to.before(li) : to.after(li); changed(); grip.focus();
    }, onpointerdown: (e) => {
      if (e.button) return; e.preventDefault(); grip.setPointerCapture(e.pointerId); li.classList.add('moving');
      const move = (ev) => { const over = rows().find((x) => { const b = x.getBoundingClientRect(); return x !== li && ev.clientY > b.top && ev.clientY < b.bottom; }); if (!over) return;
        const b = over.getBoundingClientRect(), down = li.compareDocumentPosition(over) & Node.DOCUMENT_POSITION_FOLLOWING;
        if (down && ev.clientY > b.top + b.height / 2) over.after(li); else if (!down && ev.clientY < b.top + b.height / 2) over.before(li); else return; number(); };
      const stop = () => { li.classList.remove('moving'); grip.removeEventListener('pointermove', move); grip.removeEventListener('lostpointercapture', stop); changed(); };
      grip.addEventListener('pointermove', move); grip.addEventListener('lostpointercapture', stop);
    } }, '⠿');
    li.append(...[grip, step && h('span', { className: 'no', ariaHidden: 'true' }), amount, text1, h('button', { className: 'rowx', type: 'button', onclick: () => removeRow(li) }, '✕')].filter(Boolean));
    return li;
  }
  const read = (li) => { const t = tidy(last(li).value); if (li.classList.contains('sub')) return t && `${t.replace(/:+$/, '')}:`; return tidy(`${li.querySelector('.amount')?.value || ''} ${t}`); };
  const add = (sub) => { const end = rows().at(-1), li = !sub && end && !read(end) && !end.classList.contains('sub') ? end : row('', sub); if (li !== end) { if (sub && end && !read(end)) end.before(li); else ul.append(li); changed(); } (li.querySelector('.amount') || last(li)).focus(); };
  const set = (l) => { ul.replaceChildren(...(l.length ? l.map((x) => row(x)) : (step ? [''] : ['', '', '']).map((x) => row(x)))); number(); };
  set(list);
  const el = h('div', {}, ul, h('div', { className: 'row' }, h('button', { className: 'btn', type: 'button', onclick: () => add(false) }, `Add ${word.toLowerCase()}`), h('button', { className: 'link', type: 'button', onclick: () => add(true) }, 'Add a heading')));
  return { el, value: () => rows().map(read).filter(Boolean), set, fit: () => rows().forEach((li) => grow(last(li))) };
}
