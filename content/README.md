# Article content

One JSON file per article in `content/articles/<slug>.json`. The file name must equal the slug.

- `status`: `draft`, `review` or `published`. Only `published` articles are written to `blog/`, the sitemap and `assets/data/articles-index.json`.
- This folder is excluded from deployment through `.assetsignore`. Never remove `content/` from that file: drafts would become publicly fetchable.
- Required for every article: `slug`, `title` (max 70), `description` (70 to 170), `pillar` (Journal, Intelligence, Index), `shortAnswer`, `body[]`, `methodology`, `disclosure`, `author{name,url,role}`, `sources[]`.
- Required to publish: `datePublished`, `dateModified`, `lastVerified` (all YYYY-MM-DD), at least 3 sources, and every source cited in the text as `[S1]`, `[S2]`.
- Each source needs `title`, `url` (https), `publisher`, `accessed`, `establishes`; add `date` and `limitation` where known.
- Block types: `h2`, `h3`, `p`, `ul`, `ol`, `table{caption,head[],rows[][]}`, `callout{label,text}`. Inline: `[text](url)`, `**bold**`, `[S1]`.
- Optional: `cta{heading,text,label,href}`, `related[]`, `image`, `imageAlt`, `rankingMethodology` (mandatory if the title says best or top).

Commands: `node tools/build-articles.mjs --check`, `node tools/build-articles.mjs --preview <dir outside repo>`, `node tools/build-articles.mjs --write-sitemap`.
Sources older than 120 days warn; older than 180 days block publication.
