# Releasing reporig

This repository ships the `reporig` npm package (deterministic workflow CLI plus bundled `/reporig` skill and plugin manifests). This file covers how versions are decided, what is automated in GitHub Actions, and what a human has to configure once on `npmjs.com`.

## Quick reference

| Surface | Trigger | Versioned by | Distribution | Manual step |
|---|---|---|---|---|
| `reporig` (`npx reporig` + `skills/reporig/`) | merge the `release-please` PR on `main` | Conventional Commits | npm via OIDC Trusted Publishing | none after one-time `npmjs.com` setup |

The single action that ships a routine release is **merging the `"chore: release main"` PR** maintained by [release-please](https://github.com/googleapis/release-please) on `main`. Nothing publishes to npm until that PR is merged.

## How versions are decided

[Conventional Commits](https://www.conventionalcommits.org/) drive version bumps:

- `fix:` bumps the patch version.
- `feat:` bumps the minor version.
- `chore:`, `docs:`, `ci:`, and `test:` do not trigger a version bump.

While `reporig` is pre-1.0 (`0.x.y`), `bump-minor-pre-major` keeps breaking changes (`feat!:`) at a minor bump instead of jumping to `1.0.0`.

Every `release-please` PR updates four version surfaces together via `release-please-config.json`:

1. `package.json` (`version`)
2. `plugin.json` (`version`)
3. `.claude-plugin/plugin.json` (`version`)
4. `skills/reporig/scripts/catalog.mjs` (`REPORIG_VERSION` via `// x-release-please-version`)

## What merging the release PR does

1. `release-please` runs on the merge commit, creates git tag `v<version>`, and publishes a GitHub Release.
2. The `publish-npm` job in `.github/workflows/release.yml` checks out the tagged commit on **Node 24**, runs the full `npm test` suite, and executes `npm publish --access public` using GitHub Actions OIDC Trusted Publishing.

### Why Node 24 in `publish-npm`

Per-PR CI (`.github/workflows/ci.yml`) runs on Node 20 to enforce our `"node": ">=20.0.0"` runtime floor. However, npm OIDC Trusted Publishing requires `npm >= 11.5.1` (older npm versions do not exchange the GitHub OIDC token for registry credentials, resulting in a misleading `404` on publish), and newer npm majors drop Node 20 (`EBADENGINE`). Running `publish-npm` on Node 24 provides `npm 11.x` out of the box without an unpinned `npm install -g` step.

### Why GitHub Releases are never drafts

Do not set `"draft": true` in `release-please-config.json`. GitHub only creates a release's git tag when the release is published. Without that tag, `release-please` loses track of the last released commit and re-proposes the same bump in an infinite loop on subsequent merges. Release notes remain editable on GitHub after publication.

## One-time setup on `npmjs.com` (Trusted Publishing)

There is no `NPM_TOKEN` secret in GitHub Actions. Instead, configure npm Trusted Publishing once after `reporig@0.1.0` exists on npm:

1. Sign in to `https://www.npmjs.com` and open `https://www.npmjs.com/package/reporig/access` (**Package** -> **Settings** -> **Publishing access** / **Trusted Publisher**).
2. Under **Trusted Publisher**, select **GitHub Actions** and enter:
   1. **Organization or user:** `timothyjordan`
   2. **Repository:** `reporig`
   3. **Workflow filename:** `release.yml`
   4. **Environment name:** *(leave blank)*
3. Save the Trusted Publisher configuration. Optionally set publishing access to require 2FA or Trusted Publishing (disallowing legacy tokens).

## Making `timothyjordan/reporig` public later (`--provenance`)

While `timothyjordan/reporig` is a private GitHub repository, `.github/workflows/release.yml` runs `npm publish --access public` without `--provenance` because Sigstore public transparency attestations reject private source repositories. Once `timothyjordan/reporig` is switched to public visibility on GitHub, update the publish command in `.github/workflows/release.yml` to:

```sh
npm publish --provenance --access public
```

## Escape hatch: republish after an infrastructure failure

If `publish-npm` fails for an external reason (such as an npm registry outage or a missing Trusted Publisher setting) after `release-please` has already created tag `v<version>`:

1. Fix the external configuration or wait for registry recovery.
2. Open GitHub **Actions** -> **Release** -> **Run workflow** (`workflow_dispatch`) on `main`.

Manual dispatch skips `release-please` and runs only `publish-npm` against the current `main` commit. Never use `workflow_dispatch` for routine versioned releases.

## First release from a standing start

`.release-please-manifest.json` starts at `0.1.0` matching the initial manual bootstrap publish (`reporig@0.1.0`). `release-please` will not open its first `"chore: release main"` PR until at least one `feat:` or `fix:` commit merges into `main` after this pipeline lands.
