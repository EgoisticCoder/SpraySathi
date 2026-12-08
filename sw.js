/* Spray Sathi app shell + cached voice clips. */
const VERSION = 'spray-sathi-v19';
const SHELL = [
  './',
  './index.html',
  './about.html',
  './styles.css',
  './manifest.webmanifest',
  './brand/spray-sathi-wordmark.png',
  './brand/spray-sathi-mark.png',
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
  './js/scanner.js',
  './js/vendor/jsQR.js',
  './js/avatar.js',
  './brand/avatar/avatar-idle-male.webp?v=2','./brand/avatar/avatar-listening-male.webp?v=2','./brand/avatar/avatar-thinking-male.webp?v=2','./brand/avatar/avatar-speaking-male.webp?v=2','./brand/avatar/avatar-danger-male.webp?v=2',
  './brand/avatar/avatar-idle-female.webp?v=2','./brand/avatar/avatar-listening-female.webp?v=2','./brand/avatar/avatar-thinking-female.webp?v=2','./brand/avatar/avatar-speaking-female.webp?v=2','./brand/avatar/avatar-danger-female.webp?v=2',
  './js/diary.js','./js/sos.js','./js/share-card.js','./js/shelf.js','./js/xray.js',
  './js/resistance.js','./js/weather-advisory.js',
  './demo-labels.html','./demo-labels/valid.png','./demo-labels/expired.png','./demo-labels/banned.png',
  './data/verified-pesticides.json',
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
      Promise.all(keys.filter((key) => key !== VERSION && key !== 'spray-sathi-tts-v1').map((key) => caches.delete(key)))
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

  // Serve the cached shell immediately while refreshing it in the background.
  // Cache-first kept old JS/CSS forever on installed PWAs after deployments.
  const refresh = caches.open(VERSION).then((cache) => fetch(request).then((response) => {
      if (response.ok) cache.put(request, response.clone());
      return response;
    }));
  event.waitUntil(refresh.then(() => undefined).catch(() => undefined));
  event.respondWith((async () => {
    const cache = await caches.open(VERSION);
    const hit = await cache.match(request);
    if (hit) {
      return hit;
    }
    try { return await refresh; } catch { return Response.error(); }
  })());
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
