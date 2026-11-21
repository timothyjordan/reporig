import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { onRequest, sanitizeNextPath } from '../site/functions/_middleware.js';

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

  const xssRes = await onRequest({
    request: new Request('https://reporig.dev/?q=%22%3E%3Cscript%3Ealert(1)%3C/script%3E'),
    env: { SITE_PASSWORD: 'harbor-pilot-secret' },
    next: async () => new Response('nope'),
  });
  const xssHtml = await xssRes.text();
  assert.equal(xssHtml.includes('<script>alert(1)</script>'), false);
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

test('middleware, test file, and landing-page runbook obey prose hygiene', () => {
  const files = [
    path.join(REPO_ROOT, 'site', 'functions', '_middleware.js'),
    path.join(REPO_ROOT, '.agents', 'references', 'landing-page-demo.md'),
    SELF_PATH,
  ];
  for (const filePath of files) {
    const text = fs.readFileSync(filePath, 'utf8');
    const rel = path.relative(REPO_ROOT, filePath);
    assert.equal(text.includes('\u2014'), false, `Found em dash in ${rel}`);
    assert.equal(/\x20--?\x20/.test(text), false, `Found spaced hyphen in ${rel}`);
  }
});
