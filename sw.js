/* Alberta Atlas service worker: app shell offline + cache-first map tiles. */
const V = 'aa-shell-v1';
const SHELL = ['./', 'index.html', 'app.css', 'app.js', 'vendor/leaflet.js', 'vendor/leaflet.css', 'vendor/suncalc.js', 'manifest.webmanifest', 'icon.svg', 'icon-192.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(V).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('aa-shell') && k !== V).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
const TILE = /arcgisonline\.com\/.*\/tile\/|tile\.opentopomap\.org|tile\.openstreetmap\.org|geospatial\.alberta\.ca\/.*\/export\?/;
const FONT = /fonts\.(googleapis|gstatic)\.com/;
let puts = 0;
async function trim() { const c = await caches.open('aa-base'); const k = await c.keys(); for (let i = 0; i < k.length - 4000; i++) await c.delete(k[i]); }
self.addEventListener('fetch', e => {
  const u = e.request.url; if (e.request.method !== 'GET') return;
  if (TILE.test(u)) {
    e.respondWith((async () => {
      const hit = (await caches.match(u, {cacheName:'aa-tiles'})) || (await caches.match(u, {cacheName:'aa-base'}));
      if (hit) return hit;
      try { const r = await fetch(e.request); const c = await caches.open('aa-base'); c.put(u, r.clone()); if (++puts % 200 === 0) trim(); return r; }
      catch { return new Response('', {status:504}); }
    })());
  } else if (FONT.test(u) || new URL(u).origin === location.origin) {
    e.respondWith(caches.match(e.request).then(hit => {
      const net = fetch(e.request).then(r => { if (r.ok || r.type === 'opaque') caches.open(V).then(c => c.put(e.request, r.clone())); return r; }).catch(() => hit);
      return hit || net;
    }));
  }
});
