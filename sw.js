// Lets the app open with no signal: newest version when online, saved copy when not.
const CACHE = 'recipe-box-2';
const FILES = ['./', 'app.css', 'manifest.webmanifest', 'js/theme.js', 'js/app.js', 'js/classify.js', 'js/parse.js', 'js/sync.js', 'js/import.js', 'js/ai.js', 'vendor/qrcode.js', 'icons/icon-192.png', 'img/maple.jpg', 'img/walnut.jpg', 'img/ebony.jpg', 'fonts/zilla-slab-latin-600-normal.woff2', 'fonts/zilla-slab-latin-700-normal.woff2'];
self.addEventListener('install', (e) => { self.skipWaiting(); e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'no-cache' }))))); });
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('recipe-box-') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || !u.href.startsWith(self.registration.scope)) return;
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).then((r) => {
    if (r.ok && !u.search) { const copy = r.clone(); e.waitUntil(caches.open(CACHE).then((c) => c.put(e.request, copy))); }
    return r;
  }).catch(async () => (await caches.match(e.request, { ignoreSearch: true })) || (e.request.mode === 'navigate' && caches.match('./')) || Response.error()));
});
