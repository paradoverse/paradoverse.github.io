/* ParadoVerse Studio Service Worker v2.5 — Bulletproof Offline Fallback & Fast Cache */
const CACHE_NAME = 'paradoverse-cache-v03.00';
const OFFLINE_URL = './offline.html';
const CORE_ASSETS = [
  './',
  './index.html',
  './offline.html',
  './manifest.json',
  './favicon.ico',
  './favicon.png',
  './icon-192.png',
  './icon-512.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) =>
      Promise.all(
        CORE_ASSETS.map((url) =>
          cache.add(new Request(url, { cache: 'reload' })).catch(() => null)
        )
      )
    )
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

function fetchWithTimeout(req, ms) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timeout')), ms);
    fetch(req).then((res) => {
      clearTimeout(timer);
      resolve(res);
    }, (err) => {
      clearTimeout(timer);
      reject(err);
    });
  });
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);

  // Never intercept Appwrite API or third-party dynamic endpoints
  if (url.hostname.includes('appwrite.io') || url.origin !== self.location.origin) {
    return;
  }

  // Navigation requests (Opening App / Website)
  if (req.mode === 'navigate') {
    event.respondWith((async () => {
      // If user explicitly tapped "Open Cached App" from offline.html
      if (url.searchParams.get('offline') === '1') {
        const cachedApp = await caches.match('./index.html') || await caches.match('./');
        if (cachedApp) return cachedApp;
      }
      try {
        const networkRes = await fetchWithTimeout(req, 4500);
        if (networkRes && networkRes.ok) {
          const cache = await caches.open(CACHE_NAME);
          cache.put('./index.html', networkRes.clone()).catch(() => {});
        }
        return networkRes;
      } catch (_) {
        // Data is OFF or server unreachable -> immediately serve flagship offline.html
        const offlinePage = await caches.match(OFFLINE_URL);
        if (offlinePage) return offlinePage;
        const fallbackApp = await caches.match('./index.html') || await caches.match('./');
        return fallbackApp || new Response('Offline — Please turn on mobile data or Wi-Fi.', {
          status: 503,
          headers: { 'Content-Type': 'text/plain; charset=utf-8' }
        });
      }
    })());
    return;
  }

  // Static local assets: Cache-first with background refresh
  event.respondWith(
    caches.match(req).then((cached) => {
      const netFetch = fetch(req).then((res) => {
        if (res && res.ok) {
          caches.open(CACHE_NAME).then((c) => c.put(req, res.clone())).catch(() => {});
        }
        return res;
      }).catch(() => cached);
      return cached || netFetch;
    })
  );
});
