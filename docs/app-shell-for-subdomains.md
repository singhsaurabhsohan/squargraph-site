# App shell for studio.squargraph.com and os.squargraph.com

Those apps live outside this repository, so they are not installable from here. Each host needs its own copy of the pieces below because a service worker and manifest only control their own origin.

1. `manifest.webmanifest`: copy this repo's file, then change `name`, `short_name`, `id`, `start_url` (`/` or the dashboard route), `scope`, and `shortcuts`. Keep the same icons (copy `assets/icons/`).
2. `sw.js` at the host root: copy this repo's file. Change `PRECACHE`, `WARM_ALLOWED` and set `BYPASS` to cover every authenticated and API route (for OS: `/app`, `/auth`, `/api`, anything that returns user data). Do not cache authenticated HTML. When in doubt, remove the page cache and keep only the offline fallback.
3. In the `<head>` of each page: `<link rel="manifest" href="/manifest.webmanifest">`, `<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">`, and the `apple-mobile-web-app-*` metas from `tools/sync-site-chrome.mjs`.
4. Register the worker: `navigator.serviceWorker.register('/sw.js', { scope: '/' })` (see `initAppShell` in `assets/js/core.js`).
5. Serve `/sw.js` with `Cache-Control: no-cache` and `/manifest.webmanifest` as `application/manifest+json` (see `_headers`).
6. Studio has its own sitemap; keep it referenced from `robots.txt`.

Until then, links to those hosts open in the browser sheet from the installed app and return to the site with the back gesture.
