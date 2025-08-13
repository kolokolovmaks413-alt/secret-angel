self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const cache = await caches.open('sa-cache-v1');
    await cache.addAll(['./','index.html','app.js','manifest.json','icons/icon-192.png','icons/icon-512.png']);
  })());
  self.skipWaiting();
});
self.addEventListener('activate', (e)=>self.clients.claim());
self.addEventListener('fetch', (e) => {
  e.respondWith((async () => {
    const cache = await caches.open('sa-cache-v1');
    const cached = await cache.match(e.request);
    if (cached) return cached;
    try {
      const res = await fetch(e.request);
      if (e.request.method === 'GET' && res.ok) cache.put(e.request, res.clone());
      return res;
    } catch {
      return cached || Response.error();
    }
  })());
});
