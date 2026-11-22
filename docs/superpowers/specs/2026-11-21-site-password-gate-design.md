# Pre-Launch Edge Password Gate Design (`TJ-2015`)

## Intent and Why

`reporig.dev` is deployed on Cloudflare Pages from `site/`, and the team wants a temporary shared password in front of the live site and preview URLs until public launch. Visitors with the password should unlock the full site cleanly, crawlers and unauthenticated requests must never receive static HTML or media assets, no secret may live in Git, and turning the gate off on launch day must take seconds.

## Goals, Non-Goals, and Anti-Goals

- **Goals:**
  1. Intercept every request on Cloudflare Pages (`index.html`, `/_astro/*`, `/media/*`, icons) before static files are served whenever `SITE_PASSWORD` is set in Cloudflare Pages environment secrets.
  2. Render a self-contained, accessible password card styled in the site's C1 INT-1 / ECDIS nautical chart palette (light and dark aware via `prefers-color-scheme`) and issue an HMAC-signed `HttpOnly` cookie on match.
  3. Pass all requests straight through (`context.next()`) when `SITE_PASSWORD` is unset or empty so local development (`npm run dev`, `npm run build`) requires zero configuration and launch day only requires removing `SITE_PASSWORD` (and optionally deleting `site/functions/`).
- **Non-goals:** Per-user accounts, rate-limiting databases, or analytics on failed attempts (Cloudflare WAF handles volumetric abuse at the zone level).
- **Anti-goals:** Client-side JavaScript gates that still ship page HTML in View Source, hardcoded passwords or `.env` files in the repository, or CDN caching that serves unlocked HTML to unauthenticated visitors.

## Constraints

- Zero new npm dependencies in root or `site/`.
- Must run on the Cloudflare Workers / Pages Functions standard Web Runtime (`Request`, `Response`, `URL`, `crypto.subtle`) and remain testable directly in Node 20+ (`node:test`) without a Wrangler daemon.
- Root `npm pack` must continue excluding all `site/` files.
- Plain English prose with zero em dashes and zero spaced hyphens across docs, code comments, and tests.

## Approaches Considered

1. **Selected: Cloudflare Pages edge middleware (`site/functions/_middleware.js`) with styled password card + signed cookie.** Runs in front of all static assets, keeps `SITE_PASSWORD` solely in Cloudflare Pages secrets, uses a single password input (no dummy username), and unlocks asset/video requests cleanly via an `HttpOnly` cookie.
2. **Cloudflare Pages edge middleware with HTTP Basic Auth (`WWW-Authenticate: Basic`).** Smaller file (~25 lines), but forces a raw browser username + password modal and awkward credential clearing.
3. **Cloudflare Zero Trust Access.** Zero repo code and strong per-email OTP/SSO identity, but requires allowlisting visitor emails instead of sharing a single pre-launch password.

## Design Decisions and Builder Calls

- **User-selected approach:** Approach 1 (styled password card + signed cookie).
- **Builder calls:**
  1. **File location:** `site/functions/_middleware.js` exporting `onRequest(context)` (plus named helpers for direct unit testing). Because Cloudflare Pages uses `Root directory: site`, Pages automatically compiles `site/functions/_middleware.js` in front of all routes.
  2. **Constant-time Web Crypto verification:** Derive cookie token via `HMAC-SHA256(key = SITE_PASSWORD, message = "reporig-site-gate-v1")`. Verify submitted passwords by comparing `HMAC-SHA256(key = SITE_PASSWORD, message = submitted)` against `HMAC-SHA256(key = SITE_PASSWORD, message = SITE_PASSWORD)` in constant time (`32` bytes), so password length never leaks and rotating `SITE_PASSWORD` immediately invalidates old cookies.
  3. **Unlock flow and open-redirect guard:** Form `POST`s `application/x-www-form-urlencoded` to `/__unlock` with `password` and `next`. `next` falls back to `/` unless it starts with `/` and neither `//` nor `/\`. Valid submissions return `303 See Other` to `next` with `Set-Cookie: __Host-reporig_gate=<hex>; Path=/; Max-Age=604800; HttpOnly; Secure; SameSite=Lax` (falling back to cookie name `reporig_gate` without `Secure` only on `http://localhost` or `http://127.0.0.1`). Invalid submissions return `401` with an inline `role="alert"` error on the card.
  4. **Cache and crawler headers while gated:** All gate responses (`401` and `303`) set `Cache-Control: no-store` and `X-Robots-Tag: noindex, nofollow`. Unlocked responses clone headers from `await context.next()` and set `Cache-Control: private, no-cache`, `Vary: Cookie`, and `X-Robots-Tag: noindex, nofollow` so shared CDN caches and search engines never store or index pre-launch content while `SITE_PASSWORD` is configured.
  5. **Self-contained card UI:** Inline CSS and inline L1 Clean Rig SVG mark (`zero` external asset fetches while locked) using INT-1 day and ECDIS dusk colors, keyboard focus ring, and `<input type="password" name="password" autocomplete="current-password" autofocus required>`.
  6. **Cloudflare runtime note:** Document setting `SITE_PASSWORD` in **Pages -> Settings -> Variables and Secrets** (for both Production and Preview) and switching **Settings -> Runtime -> Fail open / closed** to **Fail closed** in `.agents/references/landing-page-demo.md`.
