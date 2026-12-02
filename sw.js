/*
  SQUARGRAPH service worker.
  Scope: same-origin GET requests only. Network-first for pages so content is never stale,
  stale-while-revalidate for static assets, offline fallback for navigations.
  Never touches: forms (non-GET), /app, /auth, /admin, payment, API or third-party requests.
  Kill switch: ship a sw.js that calls self.registration.unregister() and bump VERSION.
*/
const VERSION = 'sq-pwa-v2';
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
          if (response.ok && response.type === 'basic' && !response.redirected) {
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

/* Warm the page cache in the background so key pages open offline (requested by the page, skipped on Save-Data). */
const WARM_ALLOWED = /^\/(?:|work\/|capabilities\/|engagements\/|intelligence|studio\/|project-direction\/|audit)$/;
self.addEventListener('message', (event) => {
  const data = event.data || {};
  if (data.type !== 'warm' || !Array.isArray(data.urls)) return;
  event.waitUntil(
    caches.open(PAGES).then((cache) =>
      Promise.all(data.urls.slice(0, 12).map((path) => {
        const url = new URL(path, self.location.origin);
        if (url.origin !== self.location.origin || !WARM_ALLOWED.test(url.pathname)) return null;
        return fetch(url.href, { credentials: 'same-origin' })
          .then((response) => (response.ok && response.type === 'basic' && !response.redirected ? cache.put(url.href, response) : null))
          .catch(() => null);
      }))
    )
  );
});

/* Journal alerts. A push may carry no payload; in that case show the newest published article. */
async function latestEntry() {
  try {
    const res = await fetch('/assets/data/articles-index.json', { cache: 'no-store' });
    const index = await res.json();
    const entry = (index.entries || [])[0];
    if (entry && entry.url && entry.title) return { title: entry.title, url: entry.url };
  } catch (error) { /* fall through */ }
  return null;
}

self.addEventListener('push', (event) => {
  event.waitUntil((async () => {
    let payload = null;
    try { payload = event.data ? event.data.json() : null; } catch (error) { payload = null; }
    const entry = payload && payload.title ? payload : await latestEntry();
    const url = entry && typeof entry.url === 'string' && entry.url.startsWith('/') ? entry.url : '/intelligence';
    await self.registration.showNotification('SQUARGRAPH\u2122 Journal', {
      body: entry && entry.title ? entry.title : 'New research is live on the SQUARGRAPH\u2122 Journal.',
      icon: '/assets/icons/icon-192.png',
      badge: '/assets/icons/icon-192.png',
      tag: 'sq-journal',
      data: { url }
    });
  })());
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = new URL((event.notification.data && event.notification.data.url) || '/intelligence', self.location.origin);
  if (target.origin !== self.location.origin) return;
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windows) => {
      for (const client of windows) {
        if (new URL(client.url).origin === target.origin && 'focus' in client) {
          return client.focus().then((focused) => ('navigate' in focused ? focused.navigate(target.href) : focused));
        }
      }
      return self.clients.openWindow(target.href);
    })
  );
});
