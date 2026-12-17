// SQUARGRAPH article pipeline: schema validation and static rendering.
// No dependencies. Drafts are never rendered into the deployable tree.
import { readFile, readdir, access } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// SQUARGRAPH_ROOT lets the regression tests build against a throwaway copy of the site instead of the working tree.
export const root = process.env.SQUARGRAPH_ROOT ? path.resolve(process.env.SQUARGRAPH_ROOT) : path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const STATUSES = ['draft', 'review', 'published'];
export const PILLARS = ['Journal', 'Intelligence', 'Index'];
const ISO = /^\d{4}-\d{2}-\d{2}$/;
const EM_DASH = '—';

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function inline(text) {
  let t = esc(text);
  t = t.replace(/\[S(\d+)\]/g, (_, n) => `<sup class="cite"><a href="#source-${n}" aria-label="Source ${n}">${n}</a></sup>`);
  t = t.replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+|\/[^)\s]*)\)/g, (_, label, url) =>
    `<a href="${url}"${/^https?:/.test(url) ? ' rel="noopener"' : ''}>${label}</a>`);
  return t.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
}

export const fmtDate = (iso) => new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'long', year: 'numeric' });

function strings(value, out = []) {
  if (typeof value === 'string') out.push(value);
  else if (Array.isArray(value)) value.forEach((v) => strings(v, out));
  else if (value && typeof value === 'object') Object.values(value).forEach((v) => strings(v, out));
  return out;
}

export const absoluteUrl = (u) => (/^https?:\/\//.test(u) ? u : `https://squargraph.com${u}`);
async function exists(p) { try { await access(p); return true; } catch { return false; } }

export async function routeExists(href) {
  const clean = href.split('#')[0].split('?')[0].replace(/\/$/, '') || '/';
  if (clean === '/') return true;
  const rel = clean.replace(/^\//, '');
  return (await exists(path.join(root, rel, 'index.html'))) || (await exists(path.join(root, `${rel}.html`)));
}

export function ageInDays(iso, now = new Date()) {
  return Math.floor((now - new Date(`${iso}T00:00:00Z`)) / 86400000);
}

/** Returns { errors, warnings } for one article object. */
export async function validateArticle(a, { now = new Date(), allSlugs = new Set() } = {}) {
  const errors = [];
  const warnings = [];
  const id = a.slug || '(no slug)';
  const err = (m) => errors.push(`${id}: ${m}`);
  const warn = (m) => warnings.push(`${id}: ${m}`);

  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(a.slug || '')) err('slug must be kebab-case');
  if (!STATUSES.includes(a.status)) err(`status must be one of ${STATUSES.join(', ')}`);
  if (!PILLARS.includes(a.pillar)) err(`pillar must be one of ${PILLARS.join(', ')}`);
  if (!a.title || a.title.length > 70) err('title required, max 70 characters');
  if (!a.description || a.description.length < 70 || a.description.length > 170) err('description must be 70-170 characters');
  if (a.image) {
    if (!/^\/assets\/images\/journal\/[a-z0-9-]+\.(webp|png|jpg)$/.test(a.image)) err('image must be a file under /assets/images/journal/');
    else if (!(await exists(path.join(root, a.image)))) err(`image file not found: ${a.image}`);
    if (!a.imageAlt || a.imageAlt.length < 20) err('imageAlt (a real description of the image, 20+ characters) is required with image');
  }
  for (const b of Array.isArray(a.body) ? a.body : []) {
    if (b.type !== 'figure') continue;
    if (!/^\/assets\/images\/journal\/[a-z0-9-]+\.(webp|png|jpg)$/.test(b.src || '')) err('figure src must be a file under /assets/images/journal/');
    else if (!(await exists(path.join(root, b.src)))) err(`figure file not found: ${b.src}`);
    if (!b.alt || b.alt.length < 20) err('figure alt (20+ characters) is required');
  }
  if (!a.shortAnswer) err('shortAnswer (opening that answers the reader question) is required');
  if (!Array.isArray(a.body) || a.body.length < 3) err('body needs at least 3 blocks');
  if (!a.methodology) err('methodology is required');
  if (!a.disclosure) err('disclosure is required (state SQUARGRAPH commercial interest)');
  if (!a.author || !a.author.name || !a.author.url) err('author {name,url} is required');
  if (a.author && a.author.url && !(await routeExists(a.author.url))) err(`author url ${a.author.url} does not resolve`);

  for (const f of ['datePublished', 'dateModified', 'lastVerified']) {
    if (a.status === 'published' && !ISO.test(a[f] || '')) err(`${f} (YYYY-MM-DD) required when published`);
    else if (a[f] && !ISO.test(a[f])) err(`${f} must be YYYY-MM-DD`);
  }
  if (a.datePublished && a.dateModified && a.dateModified < a.datePublished) err('dateModified precedes datePublished');
  if (a.lastVerified && ISO.test(a.lastVerified)) {
    const age = ageInDays(a.lastVerified, now);
    if (age > 180) (a.status === 'published' ? err : warn)(`sources last verified ${age} days ago; re-verify before publishing`);
    else if (age > 120) warn(`sources last verified ${age} days ago; refresh due soon`);
  }

  const sources = Array.isArray(a.sources) ? a.sources : [];
  if (a.status !== 'draft' && sources.length < 3) err('at least 3 sources required beyond draft');
  sources.forEach((s, i) => {
    for (const f of ['title', 'url', 'publisher', 'accessed', 'establishes']) if (!s[f]) err(`source ${i + 1} missing ${f}`);
    if (s.url && !/^https:\/\//.test(s.url)) err(`source ${i + 1} url must be https`);
    if (s.accessed && !ISO.test(s.accessed)) err(`source ${i + 1} accessed must be YYYY-MM-DD`);
  });

  const text = strings([a.shortAnswer, a.body, a.methodology, a.disclosure, a.title, a.description, a.cta]);
  const joined = text.join('\n');
  if (joined.includes(EM_DASH) || strings(sources).some((s) => s.includes(EM_DASH))) err('em dash found (site style forbids it)');
  if (/<[a-z][^>]*>/i.test(joined)) err('raw HTML is not allowed in content strings');

  const cited = new Set([...joined.matchAll(/\[S(\d+)\]/g)].map((m) => Number(m[1])));
  for (const n of cited) if (n < 1 || n > sources.length) err(`citation [S${n}] has no matching source`);
  if (a.status !== 'draft') sources.forEach((_, i) => { if (!cited.has(i + 1)) err(`source ${i + 1} is never cited in the text`); });

  // Integrity rules from the editorial brief.
  if (/Brand Growth Audit[^.\n]{0,80}(₹|\bRs\.?\s|\bINR\b)/i.test(joined)) err('Brand Growth Audit price is unverified; remove the amount');
  if (/\b(guarantee[sd]?|will rank|first page of google)\b/i.test(joined)) err('outcome guarantee language is not allowed');
  if (/\b(top|best)\s*\d*\b/i.test(`${a.title} ${a.description}`) && !a.rankingMethodology)
    err('title or description makes a best/top claim but no rankingMethodology is provided');
  if (a.pillar === 'Index' && !/SQUARGRAPH/.test(a.disclosure || '')) err('Index articles must disclose SQUARGRAPH involvement');

  const links = [...joined.matchAll(/\]\((\/[^)\s]*)\)/g)].map((m) => m[1]);
  if (a.cta && a.cta.href) links.push(a.cta.href);
  (a.related || []).forEach((r) => links.push(r));
  for (const href of links) if (!(await routeExists(href)) && !allSlugs.has(href.replace(/^\/blog\//, ''))) err(`internal link ${href} does not resolve`);

  return { errors, warnings };
}

const EXTRA_CSS = `
    .article-body .eyebrow{font-size:12px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:var(--accentmuted);margin-bottom:14px;display:block}
    .article-body h2{font-size:clamp(22px,2.6vw,28px);font-weight:500;line-height:1.2;margin:44px 0 16px;color:var(--textprimary)}
    .article-body h3{font-size:18px;font-weight:600;margin:28px 0 10px;color:var(--textprimary)}
    .article-body ul,.article-body ol{margin:0 0 20px 22px;color:var(--textsecondary);font-size:16px}
    .article-body li{margin-bottom:8px}
    .article-short{border-left:3px solid var(--accent);padding:4px 0 4px 18px;margin:0 0 32px}
    .article-short p{color:var(--textprimary);font-size:17px;margin:0}
    .article-callout{background:var(--warmgray);border-radius:8px;padding:18px 20px;margin:0 0 24px}
    .article-callout p{margin:0;font-size:15px}
    .article-callout strong{color:var(--textprimary)}
    .article-table{width:100%;overflow-x:auto;margin:0 0 28px}
    .article-table table{border-collapse:collapse;width:100%;font-size:14px;min-width:520px}
    .article-table caption{text-align:left;font-size:13px;color:var(--textsecondary);padding-bottom:8px}
    .article-table th,.article-table td{border-bottom:1px solid var(--bordergray);padding:10px 12px;text-align:left;vertical-align:top;color:var(--textsecondary)}
    .article-table th{color:var(--textprimary);font-weight:600}
    .article-sources ol{font-size:14px}
    .article-sources li{margin-bottom:14px}
    .article-sources .src-meta{display:block;font-size:13px}
    .article-next{border-top:1px solid var(--bordergray);margin-top:48px;padding-top:24px}
    .draft-banner{position:fixed;top:0;left:0;right:0;z-index:9999;background:#B48A4A;color:#1A1714;font-size:13px;font-weight:700;text-align:center;padding:6px}
    sup.cite a{border-bottom:none;font-size:11px;padding:0 1px}
`;

function renderBlock(b) {
  switch (b.type) {
    case 'h2': return `<h2>${inline(b.text)}</h2>`;
    case 'h3': return `<h3>${inline(b.text)}</h3>`;
    case 'p': return `<p>${inline(b.text)}</p>`;
    case 'ul': return `<ul>${b.items.map((i) => `<li>${inline(i)}</li>`).join('')}</ul>`;
    case 'ol': return `<ol>${b.items.map((i) => `<li>${inline(i)}</li>`).join('')}</ol>`;
    case 'callout': return `<div class="article-callout"><p><strong>${inline(b.label)}</strong> ${inline(b.text)}</p></div>`;
    case 'table': return `<div class="article-table" role="region" aria-label="${esc(b.caption || 'Comparison table')}" tabindex="0"><table>${b.caption ? `<caption>${inline(b.caption)}</caption>` : ''}<thead><tr>${b.head.map((h) => `<th scope="col">${inline(h)}</th>`).join('')}</tr></thead><tbody>${b.rows.map((r) => `<tr>${r.map((c) => `<td>${inline(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
    case 'figure': return `<figure class="article-figure" style="margin:8px 0 28px"><img src="${esc(b.src)}" width="${b.width || 1600}" height="${b.height || 900}" alt="${esc(b.alt)}" loading="lazy" decoding="async" style="display:block;width:100%;height:auto;border-radius:8px" />${b.caption ? `<figcaption style="font-size:13px;color:var(--textsecondary);padding-top:8px">${inline(b.caption)}</figcaption>` : ''}</figure>`;
    default: throw new Error(`unknown block type ${b.type}`);
  }
}

export function readingMinutes(a) {
  const words = strings([a.shortAnswer, a.body, a.methodology, a.disclosure]).join(' ').split(/\s+/).length;
  return Math.max(1, Math.round(words / 210));
}

export async function renderArticle(a, { preview = false } = {}) {
  const tpl = await readFile(path.join(root, 'blog', 'why-execution-matters.html'), 'utf8');
  const [pre, rest] = tpl.split('<main class="article-body">');
  const post = rest.split('</main>').slice(1).join('</main>');
  const url = `https://squargraph.com/blog/${a.slug}`;
  const image = 'https://squargraph.com/assets/images/social/og-v20260720/og-blog-v20260720.webp';
  const imageAlt = a.imageAlt || 'SQUARGRAPH™ Journal article';
  const robots = preview || a.status !== 'published' ? 'noindex, nofollow' : 'index, follow';
  const title = `${a.title} | SQUARGRAPH™`;
  const ld = { '@context': 'https://schema.org', '@graph': [
    { '@type': 'BlogPosting', '@id': `${url}#article`, mainEntityOfPage: { '@type': 'WebPage', '@id': url }, headline: a.title, description: a.description, image,
      datePublished: a.datePublished, dateModified: a.dateModified,
      author: { '@type': 'Person', '@id': 'https://squargraph.com/saurabh-sohan-singh#person', name: a.author.name, url: `https://squargraph.com${a.author.url}` },
      publisher: { '@type': 'Organization', '@id': 'https://squargraph.com/#organization', name: 'SQUARGRAPH™', logo: { '@type': 'ImageObject', url: 'https://squargraph.com/logo-g-v2.webp' } } },
    { '@type': 'BreadcrumbList', itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Intelligence', item: 'https://squargraph.com/intelligence' },
      { '@type': 'ListItem', position: 2, name: a.title, item: url } ] } ] };

  let head = pre
    .replace(/<title>[^<]*<\/title>/, `<title>${esc(title)}</title>`)
    .replace(/<meta name="description" content="[^"]*" \/>/, `<meta name="description" content="${esc(a.description)}" />`)
    .replace(/<link rel="canonical" href="[^"]*" \/>/, `<link rel="canonical" href="${url}" />`)
    .replace(/<meta name="robots" content="[^"]*" \/>/, `<meta name="robots" content="${robots}" />`)
    .replace(/(<meta property="og:title" content=")[^"]*(" \/>)/, `$1${esc(title)}$2`)
    .replace(/(<meta property="og:description" content=")[^"]*(" \/>)/, `$1${esc(a.description)}$2`)
    .replace(/(<meta property="og:url" content=")[^"]*(" \/>)/, `$1${url}$2`)
    .replace(/(<meta property="og:image" content=")[^"]*(" \/>)/, `$1${image}$2`)
    .replace(/(<meta property="og:image:alt" content=")[^"]*(" \/>)/, `$1${esc(imageAlt)}$2`)
    .replace(/(<meta name="twitter:title" content=")[^"]*(" \/>)/, `$1${esc(title)}$2`)
    .replace(/(<meta name="twitter:description" content=")[^"]*(" \/>)/, `$1${esc(a.description)}$2`)
    .replace(/(<meta name="twitter:image" content=")[^"]*(" \/>)/, `$1${image}$2`)
    .replace(/(<meta name="twitter:image:alt" content=")[^"]*(" \/>)/, `$1${esc(imageAlt)}$2`)
    .replace(/<script type="application\/ld\+json">[\s\S]*?<\/script>/, `<script type="application/ld+json">\n${JSON.stringify(ld, null, 2)}\n</script>`)
    .replace('</style>', `${EXTRA_CSS}  </style>`);

  const dates = [a.datePublished ? `Published ${fmtDate(a.datePublished)}` : 'Unpublished draft',
    a.dateModified ? `Updated ${fmtDate(a.dateModified)}` : null,
    a.lastVerified ? `Sources last verified ${fmtDate(a.lastVerified)}` : null, `${readingMinutes(a)} min read`].filter(Boolean).join(' · ');
  const sources = (a.sources || []).map((s, i) => `<li id="source-${i + 1}"><a href="${esc(s.url)}" rel="noopener">${esc(s.title)}</a>, ${esc(s.publisher)}${s.date ? `, ${esc(s.date)}` : ''}. <span class="src-meta">Accessed ${fmtDate(s.accessed)}. Establishes: ${esc(s.establishes)}${s.limitation ? ` Limits: ${esc(s.limitation)}` : ''}</span></li>`).join('');
  const cta = a.cta ? `<div class="article-next"><h2>${inline(a.cta.heading || 'A useful next step')}</h2><p>${inline(a.cta.text)} <a href="${esc(a.cta.href)}">${esc(a.cta.label)}</a></p></div>` : '';

  const main = `<main class="article-body">
  ${preview ? '<div class="draft-banner">DRAFT PREVIEW. Not published, not indexable.</div>' : ''}
  <a href="/intelligence" class="back">← Back to Intelligence</a>
  <span class="eyebrow">${esc(a.pillar)}</span>
  <h1>${esc(a.title)}</h1>
  <p class="article-byline">Written by <a href="${esc(a.author.url)}">${esc(a.author.name)}</a>${a.author.role ? `, ${esc(a.author.role)}` : ''}. ${dates}</p>
  ${a.image ? `<figure class="article-cover" style="margin:24px 0 8px"><img src="${esc(a.image)}" width="1600" height="900" alt="${esc(a.imageAlt)}" decoding="async" style="display:block;width:100%;height:auto;border-radius:8px" /></figure>` : ''}
  <div class="article-short"><p>${inline(a.shortAnswer)}</p></div>
  ${a.body.map(renderBlock).join('\n  ')}
  <h2>How this was researched</h2>
  <p>${inline(a.methodology)}</p>
  <h2>Disclosure</h2>
  <p>${inline(a.disclosure)}</p>
  <section class="article-sources" aria-labelledby="sources-h"><h2 id="sources-h">Sources</h2><ol>${sources}</ol></section>
  ${cta}
</main>`;
  return `${head}${main}${post}`;
}

export async function loadArticles() {
  const dir = path.join(root, 'content', 'articles');
  const out = [];
  for (const f of (await readdir(dir)).filter((n) => n.endsWith('.json')).sort()) {
    out.push({ file: f, data: JSON.parse(await readFile(path.join(dir, f), 'utf8')) });
  }
  return out;
}
