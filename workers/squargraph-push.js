/*
  SQUARGRAPH Journal alerts: Web Push subscription store and sender.
  Not deployed by this repository. See workers/PUSH_WORKER_DEPLOYMENT.md.

  POST /subscribe     body: PushSubscription JSON          (public, origin-restricted)
  POST /unsubscribe   body: { endpoint }                   (public, origin-restricted)
  POST /notify        Authorization: Bearer PUSH_ADMIN_TOKEN   (sends an empty push; the service worker shows the newest article)

  Bindings: SUBSCRIPTIONS (KV). Secrets: VAPID_PRIVATE_JWK (JSON), VAPID_PUBLIC_KEY (base64url), PUSH_ADMIN_TOKEN.
  Var: ALLOWED_ORIGIN (default https://squargraph.com), VAPID_SUBJECT (mailto:...).
*/

const PUSH_HOSTS = [/^fcm\.googleapis\.com$/, /^updates\.push\.services\.mozilla\.com$/, /^web\.push\.apple\.com$/, /\.notify\.windows\.com$/, /\.push\.apple\.com$/];
const MAX_BODY = 4096;

const enc = new TextEncoder();
const b64u = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

export function isAllowedEndpoint(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.port && PUSH_HOSTS.some((re) => re.test(url.hostname));
  } catch (error) { return false; }
}

async function keyFor(endpoint) {
  const digest = await crypto.subtle.digest('SHA-256', enc.encode(endpoint));
  return 'sub:' + b64u(digest);
}

export async function vapidHeader(endpoint, env, now = Date.now()) {
  const audience = new URL(endpoint).origin;
  const header = b64u(enc.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const claims = b64u(enc.encode(JSON.stringify({ aud: audience, exp: Math.floor(now / 1000) + 12 * 3600, sub: env.VAPID_SUBJECT || 'mailto:squargraph@gmail.com' })));
  const key = await crypto.subtle.importKey('jwk', JSON.parse(env.VAPID_PRIVATE_JWK), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const signature = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, enc.encode(`${header}.${claims}`));
  return `vapid t=${header}.${claims}.${b64u(signature)}, k=${env.VAPID_PUBLIC_KEY}`;
}

function cors(env, request) {
  const allowed = env.ALLOWED_ORIGIN || 'https://squargraph.com';
  const origin = request.headers.get('Origin');
  return {
    ok: origin === allowed,
    headers: { 'Access-Control-Allow-Origin': allowed, 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type', 'Vary': 'Origin' }
  };
}

const json = (body, status, extra = {}) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...extra } });

function timingSafeEqual(a, b) {
  const x = enc.encode(String(a)), y = enc.encode(String(b));
  let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i += 1) diff |= (x[i] || 0) ^ (y[i] || 0);
  return diff === 0;
}

async function readJson(request) {
  const text = await request.text();
  if (text.length > MAX_BODY) throw new Error('too large');
  return JSON.parse(text);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const c = cors(env, request);
    if (request.method === 'OPTIONS') return new Response(null, { status: c.ok ? 204 : 403, headers: c.ok ? c.headers : {} });
    if (request.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);

    if (url.pathname === '/notify') {
      const auth = request.headers.get('Authorization') || '';
      if (!env.PUSH_ADMIN_TOKEN || !timingSafeEqual(auth, `Bearer ${env.PUSH_ADMIN_TOKEN}`)) return json({ error: 'unauthorized' }, 401);
      let sent = 0, removed = 0, failed = 0, cursor;
      do {
        const page = await env.SUBSCRIPTIONS.list({ prefix: 'sub:', cursor, limit: 100 });
        await Promise.all(page.keys.map(async (k) => {
          const sub = JSON.parse(await env.SUBSCRIPTIONS.get(k.name) || 'null');
          if (!sub || !isAllowedEndpoint(sub.endpoint)) { await env.SUBSCRIPTIONS.delete(k.name); removed += 1; return; }
          const res = await fetch(sub.endpoint, { method: 'POST', headers: { Authorization: await vapidHeader(sub.endpoint, env), TTL: '86400', 'Content-Length': '0', Urgency: 'normal' } });
          if (res.status === 404 || res.status === 410) { await env.SUBSCRIPTIONS.delete(k.name); removed += 1; }
          else if (res.ok) sent += 1; else failed += 1;
        }));
        cursor = page.list_complete ? undefined : page.cursor;
      } while (cursor);
      return json({ sent, removed, failed }, 200);
    }

    if (!c.ok) return json({ error: 'forbidden_origin' }, 403);
    if (url.pathname === '/subscribe' || url.pathname === '/unsubscribe') {
      let body;
      try { body = await readJson(request); } catch (error) { return json({ error: 'bad_request' }, 400, c.headers); }
      if (!body || !isAllowedEndpoint(body.endpoint)) return json({ error: 'invalid_endpoint' }, 400, c.headers);
      const key = await keyFor(body.endpoint);
      if (url.pathname === '/unsubscribe') { await env.SUBSCRIPTIONS.delete(key); return json({ ok: true }, 200, c.headers); }
      if (!body.keys || typeof body.keys.p256dh !== 'string' || typeof body.keys.auth !== 'string') return json({ error: 'invalid_keys' }, 400, c.headers);
      await env.SUBSCRIPTIONS.put(key, JSON.stringify({ endpoint: body.endpoint, keys: { p256dh: body.keys.p256dh, auth: body.keys.auth }, created: Date.now() }));
      return json({ ok: true }, 201, c.headers);
    }
    return json({ error: 'not_found' }, 404);
  }
};
