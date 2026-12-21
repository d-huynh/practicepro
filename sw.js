// PracticePro service worker: app files come from the network when online (so updates show up right away)
// and from the cache when offline or when the network is too slow. Media in R2 and YouTube are not touched.
importScripts('version.js');
const CACHE = 'pp-' + (self.PP_VERSION || 'dev');
// Everything the front page needs. Install fails (and the old version stays) if one of these can't be fetched.
const SHELL = ['./', 'version.js', 'app.css', 'themes.css', 'theme.js', 'i18n.js', 'format.js', 'app.js', 'cloud.js', 'config.js',
  'vendor/fflate.js', 'vendor/pdfjs/pdf.min.js', 'vendor/pdfjs/pdf.worker.min.js', 'manifest.webmanifest',
  'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/maskable-512.png', 'icons/apple-touch-icon.png'];
// Nice to have offline; a failure here doesn't block install.
const EXTRA = ['admin.html', 'admin.js'];
const FONTS = /^https:\/\/fonts\.(googleapis|gstatic)\.com\//;
// Past this, a cached copy is served instead of waiting on a weak connection (page, then its files).
const SLOW_PAGE_MS = 3000, SLOW_FILE_MS = 2000;

self.addEventListener('install', e => {
  e.waitUntil((async () => {
    const c = await caches.open(CACHE);
    await c.addAll(SHELL.map(u => new Request(u, { cache: 'reload' })));
    await Promise.all(EXTRA.map(u => c.add(new Request(u, { cache: 'reload' })).catch(() => {})));
    // Carry over fonts (and other runtime-cached files) from the previous version so they stay available offline.
    for (const k of await caches.keys()) {
      if (k === CACHE || !k.startsWith('pp-')) continue;
      const old = await caches.open(k);
      for (const req of await old.keys()) if (FONTS.test(req.url) && !(await c.match(req))) {
        const r = await old.match(req); if (r) await c.put(req, r);
      }
    }
    await self.skipWaiting();
  })());
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('pp-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

// Pages are cached under their path without query/hash: './' for the app, 'admin.html' for publishing.
function pageKey(url) {
  const p = new URL(url).pathname;
  return /\/admin(\.html)?$/.test(p) ? 'admin.html' : './';
}

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (FONTS.test(req.url)) {
    e.respondWith(caches.open(CACHE).then(async c => (await c.match(req)) || fetch(req).then(r => { if (r.ok || r.type === 'opaque') c.put(req, r.clone()); return r; })));
    return;
  }
  if (url.origin !== location.origin) return;
  if (url.searchParams.has('fresh')) return; // the app's own update check: network only
  const nav = req.mode === 'navigate';
  const key = nav ? pageKey(req.url) : req;
  e.respondWith((async () => {
    const c = await caches.open(CACHE);
    const cached = () => c.match(key, { ignoreSearch: true }).then(r => r || (nav ? c.match('./') : null));
    const net = fetch(req, { cache: 'no-cache' }).then(r => {
      if (r.ok && !r.redirected) c.put(key, r.clone());
      return r;
    });
    e.waitUntil(net.catch(() => {}));
    let timer;
    const slow = new Promise(res => { timer = setTimeout(res, nav ? SLOW_PAGE_MS : SLOW_FILE_MS); }).then(cached);
    try {
      // Network wins when it answers in time; otherwise the cached copy (the fresh one still lands in the cache).
      const r = await Promise.race([net, slow.then(r => r || net)]);
      return r;
    } catch (err) {
      return (await cached()) || Response.error();
    } finally { clearTimeout(timer); }
  })());
});
