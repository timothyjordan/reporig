import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { onRequest, sanitizeNextPath } from '../site/functions/_middleware.js';
import worker from '../site/worker.js';

const SELF_PATH = fileURLToPath(import.meta.url);
const REPO_ROOT = path.resolve(path.dirname(SELF_PATH), '..');

function makeImmutableUpstreamResponse(body = '<html><body>Unlocked chart</body></html>', extraHeaders = {}) {
  const upstream = new Response(body, {
    status: 200,
    headers: { 'content-type': 'text/html; charset=utf-8', ...extraHeaders },
  });
  const guardedHeaders = new Proxy(upstream.headers, {
    get(target, prop, receiver) {
      if (prop === 'set' || prop === 'append' || prop === 'delete') {
        return () => {
          throw new TypeError("Can't modify immutable headers");
        };
      }
      const val = Reflect.get(target, prop, receiver);
      return typeof val === 'function' ? val.bind(target) : val;
    },
  });
  Object.defineProperty(upstream, 'headers', { value: guardedHeaders });
  return upstream;
}

test('passes straight through to context.next() when SITE_PASSWORD is unset or blank', async () => {
  for (const env of [{}, { SITE_PASSWORD: '' }, { SITE_PASSWORD: '   ' }]) {
    let nextCalls = 0;
    const res = await onRequest({
      request: new Request('https://reporig.dev/'),
      env,
      next: async () => {
        nextCalls += 1;
        return new Response('public-page', { status: 200 });
      },
    });
    assert.equal(nextCalls, 1);
    assert.equal(res.status, 200);
    assert.equal(await res.text(), 'public-page');
  }
});

test('gates unauthenticated GET requests with 401 INT-1/ECDIS card and escapes next query payloads', async () => {
  let nextCalls = 0;
  const res = await onRequest({
    request: new Request('https://reporig.dev/?tab=cli'),
    env: { SITE_PASSWORD: 'harbor-pilot-secret' },
    next: async () => {
      nextCalls += 1;
      return new Response('should-not-leak', { status: 200 });
    },
  });

  assert.equal(nextCalls, 0);
  assert.equal(res.status, 401);
  assert.equal(res.headers.get('cache-control'), 'no-store');
  assert.equal(res.headers.get('x-robots-tag'), 'noindex, nofollow');
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(res.headers.get('x-frame-options'), 'DENY');
  assert.match(res.headers.get('content-type') || '', /text\/html/);

  const html = await res.text();
  assert.equal(html.includes('should-not-leak'), false);
  assert.match(html, /action="\/__unlock"/);
  assert.match(html, /<input[^>]+type="password"[^>]+name="password"/);
  assert.match(html, /name="next"\s+value="\/\?tab=cli"/);
  assert.match(html, /#f5fafc/i);
  assert.match(html, /#081523/i);
  assert.match(html, /prefers-color-scheme:\s*dark/);

  const entityRes = await onRequest({
    request: new Request("https://reporig.dev/?a=1&b=2&q='quote'"),
    env: { SITE_PASSWORD: 'harbor-pilot-secret' },
    next: async () => new Response('nope'),
  });
  const entityHtml = await entityRes.text();
  assert.match(entityHtml, /name="next"\s+value="\/\?a=1&amp;b=2&amp;q=%27quote%27"/);

  const xssPostRes = await onRequest({
    request: new Request('https://reporig.dev/__unlock', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        password: 'wrong-password',
        next: '/?a=1&q="><script>alert(1)</script>',
      }).toString(),
    }),
    env: { SITE_PASSWORD: 'harbor-pilot-secret' },
    next: async () => new Response('nope'),
  });
  const xssPostHtml = await xssPostRes.text();
  assert.equal(xssPostHtml.includes('<script>alert(1)</script>'), false);
  const nextInputMatch = xssPostHtml.match(/<input\s+type="hidden"\s+name="next"\s+value="([^"]*)"\s*\/>/);
  assert.ok(nextInputMatch, 'Expected intact single hidden next input attribute');
});

test('gates HEAD and static media paths with 401 without calling context.next()', async () => {
  let nextCalls = 0;
  const headRes = await onRequest({
    request: new Request('https://reporig.dev/', { method: 'HEAD' }),
    env: { SITE_PASSWORD: 'harbor-pilot-secret' },
    next: async () => {
      nextCalls += 1;
      return new Response('body');
    },
  });
  assert.equal(nextCalls, 0);
  assert.equal(headRes.status, 401);
  assert.equal(headRes.headers.get('cache-control'), 'no-store');
  assert.equal(headRes.headers.get('x-robots-tag'), 'noindex, nofollow');
  assert.equal(await headRes.text(), '');

  const mediaRes = await onRequest({
    request: new Request('https://reporig.dev/media/demo.mp4'),
    env: { SITE_PASSWORD: 'harbor-pilot-secret' },
    next: async () => {
      nextCalls += 1;
      return new Response('video-bytes');
    },
  });
  assert.equal(nextCalls, 0);
  assert.equal(mediaRes.status, 401);
});

test('rejects wrong password on POST /__unlock with 401 accessible alert and no cookie', async () => {
  const form = new URLSearchParams({ password: 'wrong-password', next: '/?tab=cli' });
  const res = await onRequest({
    request: new Request('https://reporig.dev/__unlock', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: form.toString(),
    }),
    env: { SITE_PASSWORD: 'harbor-pilot-secret' },
    next: async () => new Response('nope'),
  });

  assert.equal(res.status, 401);
  assert.equal(res.headers.get('set-cookie'), null);
  const html = await res.text();
  assert.match(html, /role="alert"/);
  assert.match(html, /Incorrect password/i);
});

test('handles malformed multipart/form-data POST /__unlock with 401 instead of throwing 500', async () => {
  const res = await onRequest({
    request: new Request('https://reporig.dev/__unlock', {
      method: 'POST',
      headers: { 'content-type': 'multipart/form-data' },
      body: '--corrupt-boundary-payload',
    }),
    env: { SITE_PASSWORD: 'harbor-pilot-secret' },
    next: async () => new Response('nope'),
  });

  assert.equal(res.status, 401);
  assert.equal(res.headers.get('set-cookie'), null);
  assert.match(await res.text(), /role="alert"/);
});

test('percent-encodes non-ASCII next targets, blocks dot-segment // collapse, and avoids /__unlock 404 loops', async () => {
  assert.equal(sanitizeNextPath('/..//evil.example'), '/');
  assert.equal(sanitizeNextPath('/__unlock'), '/');
  assert.equal(sanitizeNextPath('/__unlock?retry=1'), '/');
  assert.equal(sanitizeNextPath('/harbor-⚓?q=café'), '/harbor-%E2%9A%93?q=caf%C3%A9');

  // Valid unlock with raw Unicode in formData next must not throw ByteString TypeError on Location
  const unicodeUnlock = await onRequest({
    request: new Request('https://reporig.dev/__unlock', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        password: 'harbor-pilot-secret',
        next: '/harbor-⚓?q=café',
      }).toString(),
    }),
    env: { SITE_PASSWORD: 'harbor-pilot-secret' },
    next: async () => new Response('nope'),
  });
  assert.equal(unicodeUnlock.status, 303);
  assert.equal(unicodeUnlock.headers.get('location'), '/harbor-%E2%9A%93?q=caf%C3%A9');

  // Locked GET /__unlock must render next="/" so subsequent unlock lands on / rather than 404
  const lockedUnlockGet = await onRequest({
    request: new Request('https://reporig.dev/__unlock'),
    env: { SITE_PASSWORD: 'harbor-pilot-secret' },
    next: async () => new Response('404', { status: 404 }),
  });
  assert.equal(lockedUnlockGet.status, 401);
  assert.match(await lockedUnlockGet.text(), /name="next"\s+value="\/"/);

  // Authenticated GET /__unlock redirects 303 to / instead of falling through to static 404
  const cookiePair = (unicodeUnlock.headers.get('set-cookie') || '').split(';')[0];
  let nextCalls = 0;
  const authedUnlockGet = await onRequest({
    request: new Request('https://reporig.dev/__unlock', {
      headers: { cookie: cookiePair },
    }),
    env: { SITE_PASSWORD: 'harbor-pilot-secret' },
    next: async () => {
      nextCalls += 1;
      return new Response('404', { status: 404 });
    },
  });
  assert.equal(nextCalls, 0);
  assert.equal(authedUnlockGet.status, 303);
  assert.equal(authedUnlockGet.headers.get('location'), '/');
});

test('unlocks on valid POST /__unlock, guards open redirects, honors HTTPS vs localhost cookies, and clones immutable upstream headers', async () => {
  assert.equal(sanitizeNextPath('/?tab=cli#how-it-works'), '/?tab=cli#how-it-works');
  for (const unsafe of [
    '//evil.example',
    '/\\evil.example',
    'https://evil.example/path',
    'javascript:alert(1)',
    '/\r\nSet-Cookie: injected=1',
    '',
    null,
    undefined,
  ]) {
    assert.equal(sanitizeNextPath(unsafe), '/', `Expected unsafe next ${String(unsafe)} to normalize to /`);
  }

  const httpsUnlock = await onRequest({
    request: new Request('https://reporig.dev/__unlock', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ password: 'harbor-pilot-secret', next: '/?tab=cli' }).toString(),
    }),
    env: { SITE_PASSWORD: 'harbor-pilot-secret' },
    next: async () => new Response('nope'),
  });

  assert.equal(httpsUnlock.status, 303);
  assert.equal(httpsUnlock.headers.get('location'), '/?tab=cli');
  const setCookie = httpsUnlock.headers.get('set-cookie') || '';
  assert.match(setCookie, /^__Host-reporig_gate=[0-9a-f]{64};/);
  assert.match(setCookie, /\bHttpOnly\b/);
  assert.match(setCookie, /\bSecure\b/);
  assert.match(setCookie, /\bSameSite=Lax\b/);
  assert.match(setCookie, /\bPath=\//);
  assert.match(setCookie, /\bMax-Age=604800\b/);

  const cookiePair = setCookie.split(';')[0];

  let nextCalls = 0;
  const authedRes = await onRequest({
    request: new Request('https://reporig.dev/', {
      headers: { cookie: `other=1; ${cookiePair}` },
    }),
    env: { SITE_PASSWORD: 'harbor-pilot-secret' },
    next: async () => {
      nextCalls += 1;
      return makeImmutableUpstreamResponse('<html><body>Unlocked chart</body></html>', {
        Vary: 'Accept-Encoding',
      });
    },
  });

  assert.equal(nextCalls, 1);
  assert.equal(authedRes.status, 200);
  assert.equal(await authedRes.text(), '<html><body>Unlocked chart</body></html>');
  assert.equal(authedRes.headers.get('cache-control'), 'private, no-cache');
  assert.equal(authedRes.headers.get('x-robots-tag'), 'noindex, nofollow');
  assert.match(authedRes.headers.get('vary') || '', /Accept-Encoding/);
  assert.match(authedRes.headers.get('vary') || '', /Cookie/);

  // Open-redirect attempt during POST /__unlock must redirect safely to /
  const openRedirectUnlock = await onRequest({
    request: new Request('https://reporig.dev/__unlock', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ password: 'harbor-pilot-secret', next: '//evil.example/phish' }).toString(),
    }),
    env: { SITE_PASSWORD: 'harbor-pilot-secret' },
    next: async () => new Response('nope'),
  });
  assert.equal(openRedirectUnlock.status, 303);
  assert.equal(openRedirectUnlock.headers.get('location'), '/');

  // Localhost HTTP omits __Host- prefix and Secure flag so local wrangler pages dev works
  const localUnlock = await onRequest({
    request: new Request('http://localhost:8788/__unlock', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ password: 'harbor-pilot-secret', next: '/' }).toString(),
    }),
    env: { SITE_PASSWORD: 'harbor-pilot-secret' },
    next: async () => new Response('nope'),
  });
  const localCookie = localUnlock.headers.get('set-cookie') || '';
  assert.match(localCookie, /^reporig_gate=[0-9a-f]{64};/);
  assert.equal(/\bSecure\b/.test(localCookie), false);
});

test('invalidates old cookies when SITE_PASSWORD rotates and rejects malformed cookies safely', async () => {
  const unlockAlpha = await onRequest({
    request: new Request('https://reporig.dev/__unlock', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ password: 'alpha', next: '/' }).toString(),
    }),
    env: { SITE_PASSWORD: 'alpha' },
    next: async () => new Response('nope'),
  });
  const alphaCookie = (unlockAlpha.headers.get('set-cookie') || '').split(';')[0];

  const afterRotation = await onRequest({
    request: new Request('https://reporig.dev/', {
      headers: { cookie: alphaCookie },
    }),
    env: { SITE_PASSWORD: 'bravo' },
    next: async () => new Response('should-not-pass'),
  });
  assert.equal(afterRotation.status, 401);

  for (const malformed of ['__Host-reporig_gate=zzz', '__Host-reporig_gate=', 'reporig_gate=1234']) {
    const res = await onRequest({
      request: new Request('https://reporig.dev/', {
        headers: { cookie: malformed },
      }),
      env: { SITE_PASSWORD: 'bravo' },
      next: async () => new Response('should-not-pass'),
    });
    assert.equal(res.status, 401);
  }
});

test('Cloudflare Workers entrypoint (site/worker.js) and site/wrangler.jsonc enforce run_worker_first before ASSETS.fetch', async () => {
  const wranglerPath = path.join(REPO_ROOT, 'site', 'wrangler.jsonc');
  assert.equal(fs.existsSync(wranglerPath), true, 'Missing site/wrangler.jsonc');
  const wranglerCfg = JSON.parse(fs.readFileSync(wranglerPath, 'utf8'));
  assert.equal(wranglerCfg.name, 'reporig');
  assert.equal(wranglerCfg.main, './worker.js');
  assert.equal(wranglerCfg.assets?.directory, './dist');
  assert.equal(wranglerCfg.assets?.binding, 'ASSETS');
  assert.equal(wranglerCfg.assets?.run_worker_first, true);
  assert.deepEqual(wranglerCfg.previews, {});

  let assetFetches = 0;
  const mockAssets = {
    async fetch(req) {
      assetFetches += 1;
      return makeImmutableUpstreamResponse(`asset:${new URL(req.url).pathname}`);
    },
  };

  // Locked when SITE_PASSWORD is set
  const lockedRes = await worker.fetch(new Request('https://reporig.dev/'), {
    SITE_PASSWORD: 'harbor-pilot-secret',
    ASSETS: mockAssets,
  });
  assert.equal(lockedRes.status, 401);
  assert.equal(assetFetches, 0);

  // Unlocks and delegates to env.ASSETS.fetch(request) when cookie is valid
  const unlockRes = await worker.fetch(
    new Request('https://reporig.dev/__unlock', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ password: 'harbor-pilot-secret', next: '/' }).toString(),
    }),
    { SITE_PASSWORD: 'harbor-pilot-secret', ASSETS: mockAssets },
  );
  assert.equal(unlockRes.status, 303);
  const cookiePair = (unlockRes.headers.get('set-cookie') || '').split(';')[0];

  const authedRes = await worker.fetch(
    new Request('https://reporig.dev/index.html', { headers: { cookie: cookiePair } }),
    { SITE_PASSWORD: 'harbor-pilot-secret', ASSETS: mockAssets },
  );
  assert.equal(authedRes.status, 200);
  assert.equal(assetFetches, 1);
  assert.equal(await authedRes.text(), 'asset:/index.html');
  assert.equal(authedRes.headers.get('cache-control'), 'private, no-cache');

  const rootWranglerPath = path.join(REPO_ROOT, 'wrangler.jsonc');
  assert.equal(fs.existsSync(rootWranglerPath), true, 'Missing root wrangler.jsonc for Cloudflare PR preview builds');
  const rootWranglerCfg = JSON.parse(fs.readFileSync(rootWranglerPath, 'utf8'));
  assert.equal(rootWranglerCfg.name, 'reporig');
  assert.equal(rootWranglerCfg.main, './site/worker.js');
  assert.equal(rootWranglerCfg.assets?.directory, './site/dist');
  assert.equal(rootWranglerCfg.assets?.binding, 'ASSETS');
  assert.equal(rootWranglerCfg.assets?.run_worker_first, true);
  assert.deepEqual(rootWranglerCfg.previews, {});

  const rootPkg = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'package.json'), 'utf8'));
  assert.equal(rootPkg.scripts?.build, 'npm --prefix site ci && npm --prefix site run build');

  // Passes straight through to env.ASSETS.fetch when SITE_PASSWORD is unset
  const openRes = await worker.fetch(new Request('https://reporig.dev/open'), {
    ASSETS: mockAssets,
  });
  assert.equal(openRes.status, 200);
  assert.equal(assetFetches, 2);
  assert.equal(await openRes.text(), 'asset:/open');
});

test('middleware, worker, wrangler config, test file, and landing-page runbook obey prose hygiene and document launch redeploy', () => {
  const runbookPath = path.join(REPO_ROOT, '.agents', 'references', 'landing-page-demo.md');
  const runbook = fs.readFileSync(runbookPath, 'utf8');
  assert.match(runbook, /Remove at launch:[\s\S]*?`wrangler\.jsonc`[\s\S]*?`site\/wrangler\.jsonc`/);

  const files = [
    path.join(REPO_ROOT, 'site', 'functions', '_middleware.js'),
    path.join(REPO_ROOT, 'site', 'worker.js'),
    path.join(REPO_ROOT, 'site', 'wrangler.jsonc'),
    path.join(REPO_ROOT, 'wrangler.jsonc'),
    runbookPath,
    SELF_PATH,
  ];
  for (const filePath of files) {
    const text = fs.readFileSync(filePath, 'utf8');
    const rel = path.relative(REPO_ROOT, filePath);
    assert.equal(text.includes('\u2014'), false, `Found em dash in ${rel}`);
    assert.equal(/\x20--?\x20/.test(text), false, `Found spaced hyphen in ${rel}`);
  }
});
