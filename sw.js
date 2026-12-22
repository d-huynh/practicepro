// PracticePro service worker. The app always opens from ONE complete saved version: every app file comes from the
// same cache, never some from the network and some from the cache (mixing versions left the first screen empty).
// A new version downloads in the background; index.html decides when to switch to it (or it takes over once the app
// is closed). Media in R2 and YouTube are not touched.
importScripts('version.js');
const CACHE = 'pp-' + (self.PP_VERSION || 'dev');
// Hash per file, written by tools/stamp-version.sh together with the version.
const HASHES = self.PP_FILES || {};
// Everything the app needs. Install fails (and the old version stays) if one can't be fetched or doesn't match its hash.
const SHELL = ['./', 'version.js', ...Object.keys(HASHES).filter(f => f !== 'index.html')];
const FONTS = /^https:\/\/fonts\.(googleapis|gstatic)\.com\//;

async function hashOf(res) {
  const d = await crypto.subtle.digest('SHA-256', await res.arrayBuffer());
  return [...new Uint8Array(d)].map(b => b.toString(16).padStart(2, '0')).join('').slice(0, 16);
}
// Right after a push the server can still hand out some older files; those must not end up in this version.
async function matches(u, res) {
  if (u === 'version.js') return (await res.clone().text()).includes(`'${self.PP_VERSION}'`);
  return await hashOf(res.clone()) === HASHES[u === './' ? 'index.html' : u];
}
async function store(c, u, olds) {
  // Already stored by an earlier try (the browser can run the install twice).
  const own = await c.match(u); if (own && await matches(u, own)) return;
  // Unchanged since the previous version (PDF.js, icons …): copy it instead of downloading it again.
  for (const old of olds) { const r = await old.match(u); if (r && await matches(u, r)) return c.put(u, r); }
  for (const url of [u, u + '?v=' + encodeURIComponent(self.PP_VERSION)]) {
    const r = await fetch(url, { cache: 'reload' });
    if (r.ok && !r.redirected && await matches(u, r)) return c.put(u, r);
  }
  throw new Error('not the right version yet: ' + u);
}

self.addEventListener('install', e => {
  e.waitUntil((async () => {
    const c = await caches.open(CACHE);
    const olds = await Promise.all((await caches.keys()).filter(k => k.startsWith('pp-') && k !== CACHE).map(k => caches.open(k)));
    await Promise.all(SHELL.map(u => store(c, u, olds)));
    // Carry over fonts from the previous version so they stay available offline.
    for (const old of olds) for (const req of await old.keys()) if (FONTS.test(req.url) && !(await c.match(req))) {
      const r = await old.match(req); if (r) await c.put(req, r);
    }
  })());
});
// Sent by the page when switching now is safe.
self.addEventListener('message', e => { if (e.data === 'pp-switch') self.skipWaiting(); });
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('pp-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

// Pages are cached under their path without query/hash: './' for the app, 'admin.html' for publishing. null: not an app page.
const ROOT = new URL('./', location.href).pathname;
function pageKey(url) {
  const p = url.pathname;
  if (p === ROOT || p === ROOT + 'index.html') return './';
  return /\/admin(\.html)?$/.test(p) ? 'admin.html' : null;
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
  const nav = req.mode === 'navigate', key = nav ? pageKey(url) : req;
  if (!key) return;
  e.respondWith((async () => {
    const c = await caches.open(CACHE);
    const hit = await c.match(key, { ignoreSearch: true });
    if (hit) return hit;
    const r = await fetch(req);
    // Not part of the app itself but used by it: keep the example song once it was opened.
    if (r.ok && !r.redirected && /\/example\.zip$/.test(url.pathname)) e.waitUntil(c.put(req, r.clone()));
    return r;
  })());
});
