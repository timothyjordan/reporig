# Reporig npm Packaging and Auto-Publish Pipeline Design (`TJ-1959`)

## Intent and Why

Publish `reporig` as a public npm package (`npx reporig <subcommand>`) and automate future releases from `main` via GitHub Actions and npm OIDC Trusted Publishing, matching the release workflow in `timothyjordan/cloudtracer` and `timothyjordan/a14y` without storing long-lived `NPM_TOKEN` secrets.

## Goals, Non-Goals, and Anti-Goals

- **Goals:**
  1. Ship a clean, public `reporig` tarball on npm under `Apache-2.0` exposing `skills/reporig/scripts/cli.mjs` as the `reporig` CLI binary alongside `skills/`, `plugin.json`, `.claude-plugin/plugin.json`, `LICENSE`, and `README.md`.
  2. Run automated CI checks (`npm test`) on pull requests and pushes to `main` via `.github/workflows/ci.yml` on Node 20.
  3. Automate changelog generation, version synchronization, GitHub Releases, and OIDC npm publishing via `googleapis/release-please-action@v5` in `.github/workflows/release.yml`, including a manual `workflow_dispatch` republish escape hatch and `RELEASING.md` runbook.
  4. Perform the one-time manual `0.1.0` bootstrap publish to npm and provide exact `npmjs.com` steps to bind `timothyjordan/reporig` + `release.yml` as a Trusted Publisher.
- **Non-Goals:**
  1. Interactive local harness skill installer (`npx reporig init` / `install`), tracked separately in Linear as `TJ-1958`.
  2. Making `timothyjordan/reporig` public on GitHub in this change (deferred until ready).
- **Anti-Goals:**
  1. Storing long-lived `NPM_TOKEN` secrets in GitHub Actions.
  2. Configuring draft GitHub Releases (`"draft": true` prevents git tag creation and traps `release-please` in an infinite re-release loop).
  3. Running `npm install -g npm@latest` on Node 20 in the publish job (`npm 12+` drops Node 20 and fails with `EBADENGINE`; running the publish job on Node 24 provides `npm 11.5.1+` natively).
  4. Shipping `tests/`, `docs/`, `.agents/`, or scratch files inside the published npm tarball.

## Constraints

- **Runtime and dependencies:** Node.js `>=20.0.0` runtime floor; zero external npm `dependencies` or `devDependencies`.
- **Private GitHub repository vs Sigstore provenance:** Because `timothyjordan/reporig` is currently private on GitHub, `npm publish` in `.github/workflows/release.yml` must use OIDC Trusted Publishing (`id-token: write` + `registry-url: https://registry.npmjs.org`) **without** `--provenance` (`--provenance` fails on private GitHub repositories, as seen in `timothyjordan/testbotpro`). `RELEASING.md` will document adding `--provenance` once the GitHub repository goes public.
- **Initial npm bootstrap (`0.1.0`):** `reporig` returns `404` on `registry.npmjs.org` today, and local `npm whoami` currently returns `401 Unauthorized`. Publishing `0.1.0` manually (`npm login` followed by `npm publish --access public`) is required once so the package exists on `npmjs.com` before Trusted Publishing can be enabled in package settings.
- **Prose hygiene:** Plain, direct English with zero em dashes and zero spaced hyphens across all documentation, workflow comments, tests, and commits.

## Approaches Considered

1. **Option A (Selected): Engine CLI package + `release-please` OIDC pipeline.** Expose `./skills/reporig/scripts/cli.mjs` as `"bin": { "reporig": "./skills/reporig/scripts/cli.mjs" }`, ship the skill and plugin manifests via a strict `"files"` allowlist, run `release-please` + Node 24 OIDC `npm publish --access public` on `main`, and publish `0.1.0` manually once to bootstrap `npmjs.com`. Minimal surface area, proven across `cloudtracer`, `a14y`, and `testbotpro`.
2. **Option B (Deferred to `TJ-1958`): Add `npx reporig init` / `install` convenience CLI before publishing.** Useful for standalone npm onboarding, but mixes new product UX into release infrastructure.
3. **Direct publish on every push to `main` without `release-please` (Rejected).** Requires manual `package.json` and `CHANGELOG.md` bumps on feature PRs and diverges from `cloudtracer` and `a14y`.

## Decided Architecture

1. **Package metadata (`package.json` & `LICENSE`):**
   - Remove `"private": true`; set `"license": "Apache-2.0"`, `"author": "Timothy Jordan"`, `"homepage": "https://reporig.dev"`, `"repository"`, `"bugs"`, and `"publishConfig": { "access": "public" }`.
   - Set `"bin": { "reporig": "./skills/reporig/scripts/cli.mjs" }`.
   - Set `"files": ["skills", "plugin.json", ".claude-plugin", "README.md", "LICENSE"]` (`CHANGELOG.md` is auto-included by npm once created by `release-please`, or can be listed in `files`).
   - Add standard Apache License 2.0 text in `LICENSE`.
2. **Version synchronization (`release-please-config.json` & `.release-please-manifest.json`):**
   - Root package `.` (`"package-name": "reporig"`, `"release-type": "node"`, `"bump-minor-pre-major": true`, `"bump-patch-for-minor-pre-major": true`, `"include-component-in-tag": false`, `"include-v-in-tag": true`, tagging `v<version>`).
   - Configure `extra-files` so every `release-please` PR bumps all four version locations atomically:
     - `package.json` (handled natively by `release-type: "node"`)
     - `{ "type": "json", "path": "plugin.json", "jsonpath": "$.version" }`
     - `{ "type": "json", "path": ".claude-plugin/plugin.json", "jsonpath": "$.version" }`
     - `{ "type": "generic", "path": "skills/reporig/scripts/catalog.mjs" }` via `// x-release-please-version` on `REPORIG_VERSION`.
   - Seed `.release-please-manifest.json` at `{ ".": "0.1.0" }`.
3. **GitHub Actions workflows (`.github/workflows/ci.yml` & `.github/workflows/release.yml`):**
   - `ci.yml`: Triggers on `push` to `main` and `pull_request`. Runs `npm test` on `ubuntu-latest` with Node 20 (the `engines` floor; no `npm ci` needed when no lockfile exists, or `npm test` directly since zero dependencies exist).
   - `release.yml`: Triggers on `push` to `main` plus `workflow_dispatch` (manual republish escape hatch skipping `release-please`). Job 1 (`release-please`) runs `googleapis/release-please-action@v5`. Job 2 (`publish-npm`) runs when `releases_created == 'true'` (or `workflow_dispatch`), sets up **Node 24** with `registry-url: 'https://registry.npmjs.org'`, permissions `contents: read` + `id-token: write`, re-runs `npm test`, and runs `npm publish --access public`.
4. **Documentation & One-Time Bootstrap (`RELEASING.md` & `npmjs.com`):**
   - Document the Conventional Commits -> `"chore: release main"` PR -> OIDC publish flow, the `workflow_dispatch` escape hatch, the private-repo `--provenance` note, and the one-time `npmjs.com` Trusted Publisher setup in `RELEASING.md`.
   - Authenticate npm locally if needed (`npm login`), run `npm publish --access public` to publish `reporig@0.1.0`, and configure Trusted Publishing on `npmjs.com`:
     1. Open `https://www.npmjs.com/package/reporig/access` (Package -> Settings -> Publishing access / Trusted Publisher).
     2. Add a **GitHub Actions** Trusted Publisher with Owner `timothyjordan`, Repository `reporig`, Workflow filename `release.yml`, and Environment left blank.

## Builder Calls (Left to Implementation)

1. **Dynamic version-parity assertions in `tests/schema.test.mjs`:** Replace hardcoded `'0.1.0'` checks with semver validation plus strict equality across `package.json`, `plugin.json`, `.claude-plugin/plugin.json`, and `REPORIG_VERSION` so future `release-please` PRs never fail CI on version bumps.
2. **Tarball and release-config verification (`tests/pack.test.mjs`):** Run `npm pack --dry-run --json` inside the test suite to verify `skills/reporig/SKILL.md`, `skills/reporig/scripts/cli.mjs`, `plugin.json`, `.claude-plugin/plugin.json`, `LICENSE`, and `README.md` are packed while `tests/`, `docs/`, and `.agents/` are excluded, and verify `release-please` config files and workflow files obey repo rules.
3. **Dogfooded config sync:** Update `.agents/reporig.json` `providers.ci.provider` from `"local-only"` to `"github-actions"` and run `cli.mjs apply --skip-skills` so `AGENTS.md` reflects the new CI workflow.
