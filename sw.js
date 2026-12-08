/* Retirement worker for previously installed versions of the public website.
   Keep this URL available: existing registrations check it for updates. */
self.addEventListener('install', (event) => {
  event.waitUntil(self.skipWaiting());
});
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key.startsWith('sq-pwa-')).map((key) => caches.delete(key))))
      .then(() => self.registration.unregister())
  );
});
// No fetch handler: navigations, forms and assets use the browser's normal network behaviour.
