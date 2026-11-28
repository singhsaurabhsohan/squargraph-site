#!/usr/bin/env node
// Usage:
//   node tools/build-articles.mjs --check                 validate only
//   node tools/build-articles.mjs                         write published articles to blog/ and the index JSON
//   node tools/build-articles.mjs --write-sitemap         also add published URLs to sitemap.xml
//   node tools/build-articles.mjs --preview <dir>         render ALL articles (noindex) into <dir>, which must be outside the repo
import { writeFile, readFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { root, loadArticles, validateArticle, renderArticle, readingMinutes } from './lib/articles.mjs';

const args = process.argv.slice(2);
const flag = (n) => args.includes(n);
const previewDir = flag('--preview') ? path.resolve(args[args.indexOf('--preview') + 1] || '') : null;

const loaded = await loadArticles();
const allSlugs = new Set(loaded.map((l) => l.data.slug));
let errors = [], warnings = [];
for (const { file, data } of loaded) {
  if (file.replace(/\.json$/, '') !== data.slug) errors.push(`${file}: file name must match slug`);
  const r = await validateArticle(data, { allSlugs });
  errors.push(...r.errors); warnings.push(...r.warnings);
}
warnings.forEach((w) => console.warn(`warning: ${w}`));
if (errors.length) { errors.forEach((e) => console.error(`error: ${e}`)); console.error(`${errors.length} error(s)`); process.exit(1); }
if (flag('--check')) { console.log(`Articles valid: ${loaded.length} (${loaded.filter((l) => l.data.status === 'published').length} published).`); process.exit(0); }

if (previewDir) {
  if (previewDir === root || previewDir.startsWith(root + path.sep)) { console.error('error: --preview directory must be outside the repository'); process.exit(1); }
  await mkdir(previewDir, { recursive: true });
  for (const { data } of loaded) await writeFile(path.join(previewDir, `${data.slug}.html`), await renderArticle(data, { preview: true }));
  console.log(`Rendered ${loaded.length} preview page(s) to ${previewDir}`);
  process.exit(0);
}

const published = loaded.map((l) => l.data).filter((a) => a.status === 'published');
for (const a of published) await writeFile(path.join(root, 'blog', `${a.slug}.html`), await renderArticle(a));
const index = published.sort((a, b) => b.datePublished.localeCompare(a.datePublished)).map((a) => ({
  slug: a.slug, url: `/blog/${a.slug}`, title: a.title, description: a.description, pillar: a.pillar,
  datePublished: a.datePublished, dateModified: a.dateModified, lastVerified: a.lastVerified, readingTime: `${readingMinutes(a)} min read` }));
await writeFile(path.join(root, 'assets', 'data', 'articles-index.json'), JSON.stringify({ generated: 'by tools/build-articles.mjs', entries: index }, null, 2) + '\n');

if (flag('--write-sitemap')) {
  const p = path.join(root, 'sitemap.xml');
  let xml = await readFile(p, 'utf8');
  for (const a of published) {
    const loc = `https://squargraph.com/blog/${a.slug}`;
    if (!xml.includes(`<loc>${loc}</loc>`)) xml = xml.replace('</urlset>', `  <url><loc>${loc}</loc><lastmod>${a.dateModified}</lastmod><priority>0.65</priority></url>\n</urlset>`);
  }
  await writeFile(p, xml);
}
console.log(`Built ${published.length} published article(s). Drafts and review items were not written to the site.`);
