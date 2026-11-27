/* Spray Sathi offline shell + cached voice clips. */
const VERSION = 'spray-sathi-v7';
const SHELL = [
  './',
  './index.html',
  './about.html',
  './styles.css',
  './manifest.webmanifest',
  './icon.svg',
  './brand/spray-sathi-wordmark.png',
  './brand/spray-sathi-mark.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/spray-sathi-192.png',
  './icons/spray-sathi-512.png',
  './icons/spray-sathi-maskable-512.png',
  './js/app.js',
  './js/welcome.js',
  './js/about.js',
  './js/i18n.js',
  './js/nlu.js',
  './js/speech.js',
  './js/notifications.js',
  './data/pesticides.json',
  './data/product-identification.json',
  './data/product-identification.csv'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(VERSION).then(async (cache) => {
      await Promise.allSettled(SHELL.map((url) => cache.add(url)));
    })
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((key) => key !== VERSION).map((key) => caches.delete(key)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/stt') || url.pathname.startsWith('/api/vision') || url.pathname.startsWith('/api/health')) return;

  // Voice clips are immutable and content-addressed. Reuse them forever.
  if (url.pathname === '/api/tts') {
    event.respondWith(
      caches.open(VERSION).then(async (cache) => {
        const hit = await cache.match(request);
        if (hit) return hit;
        const response = await fetch(request);
        if (response.ok) cache.put(request, response.clone());
        return response;
      }).catch(() => fetch(request))
    );
    return;
  }

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          const copy = response.clone();
          caches.open(VERSION).then((cache) => cache.put('./index.html', copy));
          return response;
        })
        .catch(async () => (await caches.match('./index.html')) || (await caches.match('./')))
    );
    return;
  }

  event.respondWith(
    caches.match(request).then((hit) => {
      const network = fetch(request)
        .then((response) => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(VERSION).then((cache) => cache.put(request, copy));
          }
          return response;
        })
        .catch(() => hit);
      return hit || network;
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      const existing = clients.find((client) => 'focus' in client);
      if (existing) return existing.focus();
      return self.clients.openWindow('./');
    })
  );
});
