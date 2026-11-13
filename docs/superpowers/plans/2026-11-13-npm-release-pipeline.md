# Reporig npm Packaging and Auto-Publish Pipeline Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Package `reporig` for public distribution on npm (`npx reporig`), wire up GitHub Actions CI and `release-please` + Node 24 OIDC Trusted Publishing modeled on `timothyjordan/cloudtracer` and `timothyjordan/a14y`, and bootstrap `reporig@0.1.0` on npm.

**Architecture:** Expose the existing zero-dependency Node.js engine (`skills/reporig/scripts/cli.mjs`) as the `reporig` binary with a strict `package.json` `files` allowlist under `Apache-2.0`. Automate per-PR testing via `.github/workflows/ci.yml` (Node 20) and Conventional Commit releases via `.github/workflows/release.yml` (`googleapis/release-please-action@v5` keeping `package.json`, `plugin.json`, `.claude-plugin/plugin.json`, and `REPORIG_VERSION` synchronized, followed by a Node 24 OIDC `publish-npm` job without `--provenance` while the GitHub repo remains private).

**Tech Stack:** Node.js 20+ native ESM (`node:test`), GitHub Actions (`actions/checkout@v4`, `actions/setup-node@v4`, `googleapis/release-please-action@v5`), npm OIDC Trusted Publishing.

**Spec:** `docs/superpowers/specs/2026-11-13-npm-release-pipeline-design.md`

## Global Constraints

1. Zero external npm `dependencies` or `devDependencies` in `package.json`; runtime floor stays `"node": ">=20.0.0"`.
2. Never use em dashes (`\u2014`) or spaced hyphens (` - ` or ` -- `, including indented `  - ` bullets) in specs, plans, code comments, workflow comments, commit messages, PR descriptions, or documentation.
3. Omit `--provenance` in `.github/workflows/release.yml` while `timothyjordan/reporig` is a private GitHub repository; never add long-lived `NPM_TOKEN` secrets or `npm install -g npm@latest` steps.
4. Use `chore:`, `ci:`, `docs:`, or `test:` commit prefixes (never `feat:` or `fix:`) across all commits on this setup branch so `release-please` stays anchored at `0.1.0` on merge until real post-0.1.0 feature or fix commits land.
5. Do not edit protected path `skills/reporig/scripts/templates/`.

## Review Focus

1. **Hardcoded `'0.1.0'` assertions breaking CI on future `release-please` PRs:** When `release-please` bumps `0.1.0` to `0.1.1` or `0.2.0`, hardcoded `'0.1.0'` checks in `tests/schema.test.mjs` would fail CI; tests must assert valid semver plus cross-file equality (`package.json`, `plugin.json`, `.claude-plugin/plugin.json`, `REPORIG_VERSION`, and `.release-please-manifest.json`).
2. **Tarball file leakage or missing bundled templates:** `npm pack --dry-run --json` must pack `skills/reporig/SKILL.md`, `skills/reporig/scripts/cli.mjs`, `skills/reporig/scripts/templates/linear-cli.mjs`, `plugin.json`, `.claude-plugin/plugin.json`, `README.md`, and `LICENSE`, while excluding `tests/`, `docs/`, `.agents/`, and `.github/`.
3. **Broken `npx reporig` binary entry after install:** `package.json` `bin.reporig` must resolve to a packed file with `#!/usr/bin/env node`, executable mode (`0o755`), and working CLI execution (`inspect --cwd`).
4. **`release-please` draft tag loop, Node 20 `npm@latest` `EBADENGINE` crash, or private-repo `--provenance` failure:** `release-please-config.json` must never set `"draft": true`, and `.github/workflows/release.yml` must run `publish-npm` on Node 24 without `npm install -g npm`, `--provenance`, or `NPM_TOKEN`.
5. **Premature `0.2.0` release PR on initial setup merge:** All setup commits on `feat/npm-release-pipeline` must use non-bumping Conventional Commit types (`chore:`, `ci:`, `docs:`, `test:`) so `release-please` waits for the first post-setup `feat:` or `fix:` commit.

---

### Task 1: Public npm Packaging, License, Version Marker, and Tarball Verification (`TJ-1959`)

**Files:**
- Create: `LICENSE`
- Create: `tests/pack.test.mjs`
- Modify: `package.json`
- Modify: `skills/reporig/scripts/catalog.mjs:1-2`
- Modify: `README.md:20-43`
- Modify: `tests/schema.test.mjs:25-30` and `tests/schema.test.mjs:95-135`

**Interfaces:**
- Consumes: `REPORIG_VERSION` from `skills/reporig/scripts/catalog.mjs`, `package.json`, `plugin.json`, `.claude-plugin/plugin.json`.
- Produces: Public `package.json` (`bin.reporig`, `files`, `license: "Apache-2.0"`, `publishConfig.access: "public"`), `LICENSE`, `// x-release-please-version` marker on `REPORIG_VERSION` in `skills/reporig/scripts/catalog.mjs`, dynamic version-parity checks in `tests/schema.test.mjs`, and `npm pack --dry-run --json` assertions in `tests/pack.test.mjs`.

- [ ] **Step 1: Update `tests/schema.test.mjs` and write failing `tests/pack.test.mjs`**

In `tests/schema.test.mjs`:
1. Replace `assert.equal(REPORIG_VERSION, '0.1.0')` with `assert.match(REPORIG_VERSION, /^\d+\.\d+\.\d+$/)`.
2. In `'workspace manifests obey zero-dependency, plugin schema, and prose punctuation rules'`, replace `assert.equal(pkg.private, true)` and `assert.equal(pkg.version, '0.1.0')` with assertions checking:
   1. `assert.equal(pkg.private, undefined)`
   2. `assert.equal(pkg.license, 'Apache-2.0')`
   3. `assert.deepEqual(pkg.publishConfig, { access: 'public' })`
   4. `assert.deepEqual(pkg.bin, { reporig: './skills/reporig/scripts/cli.mjs' })`
   5. `assert.match(pkg.version, /^\d+\.\d+\.\d+$/)`
   6. `assert.equal(REPORIG_VERSION, pkg.version)`
   7. `assert.equal(rootPlugin.version, pkg.version)`
   8. `assert.equal(claudePlugin.version, pkg.version)`

Create `tests/pack.test.mjs` using `node:test`, `node:assert/strict`, `node:child_process` (`execFileSync`), `node:fs`, and `node:path`:
1. Test `'npm pack --dry-run includes exact public files and excludes repo-internal directories'`:
   1. Run `execFileSync('npm', ['pack', '--dry-run', '--json'], { cwd: REPO_ROOT, encoding: 'utf8', timeout: 30000 })` and parse `JSON.parse(stdout)[0].files.map((f) => f.path)`.
   2. Assert packed paths include `'package.json'`, `'LICENSE'`, `'README.md'`, `'plugin.json'`, `'.claude-plugin/plugin.json'`, `'skills/reporig/SKILL.md'`, `'skills/reporig/scripts/cli.mjs'`, and `'skills/reporig/scripts/templates/linear-cli.mjs'`.
   3. Assert zero packed paths start with `'tests/'`, `'docs/'`, `'.agents/'`, `'.github/'`, or `'.superpowers/'`.
2. Test `'bin.reporig points to an executable Node ESM entrypoint documented in README.md'`:
   1. Read `package.json`, resolve `pkg.bin.reporig` relative to `REPO_ROOT`, assert the file exists inside the packed path list, starts with `'#!/usr/bin/env node\n'`, and has executable owner bit `(fs.statSync(binPath).mode & 0o100) !== 0`.
   2. Assert `skills/reporig/scripts/catalog.mjs` contains `// x-release-please-version` on the `REPORIG_VERSION` line.
   3. Assert `README.md` documents `npx reporig`.
   4. Assert `LICENSE` and `tests/pack.test.mjs` contain zero `\u2014` and zero `/\x20--?\x20/` matches.

- [ ] **Step 2: Run tests to verify they fail**

Run: `node --test tests/schema.test.mjs tests/pack.test.mjs`
Expected: FAIL (`pkg.private` is `true`, `LICENSE` missing, `x-release-please-version` missing).

- [ ] **Step 3: Update `package.json`, `LICENSE`, `skills/reporig/scripts/catalog.mjs`, and `README.md`**

1. Write standard Apache License 2.0 text to `LICENSE` (ensuring zero `\u2014` and zero `/\x20--?\x20/` matches; note the standard Apache-2.0 text uses no em dashes, check and replace any spaced hyphen if present in the appendix boilerplate).
2. Update `package.json`:
   ```json
   {
     "name": "reporig",
     "version": "0.1.0",
     "description": "Portable zero-trust workflow engine and unified /reporig skill for AI coding agents.",
     "license": "Apache-2.0",
     "author": "Timothy Jordan",
     "homepage": "https://reporig.dev",
     "repository": {
       "type": "git",
       "url": "git+https://github.com/timothyjordan/reporig.git"
     },
     "bugs": {
       "url": "https://github.com/timothyjordan/reporig/issues"
     },
     "publishConfig": {
       "access": "public"
     },
     "type": "module",
     "bin": {
       "reporig": "./skills/reporig/scripts/cli.mjs"
     },
     "files": [
       "skills",
       "plugin.json",
       ".claude-plugin",
       "README.md",
       "LICENSE"
     ],
     "engines": {
       "node": ">=20.0.0"
     },
     "scripts": {
       "test": "node --test tests/*.test.mjs"
     },
     "keywords": [
       "ai",
       "agents",
       "agents-md",
       "claude-code",
       "antigravity",
       "codex",
       "cursor",
       "skills",
       "sdlc",
       "workflow"
     ]
   }
   ```
3. Update line 1 of `skills/reporig/scripts/catalog.mjs` to:
   ```js
   export const REPORIG_VERSION = '0.1.0'; // x-release-please-version
   ```
4. Add a concise `### Direct Engine CLI (npm)` subsection under `## Installation` in `README.md` showing `npx reporig inspect --cwd .` alongside `npx skills add timothyjordan/reporig`.

- [ ] **Step 4: Run full test suite to verify everything passes**

Run: `npm test`
Expected: PASS (`0` failures across all test suites).

- [ ] **Step 5: Commit**

```bash
git add LICENSE package.json skills/reporig/scripts/catalog.mjs README.md tests/schema.test.mjs tests/pack.test.mjs
git commit -m "chore(pkg): configure public npm metadata, Apache-2.0 license, and pack tests (TJ-1959)"
```

---

### Task 2: GitHub Actions CI + `release-please` OIDC Workflows, Dogfooded Config Sync, and `RELEASING.md` (`TJ-1959`)

**Files:**
- Create: `.github/workflows/ci.yml`
- Create: `.github/workflows/release.yml`
- Create: `release-please-config.json`
- Create: `.release-please-manifest.json`
- Create: `RELEASING.md`
- Create: `tests/release-pipeline.test.mjs`
- Modify: `.agents/reporig.json`
- Modify: `AGENTS.md`
- Modify: `tests/skill-compliance.test.mjs:424-435`

**Interfaces:**
- Consumes: `package.json`, `plugin.json`, `.claude-plugin/plugin.json`, `skills/reporig/scripts/catalog.mjs` (`// x-release-please-version`), `skills/reporig/scripts/inspect.mjs` (`inspectRepo`), `skills/reporig/scripts/cli.mjs` (`apply --skip-skills`).
- Produces: `.github/workflows/ci.yml`, `.github/workflows/release.yml`, `release-please-config.json`, `.release-please-manifest.json`, `RELEASING.md`, synced `.agents/reporig.json` + `AGENTS.md`, and `tests/release-pipeline.test.mjs`.

- [ ] **Step 1: Write failing `tests/release-pipeline.test.mjs` and add `RELEASING.md` to `tests/skill-compliance.test.mjs`**

Create `tests/release-pipeline.test.mjs` asserting:
1. `'release-please-config.json and .release-please-manifest.json keep all four version surfaces aligned without draft releases'`:
   1. Parse `release-please-config.json` and `.release-please-manifest.json` and `package.json`.
   2. Assert `manifest['.'] === pkg.version`.
   3. Assert `config['release-type'] === 'node'`, `config['bump-minor-pre-major'] === true`, `config['bump-patch-for-minor-pre-major'] === true`, `config['include-component-in-tag'] === false`, `config['include-v-in-tag'] === true`.
   4. Assert `config.draft !== true` and `config.packages['.'].draft !== true`.
   5. Assert `config.packages['.']['package-name'] === 'reporig'` and `extra-files` contains `{ type: 'json', path: 'plugin.json', jsonpath: '$.version' }`, `{ type: 'json', path: '.claude-plugin/plugin.json', jsonpath: '$.version' }`, and `{ type: 'generic', path: 'skills/reporig/scripts/catalog.mjs' }`, and every referenced file exists.
2. `'ci.yml and release.yml enforce Node 20 CI floor, Node 24 OIDC Trusted Publishing, workflow_dispatch escape hatch, and private-repo constraints'`:
   1. Read `.github/workflows/ci.yml`: assert it triggers on `push` to `main` and `pull_request`, sets `node-version: '20'` (or `20`), and runs `npm test`.
   2. Read `.github/workflows/release.yml`: assert it triggers on `push` to `main` and `workflow_dispatch`, uses `googleapis/release-please-action@v5`, sets `id-token: write` and `registry-url: 'https://registry.npmjs.org'`, uses `node-version: '24'` in `publish-npm`, runs `npm test` before `npm publish --access public`, does **not** contain `NPM_TOKEN`, does **not** contain `npm install -g npm`, and does **not** pass `--provenance` in the `run:` command while the repo is private.
   3. Call `inspectRepo(REPO_ROOT)` and assert `inspection.detected.ciProvider === 'github-actions'` and `inspection.currentConfig.providers.ci.provider === 'github-actions'`.
3. `'RELEASING.md, workflows, and release configs obey prose and secret hygiene'`:
   1. Check `RELEASING.md`, `.github/workflows/ci.yml`, `.github/workflows/release.yml`, `release-please-config.json`, and `tests/release-pipeline.test.mjs` for zero `\u2014` and zero `/\x20--?\x20/` matches, and assert `RELEASING.md` documents Trusted Publisher setup (`release.yml`, `timothyjordan/reporig`), `workflow_dispatch`, and enabling `--provenance` when making the GitHub repository public.

Also append `path.join(REPO_ROOT, 'RELEASING.md')` to `checkedFiles` in `tests/skill-compliance.test.mjs`.

- [ ] **Step 2: Run tests to verify they fail**

Run: `node --test tests/release-pipeline.test.mjs tests/skill-compliance.test.mjs`
Expected: FAIL (`release-please-config.json`, `ci.yml`, `release.yml`, and `RELEASING.md` do not exist yet).

- [ ] **Step 3: Create `release-please` configs, GitHub Actions workflows, `RELEASING.md`, and sync dogfooded config**

1. Write `.release-please-manifest.json`:
   ```json
   {
     ".": "0.1.0"
   }
   ```
2. Write `release-please-config.json` (root package `"."`, `"package-name": "reporig"`, `"include-component-in-tag": false`, `"include-v-in-tag": true`, `"bump-minor-pre-major": true`, `"bump-patch-for-minor-pre-major": true`, `extra-files` for `plugin.json`, `.claude-plugin/plugin.json`, and `skills/reporig/scripts/catalog.mjs`, plus clean `pull-request-header` and `pull-request-footer` linking `RELEASING.md` with zero em dashes and zero spaced hyphens).
3. Write `.github/workflows/ci.yml`:
   1. Trigger on `push` (`branches: [main]`) and `pull_request`.
   2. `permissions: contents: read`.
   3. Run `actions/checkout@v4`, `actions/setup-node@v4` (`node-version: '20'`), and `npm test` (zero npm dependencies, so `npm test` runs directly without needing a lockfile).
4. Write `.github/workflows/release.yml` modeled on `timothyjordan/cloudtracer`:
   1. Trigger on `push` (`branches: [main]`) and `workflow_dispatch` (boolean or confirmation input to republish the current `main` version on infra recovery, skipping `release-please`).
   2. Top-level `permissions` (`contents: write`, `pull-requests: write`, `id-token: write`) and `concurrency` (`group: release-${{ github.ref }}`, `cancel-in-progress: false`).
   3. `release-please` job (`if: github.event_name == 'push'`, `googleapis/release-please-action@v5`, outputs `releases_created` and `paths_released`).
   4. `publish-npm` job (`needs: release-please`, runs on `workflow_dispatch` or when `needs.release-please.outputs.releases_created == 'true'`, `permissions: contents: read` + `id-token: write`, `actions/checkout@v4`, `actions/setup-node@v4` with `node-version: '24'` and `registry-url: 'https://registry.npmjs.org'`, `npm test`, and `npm publish --access public`).
5. Write `RELEASING.md` covering:
   1. Quick reference table and Conventional Commits (`feat:` minor, `fix:` patch, pre-1.0 rules, non-bumping `chore:` / `docs:` / `ci:` / `test:`).
   2. Merging the `"chore: release main"` PR and how all 4 version locations stay synced.
   3. OIDC Trusted Publishing on Node 24 (why no `NPM_TOKEN` and no `npm install -g npm@latest`), plus the step-by-step `npmjs.com` Trusted Publisher setup (`https://www.npmjs.com/package/reporig/access` -> GitHub Actions -> Owner `timothyjordan`, Repository `reporig`, Workflow filename `release.yml`, Environment blank).
   4. Why GitHub Releases are published immediately (never `draft: true`).
   5. Manual `workflow_dispatch` escape hatch.
   6. Enabling `--provenance` once `timothyjordan/reporig` switches from private to public on GitHub.
6. Copy `.agents/reporig.json` to `/tmp/reporig-ci-draft.json`, update `providers.ci.provider` to `"github-actions"`, run `node skills/reporig/scripts/cli.mjs apply --cwd . --config /tmp/reporig-ci-draft.json --skip-skills`, and delete `/tmp/reporig-ci-draft.json`.

- [ ] **Step 4: Run full test suite and verify commit prefix hygiene**

Run: `npm test && git log --format=%s main..HEAD`
Expected: PASS (`0` failures across all test files) and all branch commit subjects use non-bumping prefixes (`docs:`, `chore:`, `ci:`).

- [ ] **Step 5: Commit**

```bash
git add .github/workflows/ci.yml .github/workflows/release.yml release-please-config.json .release-please-manifest.json RELEASING.md .agents/reporig.json AGENTS.md tests/release-pipeline.test.mjs tests/skill-compliance.test.mjs
git commit -m "ci(release): add GitHub Actions CI, release-please OIDC publish workflow, and RELEASING.md (TJ-1959)"
```

---

### Task 3: One-Time `0.1.0` Manual Bootstrap Publish to npm (`TJ-1959`)

**Files:**
- None modified (publishes current `0.1.0` tarball to `https://registry.npmjs.org/reporig` so `npmjs.com` Trusted Publishing can be bound to `release.yml`).

**Interfaces:**
- Consumes: Task 1 `package.json` (`reporig@0.1.0`) + `LICENSE` + `skills/`, verified green `npm test`.
- Produces: Live `reporig@0.1.0` package on `npmjs.com`.

- [ ] **Step 1: Verify local npm authentication (`npm whoami`)**

Run: `npm whoami`
Expected: Prints npm username. If `401 Unauthorized`, run `npm login` (or prompt the user with the printed browser authentication URL and wait until `npm whoami` succeeds).

- [ ] **Step 2: Run pre-publish test and dry-run tarball check**

Run: `npm test && npm pack --dry-run`
Expected: `0` test failures and clean tarball file list at `reporig-0.1.0.tgz`.

- [ ] **Step 3: Publish `reporig@0.1.0` to npm**

Run: `npm publish --access public`
Expected: `+ reporig@0.1.0` (if npm prompts for browser 2FA / OTP URL, surface the link to the user to approve).

- [ ] **Step 4: Verify published package metadata on npm registry**

Run: `npm view reporig version bin dist-tags`
Expected: Version `'0.1.0'` and `bin.reporig` live on `registry.npmjs.org`.
