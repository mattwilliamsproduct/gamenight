const CACHE_NAME = 'back-porch-shell-__BACK_PORCH_RELEASE__';
const APP_SHELL = [
  './',
  './index.html',
  './manifest.webmanifest',
  './assets/app-utilities.css',
  './assets/fonts.css',
  './assets/slice2.css',
  './assets/porch-ledger.css',
  './assets/porch-felt.webp',
  './assets/card-picker.css',
  './assets/fonts/bree-serif-400.woff2',
  './assets/fonts/nunito-sans-500.woff2',
  './assets/fonts/nunito-sans-700.woff2',
  './assets/fonts/nunito-sans-800.woff2',
  './assets/fonts/londrina-solid-400.woff2',
  './assets/backup.js',
  './assets/game-registry.js',
  './assets/hand-foot-logic.js',
  './assets/life-preserver-logic.js',
  './assets/scorebook.js',
  './assets/records-logic.js',
  './assets/avatar-photo.js',
  './assets/slice2.js',
  './demo/try-demo.js',
  './bp-icon-192.png',
  './bp-icon-512.png',
  './bp-apple-touch-icon.png',
  './assets/logo/back-porch-wordmark.webp'
];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE_NAME).then(cache => cache.addAll(APP_SHELL)));
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(
      keys.map(async key => {
        if(key.startsWith('back-porch-shell-') && key !== CACHE_NAME) {
          return caches.delete(key);
        }
        const cache = await caches.open(key);
        const requests = await cache.keys();
        await Promise.all(
          requests
            .filter(req => new URL(req.url).pathname.startsWith('/api/'))
            .map(req => cache.delete(req))
        );
      })
    );
    await self.clients.claim();
  })());
});

self.addEventListener('message', event => {
  if(event.data?.type === 'SKIP_WAITING') self.skipWaiting();
});

async function networkFirst(request, fallback) {
  try {
    const response = await fetch(request);
    if(response?.ok && response.type === 'basic') {
      const cache = await caches.open(CACHE_NAME);
      cache.put(request, response.clone());
    }
    return response;
  } catch(error) {
    const cached = await caches.match(request) || (fallback ? await caches.match(fallback) : null);
    if(cached) return cached;
    throw error;
  }
}

async function cachedAvatarFirst(event) {
  const cache = await caches.open(CACHE_NAME);
  const cached = await cache.match(event.request);
  if(cached) return cached;
  const response = await fetch(event.request);
  if(response?.ok && response.type === 'basic') {
    await cache.put(event.request, response.clone()).catch(() => {});
  }
  return response;
}

async function staleWhileRevalidate(event, fallback) {
  const cache = await caches.open(CACHE_NAME);
  const cached = await cache.match(event.request) || (fallback ? await cache.match(fallback) : null);
  const networkPromise = fetch(event.request).then(response => {
    if(response?.ok && response.type === 'basic') {
      cache.put(event.request, response.clone()).catch(() => {});
    }
    return response;
  }).catch(() => null);
  if(cached) {
    if(typeof event.waitUntil === 'function') event.waitUntil(networkPromise);
    return cached;
  }
  const fresh = await networkPromise;
  if(fresh) return fresh;
  return fetch(event.request);
}

self.addEventListener('fetch', event => {
  const { request } = event;
  const url = new URL(request.url);
  if(request.method !== 'GET' || url.origin !== self.location.origin || url.pathname.endsWith('/sw.js') || url.pathname.startsWith('/api/')) return;
  if(request.destination === 'image' && url.pathname.includes('/avatars/')) {
    event.respondWith(cachedAvatarFirst(event));
    return;
  }
  event.respondWith(staleWhileRevalidate(event, request.mode === 'navigate' ? './index.html' : null));
});
