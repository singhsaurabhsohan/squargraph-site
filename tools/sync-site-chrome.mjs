import { readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const navReference = await readFile(path.join(root, 'components/navigation.html.reference'), 'utf8');
const footerReference = await readFile(path.join(root, 'components/footer.html.reference'), 'utf8');

const excludedDirectories = new Set(['.git', 'node_modules', 'supabase', 'tools', 'components', 'assets']);

async function collect(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    if (entry.name.startsWith('.') && entry.name !== '.well-known') continue;
    const absolute = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      if (!excludedDirectories.has(entry.name)) files.push(...await collect(absolute));
    } else if (entry.isFile() && entry.name.endsWith('.html')) {
      files.push(absolute);
    }
  }
  return files;
}

function currentFor(relative) {
  const normalized = relative.replaceAll('\\', '/').toLowerCase();
  if (normalized === 'index.html') return 'HOME_CURRENT';
  if (normalized === 'project-direction/index.html') return 'PROJECT_CURRENT';
  if (normalized.startsWith('work/')) return 'WORK_CURRENT';
  if (normalized === 'capabilities/index.html') return 'CAPABILITIES_CURRENT';
  if (normalized === 'engagements/index.html' || /^(discovery|audit|audit-results|brand-foundation-sprint|websites-digital-experiences|growth-partner)\.html$/.test(normalized)) return 'ENGAGEMENTS_CURRENT';
  if (normalized === 'intelligence.html' || normalized === 'blog.html' || normalized.startsWith('blog/')) return 'INTELLIGENCE_CURRENT';
  if (normalized === 'studio/index.html' || normalized === 'saurabh-sohan-singh.html' || normalized === 'ai-disclosure.html' || normalized.startsWith('partners/') || normalized.startsWith('careers/')) return 'STUDIO_CURRENT';
  return '';
}

function renderNav(current) {
  return navReference.replace(/\{\{([A-Z_]+)\}\}/g, (_, token) => token === current ? ' aria-current="page"' : '');
}

// Retire the installed-app presentation and keep a single shared responsive stylesheet.
function ensureWebsiteHead(html) {
  if (!/<nav\b[^>]*id="nav"/i.test(html) || !/<\/head>/i.test(html)) return html;
  html = html.replace(/^[ \t]*<link[^>]*(?:rel="manifest"|href="[^\"]*app-shell\.css)[^>]*>\r?\n?/gmi, '');
  html = html.replace(/^[ \t]*<meta[^>]*name="(?:mobile-web-app-capable|apple-mobile-web-app-[^\"]+)"[^>]*>\r?\n?/gmi, '');
  if (!html.includes('/assets/css/responsive.css')) {
    html = html.replace(/<\/head>/i, '  <link rel="stylesheet" href="/assets/css/responsive.css?v=20261207" />\n</head>');
  }
  html = html.replace(/assets\/js\/core\.js\?[^"\s]+/g, 'assets/js/core.js?v=20261207');
  return html;
}

// Match the whole menu, including nested quick-action containers. A non-greedy
// div regex leaves orphaned buttons and closing tags on the second sync.
function replaceNavigation(html, navigation) {
  const start = html.search(/<nav\b[^>]*id="nav"/i);
  const menu = /<div\b[^>]*id="mob-menu"[^>]*>/i.exec(html.slice(start));
  if (start < 0 || !menu) return html;
  const menuStart = start + menu.index;
  const tags = /<\/?div\b[^>]*>/gi;
  tags.lastIndex = menuStart;
  let depth = 0, end = 0, match;
  while ((match = tags.exec(html))) {
    depth += /^<\//.test(match[0]) ? -1 : 1;
    if (depth === 0) { end = tags.lastIndex; break; }
  }
  if (!end) throw new Error('Unclosed mobile menu');
  const oldTabs = /^\s*<nav\b[^>]*id="app-tabbar"[^>]*>[\s\S]*?<\/nav>/i.exec(html.slice(end));
  if (oldTabs) end += oldTabs[0].length;
  return html.slice(0, start) + navigation + html.slice(end);
}

const replacements = [
  [/href="\/#work"/g, 'href="/work/"'],
  [/href="\/#capabilities"/g, 'href="/capabilities/"'],
  [/href="\/#growth-ecosystem"/g, 'href="/capabilities/#growth-ecosystem"'],
  [/href="\/#studio"/g, 'href="/studio/"'],
  [/href="\/#approach"/g, 'href="/studio/#approach"'],
  [/href="\/#Engagements"/g, 'href="/engagements/"']
];

let changed = 0;
for (const file of await collect(root)) {
  const relative = path.relative(root, file);
  const normalized = relative.replaceAll('\\', '/').toLowerCase();
  let html = await readFile(file, 'utf8');
  const original = html;

  if (normalized === 'project-direction/index.html') {
    html = html.replace(/<header\b[^>]*class="finder-header"[^>]*>[\s\S]*?<\/header>/i, renderNav('PROJECT_CURRENT').trim());
    if (!/<footer\b[^>]*class="[^"]*site-footer/i.test(html)) {
      html = html.replace('</main>', `</main>\n\n${footerReference.trim()}`);
    }
  }

  if (/<nav\b[^>]*id="nav"/i.test(html) && /<div\b[^>]*id="mob-menu"/i.test(html)) {
    html = replaceNavigation(html, renderNav(currentFor(relative)).trim());
  }
  if (relative.replaceAll('\\', '/') === '404.html' && !/<nav\b[^>]*id="nav"/i.test(html)) {
    html = html.replace(/\s*<a href="\/" class="brand"[\s\S]*?<\/a>/i, '');
    html = html.replace('<body>', `<body>\n<a href="#main-content" class="skip-link">Skip to main content</a>\n${renderNav('')}`);
    html = html.replace('<main class="error-main">', '<main class="error-main" id="main-content">');
  }
  if (/<footer\b[^>]*class="[^"]*site-footer/i.test(html)) {
    html = html.replace(/<footer\b[^>]*class="[^"]*site-footer[^"]*"[^>]*>[\s\S]*?<\/footer>/i, footerReference.trim());
  }
  html = html.replace(/\s*<meta\s+name="keywords"[^>]*\/?>\s*/gi, '\n');
  replacements.forEach(([pattern, value]) => { html = html.replace(pattern, value); });
  html = ensureWebsiteHead(html);

  if (html !== original) {
    await writeFile(file, html, 'utf8');
    changed += 1;
  }
}

console.log(`Synchronized navigation and footer in ${changed} HTML files.`);
