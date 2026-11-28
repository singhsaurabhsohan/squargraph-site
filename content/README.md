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
