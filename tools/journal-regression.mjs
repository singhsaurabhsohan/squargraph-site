// Journal integration regression: draft exclusion, published index, sitemap consistency, safe reruns.
// Builds run against a throwaway copy of the site (SQUARGRAPH_ROOT), never the working tree.
import { mkdtemp, mkdir, writeFile, readFile, copyFile, rm, readdir, access } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { root, loadArticles } from './lib/articles.mjs';
import { selectPublished, unpublishedSlugs, buildIndex, serializeIndex, renderJournalCards, renderJournalFilters, replaceBetweenMarkers, buildSitemap, computeOutputs, stampGenerated, isGeneratedPage, GENERATED_MARK, PROTECTED_PAGES, TEMPLATE_SLUG } from './lib/journal.mjs';

let failures = 0;
const check = (name, cond, detail = '') => { if (!cond) { failures++; console.error(`FAIL ${name} ${detail}`); } };
const throws = (fn) => { try { fn(); return false; } catch { return true; } };
const exists = async (p) => { try { await access(p); return true; } catch { return false; } };
const hash = (s) => createHash('sha256').update(s).digest('hex');

// Dates are relative to today so source-age rules never make the fixtures rot.
const today = new Date().toISOString().slice(0, 10);
const article = (slug, status, extra = {}) => ({
  slug, status, pillar: 'Journal',
  title: `Fixture ${slug}`,
  description: `A regression fixture for ${slug} describing how the Journal pipeline treats this status in every public output.`,
  shortAnswer: 'The pipeline validates sources, dates and disclosure before anything is published [S1].',
  body: [{ type: 'h2', text: 'First' }, { type: 'p', text: 'Claim one [S2] with a [link](/audit).' }, { type: 'ul', items: ['Point [S3]'] }],
  methodology: 'Sources were opened and read on the access date.', disclosure: 'SQUARGRAPH sells brand services and is the publisher.',
  author: { name: 'Saurabh Sohan Singh', url: '/saurabh-sohan-singh', role: 'Founder' },
  datePublished: status === 'published' ? today : null, dateModified: status === 'published' ? today : null, lastVerified: today,
  sources: [1, 2, 3].map((n) => ({ title: `Source ${n}`, url: `https://example.com/${n}`, publisher: 'Example', accessed: today, establishes: 'A fixture claim.' })),
  cta: { text: 'Next step.', label: 'Brand Growth Audit', href: '/audit' },
  ...extra
});
const pub = article('fixture-published', 'published');
const rev = article('fixture-review', 'review', { title: 'LEAKCHECK review title' });
const drf = article('fixture-draft', 'draft', { title: 'LEAKCHECK draft title' });
const loadedOf = (...items) => items.map((data) => ({ file: `${data.slug}.json`, data }));

// ---- 1. Pure functions: selection, index, cards, markers, sitemap -------------------------------------------------
const mixed = loadedOf(drf, pub, rev, article('fixture-older', 'published', { datePublished: '2020-01-01', dateModified: '2020-01-02' }));
const selected = selectPublished(mixed);
check('selectPublished keeps only published, newest first', selected.map((a) => a.slug).join() === 'fixture-published,fixture-older', selected.map((a) => a.slug).join());
check('selectPublished is order independent', selectPublished([...mixed].reverse()).map((a) => a.slug).join() === selected.map((a) => a.slug).join());
const sched = article('fixture-scheduled', 'published', { datePublished: '2099-01-01', dateModified: '2099-01-01' });
check('a future datePublished is scheduled, not live', !selectPublished(loadedOf(sched, pub)).some((a) => a.slug === 'fixture-scheduled'));
check('a scheduled article becomes live on its date', selectPublished(loadedOf(sched), '2099-01-01').length === 1 && selectPublished(loadedOf(sched), '2098-12-31').length === 0);
check('scheduled slugs count as unpublished (stale pages are removed)', unpublishedSlugs(loadedOf(sched, pub)).join() === 'fixture-scheduled');
const tie = selectPublished(loadedOf(article('b-tie', 'published'), article('a-tie', 'published')));
check('equal dates tie-break by slug', tie.map((a) => a.slug).join() === 'a-tie,b-tie');

const indexText = serializeIndex(buildIndex(selected));
const index = JSON.parse(indexText);
check('index lists exactly the published slugs', index.entries.map((e) => e.slug).join() === 'fixture-published,fixture-older');
check('index entries carry the Journal card fields', ['slug', 'url', 'title', 'description', 'pillar', 'datePublished', 'dateModified', 'lastVerified', 'readingTime'].every((k) => k in index.entries[0]));
check('index is stable text', serializeIndex(buildIndex(selected)) === indexText && indexText.endsWith('}\n'));
check('index never mentions review or draft items', !/fixture-review|fixture-draft|LEAKCHECK/.test(indexText));

const cards = renderJournalCards(selected);
check('cards render title, link, date, reading time and category', cards.includes('href="/blog/fixture-published"') && cards.includes(`datetime="${today}"`) && /\d+ min read/.test(cards) && cards.includes('class="post-category">Journal<'));
check('cards use the existing blog card vocabulary', ['post-card', 'post-meta', 'post-card-title', 'post-card-excerpt', 'post-card-footer', 'read-link'].every((c) => cards.includes(c)));
check('cards never use cover-image classes pinned by the architecture audit', !/post-thumb|featured-img-inner|<img/.test(cards));
check('cards never mention review or draft items', !/fixture-review|fixture-draft|LEAKCHECK/.test(cards));
check('cards escape markup in titles', renderJournalCards([article('x', 'published', { title: 'A <b>bold</b> & "quoted" title' })]).includes('A &lt;b&gt;bold&lt;/b&gt; &amp; &quot;quoted&quot; title'));
check('no published articles renders no cards and no filters', renderJournalCards([]) === '' && renderJournalFilters([]) === '');
check('filter buttons follow published pillars only', renderJournalFilters(selected).includes('data-filter="journal"') && !renderJournalFilters(selected).includes('data-filter="index"'));

const html = '<div>\n  <!-- m:start -->\n  <!-- m:end -->\n</div>\n';
const once = replaceBetweenMarkers(html, 'm', '  <p>x</p>');
check('marker replacement fills the block', once.includes('<p>x</p>'));
check('marker replacement is idempotent', replaceBetweenMarkers(once, 'm', '  <p>x</p>') === once);
check('marker replacement can empty the block', replaceBetweenMarkers(once, 'm', '') === html);
check('missing markers throw', throws(() => replaceBetweenMarkers('<div></div>', 'm', 'x')));
check('duplicate markers throw', throws(() => replaceBetweenMarkers(`${html}${html}`, 'm', 'x')));
check('reversed markers throw', throws(() => replaceBetweenMarkers('<!-- m:end -->\n<!-- m:start -->\n', 'm', 'x')));

const siteXml = '<?xml version="1.0"?>\n<urlset>\n  <url><loc>https://squargraph.com/</loc></url>\n  <url><loc>https://squargraph.com/blog/hand-listed</loc></url>\n  <!-- journal:sitemap:start -->\n  <!-- journal:sitemap:end -->\n</urlset>\n';
const sm = buildSitemap(siteXml, selected);
const smLocs = [...sm.slice(sm.indexOf('journal:sitemap:start'), sm.indexOf('journal:sitemap:end')).matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
check('sitemap block lists exactly the published URLs', smLocs.join() === 'https://squargraph.com/blog/fixture-published,https://squargraph.com/blog/fixture-older', smLocs.join());
check('sitemap block is consistent with the index', smLocs.join() === index.entries.map((e) => `https://squargraph.com${e.url}`).join());
check('sitemap never mentions review or draft items', !/fixture-review|fixture-draft/.test(sm));
check('sitemap content outside the markers is untouched', sm.startsWith(siteXml.slice(0, siteXml.indexOf('  <!-- journal:sitemap:start')) ) && sm.endsWith('</urlset>\n'));
check('sitemap rebuild is idempotent', buildSitemap(sm, selected) === sm);
check('unpublishing removes the stale sitemap entry', !buildSitemap(sm, selectPublished(loadedOf(drf, rev))).includes('fixture-published'));
const dupe = buildSitemap(siteXml, selectPublished(loadedOf(article('hand-listed', 'published'))));
check('a URL already listed by hand is not duplicated', dupe.split('/blog/hand-listed').length === 2);

const stamped = stampGenerated('<!DOCTYPE html>\n<html lang="en"></html>');
check('stamp is placed right after the doctype', stamped.startsWith(`<!DOCTYPE html>\n${GENERATED_MARK}\n<html`) && isGeneratedPage(stamped));
check('unstamped pages are not generated pages', !isGeneratedPage('<!DOCTYPE html>\n<html></html>'));
check('stamping refuses output without a doctype', throws(() => stampGenerated('<html></html>')));
check('the template slug is protected', PROTECTED_PAGES.has(TEMPLATE_SLUG));

const real = await loadArticles();
const realOut = computeOutputs({ published: selectPublished(real), blogHtml: await readFile(path.join(root, 'blog.html'), 'utf8'), sitemapXml: await readFile(path.join(root, 'sitemap.xml'), 'utf8') });
check('computeOutputs is idempotent on the real site files', computeOutputs({ published: selectPublished(real), blogHtml: realOut.blogHtml, sitemapXml: realOut.sitemapXml }).blogHtml === realOut.blogHtml);

// ---- 2. Real repository: committed outputs are in sync and leak nothing --------------------------------------------
const checkReal = spawnSync('node', ['tools/build-articles.mjs', '--check'], { cwd: root, encoding: 'utf8', env: { ...process.env, SQUARGRAPH_ROOT: '' } });
check('committed outputs are in sync with content/articles', checkReal.status === 0, `\n${checkReal.stderr}`);
for (const { data } of real.filter((l) => l.data.status !== 'published')) {
  const surfaces = { 'blog.html': await readFile(path.join(root, 'blog.html'), 'utf8'), 'sitemap.xml': await readFile(path.join(root, 'sitemap.xml'), 'utf8'),
    'articles-index.json': await readFile(path.join(root, 'assets', 'data', 'articles-index.json'), 'utf8') };
  for (const [name, text] of Object.entries(surfaces)) check(`${data.status} article ${data.slug} is absent from ${name}`, !text.includes(data.slug) && !text.includes(data.title));
  check(`${data.status} article ${data.slug} has no generated page`, !(await exists(path.join(root, 'blog', `${data.slug}.html`))));
}
const ignore = await readFile(path.join(root, '.assetsignore'), 'utf8');
check('.assetsignore still excludes content/ and tools/', ignore.split(/\r?\n/).includes('content/') && ignore.split(/\r?\n/).includes('tools/'));
const intel = await readFile(path.join(root, 'intelligence.html'), 'utf8');
check('Intelligence page links to the Journal', /<a href="\/blog">/.test(intel));
check('Intelligence front page markers and contributor call exist', intel.includes('<!-- journal:front:start -->') && intel.includes('<!-- journal:front:end -->') && intel.includes('id="write-for-us"') && intel.includes('mailto:squargraph@gmail.com'));

// ---- 3. Throwaway site: build, rerun, demote, drift, reserved slug --------------------------------------------------
const tmp = await mkdtemp(path.join(tmpdir(), 'sq-journal-'));
try {
  for (const d of ['blog', 'assets/data', 'content/articles', 'assets/images/journal']) await mkdir(path.join(tmp, d), { recursive: true });
  for (const f of ['blog.html', 'intelligence.html', 'sitemap.xml', 'audit.html', '.assetsignore', 'saurabh-sohan-singh.html']) await copyFile(path.join(root, f), path.join(tmp, f));
  await copyFile(path.join(root, 'blog', `${TEMPLATE_SLUG}.html`), path.join(tmp, 'blog', `${TEMPLATE_SLUG}.html`));
  const put = (a) => writeFile(path.join(tmp, 'content', 'articles', `${a.slug}.json`), JSON.stringify(a, null, 2));
  for (const a of [pub, rev, drf]) await put(a);
  const build = (...a) => spawnSync('node', ['tools/build-articles.mjs', ...a], { cwd: root, encoding: 'utf8', env: { ...process.env, SQUARGRAPH_ROOT: tmp } });
  const snap = async () => hash((await Promise.all(['blog.html', 'sitemap.xml', 'assets/data/articles-index.json', 'blog/fixture-published.html'].map((f) => readFile(path.join(tmp, f), 'utf8').catch(() => 'MISSING')))).join('\u0000'));
  const read = (f) => readFile(path.join(tmp, f), 'utf8');
  const templateBefore = await read(`blog/${TEMPLATE_SLUG}.html`);

  const b1 = build();
  check('build succeeds', b1.status === 0, `\n${b1.stderr}${b1.stdout}`);
  check('published article page is written and indexable', (await exists(path.join(tmp, 'blog', 'fixture-published.html'))) && (await read('blog/fixture-published.html')).includes('content="index, follow"'));
  check('review page is not written', !(await exists(path.join(tmp, 'blog', 'fixture-review.html'))));
  check('draft page is not written', !(await exists(path.join(tmp, 'blog', 'fixture-draft.html'))));
  const files = (await readdir(tmp, { recursive: true })).filter((f) => /fixture-(review|draft)/.test(f) && !f.startsWith('content'));
  check('no review or draft file anywhere outside content/', files.length === 0, files.join());
  const built = JSON.parse(await read('assets/data/articles-index.json'));
  check('built index holds only the published article', built.entries.length === 1 && built.entries[0].slug === 'fixture-published');
  const blogOut = await read('blog.html');
  check('built blog.html shows the published card only', blogOut.includes('data-journal-slug="fixture-published"') && !/fixture-review|fixture-draft|LEAKCHECK/.test(blogOut));
  check('built blog.html keeps every existing card', blogOut.includes('The positioning trap') && blogOut.includes('Consistency is not the goal') && blogOut.includes('id="newsletter-form"'));
  const sitemapOut = await read('sitemap.xml');
  check('built sitemap lists the published URL once and nothing unpublished', sitemapOut.split('/blog/fixture-published<').length === 2 && !/fixture-review|fixture-draft/.test(sitemapOut));
  check('template page is untouched', (await read(`blog/${TEMPLATE_SLUG}.html`)) === templateBefore);
  check('--check passes after a build', build('--check').status === 0);

  const first = await snap();
  const b2 = build(); const b3 = build('--write-sitemap');
  check('rerun succeeds', b2.status === 0 && b3.status === 0);
  check('rerun produces byte-identical output', (await snap()) === first);

  await writeFile(path.join(tmp, 'assets', 'data', 'articles-index.json'), '{"entries":[{"slug":"tampered"}]}\n');
  const drift = build('--check');
  check('--check fails on a stale index', drift.status === 1 && /articles-index\.json is out of date/.test(drift.stderr));
  check('rebuild repairs the index', build().status === 0 && (await snap()) === first);
  await writeFile(path.join(tmp, 'blog', 'fixture-review.html'), '<html>leak</html>');
  const leak = build('--check');
  check('--check fails when a non-published article has a page', leak.status === 1 && /fixture-review\.html exists but the article is not published/.test(leak.stderr));
  check('rebuild removes the leaked page', build().status === 0 && !(await exists(path.join(tmp, 'blog', 'fixture-review.html'))));

  // Source-file deletion: publish, delete the JSON, and the generated page must not outlive it.
  const orphan = article('fixture-orphan', 'published');
  await put(orphan);
  await writeFile(path.join(tmp, 'blog', 'hand-written.html'), '<!DOCTYPE html>\n<html><body>hand-written page</body></html>\n');
  const handBefore = await read('blog/hand-written.html');
  check('publishing a second article builds cleanly', build().status === 0);
  const orphanPage = await read('blog/fixture-orphan.html').catch(() => '');
  check('generated page exists and carries the ownership stamp', orphanPage.includes(GENERATED_MARK) && orphanPage.includes('content="index, follow"'));
  check('both published articles are indexed', JSON.parse(await read('assets/data/articles-index.json')).entries.map((e) => e.slug).sort().join() === 'fixture-orphan,fixture-published');
  check('--check ignores unstamped hand-written pages', build('--check').status === 0);
  await rm(path.join(tmp, 'content', 'articles', 'fixture-orphan.json'));
  const orphanCheck = build('--check');
  check('--check fails on an orphaned generated page with a useful error', orphanCheck.status === 1 && /blog\/fixture-orphan\.html is an orphaned generated page: content\/articles\/fixture-orphan\.json no longer exists/.test(orphanCheck.stderr), orphanCheck.stderr);
  check('--check does not delete anything', await exists(path.join(tmp, 'blog', 'fixture-orphan.html')));
  const afterDelete = build();
  check('rebuild after source deletion succeeds and reports the removal', afterDelete.status === 0 && /removed 1 stale page/.test(afterDelete.stdout), afterDelete.stderr + afterDelete.stdout);
  check('orphaned page is gone', !(await exists(path.join(tmp, 'blog', 'fixture-orphan.html'))));
  check('orphan left the index, cards and sitemap', !(await read('assets/data/articles-index.json')).includes('fixture-orphan') && !(await read('blog.html')).includes('fixture-orphan') && !(await read('sitemap.xml')).includes('fixture-orphan'));
  check('still-published article survives the orphan cleanup', (await exists(path.join(tmp, 'blog', 'fixture-published.html'))) && (await read('blog.html')).includes('fixture-published'));
  check('unstamped hand-written page survives', (await read('blog/hand-written.html')) === handBefore);
  check('template page survives', (await read(`blog/${TEMPLATE_SLUG}.html`)) === templateBefore);
  check('--check passes after orphan cleanup', build('--check').status === 0);
  const afterOrphan = await snap();
  check('rerun after orphan cleanup is byte-identical', build().status === 0 && (await snap()) === afterOrphan);

  await put({ ...pub, status: 'review', datePublished: null, dateModified: null });
  check('demoting to review rebuilds cleanly', build().status === 0);
  check('demoted article page is removed', !(await exists(path.join(tmp, 'blog', 'fixture-published.html'))));
  check('demoted article leaves the index, cards and sitemap', JSON.parse(await read('assets/data/articles-index.json')).entries.length === 0 && !(await read('blog.html')).includes('fixture-published') && !(await read('sitemap.xml')).includes('fixture-published'));
  check('template page still untouched after demotion', (await read(`blog/${TEMPLATE_SLUG}.html`)) === templateBefore);

  await put({ ...pub, slug: TEMPLATE_SLUG });
  await rm(path.join(tmp, 'content', 'articles', 'fixture-published.json'));
  const reserved = build();
  check('reserved template slug is refused', reserved.status === 1 && /reserved/.test(reserved.stderr));
  check('reserved slug build left the template untouched', (await read(`blog/${TEMPLATE_SLUG}.html`)) === templateBefore);

  // Protected pages are never removed, even if one carries the ownership stamp and has no source JSON.
  await rm(path.join(tmp, 'content', 'articles', `${TEMPLATE_SLUG}.json`), { force: true });
  const markedTemplate = stampGenerated(templateBefore);
  await writeFile(path.join(tmp, 'blog', `${TEMPLATE_SLUG}.html`), markedTemplate);
  check('a stamped protected page is not reported as an orphan', build('--check').status === 0);
  check('a stamped protected page survives a rebuild', build().status === 0 && (await read(`blog/${TEMPLATE_SLUG}.html`)) === markedTemplate);
} finally { await rm(tmp, { recursive: true, force: true }); }

console.log(failures ? `${failures} failure(s)` : 'Journal integration regression passed.');
process.exit(failures ? 1 : 0);
