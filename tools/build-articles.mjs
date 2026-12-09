#!/usr/bin/env node
// Usage:
//   node tools/build-articles.mjs --check                 validate, and fail if any generated public output is stale or leaking
//   node tools/build-articles.mjs                         write published articles, the index, the Journal cards in blog.html and the sitemap block
//   node tools/build-articles.mjs --write-sitemap         accepted for compatibility; the sitemap block is now always written by the default build
//   node tools/build-articles.mjs --preview <dir>         render ALL articles (noindex) into <dir>, which must be outside the repo
import { writeFile, readFile, readdir, mkdir, rm } from 'node:fs/promises';
import path from 'node:path';
import { root, loadArticles, validateArticle, renderArticle } from './lib/articles.mjs';
import { selectPublished, unpublishedSlugs, computeOutputs, stampGenerated, isGeneratedPage, TEMPLATE_SLUG, PROTECTED_PAGES } from './lib/journal.mjs';

const args = process.argv.slice(2);
const flag = (n) => args.includes(n);
const previewDir = flag('--preview') ? path.resolve(args[args.indexOf('--preview') + 1] || '') : null;

const loaded = await loadArticles();
const allSlugs = new Set(loaded.map((l) => l.data.slug));
let errors = [], warnings = [];
for (const { file, data } of loaded) {
  if (file.replace(/\.json$/, '') !== data.slug) errors.push(`${file}: file name must match slug`);
  if (data.slug === TEMPLATE_SLUG) errors.push(`${file}: slug "${TEMPLATE_SLUG}" is reserved for the hand-written template page`);
  const r = await validateArticle(data, { allSlugs });
  errors.push(...r.errors); warnings.push(...r.warnings);
}
warnings.forEach((w) => console.warn(`warning: ${w}`));
if (errors.length) { errors.forEach((e) => console.error(`error: ${e}`)); console.error(`${errors.length} error(s)`); process.exit(1); }

if (previewDir) {
  if (previewDir === root || previewDir.startsWith(root + path.sep)) { console.error('error: --preview directory must be outside the repository'); process.exit(1); }
  await mkdir(previewDir, { recursive: true });
  for (const { data } of loaded) await writeFile(path.join(previewDir, `${data.slug}.html`), await renderArticle(data, { preview: true }));
  console.log(`Rendered ${loaded.length} preview page(s) to ${previewDir}`);
  process.exit(0);
}

// One validated published set feeds every public output below.
const published = selectPublished(loaded);
const paths = {
  index: path.join(root, 'assets', 'data', 'articles-index.json'),
  blog: path.join(root, 'blog.html'),
  sitemap: path.join(root, 'sitemap.xml'),
  intelligence: path.join(root, 'intelligence.html')
};
const read = async (p) => readFile(p, 'utf8').catch((e) => { if (e.code === 'ENOENT') return null; throw e; });
const pagePath = (slug) => path.join(root, 'blog', `${slug}.html`);

let outputs;
try {
  outputs = computeOutputs({ published, blogHtml: await readFile(paths.blog, 'utf8'), sitemapXml: await readFile(paths.sitemap, 'utf8'), intelligenceHtml: await readFile(paths.intelligence, 'utf8') });
} catch (e) { console.error(`error: ${e.message}`); process.exit(1); }
const pages = new Map();
for (const a of published) pages.set(a.slug, stampGenerated(await renderArticle(a)));
// Stale: the JSON exists but is not published (the JSON claims the slug, so any page there is removed).
const stale = [];
for (const slug of unpublishedSlugs(loaded)) if (!PROTECTED_PAGES.has(slug) && (await read(pagePath(slug))) !== null) stale.push(slug);
// Orphaned: no JSON at all. Only pages carrying the generated stamp are ours; hand-written pages and protected pages are never touched.
const orphans = [];
for (const f of (await readdir(path.join(root, 'blog')).catch(() => [])).filter((n) => n.endsWith('.html')).sort()) {
  const slug = f.slice(0, -'.html'.length);
  if (PROTECTED_PAGES.has(slug) || allSlugs.has(slug)) continue;
  if (isGeneratedPage(await readFile(pagePath(slug), 'utf8'))) orphans.push(slug);
}

if (flag('--check')) {
  const drift = [];
  if ((await read(paths.index)) !== outputs.index) drift.push('assets/data/articles-index.json is out of date');
  if ((await read(paths.blog)) !== outputs.blogHtml) drift.push('blog.html Journal blocks are out of date');
  if ((await read(paths.intelligence)) !== outputs.intelligenceHtml) drift.push('intelligence.html Journal front page is out of date');
  if ((await read(paths.sitemap)) !== outputs.sitemapXml) drift.push('sitemap.xml Journal block is out of date');
  for (const [slug, html] of pages) if ((await read(pagePath(slug))) !== html) drift.push(`blog/${slug}.html is missing or out of date`);
  for (const slug of stale) drift.push(`blog/${slug}.html exists but the article is not published`);
  for (const slug of orphans) drift.push(`blog/${slug}.html is an orphaned generated page: content/articles/${slug}.json no longer exists`);
  if (drift.length) { drift.forEach((d) => console.error(`error: ${d}`)); console.error('Run: node tools/build-articles.mjs'); process.exit(1); }
  console.log(`Articles valid: ${loaded.length} (${published.length} published). Generated outputs are in sync.`);
  process.exit(0);
}

for (const [slug, html] of pages) await writeFile(pagePath(slug), html);
for (const slug of [...stale, ...orphans]) await rm(pagePath(slug), { force: true });
await mkdir(path.dirname(paths.index), { recursive: true });
await writeFile(paths.index, outputs.index);
await writeFile(paths.blog, outputs.blogHtml);
await writeFile(paths.sitemap, outputs.sitemapXml);
await writeFile(paths.intelligence, outputs.intelligenceHtml);
console.log(`Built ${published.length} published article(s)${stale.length + orphans.length ? `, removed ${stale.length + orphans.length} stale page(s)` : ''}. Drafts and review items were not written to the site.`);
