import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFile, writeFile, mkdir, mkdtemp, rm, copyFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

// Existing installs must retire without deleting another application's caches
// or intercepting requests made by forms and payment flows.
const handlers = new Map();
const deleted = [];
let unregistered = false, skipped = false;
vm.runInNewContext(await readFile(new URL('../sw.js', import.meta.url), 'utf8'), {
  self: {
    addEventListener: (name, handler) => handlers.set(name, handler),
    skipWaiting: async () => { skipped = true; },
    registration: { unregister: async () => { unregistered = true; } }
  },
  caches: {
    keys: async () => ['sq-pwa-v1-static', 'sq-pwa-v2-pages', 'unrelated-cache'],
    delete: async (key) => { deleted.push(key); }
  }
});
async function dispatch(name) {
  let pending;
  handlers.get(name)({ waitUntil: (promise) => { pending = promise; } });
  await pending;
}
await dispatch('install');
await dispatch('activate');
assert.equal(skipped, true);
assert.equal(unregistered, true);
assert.deepEqual(deleted.sort(), ['sq-pwa-v1-static', 'sq-pwa-v2-pages']);
assert.equal(handlers.has('fetch'), false);

// Chrome synchronization must consume nested divs and the old tab bar in full,
// preserve the page content, and produce identical output on subsequent runs.
const fixture = await mkdtemp(path.join(tmpdir(), 'sq-website-'));
try {
  await mkdir(path.join(fixture, 'tools'));
  await mkdir(path.join(fixture, 'components'));
  for (const file of ['tools/sync-site-chrome.mjs', 'components/navigation.html.reference', 'components/footer.html.reference']) {
    await copyFile(new URL('../' + file, import.meta.url), path.join(fixture, file));
  }
  await writeFile(path.join(fixture, 'index.html'), `<!doctype html><html><head>
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
<link rel="manifest" href="/manifest.webmanifest" />
<link rel="stylesheet" href="/assets/css/app-shell.css?v=old" />
<meta name="apple-mobile-web-app-capable" content="yes" />
</head><body><nav id="nav"></nav><div id="mob-menu"><a href="/work/">Work</a><div class="mob-actions"><button>Share</button></div><button id="pwa-install">Install</button></div><nav id="app-tabbar"><a href="/">Home</a></nav><main id="main-content"><div>Keep this content</div></main></body></html>`);
  const sync = () => execFileSync(process.execPath, [path.join(fixture, 'tools/sync-site-chrome.mjs')]);
  sync();
  const first = await readFile(path.join(fixture, 'index.html'), 'utf8');
  sync();
  assert.equal(await readFile(path.join(fixture, 'index.html'), 'utf8'), first);
  assert.match(first, /<main id="main-content"><div>Keep this content<\/div><\/main>/);
  assert.doesNotMatch(first, /app-tabbar|pwa-install|app-shell\.css|rel="manifest"|mobile-web-app-capable/);
  for (const id of ['nav', 'mob-menu', 'mob-close', 'site-share']) assert.equal(first.split(`id="${id}"`).length - 1, 1);
  assert.match(first, /responsive\.css/);
} finally {
  await rm(fixture, { recursive: true, force: true });
}
console.log('Website regression passed: scoped PWA retirement and idempotent navigation migration.');

// Cloudflare asset exclusions use gitignore semantics: an unanchored
// components/ rule also removes assets/css/components/ from the deployed site.
const assetFixture = await mkdtemp(path.join(tmpdir(), 'sq-assets-'));
try {
  await copyFile(new URL('../.assetsignore', import.meta.url), path.join(assetFixture, '.gitignore'));
  execFileSync('git', ['init', '--quiet'], { cwd: assetFixture });
  const publicAssets = ['assets/css/components/brand-marquee.css', 'assets/css/components.css', 'assets/js/home-previews.js'];
  const privateSources = ['components/navigation.html.reference', 'workers/site-media.js', 'content/articles/draft.json', 'supabase/config.toml', 'squargraph-app/package.json'];
  const ignored = new Set(execFileSync('git', ['check-ignore', '--no-index', '--stdin'], {
    cwd: assetFixture, input: [...publicAssets, ...privateSources].join('\n') + '\n', encoding: 'utf8'
  }).trim().split('\n'));
  for (const asset of publicAssets) assert.equal(ignored.has(asset), false, `${asset} must be deployed`);
  for (const source of privateSources) assert.equal(ignored.has(source), true, `${source} must stay private`);
} finally {
  await rm(assetFixture, { recursive: true, force: true });
}
console.log('Deployment exclusions passed: public component styles included, internal sources excluded.');
