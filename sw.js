// Keeps the app on the phone. release.py writes a new shell name when a file changes.
const SHELL = 'gbg-shell-108d626088', VENDOR = 'gbg-vendor-1';
const FILES = ['./', 'app.js', 'store.js', 'label.js', 'scan.js', 'manifest.webmanifest', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-mask-512.png'];

self.addEventListener('install', e => e.waitUntil(caches.open(SHELL).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' }))))));
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith('gbg-') && k !== SHELL && k !== VENDOR) await caches.delete(k);
  await self.clients.claim();
})()));
self.addEventListener('message', e => { if (e.data === 'go') self.skipWaiting(); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || !u.href.startsWith(self.registration.scope)) return;
  e.respondWith((async () => {
    const hit = e.request.mode === 'navigate' ? await caches.match('./', { cacheName: SHELL }) : await caches.match(e.request, { ignoreSearch: true });
    return hit || fetch(e.request);
  })());
});
