/*
  SQUARGRAPH service worker.
  Scope: same-origin GET requests only. Network-first for pages so content is never stale,
  stale-while-revalidate for static assets, offline fallback for navigations.
  Never touches: forms (non-GET), /app, /auth, /admin, payment, API or third-party requests.
  Kill switch: ship a sw.js that calls self.registration.unregister() and bump VERSION.
*/
const VERSION = 'sq-pwa-v1';
const PAGES = VERSION + '-pages';
const STATIC = VERSION + '-static';
const OFFLINE_URL = '/offline.html';
const PRECACHE = [OFFLINE_URL, '/fonts/fonts.css?v=20261008-satoshi1', '/fonts/Satoshi-Regular.woff', '/fonts/Satoshi-Medium.woff', '/fonts/Satoshi-Bold.woff', '/assets/icons/icon-192.png'];
const BYPASS = /^\/(app|auth|admin|login|register|logout|forgot-password|reset-password|api)(\/|$)/;
const MAX_PAGES = 30;

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(STATIC).then((cache) => cache.addAll(PRECACHE)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.indexOf(VERSION) !== 0).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

async function trim(cacheName, max) {
  const cache = await caches.open(cacheName);
  const keys = await cache.keys();
  for (let i = 0; i < keys.length - max; i += 1) await cache.delete(keys[i]);
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || BYPASS.test(url.pathname) || url.pathname === '/sw.js') return;

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok && response.type === 'basic') {
            const copy = response.clone();
            caches.open(PAGES).then((cache) => cache.put(request, copy)).then(() => trim(PAGES, MAX_PAGES));
          }
          return response;
        })
        .catch(() => caches.match(request).then((hit) => hit || caches.match(OFFLINE_URL)))
    );
    return;
  }

  if (/\.(?:css|js)$/i.test(url.pathname)) {
    // Code is network-first so a deploy is never masked by a stale script.
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok && response.type === 'basic') {
            const copy = response.clone();
            caches.open(STATIC).then((cache) => cache.put(request, copy));
          }
          return response;
        })
        .catch(() => caches.match(request))
    );
    return;
  }

  if (/\.(?:woff2?|png|jpe?g|webp|avif|svg|ico)$/i.test(url.pathname)) {
    event.respondWith(
      caches.open(STATIC).then((cache) =>
        cache.match(request).then((hit) => {
          const refresh = fetch(request).then((response) => {
            if (response.ok && response.type === 'basic') cache.put(request, response.clone());
            return response;
          }).catch(() => hit);
          return hit || refresh;
        })
      )
    );
  }
});
