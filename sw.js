// PracticePro service worker: app files come from the network when online (so updates show up right away)
// and from the cache when offline. Media in R2 and YouTube are not touched.
importScripts('version.js');
const CACHE = 'pp-' + (self.PP_VERSION || 'dev');
const SHELL = ['./', 'index.html', 'version.js', 'app.css', 'themes.css', 'theme.js', 'format.js', 'app.js', 'cloud.js', 'config.js', 'vendor/fflate.js', 'vendor/pdfjs/pdf.min.js', 'vendor/pdfjs/pdf.worker.min.js', 'manifest.webmanifest', 'icons/icon.svg', 'icons/icon-192.png'];
const FONTS = /^https:\/\/fonts\.(googleapis|gstatic)\.com\//;

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL.map(u => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (FONTS.test(req.url)) {
    e.respondWith(caches.open(CACHE).then(async c => (await c.match(req)) || fetch(req).then(r => { if (r.ok || r.type === 'opaque') c.put(req, r.clone()); return r; })));
    return;
  }
  if (url.origin !== location.origin) return;
  e.respondWith((async () => {
    const c = await caches.open(CACHE);
    try {
      const r = await fetch(req, { cache: 'no-cache' });
      if (r.ok) c.put(req.mode === 'navigate' ? './' : req, r.clone());
      return r;
    } catch (err) {
      return (await c.match(req.mode === 'navigate' ? './' : req, { ignoreSearch: true })) || Response.error();
    }
  })());
});
