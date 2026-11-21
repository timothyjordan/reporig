# Pre-Launch Edge Password Gate Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Gate `reporig.dev` and Cloudflare Pages previews behind an INT-1 / ECDIS styled password card and HMAC-signed `HttpOnly` cookie whenever `SITE_PASSWORD` is configured in Cloudflare Pages secrets.

**Architecture:** Add a zero-dependency Cloudflare Pages Function middleware at `site/functions/_middleware.js` using standard Web Runtime APIs (`Request`, `Response`, `URL`, `crypto.subtle`). When `SITE_PASSWORD` is unset, requests pass straight to `context.next()`; when set, unauthenticated requests receive a `401` self-contained HTML password card, valid `POST /__unlock` submissions receive a `303` redirect with an HMAC-SHA256 cookie, and unlocked responses clone upstream headers to add `Cache-Control: private, no-cache`, `Vary: Cookie`, and `X-Robots-Tag: noindex, nofollow`.

**Tech Stack:** Cloudflare Pages Functions (Web Runtime ESM + Web Crypto API), Node.js 20+ built-in test runner (`node:test`).

**Spec:** `docs/superpowers/specs/2026-11-21-site-password-gate-design.md`

## Global Constraints

- Zero new npm dependencies in root or `site/`.
- Must run on Cloudflare Workers / Pages Functions standard Web Runtime (`Request`, `Response`, `URL`, `crypto.subtle`) and run directly in Node 20+ (`node:test`) without a Wrangler daemon.
- Root `npm pack` must continue excluding all `site/` files (including `site/functions/_middleware.js`).
- Plain English prose with zero em dashes and zero spaced hyphens across docs, code comments, and tests.

## Review Focus

1. **Immutable `Headers` on `context.next()` responses in Cloudflare Workers:** Mutating `upstream.headers.set(...)` throws `TypeError` in Workers; middleware must clone into `new Headers(upstream.headers)` wrapped in a new `Response`.
2. **HTML attribute injection via query string in `next`:** Visiting `/?x="><script>alert(1)</script>` must HTML-escape `next` inside the rendered form input.
3. **Open-redirect payloads in `POST /__unlock` `next` field:** Values like `//evil.example`, `/\evil.example`, `https://evil.example`, or control characters must normalize to `/`.
4. **Password rotation and malformed cookies:** Rotating `SITE_PASSWORD` or sending truncated/non-hex `__Host-reporig_gate` cookies must cleanly return `401` without throwing.
5. **`HEAD` requests and static asset paths while locked:** `HEAD /` and `GET /media/demo.mp4` must return `401` (`HEAD` with empty body) without invoking `context.next()`.

---

### Task 1: Edge Password Middleware, Black-Box Tests, and Cloudflare Runbook

**Files:**
- Create: `site/functions/_middleware.js`
- Create: `tests/site-password-gate.test.mjs`
- Modify: `.agents/references/landing-page-demo.md`

**Interfaces:**
- Consumes: Web Runtime globals (`Request`, `Response`, `Headers`, `URL`, `crypto.subtle`, `TextEncoder`)
- Produces:
  1. `export async function onRequest(context)` in `site/functions/_middleware.js` (`context: { request: Request, env?: Record<string, string | undefined>, next: () => Promise<Response> } => Promise<Response>`)
  2. `export function sanitizeNextPath(rawNext)` (`(rawNext: unknown) => string`)

- [ ] **Step 1: Write failing black-box tests in `tests/site-password-gate.test.mjs`**

Cover all spec requirements and Review Focus cases:
1. Pass-through when `env.SITE_PASSWORD` is missing or whitespace-only (`context.next()` called once, original status/body preserved).
2. Unauthenticated `GET /?tab=cli` when `SITE_PASSWORD` is set returns `401`, does not call `context.next()`, sets `Cache-Control: no-store`, `X-Robots-Tag: noindex, nofollow`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, and renders the INT-1 / ECDIS styled form with `action="/__unlock"`, `<input type="password" name="password"`, and escaped `next="/?tab=cli"`.
3. `GET` with XSS payload in query string (`/?q="><script>alert(1)</script>`) escapes `"` and `<` in the hidden `next` input.
4. `HEAD /` and `GET /media/demo.mp4` while locked return `401` (`HEAD` has empty body `""`) without calling `context.next()`.
5. `POST /__unlock` with wrong password returns `401` with `role="alert"` error copy and no `Set-Cookie` header.
6. `POST /__unlock` over `https://reporig.dev/__unlock` with valid password and `next=/#how-it-works` (or query path `/?tab=cli`) returns `303` to `next` with `Set-Cookie` starting with `__Host-reporig_gate=`, `HttpOnly`, `Secure`, `SameSite=Lax`, `Path=/`, `Max-Age=604800`; over `http://localhost:8788/__unlock` uses cookie name `reporig_gate` without `Secure`.
7. Open-redirect values in `next` (`//evil.example`, `/\\evil.example`, `https://evil.example`, `javascript:alert(1)`, `\r\nSet-Cookie: bad=1`) all redirect to `/`.
8. Subsequent `GET /` with the issued cookie invokes `context.next()` (even when `context.next()` returns a `Response` whose `.headers.set` throws on direct mutation) and returns `200` with `Cache-Control: private, no-cache`, `Vary` containing `Cookie`, and `X-Robots-Tag: noindex, nofollow`.
9. Cookie issued under old `SITE_PASSWORD` (`"alpha"`) is rejected (`401`) after rotating `SITE_PASSWORD` to `"bravo"`, and malformed cookies (`__Host-reporig_gate=zzz`) return `401` without throwing.
10. Prose and secret hygiene: `site/functions/_middleware.js`, `tests/site-password-gate.test.mjs`, and `.agents/references/landing-page-demo.md` contain zero em dashes and zero spaced hyphens.

- [ ] **Step 2: Run test to verify it fails (RED)**

Run: `node --test tests/site-password-gate.test.mjs`
Expected: FAIL with `ERR_MODULE_NOT_FOUND` for `../site/functions/_middleware.js`.

- [ ] **Step 3: Implement `onRequest` and `sanitizeNextPath` in `site/functions/_middleware.js` and document setup in `.agents/references/landing-page-demo.md`**

Implementation notes for `site/functions/_middleware.js`:
- Trim `context.env?.SITE_PASSWORD`; if empty, `return context.next()`.
- Compute `HMAC-SHA256` via `crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])` and `crypto.subtle.sign`.
- Constant-time compare two `Uint8Array` digests with bitwise XOR accumulator (`diff |= a[i] ^ b[i]`).
- For password verification, compare `hmac(secret, candidate)` vs `hmac(secret, secret)` (always 32 bytes vs 32 bytes regardless of input length).
- Render self-contained HTML card with inline L1 Clean Rig SVG (`viewBox="0 0 32 32"`), INT-1 day (`#f5fafc`, `#ffffff`, `#0b2239`, `#d94f2a`) and `@media (prefers-color-scheme: dark)` ECDIS dusk (`#081523`, `#0e2238`, `#eef5fa`, `#e25834`) styles, `focus-visible` outlines, and `aria-live` / `role="alert"` error banner when invalid.
- Append a concise `## Pre-launch password gate (Cloudflare Pages)` section to `.agents/references/landing-page-demo.md` covering setting `SITE_PASSWORD` in **Variables and Secrets** (Production + Preview), enabling **Fail closed** under **Settings -> Runtime**, and removing `SITE_PASSWORD` (plus `site/functions/_middleware.js`) at launch.

- [ ] **Step 4: Run full verification suite (GREEN)**

Run:
- `node --test tests/site-password-gate.test.mjs`
- `npm test`
- `cd site && npm run build && REQUIRE_SITE_DIST=1 node --test ../tests/landing-site.test.mjs`
- `node skills/reporig/scripts/cli.mjs audit`

Expected: All tests pass with `0` failures, `npm pack --dry-run` excludes `site/functions/_middleware.js`, and `audit` reports `"status": "healthy"`.

- [ ] **Step 5: Commit**

```bash
git add docs/superpowers/specs/2026-11-21-site-password-gate-design.md docs/superpowers/plans/2026-11-21-site-password-gate.md site/functions/_middleware.js tests/site-password-gate.test.mjs .agents/references/landing-page-demo.md
git commit -m "feat(site): add pre-launch edge password gate middleware (TJ-2015)"
```
