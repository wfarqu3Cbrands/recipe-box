// Kitchen timers in a slim strip at the bottom. They survive moving between pages and reloading.
import { h, $ } from './dom.js';
let list = [], audio, lock, ticking;
try { list = JSON.parse(localStorage.getItem('rb.timers')) || []; } catch { /* none saved */ }
const save = () => { try { localStorage.setItem('rb.timers', JSON.stringify(list)); } catch { /* lasts until the app closes */ } };
const clock = (s) => (s >= 3600 ? `${Math.floor(s / 3600)}:${String(Math.floor(s / 60) % 60).padStart(2, '0')}` : Math.floor(s / 60)) + `:${String(s % 60).padStart(2, '0')}`;

function beep() {
  try {
    [0, 0.25, 0.5].forEach((d) => {
      const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime + d;
      o.frequency.value = 880; g.gain.setValueAtTime(0.35, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
      o.connect(g).connect(audio.destination); o.start(t); o.stop(t + 0.22);
    });
  } catch { /* sound not available */ }
  navigator.vibrate?.([200, 100, 200]);
}
// A sleeping phone cannot ring, so keep the screen on while something is running.
async function awake() {
  if (list.length && !lock && !document.hidden) {
    try { lock = await navigator.wakeLock.request('screen'); lock.addEventListener('release', () => { lock = null; }); } catch { lock = null; }
    if (!list.length) lock?.release();
  } else if (!list.length) lock?.release();
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) { awake(); tick(); } });

function draw() {
  $('#timers').replaceChildren(...list.map((t) => h('div', { className: 'timer', 'data-id': t.id }, h('a', { href: `#/r/${t.recipe}`, title: t.title }, t.label), h('b', { role: 'timer' }),
    h('button', { type: 'button', 'aria-label': `Add one minute to ${t.label}`, onclick: () => { t.end = Math.max(t.end, Date.now()) + 60000; t.rang = 0; save(); tick(); } }, '+1'),
    h('button', { type: 'button', 'aria-label': `Stop timer, ${t.label}`, onclick: () => { list = list.filter((x) => x !== t); save(); draw(); } }, '✕'))));
  clearInterval(ticking); if (list.length) ticking = setInterval(tick, 500);
  tick(); awake();
}
function tick() {
  for (const t of list) {
    const left = Math.max(0, Math.ceil((t.end - Date.now()) / 1000)), el = $(`.timer[data-id="${t.id}"]`); if (!el) continue;
    el.classList.toggle('done', !left); el.querySelector('b').textContent = left ? clock(left) : 'Done';
    if (left || (t.rang || 0) >= 20) continue;
    if (!t.rang) $('#ring').textContent = `Timer done: ${t.title}, ${t.label}`;
    if (Date.now() - (t.last || 0) > 1900) { t.last = Date.now(); t.rang = (t.rang || 0) + 1; beep(); }
  }
}
export function startTimer({ seconds, label, recipe, title }) {
  // Phones only allow sound that begins with a tap, and this is one.
  try { audio ||= new AudioContext(); audio.resume(); } catch { /* no sound */ }
  list.push({ id: Math.random().toString(36).slice(2), label, recipe, title, end: Date.now() + seconds * 1000 });
  save(); draw();
}
draw();
