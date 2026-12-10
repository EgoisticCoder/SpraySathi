/* Spray Sathi app shell + cached voice clips + offline deterministic data. */
const VERSION = 'spray-sathi-v26';
const SHELL = [
  './',
  './index.html',
  './about.html',
  './demo-labels.html',
  './styles.css',
  './manifest.webmanifest',
  './brand/spray-sathi-wordmark.png',
  './brand/spray-sathi-mark.png',
  './brand/avatar/female-idle.webp',
  './brand/avatar/female-listening.webp',
  './brand/avatar/female-thinking.webp',
  './brand/avatar/female-speaking.webp',
  './brand/avatar/female-danger.webp',
  './brand/avatar/male-idle.webp',
  './brand/avatar/male-listening.webp',
  './brand/avatar/male-thinking.webp',
  './brand/avatar/male-speaking.webp',
  './brand/avatar/male-danger.webp',
  './icons/spray-sathi-192.png',
  './icons/spray-sathi-512.png',
  './icons/spray-sathi-maskable-512.png',
  './js/app.js',
  './js/pwa-install.js',
  './js/audio-unlock.js',
  './js/avatar.js',
  './js/welcome.js',
  './js/judge-showcase.js',
  './js/about.js',
  './js/demo-labels.js',
  './js/diary.js',
  './js/sos.js',
  './js/share-card.js',
  './js/shelf.js',
  './js/visuals.js',
  './js/xray.js',
  './js/i18n.js',
  './js/nlu.js',
  './js/voice.js',
  './js/speech.js',
  './js/scanner.js',
  './js/storage.js',
  './js/notifications.js',
  './js/vendor/jsQR.js',
  './js/vendor/qr-encode.js',
  './lib/matcher.js',
  './lib/intent-router.js',
  './lib/safety-guard.js',
  './lib/tank-mix.js',
  './lib/resistance.js',
  './lib/weather-advisory.js',
  './data/verified-pesticides.json',
  './data/safety-stats.json',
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
    const cacheTarget = url.pathname === '/demo-labels' || url.pathname === '/demo-labels.html'
      ? './demo-labels.html'
      : url.pathname === '/about' || url.pathname === '/about.html'
        ? './about.html'
        : './index.html';
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(VERSION).then((cache) => cache.put(cacheTarget, copy));
          }
          return response;
        })
        .catch(async () => (await caches.match(cacheTarget)) || (await caches.match('./index.html')) || (await caches.match('./')))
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
