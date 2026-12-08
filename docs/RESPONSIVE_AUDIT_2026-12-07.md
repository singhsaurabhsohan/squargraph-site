# Public website audit, 7 December 2026

Audited `squargraph.com` and the public website at repository base `0956a4c`. Changes are prepared on `fix/responsive-website-audit`; production has not been updated. The connected GitHub account reports read access and no push permission for this repository.

## Fixed

- Removed the shared bottom app tabs, installation UI and app-capable metadata across 46 pages. Retired custom pull-to-refresh, cross-page app transitions and background cache warming.
- Retained `/sw.js` as a retirement worker for returning visitors. Cleanup unregisters the old website worker and removes only `sq-pwa-*` caches, with no fetch interception or forced reload during a form. The legacy manifest opens in browser mode.
- Added a shared header menu for widths up to 1200px. It includes a close button, keyboard focus containment, Escape support, background inertness, short-screen scrolling and automatic scroll restoration on desktop resize. Floating controls are hidden while it is open.
- Fixed portfolio image minimum-size constraints that cropped images at 360px and 768px.
- Fixed a global hero-grid override that reduced the tablet Audit form to a narrow column and pushed its Next button outside the viewport. Tablet and phone forms now scroll with the page.
- Fixed accessible names for the Google mark and project progress group, brand-strip keyboard scrolling and text contrast, dark-section text on Studio and ZUCERO, and keyboard scrolling for generated article comparison tables.
- Restricted fixed navigation positioning to the actual site header and respected reduced-motion preferences for anchor scrolling.
- Corrected the navigation sync to consume nested menu containers fully and remain idempotent. Article output is regenerated from its source/template.
- Excluded native app source, component references, worker source and environment-file patterns from public static assets.

## Verification

- All 43 sitemap URLs returned HTTP 200 on the live site before changes.
- Chromium layout checks: 43 public routes at 320, 390, 540, 768, 820, 1024, 1200, 1280, 1440 and 1920px (430 route/viewport combinations). No unintended horizontal overflow, same-origin missing responses or uncaught JavaScript errors were detected. Intentional scrolling strips and comparison tables remain scrollable.
- Axe WCAG A/AA checks on all 43 routes at 390px. The two remaining dark-section contrast failures were corrected and rechecked at phone, tablet and desktop widths.
- Interactive checks covered menu open/close, keyboard wrapping, Escape, focus restoration and resizing on Home, Work, Audit, Project Direction, Intelligence and Careers. Menu links remained reachable at 320×568, 844×390 and 1024×600.
- Portfolio filters worked. Project Direction progressed through all five steps to contact verification, retaining its disabled submission gate. The Audit rejected an incomplete first step.
- Visual review included the live homepage and local Home, Work, Audit and menu layouts at phone, tablet and desktop widths.
- `npm test` includes static structure, architecture, social metadata, security, article generation, Journal, push-worker and new website migration regressions.
- Additional CI checks: `node tools/native-preview-regression.mjs`, `node tools/hero-autoplay-regression.mjs`, `node tools/media-range-regression.mjs`, `node tools/ratings-regression.mjs`.
- `node tools/sync-site-chrome.mjs` reports zero changes after synchronization; generated article drift check and `git diff --check` pass.

## Scope and release

The scripted layout/accessibility sweep isolated local website assets from third-party trackers, payment scripts and external media. Live HTTP availability and homepage rendering were checked separately. Browser emulation is not physical iOS/Android device testing. Real OTP delivery, CAPTCHA completion, payment transactions and backend submissions were not exercised.

Studio and OS subdomains are separate applications outside this repository's public website; their app interfaces are unchanged. Public routes and redirects are preserved.

Publish this branch through the repository's normal Cloudflare deployment after write access is available. Keep the retirement worker and compatibility manifest available for older installations. After deployment, verify the live homepage, portfolio, Audit form and a returning browser with the old service worker.
