# Article content

One JSON file per article in `content/articles/<slug>.json`. The file name must equal the slug.

- `status`: `draft`, `review` or `published`. Only `published` articles are written to `blog/`, the Journal cards in `blog.html`, the marked block in `sitemap.xml` and `assets/data/articles-index.json`. All four come from one validated published set in one build run.
- This folder is excluded from deployment through `.assetsignore`. Never remove `content/` from that file: drafts would become publicly fetchable.
- Required for every article: `slug`, `title` (max 70), `description` (70 to 170), `pillar` (Journal, Intelligence, Index), `shortAnswer`, `body[]`, `methodology`, `disclosure`, `author{name,url,role}`, `sources[]`.
- Required to publish: `datePublished`, `dateModified`, `lastVerified` (all YYYY-MM-DD), at least 3 sources, and every source cited in the text as `[S1]`, `[S2]`.
- Each source needs `title`, `url` (https), `publisher`, `accessed`, `establishes`; add `date` and `limitation` where known.
- Block types: `h2`, `h3`, `p`, `ul`, `ol`, `table{caption,head[],rows[][]}`, `callout{label,text}`. Inline: `[text](url)`, `**bold**`, `[S1]`.
- Optional: `cta{heading,text,label,href}`, `related[]`, `image`, `imageAlt`, `rankingMethodology` (mandatory if the title says best or top).

Commands: `node tools/build-articles.mjs` (build; safe to rerun, output is identical), `node tools/build-articles.mjs --check` (validate, and fail if any generated output is stale or a non-published article has a page), `node tools/build-articles.mjs --preview <dir outside repo>`. `--write-sitemap` is still accepted but the default build now always writes the sitemap block.

Generated, never hand-edit: `blog/<slug>.html` for published slugs, `assets/data/articles-index.json`, and the content between the `journal:*` marker comments in `blog.html` and `sitemap.xml`. Commit the build output; the site deploys static files with no build step. The slug `why-execution-matters` is reserved: that page is hand-written and is the article template.
Sources older than 120 days warn; older than 180 days block publication.

## Publishing calendar and scheduling

- **Cadence:** one Journal article every Tuesday at 10:00 IST. Once a month (first Tuesday) re-verify the price-guide article, update its figures and `dateModified`, and note what changed.
- **Dates are real.** `datePublished` is the day the article goes live. Never backdate. `dateModified` changes only when the content changes, and `lastVerified` is the day sources were last re-read.
- **Scheduling:** set `status: "published"` with a future `datePublished` and the article is approved but scheduled. The build only includes articles whose date has arrived (India time). Every Tuesday, `.github/workflows/publish-scheduled.yml` rebuilds and opens a pull request with the pages that are due; merging it publishes them. Run `node tools/build-articles.mjs` yourself on the day if you prefer.
- **Before approving:** re-read every cited source, fix claims the sources do not support, and record what changed in `editorNotes`.
- **After the due date** and before that pull request is merged, `build-articles.mjs --check` on other branches reports the generated pages as stale; rebuild or merge the publish pull request.
- Repository setting needed once: Settings > Actions > General > "Allow GitHub Actions to create and approve pull requests".

Current schedule: 2026-12-01 branding costs guide (live), 2026-12-08 agency types comparison, 2026-12-15 brand vs performance budgets.

## Scheduled queue (as of 2026-12-09)

| Date | Article |
| --- | --- |
| 2026-12-15 | Brand vs performance marketing: Indian startup budget |
| 2026-12-22 | How to read directories when shortlisting a Delhi NCR branding agency |
| 2026-12-29 | How to evaluate a brand beyond its logo |
| 2027-01-05 | Marketing audit before scaling paid ads |
| 2027-01-12 | How to write a brand positioning statement for a startup |
| 2027-01-19 | Landing page or website: what an Indian startup builds first |
| 2027-01-26 | Founder-led thought leadership: what the research says |

Set `image` (under `/assets/images/journal/`) and `imageAlt` on each article. The Intelligence front page rebuilds from `node tools/build-articles.mjs`.
