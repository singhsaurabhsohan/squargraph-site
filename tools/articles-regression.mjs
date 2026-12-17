import { writeFile, readFile, rm, readdir } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { root, validateArticle, renderArticle, inline } from './lib/articles.mjs';

let failures = 0;
const check = (name, cond, detail = '') => { if (!cond) { failures++; console.error(`FAIL ${name} ${detail}`); } };

const base = () => ({
  slug: 'regression-sample', status: 'published', pillar: 'Journal',
  title: 'A sample article for pipeline regression tests',
  description: 'A regression fixture describing how the publishing pipeline validates sources, dates, links and disclosure rules.',
  shortAnswer: 'The pipeline validates sources, dates and disclosure before anything is published [S1].',
  body: [{ type: 'h2', text: 'First' }, { type: 'p', text: 'Claim one [S2] with a [link](/audit).' }, { type: 'ul', items: ['Point [S3]'] }],
  methodology: 'Sources were opened and read on the access date.', disclosure: 'SQUARGRAPH sells brand services and is the publisher.',
  author: { name: 'SQUARGRAPH™ Editorial', url: '/intelligence', role: 'Editorial team' },
  datePublished: '2026-11-28', dateModified: '2026-11-28', lastVerified: '2026-11-28',
  sources: [1, 2, 3].map((n) => ({ title: `Source ${n}`, url: `https://example.com/${n}`, publisher: 'Example', accessed: '2026-11-28', establishes: 'A fixture claim.' })),
  cta: { text: 'Next step.', label: 'Brand Growth Audit', href: '/audit' }
});
const now = new Date('2026-11-29T00:00:00Z');
const run = (mut) => { const a = base(); mut(a); return validateArticle(a, { now }); };

check('valid article passes', (await run(() => {})).errors.length === 0, JSON.stringify((await run(() => {})).errors));
const bad = {
  'missing methodology': (a) => { delete a.methodology; },
  'em dash': (a) => { a.body[1].text += ' — dash'; },
  'uncited source': (a) => { a.body[2].items = ['No citation here']; },
  'unresolved citation': (a) => { a.body[1].text += ' [S9]'; },
  'audit price': (a) => { a.body[1].text = 'The Brand Growth Audit costs ₹9,999 [S2] [S3].'; },
  'unmethodical best claim': (a) => { a.title = 'Best 10 branding agencies in a city'; },
  'stale verification': (a) => { a.lastVerified = '2026-03-01'; },
  'broken internal link': (a) => { a.body[1].text += ' [x](/does-not-exist)'; },
  'guarantee language': (a) => { a.body[1].text += ' This guarantees leads [S2].'; },
  'fewer than three sources': (a) => { a.sources.pop(); },
  'raw html': (a) => { a.body[1].text += ' <b>x</b>'; },
  'index without squargraph disclosure': (a) => { a.pillar = 'Index'; a.disclosure = 'None.'; }
};
for (const [name, mut] of Object.entries(bad)) check(`rejects ${name}`, (await run(mut)).errors.length > 0);
check('draft may omit dates and sources', (await run((a) => { a.status = 'draft'; delete a.datePublished; delete a.dateModified; delete a.lastVerified; a.sources = []; a.body[1].text = 'Draft text.'; a.body[2].items = ['x']; a.shortAnswer = 'Draft answer.'; })).errors.length === 0);

const pub = await renderArticle(base());
check('published page is indexable', pub.includes('content="index, follow"'));
const ld = JSON.parse(pub.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]);
check('JSON-LD has BlogPosting and BreadcrumbList', ld['@graph'].map((n) => n['@type']).join() === 'BlogPosting,BreadcrumbList');
check('canonical set', pub.includes('rel="canonical" href="https://squargraph.com/blog/regression-sample"'));
check('shared nav and footer present', pub.includes('id="nav"') && pub.includes('site-footer'));
check('no em dash in output', !pub.includes('—'));
check('sources rendered with anchors', pub.includes('id="source-3"') && pub.includes('href="#source-1"'));
const draft = await renderArticle({ ...base(), status: 'draft' });
check('draft renders noindex even without preview', draft.includes('noindex, nofollow'));
const prev = await renderArticle(base(), { preview: true });
check('preview is noindex with banner', prev.includes('noindex, nofollow') && prev.includes('draft-banner'));
check('inline escapes html', inline('a <script> & b').includes('&lt;script&gt;'));

const ignore = await readFile(path.join(root, '.assetsignore'), 'utf8');
check('.assetsignore excludes content/', ignore.split(/\r?\n/).includes('content/'));
const refuse = spawnSync('node', ['tools/build-articles.mjs', '--preview', path.join(root, 'blog')], { cwd: root, encoding: 'utf8' });
check('preview inside repo is refused', refuse.status === 1 && /outside the repository/.test(refuse.stderr));

// A rendered published page must satisfy the existing site validator.
const probe = path.join(root, 'blog', 'zz-regression-sample.html');
try {
  await writeFile(probe, pub);
  const v = spawnSync('node', ['tools/validate-site.mjs'], { cwd: root, encoding: 'utf8' });
  check('existing site validator accepts rendered article', v.status === 0, `\n${v.stdout}\n${v.stderr}`);
} finally { await rm(probe, { force: true }); }
const leftovers = (await readdir(path.join(root, 'blog'))).filter((f) => f.startsWith('zz-'));
check('no probe file left behind', leftovers.length === 0);

console.log(failures ? `${failures} failure(s)` : 'Article pipeline regression passed.');
process.exit(failures ? 1 : 0);
