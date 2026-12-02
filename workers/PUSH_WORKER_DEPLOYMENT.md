# Journal alerts (web push) deployment

This worker is **not deployed** by the site build. Until you complete these steps the in-app "Get Journal alerts" button stays hidden (`pushEndpoint` and `pushPublicKey` in `assets/js/config.js` are empty).

1. Generate a VAPID key pair (ES256 / P-256). One way, with Node:
   ```
   node -e "crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign','verify']).then(async k=>{const priv=await crypto.subtle.exportKey('jwk',k.privateKey);const raw=Buffer.from(await crypto.subtle.exportKey('raw',k.publicKey)).toString('base64url');console.log(JSON.stringify(priv));console.log(raw)})"
   ```
   First line is the private JWK, second line is the public key.
2. Create a KV namespace and put its id into `workers/wrangler.push.jsonc`.
3. Set secrets (never commit them):
   ```
   wrangler secret put VAPID_PRIVATE_JWK -c workers/wrangler.push.jsonc
   wrangler secret put VAPID_PUBLIC_KEY  -c workers/wrangler.push.jsonc
   wrangler secret put PUSH_ADMIN_TOKEN  -c workers/wrangler.push.jsonc
   ```
4. Deploy: `wrangler deploy -c workers/wrangler.push.jsonc`.
5. Put the worker URL in `pushEndpoint` and the public key in `pushPublicKey` (`assets/js/config.js`), and add the worker origin to `connect-src` in `_headers`.
6. After publishing a new article, send alerts:
   ```
   curl -X POST https://<worker-url>/notify -H "Authorization: Bearer <PUSH_ADMIN_TOKEN>"
   ```
   The push carries no payload; the service worker shows the newest published article from `articles-index.json`.

Subscribers must opt in. On iPhone and iPad, notifications only work after the site is added to the Home Screen. Expired subscriptions are removed automatically.
