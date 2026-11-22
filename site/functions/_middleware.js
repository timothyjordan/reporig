const COOKIE_HTTPS = '__Host-reporig_gate';
const COOKIE_LOCAL = 'reporig_gate';
const COOKIE_MAX_AGE_SECONDS = 7 * 24 * 60 * 60;
const GATE_TOKEN_MESSAGE = 'reporig-site-gate-v1';
const UNLOCK_PATH = '/__unlock';

const encoder = new TextEncoder();

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Normalize a post-unlock redirect target so only safe in-site relative paths are allowed.
 * @param {unknown} rawNext
 * @returns {string}
 */
export function sanitizeNextPath(rawNext) {
  if (typeof rawNext !== 'string' || rawNext.length === 0) {
    return '/';
  }
  if (/[\u0000-\u001f\u007f]/.test(rawNext)) {
    return '/';
  }
  if (!rawNext.startsWith('/') || rawNext.startsWith('//') || rawNext.startsWith('/\\')) {
    return '/';
  }
  try {
    const parsed = new URL(rawNext, 'https://reporig.local');
    if (
      parsed.origin !== 'https://reporig.local' ||
      parsed.pathname.startsWith('//') ||
      parsed.pathname.startsWith('/\\') ||
      parsed.pathname === UNLOCK_PATH
    ) {
      return '/';
    }
    return `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return '/';
  }
}

async function importHmacKey(secret) {
  return crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
}

async function hmacBytes(key, message) {
  const sig = await crypto.subtle.sign('HMAC', key, encoder.encode(message));
  return new Uint8Array(sig);
}

function bytesToHex(bytes) {
  let out = '';
  for (let i = 0; i < bytes.length; i += 1) {
    out += bytes[i].toString(16).padStart(2, '0');
  }
  return out;
}

function hexToBytes(hex) {
  if (typeof hex !== 'string' || hex.length !== 64 || !/^[0-9a-f]{64}$/.test(hex)) {
    return null;
  }
  const out = new Uint8Array(32);
  for (let i = 0; i < 32; i += 1) {
    out[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function timingSafeEqualBytes(a, b) {
  if (!(a instanceof Uint8Array) || !(b instanceof Uint8Array) || a.length !== b.length) {
    return false;
  }
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

function isLocalHttpOrigin(url) {
  return (
    url.protocol === 'http:' &&
    (url.hostname === 'localhost' || url.hostname === '127.0.0.1' || url.hostname === '[::1]')
  );
}

function readGateCookie(cookieHeader, cookieName) {
  if (!cookieHeader) {
    return null;
  }
  const parts = cookieHeader.split(';');
  for (const part of parts) {
    const eqIdx = part.indexOf('=');
    if (eqIdx === -1) continue;
    const name = part.slice(0, eqIdx).trim();
    if (name === cookieName) {
      return part.slice(eqIdx + 1).trim();
    }
  }
  return null;
}

function buildGateHeaders(extra = {}) {
  return {
    'content-type': 'text/html; charset=utf-8',
    'cache-control': 'no-store',
    'x-robots-tag': 'noindex, nofollow',
    'x-content-type-options': 'nosniff',
    'x-frame-options': 'DENY',
    'referrer-policy': 'strict-origin-when-cross-origin',
    ...extra,
  };
}

function renderPasswordCardHtml({ nextPath, hasError }) {
  const safeNext = escapeHtml(sanitizeNextPath(nextPath));
  const errorBlock = hasError
    ? '<p class="gate-error" role="alert">Incorrect password. Try again.</p>'
    : '';

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="robots" content="noindex, nofollow" />
  <title>reporig.dev · Preview Access</title>
  <style>
    :root {
      color-scheme: light dark;
      --bg-chart: #f5fafc;
      --bg-card: #ffffff;
      --ink-primary: #0b2239;
      --ink-secondary: #234361;
      --ink-muted: #446582;
      --accent-signal: #d94f2a;
      --accent-signal-hover: #be3f1d;
      --accent-magenta: #b62684;
      --accent-danger: #b42c2c;
      --bg-danger: rgba(180, 44, 44, 0.08);
      --border-chart: rgba(11, 34, 57, 0.16);
      --border-strong: rgba(11, 34, 57, 0.3);
      --grid-line: rgba(45, 118, 152, 0.085);
      --shadow-card: 0 24px 56px -18px rgba(7, 22, 38, 0.28), 0 8px 20px -10px rgba(7, 22, 38, 0.14);
    }
    @media (prefers-color-scheme: dark) {
      :root {
        --bg-chart: #081523;
        --bg-card: #0e2238;
        --ink-primary: #eef5fa;
        --ink-secondary: #b5cce0;
        --ink-muted: #84a4bf;
        --accent-signal: #e25834;
        --accent-signal-hover: #f06743;
        --accent-magenta: #ea6ec0;
        --accent-danger: #f26d6d;
        --bg-danger: rgba(242, 109, 109, 0.12);
        --border-chart: rgba(158, 192, 218, 0.18);
        --border-strong: rgba(158, 192, 218, 0.34);
        --grid-line: rgba(89, 168, 204, 0.085);
        --shadow-card: 0 24px 56px -16px rgba(0, 0, 0, 0.68), 0 8px 20px -10px rgba(0, 0, 0, 0.5);
      }
    }
    *, *::before, *::after { box-sizing: border-box; }
    body {
      margin: 0;
      min-height: 100vh;
      display: grid;
      place-items: center;
      padding: 1.5rem;
      background-color: var(--bg-chart);
      background-image:
        linear-gradient(to right, var(--grid-line) 1px, transparent 1px),
        linear-gradient(to bottom, var(--grid-line) 1px, transparent 1px);
      background-size: 44px 44px;
      color: var(--ink-primary);
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
      line-height: 1.5;
      -webkit-font-smoothing: antialiased;
    }
    main {
      width: 100%;
      max-width: 430px;
      background: var(--bg-card);
      border: 1px solid var(--border-strong);
      border-radius: 14px;
      padding: 1.85rem 1.75rem 1.75rem;
      box-shadow: var(--shadow-card);
    }
    .brand {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 0.75rem;
      padding-bottom: 1rem;
      margin-bottom: 1.15rem;
      border-bottom: 1px solid var(--border-chart);
    }
    .brand-left {
      display: inline-flex;
      align-items: center;
      gap: 0.6rem;
      font-weight: 700;
      font-size: 1.05rem;
      letter-spacing: -0.02em;
    }
    .badge {
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      font-size: 0.7rem;
      font-weight: 600;
      letter-spacing: 0.08em;
      text-transform: uppercase;
      color: var(--accent-magenta);
      border: 1px solid currentColor;
      border-radius: 999px;
      padding: 0.15rem 0.55rem;
    }
    h1 {
      margin: 0 0 0.35rem;
      font-size: 1.25rem;
      letter-spacing: -0.02em;
    }
    p.lead {
      margin: 0 0 1.15rem;
      font-size: 0.92rem;
      color: var(--ink-secondary);
    }
    .gate-error {
      margin: 0 0 0.95rem;
      padding: 0.55rem 0.75rem;
      border-radius: 8px;
      border: 1px solid var(--accent-danger);
      background: var(--bg-danger);
      color: var(--accent-danger);
      font-size: 0.86rem;
      font-weight: 600;
    }
    form {
      display: flex;
      gap: 0.55rem;
    }
    .sr-only {
      position: absolute;
      width: 1px;
      height: 1px;
      padding: 0;
      margin: -1px;
      overflow: hidden;
      clip: rect(0, 0, 0, 0);
      white-space: nowrap;
      border: 0;
    }
    input[type="password"] {
      flex: 1 1 auto;
      min-width: 0;
      padding: 0.65rem 0.8rem;
      font-size: 0.95rem;
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      color: var(--ink-primary);
      background: var(--bg-chart);
      border: 1px solid var(--border-strong);
      border-radius: 8px;
    }
    button {
      flex: 0 0 auto;
      padding: 0.65rem 1.05rem;
      font-size: 0.92rem;
      font-weight: 600;
      color: #ffffff;
      background: var(--accent-signal);
      border: 1px solid transparent;
      border-radius: 8px;
      cursor: pointer;
    }
    button:hover { background: var(--accent-signal-hover); }
    input:focus-visible, button:focus-visible {
      outline: 2px solid var(--accent-magenta);
      outline-offset: 2px;
    }
    @media (max-width: 420px) {
      form { flex-direction: column; }
      button { width: 100%; }
    }
  </style>
</head>
<body>
  <main>
    <div class="brand">
      <span class="brand-left">
        <svg width="24" height="24" viewBox="0 0 32 32" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
          <path d="M15 4L27 25H15V4Z" fill="currentColor" />
          <path d="M12.5 10L5 25H12.5V10Z" fill="#D94F2A" />
          <rect x="5" y="27" width="22" height="2.4" rx="1.2" fill="currentColor" />
        </svg>
        <span>reporig.dev</span>
      </span>
      <span class="badge">Pre-launch</span>
    </div>
    <h1>Preview access</h1>
    <p class="lead">Enter the preview password to view the site.</p>
    ${errorBlock}
    <form method="post" action="${UNLOCK_PATH}">
      <input type="hidden" name="next" value="${safeNext}" />
      <label class="sr-only" for="gate-password">Preview password</label>
      <input id="gate-password" type="password" name="password" placeholder="Password" autocomplete="current-password" autofocus required />
      <button type="submit">Unlock</button>
    </form>
  </main>
</body>
</html>
`;
}

function appendVaryCookie(headers) {
  const existing = headers.get('vary');
  if (!existing) {
    headers.set('vary', 'Cookie');
    return;
  }
  const tokens = existing.split(',').map((item) => item.trim().toLowerCase());
  if (!tokens.includes('cookie') && !tokens.includes('*')) {
    headers.set('vary', `${existing}, Cookie`);
  }
}

/**
 * Cloudflare Pages edge middleware gating static assets behind SITE_PASSWORD when set.
 * @param {{ request: Request, env?: Record<string, string | undefined>, next: () => Promise<Response> }} context
 * @returns {Promise<Response>}
 */
export async function onRequest(context) {
  const rawSecret = context.env?.SITE_PASSWORD;
  const secret = typeof rawSecret === 'string' ? rawSecret.trim() : '';
  if (!secret) {
    return context.next();
  }

  const { request } = context;
  const url = new URL(request.url);
  const localHttp = isLocalHttpOrigin(url);
  const cookieName = localHttp ? COOKIE_LOCAL : COOKIE_HTTPS;
  const hmacKey = await importHmacKey(secret);
  const expectedTokenBytes = await hmacBytes(hmacKey, GATE_TOKEN_MESSAGE);

  if (request.method === 'POST' && url.pathname === UNLOCK_PATH) {
    let submitted = '';
    let nextTarget = '/';
    const contentType = (request.headers.get('content-type') || '').toLowerCase();
    if (
      contentType.includes('application/x-www-form-urlencoded') ||
      contentType.includes('multipart/form-data')
    ) {
      try {
        const form = await request.formData();
        const rawPassword = form.get('password');
        submitted = typeof rawPassword === 'string' ? rawPassword : '';
        nextTarget = sanitizeNextPath(form.get('next'));
      } catch {
        submitted = '';
        nextTarget = '/';
      }
    }

    const expectedPassDigest = await hmacBytes(hmacKey, secret);
    const candidatePassDigest = await hmacBytes(hmacKey, submitted);
    if (submitted.length > 0 && timingSafeEqualBytes(candidatePassDigest, expectedPassDigest)) {
      const tokenHex = bytesToHex(expectedTokenBytes);
      const cookieAttrs = [
        `${cookieName}=${tokenHex}`,
        'Path=/',
        `Max-Age=${COOKIE_MAX_AGE_SECONDS}`,
        'HttpOnly',
        'SameSite=Lax',
      ];
      if (!localHttp) {
        cookieAttrs.push('Secure');
      }
      return new Response(null, {
        status: 303,
        headers: {
          location: nextTarget,
          'set-cookie': cookieAttrs.join('; '),
          'cache-control': 'no-store',
          'x-robots-tag': 'noindex, nofollow',
        },
      });
    }

    return new Response(
      renderPasswordCardHtml({ nextPath: nextTarget, hasError: true }),
      { status: 401, headers: buildGateHeaders() },
    );
  }

  const rawCookieHex = readGateCookie(request.headers.get('cookie'), cookieName);
  const candidateTokenBytes = hexToBytes(rawCookieHex);
  if (candidateTokenBytes && timingSafeEqualBytes(candidateTokenBytes, expectedTokenBytes)) {
    if (url.pathname === UNLOCK_PATH) {
      return new Response(null, {
        status: 303,
        headers: {
          location: '/',
          'cache-control': 'no-store',
          'x-robots-tag': 'noindex, nofollow',
        },
      });
    }
    const upstream = await context.next();
    const headers = new Headers(upstream.headers);
    headers.set('cache-control', 'private, no-cache');
    headers.set('x-robots-tag', 'noindex, nofollow');
    appendVaryCookie(headers);
    return new Response(upstream.body, {
      status: upstream.status,
      statusText: upstream.statusText,
      headers,
    });
  }

  const nextPath = sanitizeNextPath(`${url.pathname}${url.search}`);
  if (request.method === 'HEAD') {
    return new Response(null, { status: 401, headers: buildGateHeaders() });
  }
  return new Response(
    renderPasswordCardHtml({ nextPath, hasError: false }),
    { status: 401, headers: buildGateHeaders() },
  );
}
