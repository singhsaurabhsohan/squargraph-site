# SQUARGRAPH™ website

Source for [squargraph.com](https://squargraph.com): a hand-authored static site served by Cloudflare Workers (static assets), with a few small Workers and Supabase for dynamic features. There is no framework and no bundler, and `package.json` has no dependencies.

## Quick start

```bash
npm test                 # full quality gate (same as CI)
npx wrangler dev         # local preview, if you have Wrangler available
```

CI runs Node 22; use the same locally (the tools are ES modules). Run `npm test` before every push. CI (`.github/workflows/quality.yml`, "Production Quality Gate") runs the same checks on every pull request and on pushes to `main`.

## Repository map

| Path | What lives there |
|---|---|
| `*.html`, `work/`, `services/`, `blog/`, `studio/`, … | Public pages, one HTML file or folder per route |
| `assets/css`, `assets/js`, `assets/data` | Shared styles (tokens in `assets/css/tokens.css`), scripts, and JSON content (`work.json`, `intelligence.json`, `articles-index.json`) |
| `components/*.reference` | Canonical navigation and footer. `tools/sync-site-chrome.mjs` copies them into every page |
| `content/articles/` | Article source files (JSON). Not deployed; see "Publishing articles" |
| `workers/` | Cloudflare Workers: media and Studio redirects, ratings, chat |
| `supabase/` | SQL definitions, config and edge functions (form submission, payments) |
| `tools/` | Build scripts and regression tests |
| `_redirects`, `_headers`, `wrangler.jsonc`, `.assetsignore` | Routing, headers, deployment and what is excluded from deployment |

Further reading in the repo: `docs/` (hardening and setup notes), `SITE_ARCHITECTURE.md`, `DESIGN_GUARDRAILS.md`, `CONTENT_UPDATE_GUIDE.md`, `ANALYTICS_EVENT_MAP.md`, `SECURITY.md`, `CHANGELOG.md`.

## Design rules

Read `DESIGN_GUARDRAILS.md` before changing any UI. In short: light visual direction, Satoshi only, ink `#1A1714` and forest `#394536` as the main tokens with muted gold used sparingly, no italics in visible copy, 8px maximum corner radius, and colours taken from the token files rather than added per page. Purple accents were removed from the current production language.

## Quality checks

`npm test` runs, in order:

1. `validate`: HTML structure, required routes, footer links, form contracts, sitemap and `robots.txt` rules
2. `architecture`: final architecture audit
3. `social`: Open Graph and Twitter metadata and versioned share images
4. `security`: security regressions
5. `articles`: article validation, generated-output drift check, and the article and Journal regression tests

## Publishing articles

Articles are JSON files in `content/articles/<slug>.json`. Full field reference: `content/README.md`.

- `status` is `draft`, `review` or `published`. Only `published` articles reach `blog/<slug>.html`, the Journal cards in `blog.html`, the sitemap block, and `assets/data/articles-index.json`.
- Every article needs an author, a methodology, a disclosure, cited sources with access dates, and a `lastVerified` date. The validator blocks publication without them, rejects unverified Brand Growth Audit prices and outcome guarantees, and requires a ranking methodology for any "best" or "top" title.
- `content/` is listed in `.assetsignore` so drafts are never served. Do not remove it.

```bash
node tools/build-articles.mjs --check            # validate; fails if generated output is stale
node tools/build-articles.mjs                    # build (safe to rerun)
node tools/build-articles.mjs --preview <dir>    # noindex preview, directory must be outside the repo
```

Generated files are committed. Never hand-edit `blog/<slug>.html` for published slugs, `articles-index.json`, or the content between `journal:*` marker comments in `blog.html` and `sitemap.xml`.

## App experience (PWA)

The site installs as an app and uses an app-style layout at 1024px and below.

- `manifest.webmanifest`, `sw.js`, `offline.html`, `assets/icons/`, `assets/css/app-shell.css`. The shared chrome sync (`tools/sync-site-chrome.mjs`) adds the manifest link, viewport-fit and the bottom tab bar to every page, so edit `components/navigation.html.reference`, never individual pages.
- Service worker: pages and code are network-first, media is stale-while-revalidate, key pages are warmed for offline use, forms/payments/auth are never intercepted. To retire it, ship an `sw.js` that unregisters itself and bump `VERSION`.
- Menu quick actions: call, WhatsApp, share, save contact (`squargraph.vcf`). Content shared into the installed app lands in the project brief.
- Journal alerts (web push) are off until `workers/squargraph-push.js` is deployed and `pushEndpoint` / `pushPublicKey` are set in `assets/js/config.js`. See `workers/PUSH_WORKER_DEPLOYMENT.md`.
- `studio.squargraph.com` and `os.squargraph.com` are separate apps; see `docs/app-shell-for-subdomains.md`.

## Sitemaps and robots

- `sitemap.xml` lists only `https://squargraph.com/` URLs. A sitemap cannot list another host's URLs, and the validator fails if one is added.
- Other hosts serve their own sitemaps, and `robots.txt` references them:
  - `https://axischronicle.squargraph.com/sitemap.xml`
  - `https://studio.squargraph.com/sitemap.xml`
- The Studio app runs on `studio.squargraph.com`, outside this repository. It must serve `/sitemap.xml` and its own `robots.txt`. The `/design`, `/photo`, `/motion`, `/cinema`, `/cgi`, `/watermark` and `/cloud` routes on this site redirect there (`_redirects`, `workers/site-media.js`).
- `/blog` and `/intelligence` must stay crawlable, and the validator checks this. App and auth routes are kept out of search through `robots.txt` and `X-Robots-Tag` headers in `_headers`.
- Add new public routes to `sitemap.xml` and give each page a canonical URL that matches its sitemap entry.

## Deployment

The site deploys as static assets through Cloudflare Workers (`wrangler.jsonc`, assets directory is the repository root). There is no build step: committed files are what is served. Confirm production deploy settings in the Cloudflare dashboard before changing branch or routing behaviour. Do not commit secrets: `.env*` and `.dev.vars*` are git-ignored. Supabase, payment and webhook credentials are configured in the hosting dashboards, not in this repository.

## Contributing

Work on a branch, run `npm test`, and open a pull request. Keep changes scoped. Preserve existing routes and redirects, and note any change to URLs in `CHANGELOG.md`.
