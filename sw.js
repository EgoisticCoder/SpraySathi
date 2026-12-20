/* Spray Sathi app shell + cached voice clips + offline deterministic data. */
const VERSION = 'spray-sathi-v36-i18n-netfirst';
const TTS_CACHE = 'spray-sathi-tts-v2';
const SHELL = [
  './',
  './index.html',
  './about.html',
  './demo-labels.html',
  './whatsapp.html',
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
  './js/audio-fx.js',
  './js/avatar.js',
  './js/welcome.js',
  './js/judge-showcase.js',
  './js/about.js',
  './js/demo-labels.js',
  './js/whatsapp-page.js',
  './js/lang-tts.js',
  './js/diary.js',
  './js/sos.js',
  './js/share-card.js',
  './js/shelf.js',
  './js/visuals.js',
  './js/xray.js',
  './js/i18n.js',
  './js/nlu.js',
  './js/voice.js',
  './js/weather.js',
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
  './lib/weather-service.js',
  './lib/next-step.js',
  './lib/tts-normalizer.js',
  './data/verified-pesticides.json',
  './data/safety-stats.json',
  './data/pesticides.json',
  './data/product-identification.json',
  './data/product-identification.csv',
  './data/offline-audio-manifest.json'
];

function ttsManifestKeyUrl(entry) {
  const params = new URLSearchParams({
    lang: String(entry.lang || 'hi'),
    gender: entry.gender === 'male' ? 'male' : 'female',
    speed: String(entry.speed || '0.96'),
    hash: String(entry.normalizedTextHash || '')
  });
  return `./__tts_cache__/v1?${params.toString()}`;
}

async function precacheOfflineAudio() {
  try {
    const res = await fetch('./data/offline-audio-manifest.json', { cache: 'no-store' });
    if (!res.ok) return;
    const manifest = await res.json();
    const entries = Array.isArray(manifest?.entries) ? manifest.entries : [];
    if (!entries.length) return;
    const ttsCache = await caches.open(TTS_CACHE);
    await Promise.allSettled(
      entries.map(async (entry) => {
        if (!entry?.url) return;
        const audioRes = await fetch(entry.url);
        if (!audioRes.ok) return;
        await ttsCache.put(entry.url, audioRes.clone());
        await ttsCache.put(ttsManifestKeyUrl(entry), audioRes.clone());
      })
    );
  } catch {
    /* Offline manifest pre-cache is best-effort. */
  }
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(VERSION);
      await Promise.allSettled(SHELL.map((url) => cache.add(url)));
      await precacheOfflineAudio();
    })()
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((key) => key !== VERSION && key !== TTS_CACHE).map((key) => caches.delete(key)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/stt') || url.pathname.startsWith('/api/vision') || url.pathname.startsWith('/api/health') || url.pathname.startsWith('/api/weather') || url.pathname.startsWith('/api/memory')) return;

  // Voice clips are immutable and content-addressed. Reuse them forever from spray-sathi-tts-v1.
  if (url.pathname === '/api/tts' || url.pathname.startsWith('/__tts_cache__/') || url.pathname.startsWith('/assets/offline-tts/')) {
    event.respondWith(
      caches.open(TTS_CACHE).then(async (cache) => {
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
        : url.pathname === '/whatsapp' || url.pathname === '/whatsapp.html'
          ? './whatsapp.html'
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

  // App code (JS/CSS/HTML) uses network-first so language & safety updates land immediately,
  // falling back cleanly to the cached shell when offline.
  const isAppCode = /\.(?:js|css|html|json)$/i.test(url.pathname) && !url.pathname.includes('/vendor/');
  if (isAppCode) {
    event.respondWith((async () => {
      const cache = await caches.open(VERSION);
      try {
        const response = await fetch(request);
        if (response.ok) cache.put(request, response.clone());
        return response;
      } catch {
        const hit = await cache.match(request);
        return hit || Response.error();
      }
    })());
    return;
  }

  // Serve cached static media/vendor immediately while refreshing in the background.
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
