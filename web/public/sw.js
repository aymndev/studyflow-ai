// StudyFlow AI service worker: offline app shell + previously viewed course data.
const SHELL = 'sf-shell-v2';
const DATA = 'sf-data-v1';
const PAGES = 'sf-pages-v1';

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(SHELL).then((c) => c.addAll(['/', '/icon.svg', '/manifest.webmanifest'])).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => ![SHELL, DATA, PAGES].includes(k)).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

// Never cache AI streams, auth, or writes.
const NO_CACHE = /^\/api\/(ai\/(chat|solve)|auth\/(login|logout|register|forgot|reset)|admin)/;

self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin) return;

  // Page images of documents: cache-first (they never change), so viewed courses work offline.
  if (/^\/api\/documents\/\d+\/page\/\d+\.png/.test(url.pathname)) {
    e.respondWith(caches.open(PAGES).then(async (c) => {
      const hit = await c.match(req);
      if (hit) return hit;
      const res = await fetch(req);
      if (res.ok) c.put(req, res.clone());
      return res;
    }));
    return;
  }
  // Other API GETs: network-first, fall back to the last copy when offline.
  if (url.pathname.startsWith('/api/')) {
    if (NO_CACHE.test(url.pathname)) return;
    e.respondWith(fetch(req).then((res) => {
      if (res.ok) caches.open(DATA).then((c) => c.put(req, res.clone()));
      return res;
    }).catch(async () => (await caches.match(req)) || new Response(JSON.stringify({ error: 'You are offline and this content was not saved on this device yet.', offline: true }), { status: 503, headers: { 'Content-Type': 'application/json' } })));
    return;
  }
  // Hashed build assets never change: cache-first.
  if (url.pathname.startsWith('/assets/')) {
    e.respondWith(caches.open(SHELL).then(async (c) => {
      const hit = await c.match(req);
      if (hit) return hit;
      const res = await fetch(req);
      if (res.ok) c.put(req, res.clone());
      return res;
    }));
    return;
  }
  // Pages and other files: network-first so a new version shows at once; the cached shell is the offline fallback.
  e.respondWith(fetch(req).then((res) => {
    if (res.ok) caches.open(SHELL).then((c) => c.put(req.mode === 'navigate' ? '/' : req, res.clone()));
    return res;
  }).catch(async () => (await caches.match(req.mode === 'navigate' ? '/' : req)) || Response.error()));
});
