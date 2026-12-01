// SQUARGRAPH Journal integration: one validated "published" set feeds every public output.
// Pure functions only (no file access), so the build, the --check mode and the tests share one source of truth.
// No dependencies. Drafts and review items never reach any of these outputs.
import { fmtDate, readingMinutes } from './articles.mjs';

export const SITE = 'https://squargraph.com';
export const TEMPLATE_SLUG = 'why-execution-matters'; // hand-written page that doubles as the article template; never overwritten
// Pages the pipeline must never delete, even if they somehow carry the generated marker. Add hand-written article-like pages here.
export const PROTECTED_PAGES = new Set([TEMPLATE_SLUG]);
// Ownership stamp written into every page the build generates. Only pages carrying it can be removed as orphans.
export const GENERATED_MARK = '<!-- sq-generated: tools/build-articles.mjs. Do not edit by hand. -->';
export const BLOG_MARKERS = { filters: 'journal:filters', cards: 'journal:cards' };
export const SITEMAP_MARKER = 'journal:sitemap';

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Today in India (the publishing calendar), as YYYY-MM-DD. SQ_BUILD_DATE overrides it for tests and previews. */
export const todayIst = () => process.env.SQ_BUILD_DATE || new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });

/** An article is live when it is approved ("published") and its datePublished has arrived. A future date means scheduled. */
export const isLive = (a, today = todayIst()) => a.status === 'published' && a.datePublished <= today;

/** The only way into public output: live articles, newest first, slug as a stable tie-break. */
export function selectPublished(loaded, today = todayIst()) {
  return loaded
    .map((l) => l.data)
    .filter((a) => isLive(a, today))
    .sort((a, b) => b.datePublished.localeCompare(a.datePublished) || a.slug.localeCompare(b.slug));
}

/** Slugs that exist in content/ but must not have a generated page. */
export const unpublishedSlugs = (loaded, today = todayIst()) => loaded.filter((l) => !isLive(l.data, today)).map((l) => l.data.slug);

export function buildIndex(published) {
  return {
    generated: 'by tools/build-articles.mjs',
    entries: published.map((a) => ({
      slug: a.slug, url: `/blog/${a.slug}`, title: a.title, description: a.description, pillar: a.pillar,
      datePublished: a.datePublished, dateModified: a.dateModified, lastVerified: a.lastVerified,
      readingTime: `${readingMinutes(a)} min read`
    }))
  };
}
export const serializeIndex = (index) => `${JSON.stringify(index, null, 2)}\n`;

/** Filter buttons for the pillars that actually have a published article. Existing hand-written buttons are untouched. */
export function renderJournalFilters(published) {
  const pillars = [...new Set(published.map((a) => a.pillar))].sort();
  return pillars.map((p) => `    <button class="filter-btn" data-filter="${esc(p.toLowerCase())}">${esc(p)}</button>`).join('\n');
}

/** Editorial cards using the existing blog.css card vocabulary. No thumbnail: audit-final-architecture pins the blog cover count. */
export function renderJournalCards(published) {
  return published.map((a) => {
    const url = `/blog/${esc(a.slug)}`;
    return `      <article class="post-card post-card--journal fade-up" data-category="${esc(a.pillar.toLowerCase())}" data-journal-slug="${esc(a.slug)}">
        <div class="post-meta">
          <span class="post-category">${esc(a.pillar)}</span>
          <time class="post-date" datetime="${esc(a.datePublished)}">${esc(fmtDate(a.datePublished))}</time>
        </div>
        <h3 class="post-card-title"><a href="${url}">${esc(a.title)}</a></h3>
        <p class="post-card-excerpt">${esc(a.description)}</p>
        <div class="post-card-footer">
          <div class="post-card-author">
            <span class="author-name">${esc(a.author.name)}</span>
          </div>
          <span class="post-card-read">${readingMinutes(a)} min read</span>
        </div>
        <a class="read-link" href="${url}" aria-label="Read: ${esc(a.title)}">Read the article <span class="read-link-arrow" aria-hidden="true">→</span></a>
      </article>
`;
  }).join('\n').replace(/\n$/, '');
}

const markerPair = (name) => [`<!-- ${name}:start -->`, `<!-- ${name}:end -->`];
const count = (s, needle) => s.split(needle).length - 1;

/** Replace the content between a marker pair. Throws unless exactly one well-ordered pair exists. Idempotent. */
export function replaceBetweenMarkers(text, name, content) {
  const [start, end] = markerPair(name);
  if (count(text, start) !== 1 || count(text, end) !== 1) throw new Error(`expected exactly one "${start}" and one "${end}"`);
  const s = text.indexOf(start); const e = text.indexOf(end);
  if (e < s) throw new Error(`"${end}" appears before "${start}"`);
  const lineStart = text.lastIndexOf('\n', s) + 1;
  const indent = text.slice(lineStart, s);
  if (indent.trim() !== '') throw new Error(`"${start}" must be on its own line`);
  return `${text.slice(0, s)}${start}\n${content ? `${content}\n` : ''}${indent}${end}${text.slice(e + end.length)}`;
}

export function sitemapEntries(published) {
  return published.map((a) => `  <url><loc>${SITE}/blog/${esc(a.slug)}</loc><lastmod>${esc(a.dateModified)}</lastmod><priority>0.65</priority></url>`).join('\n');
}

/** Rewrites only the marked block of sitemap.xml. Anything outside the markers is preserved byte for byte. */
export function buildSitemap(xml, published) {
  const [start, end] = markerPair(SITEMAP_MARKER);
  const outside = xml.slice(0, xml.indexOf(start)) + xml.slice(xml.indexOf(end) + end.length);
  // A URL already listed by hand outside the block is not duplicated.
  const fresh = published.filter((a) => !outside.includes(`<loc>${SITE}/blog/${a.slug}</loc>`));
  return replaceBetweenMarkers(xml, SITEMAP_MARKER, sitemapEntries(fresh));
}

/** Every generated public file, computed from the published set and the current text of the two hand-maintained files. */
export function computeOutputs({ published, blogHtml, sitemapXml }) {
  let blog = replaceBetweenMarkers(blogHtml, BLOG_MARKERS.filters, renderJournalFilters(published));
  blog = replaceBetweenMarkers(blog, BLOG_MARKERS.cards, renderJournalCards(published));
  return { index: serializeIndex(buildIndex(published)), blogHtml: blog, sitemapXml: buildSitemap(sitemapXml, published) };
}

/** Stamps a rendered article page as pipeline-owned. The comment goes after the doctype so the page stays standards-mode. */
export function stampGenerated(html) {
  if (!/^<!DOCTYPE html>/i.test(html)) throw new Error('rendered article does not start with <!DOCTYPE html>');
  return html.replace(/^(<!DOCTYPE html>)/i, `$1\n${GENERATED_MARK}`);
}
export const isGeneratedPage = (html) => html.includes(GENERATED_MARK);
