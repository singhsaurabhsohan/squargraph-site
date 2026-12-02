import assert from 'node:assert/strict';
import worker, { isAllowedEndpoint, vapidHeader } from '../workers/squargraph-push.js';

const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
const env = {
  VAPID_PRIVATE_JWK: JSON.stringify(await crypto.subtle.exportKey('jwk', pair.privateKey)),
  VAPID_PUBLIC_KEY: Buffer.from(await crypto.subtle.exportKey('raw', pair.publicKey)).toString('base64url'),
  PUSH_ADMIN_TOKEN: 'secret-token', ALLOWED_ORIGIN: 'https://squargraph.com'
};
const store = new Map();
env.SUBSCRIPTIONS = {
  put: async (k, v) => store.set(k, v), get: async (k) => store.get(k) ?? null, delete: async (k) => store.delete(k),
  list: async () => ({ keys: [...store.keys()].map((name) => ({ name })), list_complete: true })
};
const call = (path, body, headers = {}) => worker.fetch(new Request('https://push.test' + path, { method: 'POST', headers: { Origin: 'https://squargraph.com', 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) }), env);
const sub = { endpoint: 'https://fcm.googleapis.com/fcm/send/abc', keys: { p256dh: 'p', auth: 'a' } };

assert.ok(isAllowedEndpoint(sub.endpoint));
assert.ok(!isAllowedEndpoint('http://fcm.googleapis.com/x'), 'http rejected');
assert.ok(!isAllowedEndpoint('https://evil.example/x'), 'unknown host rejected (SSRF guard)');
assert.ok(!isAllowedEndpoint('https://fcm.googleapis.com:8443/x'), 'custom port rejected');

// VAPID JWT verifies against the public key
const header = await vapidHeader(sub.endpoint, env);
const [, jwt] = header.match(/t=([^,]+)/);
const [h, c, s] = jwt.split('.');
const ok = await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, pair.publicKey, Buffer.from(s, 'base64url'), new TextEncoder().encode(`${h}.${c}`));
assert.ok(ok, 'VAPID signature verifies');
assert.equal(JSON.parse(Buffer.from(c, 'base64url')).aud, 'https://fcm.googleapis.com');

assert.equal((await call('/subscribe', sub)).status, 201);
assert.equal(store.size, 1);
assert.equal((await call('/subscribe', sub, { Origin: 'https://evil.example' })).status, 403, 'wrong origin blocked');
assert.equal((await call('/subscribe', { endpoint: 'https://evil.example/x', keys: sub.keys })).status, 400);
assert.equal((await call('/subscribe', { endpoint: sub.endpoint })).status, 400, 'keys required');
assert.equal((await call('/notify', {})).status, 401, 'notify needs token');
assert.equal((await call('/notify', {}, { Authorization: 'Bearer wrong' })).status, 401);

const realFetch = globalThis.fetch;
let status = 201, calls = [];
globalThis.fetch = async (url, init) => { calls.push({ url, init }); return new Response(null, { status }); };
let res = await call('/notify', {}, { Authorization: 'Bearer secret-token', Origin: '' });
assert.deepEqual(await res.json(), { sent: 1, removed: 0, failed: 0 });
assert.match(calls[0].init.headers.Authorization, /^vapid t=.+, k=.+/);
status = 410;
res = await call('/notify', {}, { Authorization: 'Bearer secret-token', Origin: '' });
assert.deepEqual(await res.json(), { sent: 0, removed: 1, failed: 0 });
assert.equal(store.size, 0, 'gone subscriptions are removed');
globalThis.fetch = realFetch;

await call('/subscribe', sub); assert.equal(store.size, 1);
await call('/unsubscribe', { endpoint: sub.endpoint }); assert.equal(store.size, 0);
console.log('Push worker regression passed.');
