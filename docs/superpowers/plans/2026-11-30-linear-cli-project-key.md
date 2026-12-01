# Implementation Plan: Linear CLI Project Key File Resolution

Spec: `docs/superpowers/specs/2026-11-30-linear-cli-project-key-design.md`

## Tasks

### Task 1: Update `skills/reporig/scripts/templates/linear-cli.mjs` and `tests/linear-cli.test.mjs`
1. Add `'stdin'` to `BOOLEAN_FLAGS` and `'from-file'` to `VALUE_FLAGS`.
2. Update `resolveApiKey(tokenPath)` to implement the 4-tier precedence order (`LINEAR_API_KEY`, `LINEAR_API_KEY_FILE`, `linear-token`, and the 6 mounted/staged `linear-key.txt` / `.linear-key` paths).
3. Update `auth-key` command handler to support `--from-file <path>`, `--stdin`, and positional `<KEY>` (mutually exclusive), verifying with `fetchViewer` and writing `0600` `linear-token`.
4. Update `printUsage()` and the missing-key error message with plain English (zero em dashes, zero spaced hyphens).
5. Add unit tests in `tests/linear-cli.test.mjs` covering:
   - Full key resolution precedence (`LINEAR_API_KEY` > `LINEAR_API_KEY_FILE` > `linear-token` > `~/upload/linear-key.txt` > `~/upload/.linear-key` > `~/linear-key.txt` > `~/.linear-key` > `<cwd>/linear-key.txt` > `<cwd>/.linear-key`).
   - Error handling when `LINEAR_API_KEY_FILE` is unreadable or empty.
   - `auth-key --from-file <path>` and `auth-key --stdin` (plus conflict/missing input errors and verifying raw key is not echoed).
   - `--help` and missing-key error output.
6. Run `node --test tests/linear-cli.test.mjs` and commit atomically.

### Task 2: Update `.gitignore` hygiene in `skills/reporig/scripts/upgrades.mjs`, `skills/reporig/scripts/cli.mjs`, and `tests/upgrades.test.mjs`
1. Update `computeGitignoreUpdate(existingContent, cfg)` in `skills/reporig/scripts/upgrades.mjs` to append `linear-key.txt` and `.linear-key` when `cfg?.providers?.issues?.includeCliFallback === true`, preserving idempotency and backward compatibility when `cfg` is omitted.
2. Pass `config` to `computeGitignoreUpdate(existingGitignore, config)` in `skills/reporig/scripts/upgrades.mjs` (`detectManagedFilesDrift`) and `skills/reporig/scripts/cli.mjs` (`handleApply`).
3. Add unit tests in `tests/upgrades.test.mjs` covering `computeGitignoreUpdate` with `includeCliFallback: true` vs `false` vs omitted (creation, appending, idempotency) and `evaluateRepoUpgrades` detecting `.gitignore`, `.agents/references/linear-cli.mjs`, and `.agents/references/linear-cli-shim.md` under `drift:managed-files`.
4. Run `node --test tests/upgrades.test.mjs tests/cli-e2e.test.mjs` and commit atomically.

### Task 3: Update `renderLinearCliShimMd` in `skills/reporig/scripts/render-references.mjs` and `tests/render-references.test.mjs`
1. Update `renderLinearCliShimMd(cfg)` in `skills/reporig/scripts/render-references.mjs` to document automatic key discovery (`LINEAR_API_KEY`, `LINEAR_API_KEY_FILE`, `linear-token`, and mounted `linear-key.txt` / `.linear-key` in `<project_resources>`, `~/upload/`, `~/`, or repo root), `linear auth-key --from-file <path>` / `--stdin`, project resource sharing, secret hygiene, and updating saved `linear` skills.
2. Add assertions in `tests/render-references.test.mjs` verifying the new rendered `linear-cli-shim.md` content and prose hygiene.
3. Run `node --test tests/render-references.test.mjs` and commit atomically.

### Task 4: Sync dogfooded files, apply approved version bump decision, and run full verification
1. Sync `.agents/skills/reporig/scripts/` from `skills/reporig/scripts/` and run `node skills/reporig/scripts/cli.mjs apply --cwd . --skip-skills` so `.agents/references/linear-cli.mjs`, `.agents/references/linear-cli-shim.md`, and `.gitignore` are updated cleanly.
2. Apply the user-approved version bump choice (either keep `0.1.3` for `release-please` or bump all 9 version surfaces + `.release-please-manifest.json` to `0.1.4`).
3. Run `npm test` and verify all tests pass, then commit atomically.
