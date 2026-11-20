# reporig Landing Page (`reporig.dev`) Design Specification

Date: 2026-11-19
Status: Approved
Target domain: `https://reporig.dev`
Hosting: Cloudflare Pages

---

## 1. Intent and Why

Developers and engineering leads adopting AI coding agents currently face two recurring problems:

1. **Research fatigue:** Figuring out how to structure `AGENTS.md`, keep context budgets lean, pick reliable workflow skills, and handle harness-specific quirks (Claude Code, Antigravity, Codex, Cursor, GitHub Copilot) takes repeated trial and error.
2. **Machine-local fragility:** Personal dotfiles and locally installed prompts stay trapped on one developer's laptop. Teammates and CI/remote agents do not inherit the same workflow, guardrails, or skills.

`reporig.dev` exists to make two takeaways unmistakable within seconds of landing:

1. **`reporig` removes the research burden:** Run `/reporig` once to get battle-tested zero-trust workflow rules, Three-Tier Progressive Disclosure `AGENTS.md`, and curated skill packs without cobbling together conflicting blog posts.
2. **`reporig` solves agent management scalably by vendoring into the repo:** Everything lives in `.agents/` (with universal `AGENTS.md`, `CLAUDE.md`, and `.claude/skills` bridges) and travels with the repository. Any teammate or coding agent cloning the repo gets the exact same rig out of the box.

The page should feel memorable, crafted, and alive rather than a sterile documentation site or a generic dark-mode purple AI template.

---

## 2. Goals, Non-Goals, and Anti-Goals

### Goals
- Communicate `reporig`'s core value proposition and harness innovations clearly to individual developers, staff engineers, and engineering leads.
- Establish a distinctive **Modern Nautical Rigging** brand identity designed and audited using `pbakaus/impeccable`.
- Feature a looping terminal setup video in the hero showing a developer installing the skill, launching Claude Code, running `/reporig`, choosing defaults, and seeing the rigged repository.
- Provide a local, ad-hoc recording script (`site/scripts/record-demo.sh`) that the maintainer can run in their terminal to regenerate the hero video, commit it to GitHub, and trigger a Cloudflare Pages rebuild.
- Add a concise pointer in root `AGENTS.md` (linking to `.agents/references/landing-page-demo.md`) so coding agents remind and help the maintainer re-record the demo video whenever CLI or `/reporig` onboarding changes alter what the demo looks like.
- Deploy cleanly as a fast static site on Cloudflare Pages from `site/` inside this repository.

### Non-Goals
- Multi-page documentation portal, blog, or search engine (v1 is a focused single-page landing site; Astro keeps the door open for `/docs` later).
- Interactive web-based `/reporig` config generator or backend API.
- Automated video rendering inside Cloudflare Pages builds or live LLM execution in CI.
- Analytics, cookie banners, or third-party tracking scripts.

### Anti-Goals (Failure Conditions)
- **Cartoonish nautical clichés:** No pirate tropes, skulls, cartoonish anchors, rope borders, or novelty nautical puns that undermine engineering credibility.
- **Generic AI SaaS template:** No dark-mode purple-to-cyan neon gradients, generic glassmorphic bento cards, or buzzword-heavy hero copy.
- **Bloat in the npm package or root runtime:** Root `package.json` must remain zero-dependency, and `npm pack` must not include `site/` files.
- **Tier 1 `AGENTS.md` budget violation:** Updating root `AGENTS.md` for the demo-recording reminder must keep `reporig audit` green (`<= 100` target lines, `<= 130` ceiling).
- **AI-slop prose:** All visible copy must follow plain, direct English with no em dashes or spaced hyphens as sentence punctuation.

---

## 3. Constraints

- **Repository layout:** The site lives in `site/` with its own isolated `site/package.json` and lockfile. Root `package.json` (`"files": ["skills", "plugin.json", ".claude-plugin", "README.md", "LICENSE"]`) remains untouched for npm publishing.
- **Cloudflare Pages deployment:** Static output built from `site/` (`npm run build` -> `site/dist/`). No server-side runtime required.
- **Design craft:** Vendor and apply `pbakaus/impeccable` (and respect `blader/humanizer` and `vercel-labs/agent-skills#writing-guidelines` already vendored in `.agents/skills/`) during visual design, implementation, and polish.
- **Accessibility and performance:** Semantic HTML, keyboard-accessible interactive controls, `prefers-reduced-motion` support (video pauses or shows static poster when reduced motion is preferred, with manual play/pause control), strong contrast ratios, and fast First Contentful Paint.
- **Accurate product facts:** Every CLI command, file path, harness name, line budget (`<= 100` target / `130` ceiling), preset name, and curated pack shown on the page must match the real `reporig` codebase (`README.md` and `skills/reporig/scripts/catalog.mjs`).

---

## 4. Approaches Considered

We evaluated three architectures for `site/` and the demo video workflow:

1. **Option 1: Astro static site in `site/` + local Charm `vhs` recording script (Selected)**
   - *Summary:* Isolated `site/package.json` using Astro for componentized page sections, shipping pure HTML/CSS and minimal vanilla JS for copy buttons and interactive tier/harness toggles. Builds to `site/dist/` for Cloudflare Pages. Local `site/scripts/record-demo.sh` + `vhs` tape generates `demo.webm`, `demo.mp4`, and `demo-poster.png` into `site/public/media/`.
   - *Tradeoffs:* Adds an isolated `site/package.json` build step, in exchange for clean component organization, asset optimization, near-zero client JS, and an easy path to add `/docs` later.
   - *Why selected:* User chose Option 1 for its balance of craft, maintainability, fast static output on Cloudflare Pages, and future extensibility.

2. **Option 2: Zero-build static HTML/CSS/JS in `site/` + local `vhs` recording script**
   - *Summary:* Raw `index.html`, `styles.css`, and `main.js` served directly by Cloudflare Pages with no bundler or `site/package.json`.
   - *Tradeoffs:* Zero build step and zero site dependencies, but no component reuse, manual asset hashing/minification, and harder maintenance if more pages are added.

3. **Option 3: Vite + React/TypeScript SPA in `site/` + local `vhs` recording script**
   - *Summary:* Full client-side React app suited for a stateful web configurator.
   - *Tradeoffs:* Unnecessary client JS weight and tooling overhead for a focused marketing landing page without an embedded app configurator.

---

## 5. Brand Identity: Modern Nautical Rigging

### Concept
**Naval blueprint meets modern marine chartplotter.** Think hydrographic survey charts, shipwright drafting tables, brass precision instruments, and crisp technical typography. The nautical metaphor maps directly to `reporig`'s architecture without kitsch:

- **Rig the ship once, sail with any crew:** Configuration is vendored onboard in `.agents/` rather than left on one developer's laptop at the dock.
- **Charts at three zoom scales:** Three-Tier Progressive Disclosure `AGENTS.md` (Tier 1 bridge routing map -> Tier 2 harbor/subdirectory charts -> Tier 3 deep reference almanac).
- **Standing orders and bulkheads:** Zero-trust workflow gates and 3-tier autonomy switches (`Always`, `Ask first`, `Never`).
- **Universal rigging:** One repo setup powering Claude Code, Antigravity, Codex, Cursor, and GitHub Copilot.

### Visual Direction (to be refined under `pbakaus/impeccable`)
- **Surface & Palette:** Warm hydrographic chart paper (`#F5F2EA` / `#EDE8DC` range) paired with deep maritime hull navy (`#0E1D2F` / `#13263C`) for high-contrast sections and the terminal frame, brass/ochre accents (`#B8862B` / `#D49B35`), international maritime signal orange (`#D94F2A`) for primary CTAs and active indicators, and seafoam/chart-green (`#1F7A63`) for verified/green-check states.
- **Graphical Motifs:** Subtle latitude/longitude coordinate ticks, fine drafting gridlines, compass-rose degree markers, clean technical SVG schematics (never cartoon clip art), and tactile instrument styling for autonomy switches and line-budget gauges.
- **Typography:** Expressive display sans or neo-grotesque for headlines, crisp body sans for readability, and a sharp technical monospace for CLI commands, file trees, coordinate labels, and terminal output.
- **Voice:** Direct, confident, developer-to-developer. Light nautical framing in section eyebrows or visual metaphors; concrete, practical engineering prose in body copy.

---

## 6. Page Architecture and Content Sections

The landing page (`site/src/pages/index.astro`) is structured into seven focused sections:

1. **Top Navigation Bar**
   - `reporig` wordmark with a crisp geometric nautical/rigging mark.
   - Anchor links: `Why Vendor`, `How It Works`, `Harnesses`, `Packs`, `Quickstart`.
   - External link to GitHub (`https://github.com/timothyjordan/reporig`) and primary action button (`Rig a Repo` jumping to Quickstart / copy command).

2. **Hero Section**
   - Eyebrow badge (e.g., `v0.1.2 · Zero-dependency CLI · Apache-2.0`). *Our call:* Astro reads the version directly from `../package.json` at build time (with a safe fallback if unavailable), keeping the badge synced with every release without modifying `release-please-config.json` or `tests/release-pipeline.test.mjs`.
   - Headline communicating the core relief: stop researching `AGENTS.md` and harness quirks from scratch; rig your repo once for every teammate and coding agent.
   - Subheadline explaining that `/reporig` vendors deterministic rules, three-tier context maps, and curated skills directly into `.agents/`.
   - Primary CTA: copyable install command (`npx skills add timothyjordan/reporig`) with a secondary toggle/tab for direct CLI (`npx reporig inspect --cwd .`) and a `View on GitHub` link.
   - **Hero Visual: Looping Terminal Setup Video**
     - Framed inside a styled nautical-instrument terminal bezel with subtle playback controls (Play/Pause, Restart) and a caption noting it is recorded from a real setup flow.
     - `<video autoplay loop muted playsinline poster="/media/demo-poster.png">` sourcing `/media/demo.webm` and `/media/demo.mp4`.
     - **Graceful fallback:** If reduced motion is enabled, or before the maintainer runs the first recording (or if video assets are placeholder), display a crisp static SVG/PNG poster or clean terminal preview frame so the hero always looks complete and polished.

3. **The Problem & Scalable Unlock: "Onboard in the Repo, Not Left at the Dock"**
   - Side-by-side comparison contrasting **Machine-Local Setup** (personal dotfiles, divergent agent behavior across teammates, stale copy-pasted prompts, vendor-locked config folders) vs. **Repo-Vendored Rig** (`.agents/reporig.json`, `.agents/skills/`, `AGENTS.md`, `CLAUDE.md`, `.claude/skills` symlink committed once so every clone and every agent shares the exact same workflow).
   - Concrete annotated file tree showing the exact artifacts `/reporig` writes into `<target-repo>/`.

4. **Harness Innovations Spotlight**
   - **Three-Tier Progressive Disclosure `AGENTS.md`:** Interactive nautical-chart explorer letting visitors click through **Tier 1** (Bridge Map: root `AGENTS.md`, `<= 100` target lines, fenced managed block preserving maintainer notes byte-for-byte), **Tier 2** (Local Charts: `<subdir>/AGENTS.md` and on-demand `SKILL.md` bodies), and **Tier 3** (Reference Almanac: `.agents/references/*` and `docs/*`), alongside a visual line-budget gauge and `/reporig-audit` callout.
   - **Zero-Trust Workflow & 3-Tier Autonomy Gates:** Tactile switchboard visual showcasing `Always (autonomous)`, `Ask first (human gate)`, and `Never (hard stops)`, plus spec-before-code and black-box verification against written specs.

5. **Universal Cross-Harness Portability ("One Rig, Any Crew")**
   - Clean schematic showing how one canonical `.agents/` rig bridges natively to **Claude Code** (`CLAUDE.md` + `.claude/skills` symlink), **Antigravity** (`AGENTS.md` + `.agents/skills/` + optional Linear CLI shim), **Codex**, **Cursor**, and **GitHub Copilot**, without forcing a team to standardize on one editor or vendor.

6. **Curated Spines, Craft Packs, and Built-In Audit**
   - Highlights that `reporig` removes the guesswork of choosing and wiring community skills:
     - **Lifecycle spines** (`obra/superpowers`, `mattpocock/skills`, `addyosmani/agent-skills`, `EveryInc/compound-engineering-plugin`, `garrytan/gstack`) with deterministic multi-spine stage ownership so triggers never collide.
     - **Two-tier verification and craft packs** (security, prose, frontend/UI including `pbakaus/impeccable`, accessibility, Playwright E2E, and stack-specific craft packs) auto-selected from detected repo signals.
     - **Safe upgrades & `/reporig-audit`**: commit-SHA tracking, dry-run previews, and read-only progressive disclosure audits.

7. **Quickstart CTA & Footer**
   - 3-step launch checklist:
     1. Install the skill (`npx skills add timothyjordan/reporig`)
     2. Run `/reporig` in your coding agent (or `npx reporig inspect --cwd .`)
     3. Commit `.agents/`, `AGENTS.md`, and `CLAUDE.md` so your whole team inherits it.
   - Clean footer with GitHub repo link, `RELEASING` / License (`Apache-2.0`), and `reporig.dev`.

---

## 7. Terminal Demo Video Recording Pipeline

### Workflow
1. The maintainer runs `site/scripts/record-demo.sh` locally in their terminal whenever they want to produce or refresh the hero demo video.
2. The script creates an isolated temporary git repository (seeded with a realistic minimal project, e.g., a Node/TypeScript app with `package.json` and `git init`) so it never touches the maintainer's working tree.
3. Recording supports two modes:
   - **`--mode live` (default, interactive):** Launches a clean recorded shell inside the disposable temp repo (using `asciinema rec` or `vhs record` with a matching nautical terminal theme) and prints a short checklist banner before capture starts. The maintainer runs `npx skills add timothyjordan/reporig` (or installs from the local repo checkout via `--local-source` when testing unreleased changes or while the repo is private), launches `claude`, runs `/reporig`, and selects defaults at their own pace without brittle fixed keystroke timings. When the maintainer exits the shell, the script automatically converts the recording into looping web media.
   - **`--mode cli` (automated offline fallback):** Runs Charm `vhs` against `site/scripts/demo.tape` to drive the deterministic `reporig` CLI flow (`reporig inspect` / `preset` / `apply --dry-run` / `apply`) in the temp repo with zero Anthropic API calls, useful for fast local smoke tests and theme verification.
4. Output files are written directly to:
   - `site/public/media/demo.webm` (primary web playback, compact)
   - `site/public/media/demo.mp4` (Safari / broad fallback)
   - `site/public/media/demo-poster.png` (first/key frame for instant paint and reduced-motion fallback)
5. The maintainer previews the generated video, commits the updated media files to git, and pushes to GitHub, which triggers Cloudflare Pages to rebuild and publish `reporig.dev`.

### Recording Script Requirements
- **Dependency checks:** Check for required local tools (`asciinema` + `agg` + `ffmpeg` for `--mode live`, or `vhs` + `ffmpeg` for `--mode cli`) up front and print clear, copyable Homebrew/install instructions if any are missing.
- **Visual consistency:** Both modes apply a custom terminal theme matching the Modern Nautical Rigging palette (deep hull navy background, crisp chart-paper foreground, brass/signal-orange/seafoam ANSI accents), consistent font size, padding, and 16:10 or 16:9 aspect ratio so the video sits seamlessly inside the hero bezel.
- **Initial PR state:** Before the maintainer runs their first local `--mode live` capture, the initial PR commits a crisp static SVG/PNG poster graphic (`site/public/media/demo-poster.png` / SVG fallback) so the hero looks complete and polished immediately.
- **Cleanup:** Always remove the temporary fixture repo on exit via `trap`.

---

## 8. `AGENTS.md` Instruction for Coding Agents

To keep the hero video fresh as `reporig` evolves without violating Tier 1 `AGENTS.md` line budgets:

1. Add one concise pointer line in root `AGENTS.md` under `## Context map` (outside `<!-- reporig:start -->`):
   - **Landing page and demo video:** Read `.agents/references/landing-page-demo.md` when modifying `site/` or changing `/reporig` onboarding/CLI output that affects the recorded demo video.
2. Create `.agents/references/landing-page-demo.md` (Tier 3 reference) documenting:
   - Which changes affect the recorded demo video (changes to `/reporig` prompts/stages, `cli.mjs inspect`/`apply` output, default packs/presets, or generated repo layout).
   - Instruction for coding agents: whenever a PR or release includes such changes, proactively notify the user and offer to help them run `site/scripts/record-demo.sh` locally and commit the refreshed `site/public/media/demo.{webm,mp4}` and `demo-poster.png` files.
   - Exact commands for running the site locally (`cd site && npm run dev`), building (`cd site && npm run build`), and recording (`./site/scripts/record-demo.sh`).

---

## 9. Cloudflare Pages & Repository Integration

- **Directory:** `site/`
- **Cloudflare Pages settings:**
  - Root directory: `site`
  - Build command: `npm run build`
  - Build output directory: `dist`
  - Node version: `20` or `22` (via `.node-version` or Cloudflare Pages environment setting)
- **Config files in `site/`:**
  - `site/package.json` and committed `site/package-lock.json` (Astro + `dev`, `build`, `preview` scripts, ensuring deterministic `npm ci` in CI)
  - `site/astro.config.mjs` (`site: 'https://reporig.dev'`, static output)
  - `site/public/_headers` (sensible caching headers for `/media/*` and static assets, plus security headers like `X-Content-Type-Options: nosniff`, `Referrer-Policy`)
  - `site/wrangler.jsonc` is intentionally omitted; local static previews use `npm run preview` inside `site/`.
- **CI and Tests:**
  - Add a `site` build check (`cd site && npm ci && npm run build`) to `.github/workflows/ci.yml` on PRs and pushes to `main` (approved by user per `AGENTS.md` Ask-First Gate #3).
  - Existing root `npm test` continues to pass (including `reporig audit` and npm tarball packaging tests confirming `site/` is excluded from the published npm package).
- **Vendoring `pbakaus/impeccable` and compliance test reconciliation:**
  - Permanently vendor `pbakaus/impeccable` into `.agents/skills/` via `reporig` (with `.agents/reporig.json` updated and any other newly triggered frontend packs not selected marked as evaluated in `evaluatedUpgrades`).
  - Update `tests/skill-compliance.test.mjs` to match the repository's updated pack list and frontend footprint (approved by user per `AGENTS.md` Hard Stop #3).

---

## 10. What Is Left to the Builder

- Exact hex tuning, type scale, spacing tokens, and dark/light section rhythm (refined using `pbakaus/impeccable`).
- Exact inline SVG paths for the nautical compass/chart schematics and `reporig` wordmark.
- Exact Astro component decomposition under `site/src/components/`.
- Exact `vhs` timing delays (`Sleep` intervals) and prompt-matching wait conditions in `site/scripts/demo.tape` to accommodate Claude Code startup and response latency.
- Placeholder poster graphic (`site/public/media/demo-poster.png` or SVG fallback) committed initially so the site builds and looks complete immediately before the maintainer runs their first local `record-demo.sh` capture.
