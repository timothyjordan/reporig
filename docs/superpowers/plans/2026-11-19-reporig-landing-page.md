# reporig.dev Landing Page Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the `reporig.dev` static landing page in `site/` (Astro, Modern Nautical Rigging brand designed under `pbakaus/impeccable`, Cloudflare Pages ready), add the local ad-hoc terminal demo recording pipeline (`site/scripts/record-demo.sh` + `demo.tape`), wire the `AGENTS.md` + Tier 3 reference reminder, and add a `site` build check to GitHub Actions CI.

**Architecture:** An isolated Astro static site in `site/` (with its own `site/package.json` and `site/package-lock.json`) compiles to `site/dist/` for Cloudflare Pages while keeping root `package.json` zero-dependency and out of the published npm tarball. Visual design and polish follow `pbakaus/impeccable` (permanently vendored into `.agents/skills/` via `reporig`). The hero video is recorded locally on demand via `site/scripts/record-demo.sh` (`--mode live` interactive capture via `asciinema` + `agg` + `ffmpeg`, or `--mode cli` automated Charm `vhs` tape), outputting `demo.webm`, `demo.mp4`, and `demo-poster.png` into `site/public/media/`.

**Tech Stack:** Astro 5 (static output), vanilla CSS + TypeScript, inline SVGs, Node.js 20+ built-in test runner (`node --test`), Bash + `asciinema`/`agg`/`ffmpeg`/`vhs`, Cloudflare Pages, GitHub Actions.

**Spec:** `docs/superpowers/specs/2026-11-19-reporig-landing-page-design.md`

## Global Constraints

- Root `package.json` remains zero external runtime dependencies, and `npm pack` must exclude all `site/` files.
- Root `AGENTS.md` must stay within `reporig audit` Tier 1 budgets (`<= 100` target lines, `130` ceiling, `<= 85` managed lines) and preserve the managed fence byte-for-byte.
- All prose, UI copy, docs, comments, and CI files must use plain, direct English with zero em dashes (`\u2014`) and zero spaced hyphens (` - ` or ` -- ` as prose punctuation).
- Modern Nautical Rigging aesthetic only (naval blueprint and marine chartplotter instruments; zero cartoon pirate tropes, zero generic dark-mode purple AI gradients).
- Zero analytics, cookie banners, or third-party tracking scripts.
- Full keyboard accessibility and `prefers-reduced-motion` support (hero video pauses or shows static poster when reduced motion is preferred, with explicit Play/Pause/Restart controls).
- Every CLI command, file path, harness name, line budget, preset, and curated pack shown on the page must match `README.md` and `skills/reporig/scripts/catalog.mjs`.

## Review Focus

1. Missing or unreadable `../package.json` during an isolated `site/` build: `getReporigVersion()` must return a safe fallback string (`0.1.2`) instead of throwing (tested in Task 1).
2. Missing `site/public/media/demo.webm` / `demo.mp4` prior to the maintainer's first local recording, or `prefers-reduced-motion: reduce`: hero terminal bezel must render the static poster and clean fallback state with zero broken media UI or layout shift (tested in Task 4).
3. Missing local recording dependencies (`asciinema`, `agg`, `ffmpeg`, or `vhs`) when running `site/scripts/record-demo.sh`: script must exit non-zero early with exact Homebrew install commands and leave no leftover temp directories (tested in Task 6).
4. `site/node_modules` or `site/dist` leaking into git status or `npm pack`: `.gitignore` and tarball tests must confirm clean exclusion (tested in Task 1 and Task 7).
5. Adding `.astro` files, vendoring `pbakaus/impeccable`, editing `AGENTS.md`, or editing `.github/workflows/ci.yml` breaking `tests/skill-compliance.test.mjs`, `tests/release-pipeline.test.mjs`, or `reporig audit`: full `npm test` must pass green (tested in Task 2 and Task 7).

---

## File Structure

- **Site config and data:**
  - `site/package.json`, `site/package-lock.json`: Isolated Astro project (`dev`, `build`, `preview` scripts).
  - `site/astro.config.mjs`: Static site config (`site: 'https://reporig.dev'`).
  - `site/tsconfig.json`: Astro strict TypeScript config.
  - `site/public/_headers`: Cloudflare Pages security and cache headers.
  - `site/public/media/demo-poster.svg`: Initial crisp static terminal poster graphic used until (and as fallback for) local video recordings.
  - `site/src/data/reporig-meta.ts`: Build-time version reader (`getReporigVersion(pkgPath?)`) and canonical structured data for harnesses, progressive disclosure tiers, autonomy gates, spines, and craft packs.
- **Styles and layout:**
  - `site/src/styles/tokens.css`: Modern Nautical Rigging color, typography, spacing, grid, and border tokens.
  - `site/src/styles/global.css`: Base resets, chart-paper/navy surface helpers, coordinate grid utilities, focus-visible rings, and `prefers-reduced-motion` rules.
  - `site/src/layouts/BaseLayout.astro`: HTML shell, meta/OG tags, fonts, and skip-to-content link.
- **Page components (`site/src/components/`):**
  - `NauticalMark.astro`: Geometric shipwright/compass rigging SVG mark.
  - `Nav.astro`: Top navigation bar with anchor links, GitHub link, and primary CTA.
  - `Hero.astro`: Eyebrow version badge, headline, subheadline, copyable install command switcher, and looping terminal video bezel with Play/Pause/Restart and static poster fallback.
  - `VendoredComparison.astro`: "Onboard in the Repo, Not Left at the Dock" comparison + annotated `<target-repo>/` tree.
  - `ProgressiveDisclosure.astro`: Interactive Tier 1 / Tier 2 / Tier 3 nautical chart explorer + Tier 1 line-budget gauge + `/reporig-audit` callout.
  - `AutonomyGates.astro`: Tactile 3-tier autonomy switchboard (`Always`, `Ask first`, `Never`) + zero-trust verification oracle callout.
  - `HarnessMatrix.astro`: "One Rig, Any Crew" schematic bridging `.agents/` to Claude Code, Antigravity, Codex, Cursor, and GitHub Copilot.
  - `CuratedPacks.astro`: Lifecycle spines (with multi-spine stage ownership) + two-tier verification and craft packs + commit-SHA updates.
  - `QuickstartFooter.astro`: 3-step launch checklist and clean footer.
  - `site/src/pages/index.astro`: Composes the seven sections.
- **Local demo video pipeline:**
  - `site/scripts/record-demo.sh`: Executable local recording script (`--mode live` default interactive capture, `--mode cli` automated `vhs`, `--local-source` option, `--help`, upfront dependency check, `trap` cleanup).
  - `site/scripts/demo.tape`: Charm `vhs` tape for `--mode cli` styled in Modern Nautical Rigging colors.
- **Repo integration, skills, CI, and tests:**
  - `.gitignore`: Ignore `site/node_modules/` and `site/dist/` and `site/.astro/`.
  - `.agents/reporig.json`, `.agents/skills/impeccable/` (or installed dirs from `pbakaus/impeccable`), `AGENTS.md`: Vendor `pbakaus/impeccable` via `reporig` and add Tier 1 `## Context map` pointer.
  - `.agents/references/landing-page-demo.md`: Tier 3 runbook instructing coding agents when and how to help the user re-record and commit the demo video.
  - `.github/workflows/ci.yml`: Add `site` build job (`npm ci && npm run build` in `site/`).
  - `tests/skill-compliance.test.mjs`: Update dogfooded pack list assertion to include `pbakaus/impeccable`.
  - `tests/landing-site.test.mjs`: Black-box tests covering version loader + fallback, Astro static build output, section/copy/accessibility/no-em-dash invariants, `npm pack` exclusion, and `record-demo.sh` CLI behavior.

---

### Task 1: Scaffold `site/` Astro Project, Cloudflare Pages Headers, and Metadata Loader

**Files:**
- Modify: `.gitignore`
- Create: `site/package.json`
- Create: `site/package-lock.json` (generated via `npm install`)
- Create: `site/astro.config.mjs`
- Create: `site/tsconfig.json`
- Create: `site/public/_headers`
- Create: `site/src/data/reporig-meta.ts`
- Create: `site/src/pages/index.astro` (minimal scaffold verified in Task 1, expanded in Tasks 3 to 5)
- Test: `tests/landing-site.test.mjs`

**Interfaces:**
- Produces in `site/src/data/reporig-meta.ts`:
  - `export function getReporigVersion(pkgPath?: string): string` (reads `../package.json` by default; returns `'0.1.2'` fallback if missing or malformed)
  - `export const INSTALL_COMMANDS: ReadonlyArray<{ id: 'skills' | 'cli'; label: string; command: string; hint: string }>`
  - `export const HARNESSES: ReadonlyArray<{ name: string; files: string; note: string }>`
  - `export const TIERS: ReadonlyArray<{ id: 'tier1' | 'tier2' | 'tier3'; badge: string; title: string; budget: string; paths: string[]; summary: string }>`
  - `export const AUTONOMY_GATES: ReadonlyArray<{ level: 'always' | 'ask' | 'never'; label: string; items: string[] }>`
  - `export const SPINES: ReadonlyArray<{ source: string; label: string; summary: string; recommended?: boolean }>`
  - `export const CRAFT_PACKS: ReadonlyArray<{ tier: 'Tier 1' | 'Tier 2'; category: string; packs: string[] }>`

- [ ] **Step 1: Write the failing test in `tests/landing-site.test.mjs`**

Create `tests/landing-site.test.mjs` asserting:
1. `site/package.json` exists with `"astro"` dependency and `dev`, `build`, `preview` scripts; `site/package-lock.json` exists.
2. `site/astro.config.mjs` specifies `https://reporig.dev` and static output; `site/public/_headers` sets `X-Content-Type-Options: nosniff` and `Referrer-Policy`.
3. `getReporigVersion()` returns the exact `version` from root `package.json`, and `getReporigVersion('/nonexistent/package.json')` returns a non-empty semver fallback without throwing.
4. `npm pack --dry-run --json` at repo root contains zero paths starting with `site/`.

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/landing-site.test.mjs`
Expected: FAIL because `site/` files do not exist yet.

- [ ] **Step 3: Create `site/` scaffold, `.gitignore` entries, and `site/src/data/reporig-meta.ts`**

1. Add `site/node_modules/`, `site/dist/`, and `site/.astro/` to `.gitignore`.
2. Create `site/package.json` with `"name": "reporig-site"`, `"private": true`, `"type": "module"`, scripts (`dev`, `build`, `preview`), and `astro` `^5.0.0`.
3. Create `site/astro.config.mjs` with `site: 'https://reporig.dev'` and `output: 'static'`.
4. Create `site/tsconfig.json` extending `astro/tsconfigs/strict`.
5. Create `site/public/_headers` with security headers (`X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `X-Frame-Options: DENY`) and cache headers for `/media/*` and `/_astro/*`.
6. Create `site/src/data/reporig-meta.ts` implementing `getReporigVersion(pkgPath?: string)` and exporting the canonical constants sourced verbatim from `README.md` and `skills/reporig/scripts/catalog.mjs`.
7. Create minimal `site/src/pages/index.astro` importing `getReporigVersion()` so `npm run build` succeeds.
8. Run `npm install` in `site/` to generate `site/package-lock.json` (user already approved Option 1 Astro stack).

- [ ] **Step 4: Run tests and Astro build to verify**

Run: `cd /home/antigravity/timothyjordan/reporig/site && npm run build && cd /home/antigravity/timothyjordan/reporig && node --test tests/landing-site.test.mjs`
Expected: Astro builds `site/dist/index.html` cleanly and `tests/landing-site.test.mjs` PASSES.

- [ ] **Step 5: Commit**

```bash
git add .gitignore site/package.json site/package-lock.json site/astro.config.mjs site/tsconfig.json site/public/_headers site/src/data/reporig-meta.ts site/src/pages/index.astro tests/landing-site.test.mjs
git commit -m "feat(site): scaffold Astro landing site, Cloudflare headers, and metadata loader"
```

---

### Task 2: Vendor `pbakaus/impeccable` via `reporig` and Reconcile Compliance Tests

**Files:**
- Modify: `.agents/reporig.json`
- Modify: `AGENTS.md` (managed fence updated by `cli.mjs apply`)
- Create: `.agents/skills/<impeccable-dirs>/` (vendored by `cli.mjs apply`)
- Modify: `tests/skill-compliance.test.mjs:651-660`

**Interfaces:**
- Consumes: `site/src/pages/index.astro` from Task 1 (triggers `.astro` frontend signal in `inspect.mjs`).
- Produces: Vendored `pbakaus/impeccable` skills in `.agents/skills/` available for Tasks 3 to 5, and green `npm test`.

- [ ] **Step 1: Run `cli.mjs check-upgrades` to inspect the exact newly triggered frontend signals**

Run: `node skills/reporig/scripts/cli.mjs check-upgrades --cwd .`
Expected: JSON output listing the newly detected frontend pack recommendations (including `pbakaus/impeccable` and any unselected frontend packs).

- [ ] **Step 2: Draft updated config accepting `pbakaus/impeccable` and marking other unselected frontend signals as evaluated**

Run `node skills/reporig/scripts/cli.mjs draft-upgrades --cwd . --out /tmp/reporig-draft.json --veto <comma-separated-unselected-ids>` (vetoing frontend packs other than `pbakaus/impeccable`), inspect `/tmp/reporig-draft.json`, and run `node skills/reporig/scripts/cli.mjs validate --config /tmp/reporig-draft.json`.
Expected: `validate` exits 0.

- [ ] **Step 3: Preview and apply via `cli.mjs apply`**

Run:
`node skills/reporig/scripts/cli.mjs apply --cwd . --config /tmp/reporig-draft.json --dry-run`
then:
`node skills/reporig/scripts/cli.mjs apply --cwd . --config /tmp/reporig-draft.json`
Expected: `pbakaus/impeccable` is vendored into `.agents/skills/`, `.agents/reporig.json` records its `commitSha` and `evaluatedUpgrades`, and `AGENTS.md` managed fence updates cleanly.

- [ ] **Step 4: Update `tests/skill-compliance.test.mjs` to include `'pbakaus/impeccable'` in the expected pack list**

Update lines 651-660 of `tests/skill-compliance.test.mjs` to include `'pbakaus/impeccable'` in the exact order recorded in `.agents/reporig.json` (user approved in brainstorming).

- [ ] **Step 5: Run full root test suite and `reporig audit`**

Run: `npm test && node skills/reporig/scripts/cli.mjs audit --cwd .`
Expected: All tests in `npm test` PASS and `audit` reports Tier 1 budgets within limits.

- [ ] **Step 6: Commit**

```bash
git add .agents/reporig.json .agents/skills/ AGENTS.md tests/skill-compliance.test.mjs
git commit -m "chore(skills): vendor pbakaus/impeccable for site design and update compliance test"
```

---

### Task 3: Design System (`impeccable`), Modern Nautical Rigging Tokens, Base Layout, and Top Nav

**Files:**
- Create: `site/src/styles/tokens.css`
- Create: `site/src/styles/global.css`
- Create: `site/src/components/NauticalMark.astro`
- Create: `site/src/components/Nav.astro`
- Create: `site/src/layouts/BaseLayout.astro`
- Modify: `site/src/pages/index.astro`
- Modify: `tests/landing-site.test.mjs`

**Interfaces:**
- Consumes: Vendored `pbakaus/impeccable` skill guidance from Task 2; `getReporigVersion` from Task 1.
- Produces:
  - `BaseLayout.astro` props: `{ title?: string; description?: string }`
  - CSS custom properties in `tokens.css`: `--bg-chart`, `--bg-chart-alt`, `--bg-hull`, `--bg-hull-elevated`, `--ink-primary`, `--ink-muted`, `--ink-inverse`, `--accent-signal`, `--accent-brass`, `--accent-seafoam`, `--border-chart`, `--font-display`, `--font-body`, `--font-mono`.

- [ ] **Step 1: Read vendored `impeccable` skill instructions**

Read `.agents/skills/impeccable/SKILL.md` (or the installed impeccable skill directory) and apply its visual craft, typography, spacing, and anti-AI-slop rules to the token and layout design.

- [ ] **Step 2: Add failing tests to `tests/landing-site.test.mjs`**

Add tests asserting that after `npm run build` in `site/`:
1. `site/dist/index.html` contains `<header`, `<nav`, `<main`, a skip-to-content link, anchor links (`#why-vendor`, `#how-it-works`, `#harnesses`, `#packs`, `#quickstart`), and the GitHub repo URL `https://github.com/timothyjordan/reporig`.
2. `site/src/styles/global.css` includes `@media (prefers-reduced-motion: reduce)` and `:focus-visible` styling.
3. No analytics or third-party tracking scripts (`gtag`, `plausible`, `posthog`, `segment`) appear in `site/dist/index.html`.

- [ ] **Step 3: Run test to verify it fails**

Run: `node --test tests/landing-site.test.mjs`
Expected: FAIL on missing nav/landmarks and reduced-motion styles.

- [ ] **Step 4: Implement tokens, global styles, `NauticalMark.astro`, `Nav.astro`, and `BaseLayout.astro`**

1. Create `site/src/styles/tokens.css` with Modern Nautical Rigging palette (warm hydrographic chart paper `#F5F2EA` / `#EDE8DC`, deep maritime hull navy `#0E1D2F` / `#13263C`, brass `#B8862B`, international maritime signal orange `#D94F2A`, seafoam `#1F7A63`, high-contrast ink tokens), responsive type scale (`Space Grotesk` / `Instrument Sans` or crisp geometric display + `Inter`/`IBM Plex Sans` body + `JetBrains Mono` / `IBM Plex Mono` monospace loaded cleanly or system-paired without layout shift), and spacing/radius tokens.
2. Create `site/src/styles/global.css` with chart coordinate grid utilities, tactile border/bevel primitives, accessible `:focus-visible` outlines, skip link, and `@media (prefers-reduced-motion: reduce)`.
3. Create `site/src/components/NauticalMark.astro` (crisp geometric compass/rigging mark SVG, zero cartoon tropes).
4. Create `site/src/components/Nav.astro` (sticky chart-paper header with `reporig` wordmark + `NauticalMark`, 5 anchor links, GitHub icon/link, and `Rig a Repo` button).
5. Create `site/src/layouts/BaseLayout.astro` (canonical URL, Open Graph/Twitter card metadata, favicon SVG, `Nav`, `<main id="main-content">`).
6. Wire `BaseLayout.astro` into `site/src/pages/index.astro`.

- [ ] **Step 5: Build and run tests**

Run: `cd /home/antigravity/timothyjordan/reporig/site && npm run build && cd /home/antigravity/timothyjordan/reporig && node --test tests/landing-site.test.mjs`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add site/src/styles/ site/src/components/NauticalMark.astro site/src/components/Nav.astro site/src/layouts/BaseLayout.astro site/src/pages/index.astro tests/landing-site.test.mjs
git commit -m "feat(site): add Modern Nautical Rigging design tokens, base layout, and nav"
```

---

### Task 4: Hero Section with Install Command Switcher and Looping Terminal Video Bezel

**Files:**
- Create: `site/public/media/demo-poster.svg`
- Create: `site/src/components/Hero.astro`
- Modify: `site/src/pages/index.astro`
- Modify: `tests/landing-site.test.mjs`

**Interfaces:**
- Consumes: `getReporigVersion` and `INSTALL_COMMANDS` from `site/src/data/reporig-meta.ts`; CSS tokens from Task 3.
- Produces: `Hero.astro` component mounted at top of `index.astro`, referencing `/media/demo.webm`, `/media/demo.mp4`, and `/media/demo-poster.svg`.

- [ ] **Step 1: Add failing tests to `tests/landing-site.test.mjs`**

Add tests asserting that `site/dist/index.html`:
1. Renders the live version string from root `package.json` inside the hero eyebrow badge.
2. Renders both `npx skills add timothyjordan/reporig` and `npx reporig inspect --cwd .` with a copy button (`aria-label` present).
3. Renders a `<video` element with `autoplay`, `loop`, `muted`, `playsinline`, `poster="/media/demo-poster.svg"`, `<source src="/media/demo.webm"`, `<source src="/media/demo.mp4"`, plus accessible Play/Pause and Restart controls.
4. `site/public/media/demo-poster.svg` exists and is valid SVG.

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/landing-site.test.mjs`
Expected: FAIL because `Hero.astro` and `demo-poster.svg` do not exist yet.

- [ ] **Step 3: Create `site/public/media/demo-poster.svg` and `site/src/components/Hero.astro`**

1. Create `site/public/media/demo-poster.svg`: a crisp 16:10 vector terminal preview styled in the Modern Nautical Rigging hull-navy palette showing `npx skills add timothyjordan/reporig`, `claude`, `/reporig`, and the generated `.agents/` tree so the hero looks complete before the first local recording and under `prefers-reduced-motion`.
2. Create `site/src/components/Hero.astro`:
   - Eyebrow badge (`v{version} · Zero-dependency CLI · Apache-2.0`).
   - Direct, high-impact headline and subheadline highlighting relief from `AGENTS.md` / harness research and repo-vendored scalability.
   - Tabbed copyable install widget (`Skill Install` -> `npx skills add timothyjordan/reporig`; `Direct CLI` -> `npx reporig inspect --cwd .`) with clipboard copy feedback + `View on GitHub` secondary link.
   - Nautical-instrument terminal bezel housing `<video>` with Play/Pause and Restart buttons, `prefers-reduced-motion` auto-pause handling, and an `error` listener on `<source>`/`<video>` that cleanly shows the static poster overlay when `demo.webm`/`demo.mp4` are not yet recorded.
3. Mount `Hero.astro` in `site/src/pages/index.astro`.

- [ ] **Step 4: Build and run tests**

Run: `cd /home/antigravity/timothyjordan/reporig/site && npm run build && cd /home/antigravity/timothyjordan/reporig && node --test tests/landing-site.test.mjs`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add site/public/media/demo-poster.svg site/src/components/Hero.astro site/src/pages/index.astro tests/landing-site.test.mjs
git commit -m "feat(site): add hero section with install switcher and terminal video bezel"
```

---

### Task 5: Core Story Sections, Interactive Three-Tier Chart, and `impeccable` Polish Pass

**Files:**
- Create: `site/src/components/VendoredComparison.astro`
- Create: `site/src/components/ProgressiveDisclosure.astro`
- Create: `site/src/components/AutonomyGates.astro`
- Create: `site/src/components/HarnessMatrix.astro`
- Create: `site/src/components/CuratedPacks.astro`
- Create: `site/src/components/QuickstartFooter.astro`
- Modify: `site/src/pages/index.astro`
- Modify: `tests/landing-site.test.mjs`

**Interfaces:**
- Consumes: `HARNESSES`, `TIERS`, `AUTONOMY_GATES`, `SPINES`, `CRAFT_PACKS`, `INSTALL_COMMANDS` from `site/src/data/reporig-meta.ts`; CSS tokens from Task 3.
- Produces: Complete 7-section `site/dist/index.html` landing page.

- [ ] **Step 1: Add failing tests to `tests/landing-site.test.mjs`**

Add tests asserting that built `site/dist/index.html`:
1. Contains all section anchors: `id="why-vendor"`, `id="how-it-works"`, `id="harnesses"`, `id="packs"`, `id="quickstart"`, and `<footer`.
2. Names all five supported harnesses (`Claude Code`, `Antigravity`, `Codex`, `Cursor`, `GitHub Copilot`) and key repo artifacts (`.agents/reporig.json`, `.agents/skills/`, `AGENTS.md`, `CLAUDE.md`, `.claude/skills`).
3. Mentions Three-Tier Progressive Disclosure budgets (`100` target lines, `130` line ceiling), `/reporig-audit`, all 3 autonomy tiers (`Always`, `Ask first`, `Never`), and all 5 curated lifecycle spines (`obra/superpowers`, `mattpocock/skills`, `addyosmani/agent-skills`, `EveryInc/compound-engineering-plugin`, `garrytan/gstack`).
4. Contains zero em dashes (`\u2014`) and zero spaced hyphens (` - `) in visible text (stripping `<style>`/`<script>` tags).

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/landing-site.test.mjs`
Expected: FAIL because the six content sections are not built yet.

- [ ] **Step 3: Implement the six section components and compose `site/src/pages/index.astro`**

1. `VendoredComparison.astro` (`#why-vendor`): Side-by-side comparison ("Left at the Dock: Machine-Local Setup" vs. "Onboard in the Repo: Vendored Rig") plus an annotated `<target-repo>/` file tree.
2. `ProgressiveDisclosure.astro` (`#how-it-works`): Interactive keyboard-accessible Tier 1 / Tier 2 / Tier 3 nautical chart explorer (tabs/buttons updating the active chart panel), visual Tier 1 line-budget gauge (`<= 100` target / `130` ceiling), and `/reporig-audit` callout.
3. `AutonomyGates.astro`: Tactile 3-tier switchboard (`Always`, `Ask first`, `Never`) plus zero-trust spec-before-code and black-box verification oracle explanation.
4. `HarnessMatrix.astro` (`#harnesses`): Clean SVG/grid schematic showing one canonical `.agents/` rig connecting natively to Claude Code, Antigravity, Codex, Cursor, and GitHub Copilot.
5. `CuratedPacks.astro` (`#packs`): Lifecycle spines card strip (highlighting multi-spine stage ownership so `SKILL.md` triggers never collide), two-tier verification and craft packs (including `pbakaus/impeccable`), and commit-SHA upgrade safety.
6. `QuickstartFooter.astro` (`#quickstart` + `<footer>`): 3-step launch checklist with copyable commands, GitHub link, Apache-2.0 license notice, and `reporig.dev` colophon.
7. Run a quick copy and visual craft audit using `pbakaus/impeccable`, `blader/humanizer`, and `writing-guidelines` (tight spacing rhythm, crisp contrast, plain direct English, zero em dashes or filler).

- [ ] **Step 4: Build and run tests**

Run: `cd /home/antigravity/timothyjordan/reporig/site && npm run build && cd /home/antigravity/timothyjordan/reporig && node --test tests/landing-site.test.mjs`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add site/src/components/ site/src/pages/index.astro tests/landing-site.test.mjs
git commit -m "feat(site): add core landing sections, interactive tier chart, and quickstart"
```

---

### Task 6: Local Demo Video Recording Pipeline (`site/scripts/record-demo.sh` and `demo.tape`)

**Files:**
- Create: `site/scripts/record-demo.sh` (mode `0755`)
- Create: `site/scripts/demo.tape`
- Modify: `tests/landing-site.test.mjs`

**Interfaces:**
- Produces:
  - `site/scripts/record-demo.sh [--mode live|cli] [--local-source] [--help]`
  - Writes `site/public/media/demo.webm`, `site/public/media/demo.mp4`, and `site/public/media/demo-poster.png`.

- [ ] **Step 1: Add failing tests to `tests/landing-site.test.mjs`**

Add tests asserting:
1. `site/scripts/record-demo.sh` exists, is executable, and passes `bash -n site/scripts/record-demo.sh`.
2. `./site/scripts/record-demo.sh --help` exits 0 and documents `--mode live`, `--mode cli`, and `--local-source`.
3. Running `PATH=/usr/bin:/bin ./site/scripts/record-demo.sh --mode cli` (when `vhs` is unavailable on restricted `PATH`) exits non-zero with a clear `brew install vhs` hint and leaves no stray temp directories.
4. `site/scripts/demo.tape` exists and configures Modern Nautical Rigging theme colors (`#0E1D2F` background) and outputs to `demo.webm`/`demo.mp4`.

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/landing-site.test.mjs`
Expected: FAIL because `record-demo.sh` and `demo.tape` do not exist yet.

- [ ] **Step 3: Implement `site/scripts/record-demo.sh` and `site/scripts/demo.tape`**

1. Create `site/scripts/record-demo.sh` (`#!/usr/bin/env bash`, `set -euo pipefail`):
   - Parses `--mode live|cli` (default `live`), `--local-source` (uses local repo checkout path for `npx skills add` while testing unreleased or private changes), and `--help`.
   - Validates required tools up front (`asciinema`, `agg`, `ffmpeg` for `--mode live`; `vhs`, `ffmpeg` for `--mode cli`) and prints copyable Homebrew install instructions on missing tools before creating temp files.
   - Creates a clean disposable temp git repo (`mktemp -d`) seeded with a minimal Node/TypeScript `package.json` and `git init`, with `trap 'rm -rf "$TMP_DIR"' EXIT`.
   - In `--mode live`: prints a concise recording checklist (install skill, run `claude`, invoke `/reporig`, pick defaults, `exit` when done), runs `asciinema rec --cols 110 --rows 32 "$CAST_FILE"`, renders GIF/frames with `agg` using the Modern Nautical Rigging theme, and transcodes via `ffmpeg` to `site/public/media/demo.webm`, `site/public/media/demo.mp4`, and `site/public/media/demo-poster.png`.
   - In `--mode cli`: runs `vhs` against `site/scripts/demo.tape` inside the temp repo and exports `demo.webm`, `demo.mp4`, and `demo-poster.png` to `site/public/media/`.
2. Create `site/scripts/demo.tape` with the hull-navy `#0E1D2F` theme, crisp typography, and deterministic `reporig inspect` / `preset` / `apply --dry-run` / `apply` showcase.
3. `chmod +x site/scripts/record-demo.sh`.

- [ ] **Step 4: Run tests to verify**

Run: `node --test tests/landing-site.test.mjs`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add site/scripts/record-demo.sh site/scripts/demo.tape tests/landing-site.test.mjs
git commit -m "feat(site): add local demo video recording script and vhs tape"
```

---

### Task 7: `AGENTS.md` Pointer, Tier 3 Demo Runbook, CI Site Build Job, and Full Verification

**Files:**
- Create: `.agents/references/landing-page-demo.md`
- Modify: `AGENTS.md` (add 1 line under `## Context map` above `<!-- reporig:start -->`)
- Modify: `.github/workflows/ci.yml` (add `site` build job)
- Modify: `tests/landing-site.test.mjs`

**Interfaces:**
- Consumes: `site/scripts/record-demo.sh` from Task 6; `site/package-lock.json` from Task 1.
- Produces: Complete CI coverage and agent-discoverable demo recording runbook passing `reporig audit` and all root tests.

- [ ] **Step 1: Add failing tests to `tests/landing-site.test.mjs`**

Add tests asserting:
1. `.agents/references/landing-page-demo.md` exists, mentions `site/scripts/record-demo.sh`, `site/public/media/`, and instructs coding agents to prompt and help the user re-record when `/reporig` onboarding or CLI output changes, with zero em dashes or spaced hyphens.
2. Root `AGENTS.md` links to `.agents/references/landing-page-demo.md` in `## Context map` above `<!-- reporig:start -->`.
3. `.github/workflows/ci.yml` includes a job running `npm ci` and `npm run build` in `site/`.

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/landing-site.test.mjs`
Expected: FAIL because the runbook, `AGENTS.md` pointer, and CI job are not added yet.

- [ ] **Step 3: Create `.agents/references/landing-page-demo.md`, update `AGENTS.md`, and update `.github/workflows/ci.yml`**

1. Create `.agents/references/landing-page-demo.md` documenting:
   - Trigger conditions (changes to `/reporig` stages/prompts, `cli.mjs inspect`/`apply` output, default packs/presets, or generated repo tree).
   - Agent instruction: whenever a PR or release changes any of the above, notify the user and offer to help them run `./site/scripts/record-demo.sh` locally and commit the updated `site/public/media/demo.{webm,mp4}` and `demo-poster.png` files so Cloudflare Pages rebuilds `reporig.dev`.
   - Local commands (`cd site && npm run dev`, `cd site && npm run build`, `./site/scripts/record-demo.sh --mode live`, `./site/scripts/record-demo.sh --mode cli`).
2. Add one line to `AGENTS.md` under `## Context map`:
   `- **Landing page and demo video:** Read \`.agents/references/landing-page-demo.md\` when modifying \`site/\` or changing \`/reporig\` onboarding or CLI output that affects the recorded demo video.`
3. Add a `site` job to `.github/workflows/ci.yml` using `actions/checkout@v4`, `actions/setup-node@v4` (Node 20), `working-directory: site`, `npm ci`, and `npm run build`.

- [ ] **Step 4: Run full verification suite**

Run:
```bash
npm test
node skills/reporig/scripts/cli.mjs audit --cwd .
cd site && npm ci && npm run build
```
Expected: All root tests (including `skill-compliance.test.mjs`, `release-pipeline.test.mjs`, `landing-site.test.mjs`), `reporig audit`, and `site` build PASS with zero errors.

- [ ] **Step 5: Commit**

```bash
git add .agents/references/landing-page-demo.md AGENTS.md .github/workflows/ci.yml tests/landing-site.test.mjs
git commit -m "docs(agents): add landing page demo runbook and CI site build check"
```
