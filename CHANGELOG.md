# Changelog

## 2026-12-10

### Added

- Three further reviewed Journal articles, scheduled weekly: brand positioning statements (12 Jan 2027), landing page or website first (19 Jan 2027) and founder-led thought leadership research (26 Jan 2027). Each was drafted, then fact-checked independently against its sources; unverifiable claims were removed. They stay out of public output until their date.
- Cover graphics for the three new articles.

## 2026-12-09

### Added

- Intelligence page redesigned as a digital newspaper front page: dated masthead, section strip, lead story with rail, and the existing studies, signals and field notes re-skinned in newspaper columns. The Journal front is generated at build time (static HTML for search) and checked for drift.
- Original editorial cover graphics for every Journal article (`/assets/images/journal/`); the validator requires an image and 20+ character alt text when an image is set.
- "Write for us" contributor call on the Intelligence page (email and WhatsApp pitch links).
- Three further reviewed articles, scheduled weekly: 22 Dec 2026, 29 Dec 2026 and 5 Jan 2027. They stay out of public output until their date.

## 2026-12-07

### Fixed

- Restored a responsive public website on mobile and tablet: removed bottom tabs, install prompts, app transitions, pull-to-refresh and background page warming. Legacy service workers now unregister and clean up only SQUARGRAPH PWA caches.
- Added a shared, scrollable header menu through 1200px, with a keyboard-accessible close control, focus containment and scroll restoration when switching to desktop.
- Corrected portfolio image cropping and the tablet Audit form grid; mobile and tablet forms now scroll with the document.
- Improved accessible naming, reduced-motion scrolling, brand-strip keyboard access and contrast, and keyboard access to article comparison tables.
- Made shared navigation synchronization idempotent with nested menu content; added regression coverage and excluded internal source directories from static deployment.
- Public routes and subdomain app destinations are unchanged.

## 2026-12-01

### Added

- First Journal article published (branding costs in India); two more approved and scheduled for 8 and 15 December after a source-by-source re-check and corrections
- Scheduled publishing: approved articles go live on their `datePublished`, and a weekly workflow opens a pull request for any that are due

## 2026-11-30

### Added

- Installable app (manifest, service worker, offline page, icons) and a bottom tab bar on phones and tablets
- Smooth page transitions, pull-to-refresh in the installed app, background page warming for offline use
- Menu quick actions (call, WhatsApp, share, save contact), share-into-app to the project brief, Audit shortcut
- Journal alerts worker (`workers/squargraph-push.js`, not deployed) with regression test; client opt-in stays hidden until configured

## 2026-11-29

### Added

- `README.md` covering stack, commands, article workflow, SEO files and deployment
- Journal publishing pipeline (`content/articles`, `tools/build-articles.mjs`) with draft, review and published states; only published articles reach `blog/`, the sitemap and the Journal listing
- `robots.txt` now references the Studio app sitemap (`https://studio.squargraph.com/sitemap.xml`), which the Studio app serves
- Validator guards: `sitemap.xml` may only list `squargraph.com` URLs, and `robots.txt` must keep both sitemap references

### Preserved

- Existing routes, redirects (`_redirects`, `workers/site-media.js`), forms, analytics and page templates

## 2026-07-22

### Added

- Branded scheduling links to the public footer, homepage contact area, Project Direction and engagement touchpoints
- Google Calendar scheduling handoff after a completed paid Discovery Session

### Preserved

- Existing paid Discovery Session checkout and confirmation flow
- Supabase, OTP, reCAPTCHA, form contracts, analytics and public-site architecture

## 2026-07-18

### Added

- Standalone Work, Capabilities, Engagements and Studio routes
- Structured `assets/data/work.json`
- Progressive Work and homepage preview rendering
- Canonical navigation and footer reference templates
- Static page build, chrome sync, site validation and form-contract tools
- Architecture, content, design, analytics and QA documentation
- GA4-friendly route, completion, phone and non-PII form error events

### Changed

- Reordered and shortened the homepage to nine focused sections
- Standardised navigation and footer across public pages
- Added accessible active states, focus styles and mobile-menu focus management
- Updated metadata, sitemap, redirects and AI context for the new architecture
- Kept current SQUARGRAPH work permanently separate from founder previous experience
- Reduced homepage HTML by 13,527 bytes
- Corrected mobile hero height and expanded desktop footer columns

### Preserved

- Supabase payload contracts
- Email OTP flows
- International telephone inputs
- reCAPTCHA and payment flows
- GTM and existing analytics events
- Existing public routes and acquisition redirects
- Dependency-light static hosting architecture

### Removed

- No files or integrations were removed.
