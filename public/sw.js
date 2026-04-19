const CACHE_NAME = 'bridal-studio-v2';

self.addEventListener('install', (event) => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((names) =>
      Promise.all(names.filter((n) => n !== CACHE_NAME).map((n) => caches.delete(n)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  // Network-first strategy for API calls. /storage/ also bypasses the SW —
  // uploads have their own auth + expire semantics, caching is wrong, and
  // wrapping them in a SW fetch also prevents test-time page.route
  // interception (see fix/catalog-silent-upload-error).
  if (
    event.request.url.includes('/rest/') ||
    event.request.url.includes('/auth/') ||
    event.request.url.includes('/functions/') ||
    event.request.url.includes('/storage/')
  ) {
    return;
  }

  // Cache-first for static assets
  if (event.request.destination === 'image' || event.request.destination === 'font') {
    event.respondWith(
      caches.match(event.request).then((cached) => {
        if (cached) return cached;
        return fetch(event.request).then((response) => {
          if (response.ok) {
            const clone = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
          }
          return response;
        });
      })
    );
    return;
  }

  // Network-first for pages
  event.respondWith(
    fetch(event.request).catch(() => caches.match(event.request))
  );
});
